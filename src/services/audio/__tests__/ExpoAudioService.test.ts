type MockListener = (status: Record<string, unknown>) => void;

let activeMockPlayer: {
  volume: number;
  loop: boolean;
  calls: string[];
  emit: (status: Record<string, unknown>) => void;
  pause: jest.Mock;
  play: jest.Mock;
  replace: jest.Mock;
  seekTo: jest.Mock;
  remove: jest.Mock;
  clearLockScreenControls: jest.Mock;
  setActiveForLockScreen: jest.Mock;
  addListener: jest.Mock;
} | null = null;

function createMockPlayer() {
  let listener: MockListener | null = null;
  const calls: string[] = [];
  const player = {
    volume: 1,
    loop: false,
    calls,
    emit(status: Record<string, unknown>) {
      listener?.(status);
    },
    pause: jest.fn(() => {
      calls.push('pause');
    }),
    play: jest.fn(() => {
      calls.push('play');
    }),
    replace: jest.fn(() => {
      calls.push('replace');
    }),
    seekTo: jest.fn(async (sec: number) => {
      calls.push(`seek:${sec}`);
    }),
    remove: jest.fn(() => {
      calls.push('remove');
    }),
    clearLockScreenControls: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    addListener: jest.fn((_event: string, cb: MockListener) => {
      listener = cb;
      return {
        remove: () => {
          listener = null;
        },
      };
    }),
  };
  activeMockPlayer = player;
  return player;
}

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS' },
    RESULTS: { GRANTED: 'granted' },
    check: jest.fn(async () => true),
    request: jest.fn(async () => 'granted'),
  },
}));

jest.mock('expo', () => ({
  isRunningInExpoGo: () => false,
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone' },
  default: { appOwnership: 'standalone', executionEnvironment: 'standalone' },
}));

jest.mock('@/services/audio/AndroidMediaNotification', () => ({
  hasNativeAndroidMediaNotification: () => true,
}));

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => createMockPlayer()),
  setAudioModeAsync: jest.fn(async () => {}),
}));

import { ExpoAudioService } from '@/services/audio/ExpoAudioService';
import type { AudioProgressSnapshot } from '@/types/player';

describe('ExpoAudioService 底层音频状态与防竞态回归测试', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-01-02T10:00:00.000Z'));
    activeMockPlayer = null;
    (globalThis as Record<string, unknown>).__TABLET_MUSIC_ACTIVE_PLAYER__ = null;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('复用旧播放器 replace() 切歌前必须无条件先 pause() 再 replace()，防止偷跑起播', async () => {
    const svc = new ExpoAudioService();
    await svc.load({
      track: { id: '1', pluginId: 'qq', title: 'A', artist: 'X', duration: 180_000 },
      source: { url: 'https://cdn.example.com/1.mp3' },
      autoPlay: true,
    });
    expect(activeMockPlayer).not.toBeNull();
    activeMockPlayer!.calls.length = 0;

    await svc.load({
      track: { id: '2', pluginId: 'qq', title: 'B', artist: 'Y', duration: 200_000 },
      source: { url: 'https://cdn.example.com/2.mp3' },
      autoPlay: true,
    });

    const pauseIdx = activeMockPlayer!.calls.indexOf('pause');
    const replaceIdx = activeMockPlayer!.calls.indexOf('replace');
    const playIdx = activeMockPlayer!.calls.lastIndexOf('play');
    expect(pauseIdx).toBeGreaterThanOrEqual(0);
    expect(replaceIdx).toBeGreaterThan(pauseIdx);
    expect(playIdx).toBeGreaterThan(replaceIdx);
  });

  it('用户显式 pause() 后收到迟到的 playing=true 帧，必须强制补发 pause() 且对外广播 isPlaying=false', async () => {
    const svc = new ExpoAudioService();
    const snapshots: AudioProgressSnapshot[] = [];
    svc.subscribeProgress((snap) => snapshots.push(snap));

    await svc.load({
      track: { id: '1', pluginId: 'qq', title: 'A', artist: 'X', duration: 180_000 },
      source: { url: 'https://cdn.example.com/1.mp3' },
      autoPlay: true,
    });

    await svc.pause();
    activeMockPlayer!.pause.mockClear();

    // 先平稳收到一帧暂停态，再在 200ms 后收到一帧缓冲完成引发的迟到 playing=true 杂帧
    activeMockPlayer!.emit({ currentTime: 5, duration: 180, playing: false, isBuffering: false });
    jest.advanceTimersByTime(200);
    activeMockPlayer!.emit({ currentTime: 5.2, duration: 180, playing: true, isBuffering: false });

    expect(activeMockPlayer!.pause).toHaveBeenCalledTimes(1);
    expect(snapshots[snapshots.length - 1]?.isPlaying).toBe(false);
  });

  it('远程流在首帧就绪前调用 seekTo()，应在首帧就绪时自动补发精准 seekTo', async () => {
    const svc = new ExpoAudioService();
    await svc.load({
      track: { id: '1', pluginId: 'qq', title: 'A', artist: 'X', duration: 180_000 },
      source: { url: 'https://cdn.example.com/1.mp3' },
      autoPlay: true,
    });

    await svc.seekTo(45_000);
    activeMockPlayer!.seekTo.mockClear();

    // 底层就绪时进度仍报告 0 秒，触发自动补发 45 秒跳转
    activeMockPlayer!.emit({ currentTime: 0, duration: 180, playing: true, isBuffering: false });
    expect(activeMockPlayer!.seekTo).toHaveBeenCalledWith(45);
  });

  it('音量自愈仅在起播后 4 秒窗口生效，超过 4 秒后不覆盖系统导航 ducking', async () => {
    const svc = new ExpoAudioService();
    await svc.setVolume(1);
    await svc.load({
      track: { id: '1', pluginId: 'qq', title: 'A', artist: 'X', duration: 180_000 },
      source: { url: 'https://cdn.example.com/1.mp3' },
      autoPlay: true,
    });

    // 起播 1 秒内系统音量偏低 -> 自动回正
    jest.advanceTimersByTime(1000);
    activeMockPlayer!.volume = 0.2;
    activeMockPlayer!.emit({ currentTime: 1, duration: 180, playing: true, isBuffering: false });
    expect(activeMockPlayer!.volume).toBe(1);

    // 起播 5 秒后（超出 4 秒窗口）导航播报临时 ducking -> 尊重系统压低不强拉
    jest.advanceTimersByTime(4500);
    activeMockPlayer!.volume = 0.25;
    activeMockPlayer!.emit({ currentTime: 5.5, duration: 180, playing: true, isBuffering: false });
    expect(activeMockPlayer!.volume).toBe(0.25);
  });
});

const memoryStorage = new Map<string, string>();
let mockAppStateCurrent: 'active' | 'background' | 'inactive' = 'active';
const appStateListeners = new Set<(state: 'active' | 'background' | 'inactive') => void>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: {
    get currentState() {
      return mockAppStateCurrent;
    },
    addEventListener: jest.fn(
      (_event: string, listener: (state: 'active' | 'background' | 'inactive') => void) => {
        appStateListeners.add(listener);
        return {
          remove: () => {
            appStateListeners.delete(listener);
          },
        };
      }
    ),
  },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      memoryStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
  },
}));

import type {
  AudioErrorListener,
  AudioLoadInput,
  AudioProgressListener,
  AudioProgressSnapshot,
} from '@/types/player';
import type { MusicItem } from '@/types/plugin';

const progressListeners = new Set<AudioProgressListener>();
const errorListeners = new Set<AudioErrorListener>();
const volumeLog: number[] = [];
const mockPause = jest.fn(async () => {});
const mockPlay = jest.fn(async () => {});
const mockStop = jest.fn(async () => {});

jest.mock('@/services/audio/AudioService', () => ({
  audioService: {
    engineName: 'mock-audio',
    init: jest.fn(async () => {}),
    load: jest.fn(async (_input: AudioLoadInput) => {}),
    play: () => mockPlay(),
    pause: () => mockPause(),
    stop: () => mockStop(),
    seekTo: jest.fn(async () => {}),
    setLooping: jest.fn(() => {}),
    setVolume: jest.fn(async (vol: number) => {
      volumeLog.push(vol);
    }),
    getPositionMs: () => 0,
    getDurationMs: () => 200_000,
    subscribeProgress: (listener: AudioProgressListener) => {
      progressListeners.add(listener);
      return () => {
        progressListeners.delete(listener);
      };
    },
    subscribeError: (listener: AudioErrorListener) => {
      errorListeners.add(listener);
      return () => {
        errorListeners.delete(listener);
      };
    },
    dispose: jest.fn(async () => {}),
  },
}));

jest.mock('@/core/plugin/PluginManager', () => ({
  pluginManager: {
    safeGetMediaSource: jest.fn(async (track: MusicItem) => ({
      ok: true as const,
      pluginId: track.pluginId,
      data: { url: `https://cdn.example.com/${track.id}.mp3` },
    })),
    safeGetLyric: jest.fn(async () => ({
      ok: true as const,
      pluginId: 'test',
      data: { isInstrumental: true },
    })),
    getAllRecords: () => [],
    getAllConfigs: () => ({}),
  },
}));

import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';

const TRACK_A: MusicItem = {
  id: 'fade-a',
  pluginId: 'netease-music-direct',
  title: '曲目 A',
  artist: '歌手 A',
  duration: 200_000,
};

const TRACK_B: MusicItem = {
  id: 'fade-b',
  pluginId: 'netease-music-direct',
  title: '曲目 B',
  artist: '歌手 B',
  duration: 210_000,
};

function emitProgress(snapshot: AudioProgressSnapshot) {
  for (const listener of progressListeners) {
    listener(snapshot);
  }
}

function setMockAppState(next: 'active' | 'background' | 'inactive') {
  mockAppStateCurrent = next;
  for (const listener of appStateListeners) {
    listener(next);
  }
}

describe('playerStore 声音渐入渐出与后台防降音量', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    volumeLog.length = 0;
    mockPause.mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
    setMockAppState('active');
    useSettingsStore.setState({
      crossfadeDurationSec: 0,
      loudnessNormalization: false,
      syncPlayCount: false,
    });
    await usePlayerStore.getState().hydrate();
    // 复位上一用例可能残留的播放态，避免干扰本用例初始条件
    if (usePlayerStore.getState().status === 'playing') {
      await usePlayerStore.getState().togglePlayPause();
    }
    volumeLog.length = 0;
    mockPause.mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
    useSettingsStore.setState({
      crossfadeDurationSec: 0.5,
      loudnessNormalization: false,
      syncPlayCount: false,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('setCrossfadeDurationSec 应精确支持 0.5 秒与关闭（0）', async () => {
    await useSettingsStore.getState().setCrossfadeDurationSec(0.5);
    expect(useSettingsStore.getState().crossfadeDurationSec).toBe(0.5);
    await useSettingsStore.getState().setCrossfadeDurationSec(0);
    expect(useSettingsStore.getState().crossfadeDurationSec).toBe(0);
  });

  it('后台播放自动切下一首时应直接设为满音量，绝不压低到极小音量', async () => {
    setMockAppState('background');
    await usePlayerStore.getState().playQueue([TRACK_A, TRACK_B], 0);
    volumeLog.length = 0;

    // 模拟后台播放完当前曲自动切下一首
    emitProgress({
      positionMs: 200_000,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: true,
    });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(volumeLog.length).toBeGreaterThan(0);
    // 后台起播的所有音量调用均应为满音量 1，绝不出现 0.015/0.08
    expect(Math.min(...volumeLog)).toBe(1);
  });

  it('前台起播应等到真正出声（isPlaying & positionMs > 0）才开始淡入，且切后台瞬间恢复满音量', async () => {
    setMockAppState('active');
    await usePlayerStore.getState().playQueue([TRACK_A, TRACK_B], 0);

    // load 完成但尚未缓冲出声时，应停留在起始低音量 0.015，不提前跑完淡入
    expect(volumeLog[volumeLog.length - 1]).toBeCloseTo(0.015, 3);
    jest.advanceTimersByTime(400);
    expect(volumeLog[volumeLog.length - 1]).toBeCloseTo(0.015, 3);

    // 音频真正出声后触发 0.5s 淡入
    emitProgress({
      positionMs: 120,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });
    jest.advanceTimersByTime(150);
    const midVol = volumeLog[volumeLog.length - 1];
    expect(midVol).toBeGreaterThan(0.015);
    expect(midVol).toBeLessThan(0.5);

    // 淡入中途切到后台，熔断器应立刻把音量恢复到满音量 1
    setMockAppState('background');
    expect(volumeLog[volumeLog.length - 1]).toBe(1);
  });

  it('前台手动点击暂停与继续播放均应执行柔和渐出与渐入', async () => {
    setMockAppState('active');
    useSettingsStore.setState({ crossfadeDurationSec: 0.5, loudnessNormalization: false });
    await usePlayerStore.getState().playQueue([TRACK_A], 0);
    emitProgress({
      positionMs: 150,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });
    jest.advanceTimersByTime(600);
    expect(volumeLog[volumeLog.length - 1]).toBe(1);

    // 手动暂停：UI 立刻变 paused，音频做渐出后再 pause 并复位音量
    volumeLog.length = 0;
    const pausePromise = usePlayerStore.getState().togglePlayPause();
    expect(usePlayerStore.getState().status).toBe('paused');
    expect(mockPause).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);
    await pausePromise;
    expect(mockPause).toHaveBeenCalledTimes(1);
    expect(Math.min(...volumeLog)).toBeLessThan(0.05);
    expect(volumeLog[volumeLog.length - 1]).toBe(1);

    // 手动继续播放：先低音量 play，再平滑 0.5s 渐入到 1
    volumeLog.length = 0;
    await usePlayerStore.getState().togglePlayPause();
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(volumeLog[0]).toBeCloseTo(0.02, 3);
    jest.advanceTimersByTime(600);
    expect(volumeLog[volumeLog.length - 1]).toBe(1);
  });

  it('前台正在播放时手动切歌，应先对旧曲目执行可感知的淡出后再停播', async () => {
    setMockAppState('active');
    useSettingsStore.setState({ crossfadeDurationSec: 0.5, loudnessNormalization: false });
    await usePlayerStore.getState().playQueue([TRACK_A, TRACK_B], 0);
    emitProgress({
      positionMs: 200,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });
    jest.advanceTimersByTime(600);
    expect(volumeLog[volumeLog.length - 1]).toBe(1);

    volumeLog.length = 0;
    mockStop.mockClear();

    const nextPromise = usePlayerStore.getState().next();
    // 切歌刚触发时旧歌正在淡出，尚未调用 stop()
    expect(mockStop).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);
    await nextPromise;

    expect(mockStop).toHaveBeenCalledTimes(1);
    // 淡出过程应明显把音量降到极低（<= 0.01）
    expect(Math.min(...volumeLog)).toBeLessThanOrEqual(0.015);
  });

  it('后台自然播完自动切下一首时，不得调用 stop() 销毁播放器释放焦点，且保持满音量', async () => {
    setMockAppState('active');
    useSettingsStore.setState({ crossfadeDurationSec: 0, loudnessNormalization: false });
    await usePlayerStore.getState().playQueue([TRACK_A, TRACK_B], 0);
    emitProgress({
      positionMs: 1000,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });

    // 切到后台并模拟自然播完触发自动切下一首
    setMockAppState('background');
    mockStop.mockClear();
    volumeLog.length = 0;

    emitProgress({
      positionMs: 200_000,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: true,
    });
    for (let i = 0; i < 10; i += 1) {
      await Promise.resolve();
    }

    expect(usePlayerStore.getState().currentTrack?.id).toBe('fade-b');
    expect(mockStop).not.toHaveBeenCalled();
    expect(volumeLog.length).toBeGreaterThan(0);
    expect(Math.min(...volumeLog)).toBeGreaterThanOrEqual(0.99);
  });
});

const memoryStorage = new Map<string, string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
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
const mockPause = jest.fn(async () => {});
const mockPlay = jest.fn(async () => {});
const mockStop = jest.fn(async () => {});
const mockLoad = jest.fn(async (_input: AudioLoadInput) => {});
const mockSeekTo = jest.fn(async (_pos: number) => {});

jest.mock('@/services/audio/AudioService', () => ({
  audioService: {
    engineName: 'mock-audio',
    init: jest.fn(async () => {}),
    load: (input: AudioLoadInput) => mockLoad(input),
    play: () => mockPlay(),
    pause: () => mockPause(),
    stop: () => mockStop(),
    seekTo: (pos: number) => mockSeekTo(pos),
    setLooping: jest.fn(() => {}),
    setVolume: jest.fn(async () => {}),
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

const TRACK_1: MusicItem = {
  id: 'pb-1',
  pluginId: 'netease-music-direct',
  title: '状态机测试曲 1',
  artist: '测试歌手',
  duration: 200_000,
};

function emitProgress(snapshot: AudioProgressSnapshot) {
  for (const listener of progressListeners) {
    listener(snapshot);
  }
}

describe('playerStore 播放/暂停状态机防抖与失焦保护', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-01-02T10:00:00.000Z'));
    mockPause.mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
    mockLoad.mockClear();
    mockSeekTo.mockClear();
    useSettingsStore.setState({
      crossfadeDurationSec: 0,
      loudnessNormalization: false,
      syncPlayCount: false,
    });
    await usePlayerStore.getState().hydrate();
    if (usePlayerStore.getState().status === 'playing') {
      await usePlayerStore.getState().togglePlayPause();
    }
    mockPause.mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
    mockLoad.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('点击继续播放后立刻收到多帧底层初始空状态（isPlaying=false），不得弹回暂停', async () => {
    await usePlayerStore.getState().playQueue([TRACK_1], 0);
    expect(usePlayerStore.getState().status).toBe('playing');

    // 模拟 replace()/play() 后底层立刻发出的两帧初始未出声过渡状态
    emitProgress({
      positionMs: 0,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });
    jest.advanceTimersByTime(120);
    emitProgress({
      positionMs: 0,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });

    expect(usePlayerStore.getState().status).toBe('playing');

    // 暂停后再点击恢复，同样容忍初始过渡空帧
    await usePlayerStore.getState().togglePlayPause();
    expect(usePlayerStore.getState().status).toBe('paused');

    await usePlayerStore.getState().togglePlayPause();
    expect(usePlayerStore.getState().status).toBe('playing');

    emitProgress({
      positionMs: 500,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().status).toBe('playing');
  });

  it('用户显式暂停后 1.5s 内若收到迟到的 isPlaying=true 杂帧，不得反弹复活成播放态', async () => {
    await usePlayerStore.getState().playQueue([TRACK_1], 0);
    emitProgress({
      positionMs: 2000,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });

    await usePlayerStore.getState().togglePlayPause();
    expect(usePlayerStore.getState().status).toBe('paused');

    jest.advanceTimersByTime(180);
    emitProgress({
      positionMs: 2100,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });

    expect(usePlayerStore.getState().status).toBe('paused');
  });

  it('已正常出声播放后，外部音频焦点打断持续 >= 400ms 应正确同步回落为 paused，单帧抖动不误杀', async () => {
    await usePlayerStore.getState().playQueue([TRACK_1], 0);
    emitProgress({
      positionMs: 3000,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });

    // 模拟单帧抖动（< 400ms）后迅速恢复
    jest.advanceTimersByTime(100);
    emitProgress({
      positionMs: 3080,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().status).toBe('playing');

    jest.advanceTimersByTime(100);
    emitProgress({
      positionMs: 3160,
      durationMs: 200_000,
      isPlaying: true,
      isBuffering: false,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().status).toBe('playing');

    // 模拟微信语音持续抢占焦点超过 400ms
    jest.advanceTimersByTime(200);
    emitProgress({
      positionMs: 3360,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().status).toBe('playing');

    jest.advanceTimersByTime(450);
    emitProgress({
      positionMs: 3360,
      durationMs: 200_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: false,
    });
    expect(usePlayerStore.getState().status).toBe('paused');
  });
});

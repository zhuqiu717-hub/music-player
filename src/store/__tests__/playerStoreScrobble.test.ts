const memoryStorage = new Map<string, string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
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
import type { MusicItem, TrackPlayReportPayload } from '@/types/plugin';

const progressListeners = new Set<AudioProgressListener>();
const errorListeners = new Set<AudioErrorListener>();

jest.mock('@/services/audio/AudioService', () => ({
  audioService: {
    engineName: 'mock-audio',
    init: jest.fn(async () => {}),
    load: jest.fn(async (_input: AudioLoadInput) => {}),
    play: jest.fn(async () => {}),
    pause: jest.fn(async () => {}),
    stop: jest.fn(async () => {}),
    seekTo: jest.fn(async () => {}),
    setLooping: jest.fn(() => {}),
    setVolume: jest.fn(async () => {}),
    getPositionMs: () => 0,
    getDurationMs: () => 240_000,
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

const mockSafeReportTrackPlay = jest.fn(
  async (_track: MusicItem, _payload: TrackPlayReportPayload) => ({
    ok: true as const,
    pluginId: _track.pluginId,
    data: true,
  })
);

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
    safeReportTrackPlay: (track: MusicItem, payload: TrackPlayReportPayload) =>
      mockSafeReportTrackPlay(track, payload),
    getAllRecords: () => [],
    getAllConfigs: () => ({}),
  },
}));

import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';

const TRACK_A: MusicItem = {
  id: '186016',
  pluginId: 'netease-music-direct',
  title: '晴天',
  artist: '周杰伦',
  duration: 240_000,
};

function emitProgress(snapshot: AudioProgressSnapshot) {
  for (const listener of progressListeners) {
    listener(snapshot);
  }
}

describe('playerStore 账号端播放次数同步', () => {
  beforeEach(async () => {
    memoryStorage.clear();
    mockSafeReportTrackPlay.mockClear();
    await usePlayerStore.getState().hydrate();
    await useSettingsStore.getState().setSyncPlayCount(true);
    usePlayerStore.setState({ playMode: 'sequence' });
  });

  it('起播上报 start，累计听满 30 秒上报一次 complete 且不重复触发', async () => {
    await usePlayerStore.getState().playQueue([TRACK_A], 0);

    expect(mockSafeReportTrackPlay).toHaveBeenCalledTimes(1);
    expect(mockSafeReportTrackPlay).toHaveBeenLastCalledWith(
      TRACK_A,
      expect.objectContaining({ stage: 'start' })
    );

    // 模拟自然播放推进：每 5 秒一帧，共推进 35 秒
    for (let pos = 5_000; pos <= 35_000; pos += 5_000) {
      emitProgress({
        positionMs: pos,
        durationMs: 240_000,
        isPlaying: true,
        isBuffering: false,
        didJustFinish: false,
      });
    }

    expect(mockSafeReportTrackPlay).toHaveBeenCalledTimes(2);
    expect(mockSafeReportTrackPlay).toHaveBeenLastCalledWith(
      TRACK_A,
      expect.objectContaining({ stage: 'complete', reason: 'threshold' })
    );

    // 播完时不应重复上报 complete
    emitProgress({
      positionMs: 240_000,
      durationMs: 240_000,
      isPlaying: false,
      isBuffering: false,
      didJustFinish: true,
    });
    expect(mockSafeReportTrackPlay).toHaveBeenCalledTimes(2);
  });

  it('关闭 syncPlayCount 开关后完全不上报', async () => {
    await useSettingsStore.getState().setSyncPlayCount(false);
    await usePlayerStore.getState().playQueue([TRACK_A], 0);

    for (let pos = 5_000; pos <= 35_000; pos += 5_000) {
      emitProgress({
        positionMs: pos,
        durationMs: 240_000,
        isPlaying: true,
        isBuffering: false,
        didJustFinish: false,
      });
    }

    expect(mockSafeReportTrackPlay).not.toHaveBeenCalled();
  });
});

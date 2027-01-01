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
import type { MusicItem } from '@/types/plugin';

const progressListeners = new Set<AudioProgressListener>();
const errorListeners = new Set<AudioErrorListener>();
const mockLoad = jest.fn(async (_input: AudioLoadInput) => {});
const mockPlay = jest.fn(async () => {});
const mockPause = jest.fn(async () => {});
const mockStop = jest.fn(async () => {});
const mockSeekTo = jest.fn(async (_ms: number) => {});
const mockSetLooping = jest.fn((_loop: boolean) => {});

jest.mock('@/services/audio/AudioService', () => ({
  audioService: {
    engineName: 'mock-audio',
    init: jest.fn(async () => {}),
    load: (input: AudioLoadInput) => mockLoad(input),
    play: () => mockPlay(),
    pause: () => mockPause(),
    stop: () => mockStop(),
    seekTo: (ms: number) => mockSeekTo(ms),
    setLooping: (loop: boolean) => mockSetLooping(loop),
    setVolume: jest.fn(async () => {}),
    getPositionMs: () => 0,
    getDurationMs: () => 180_000,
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

const mockSafeGetMediaSource = jest.fn(
  async (
    track: MusicItem,
    quality?: string
  ): Promise<{
    ok: true;
    pluginId: string;
    data: { url: string; backupUrls?: string[] };
  }> => ({
    ok: true as const,
    pluginId: track.pluginId,
    data: { url: `https://cdn.example.com/${track.id}_${quality || 'high'}.mp3` },
  })
);

const mockSafeGetLyric = jest.fn(async () => ({
  ok: true as const,
  pluginId: 'test',
  data: { isInstrumental: true },
}));

jest.mock('@/core/plugin/PluginManager', () => ({
  pluginManager: {
    safeGetMediaSource: (track: MusicItem, quality?: string) =>
      mockSafeGetMediaSource(track, quality),
    safeGetLyric: () => mockSafeGetLyric(),
    getAllRecords: () => [],
    getAllConfigs: () => ({}),
  },
}));

import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';

const TRACK_1: MusicItem = {
  id: 'song-1',
  pluginId: 'builtin-qq-direct',
  title: '晴天',
  artist: '周杰伦',
  duration: 240_000,
};

const TRACK_2: MusicItem = {
  id: 'song-2',
  pluginId: 'builtin-qq-direct',
  title: '七里香',
  artist: '周杰伦',
  duration: 250_000,
};

function emitFinish(durationMs = 240_000) {
  const snap: AudioProgressSnapshot = {
    positionMs: durationMs,
    durationMs,
    isPlaying: false,
    isBuffering: false,
    didJustFinish: true,
  };
  progressListeners.forEach((l) => l(snap));
}

async function flushMicrotasks() {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

describe('playerStore single-track loop playback', () => {
  beforeEach(async () => {
    memoryStorage.clear();
    mockLoad.mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
    mockSeekTo.mockClear();
    mockSetLooping.mockClear();
    mockSafeGetMediaSource.mockClear();

    await usePlayerStore.getState().hydrate();
    useSettingsStore.setState({ crossfadeDurationSec: 0 });
  });

  it('单曲循环模式下曲目播完应原地重播当前歌曲，绝不切到下一首', async () => {
    const store = usePlayerStore.getState();
    await store.playQueue([TRACK_1, TRACK_2], 0);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('song-1');

    // 从默认 sequence 切换一次到 loop（单曲循环）
    if (usePlayerStore.getState().playMode !== 'loop') {
      while (usePlayerStore.getState().playMode !== 'loop') {
        await usePlayerStore.getState().cyclePlayMode();
      }
    }
    expect(usePlayerStore.getState().playMode).toBe('loop');
    expect(mockSetLooping).toHaveBeenLastCalledWith(true);

    mockLoad.mockClear();

    // 连续 3 次模拟歌曲播放完毕，均应停留在 TRACK_1 并从头重播
    for (let round = 1; round <= 3; round += 1) {
      emitFinish(240_000);
      await flushMicrotasks();

      expect(usePlayerStore.getState().currentIndex).toBe(0);
      expect(usePlayerStore.getState().currentTrack?.id).toBe('song-1');
      expect(usePlayerStore.getState().positionMs).toBe(0);
      expect(mockLoad).toHaveBeenCalledTimes(round);
      expect(mockLoad.mock.calls[round - 1][0].track.id).toBe('song-1');
    }
  });

  it('单曲循环下把进度条直接拖到最末尾也应重播当前曲目而非切歌', async () => {
    await usePlayerStore.getState().playQueue([TRACK_1, TRACK_2], 0);
    while (usePlayerStore.getState().playMode !== 'loop') {
      await usePlayerStore.getState().cyclePlayMode();
    }
    mockLoad.mockClear();

    await usePlayerStore.getState().seekTo(240_000);
    await flushMicrotasks();

    expect(usePlayerStore.getState().currentIndex).toBe(0);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('song-1');
    expect(usePlayerStore.getState().positionMs).toBe(0);
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(mockLoad.mock.calls[0][0].track.id).toBe('song-1');
  });

  it('顺序播放模式下曲目播完应自动切到下一首', async () => {
    await usePlayerStore.getState().playQueue([TRACK_1, TRACK_2], 0);
    while (usePlayerStore.getState().playMode !== 'sequence') {
      await usePlayerStore.getState().cyclePlayMode();
    }
    expect(mockSetLooping).toHaveBeenLastCalledWith(false);

    emitFinish(240_000);
    await flushMicrotasks();

    expect(usePlayerStore.getState().currentIndex).toBe(1);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('song-2');
  });

  it('播放触发 Source error 时应立即轮询备用 CDN 并降级音质自愈', async () => {
    const track3: MusicItem = {
      id: 'song-3-fallback',
      pluginId: 'builtin-qq-direct',
      title: '画',
      artist: 'G.E.M.邓紫棋',
      duration: 169_000,
    };
    mockSafeGetMediaSource.mockImplementation(async (track: MusicItem, quality?: string) => {
      if (quality === 'standard') {
        return {
          ok: true as const,
          pluginId: track.pluginId,
          data: { url: `https://cdn-std.example.com/${track.id}.m4a` },
        };
      }
      return {
        ok: true as const,
        pluginId: track.pluginId,
        data: {
          url: `https://cdn-bad-1.example.com/${track.id}.mp3`,
          backupUrls: [`https://cdn-bad-2.example.com/${track.id}.mp3`],
        },
      };
    });

    await usePlayerStore.getState().playQueue([track3], 0);
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(mockLoad.mock.calls[0][0].source.url).toBe(
      'https://cdn-bad-1.example.com/song-3-fallback.mp3'
    );

    // 第 1 次 Source error：立即切备用 CDN 节点（无 3s 冷却）
    errorListeners.forEach((l) => l(new Error('Source error')));
    await flushMicrotasks();
    expect(mockLoad).toHaveBeenCalledTimes(2);
    expect(mockLoad.mock.calls[1][0].source.url).toBe(
      'https://cdn-bad-2.example.com/song-3-fallback.mp3'
    );

    // 第 2 次 Source error：备用节点耗尽后立即降级音质至 standard
    errorListeners.forEach((l) => l(new Error('Source error')));
    await flushMicrotasks();
    expect(mockLoad).toHaveBeenCalledTimes(3);
    expect(mockLoad.mock.calls[2][0].source.url).toBe(
      'https://cdn-std.example.com/song-3-fallback.m4a'
    );
    expect(usePlayerStore.getState().status).toBe('playing');
    expect(usePlayerStore.getState().errorMessage).toBeNull();
  });

  it('随机播放模式在单轮内绝不重复，跨轮首尾不连播同一首，且上一首按随机历史回退', async () => {
    const queue: MusicItem[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `shuffle-song-${idx}`,
      pluginId: 'builtin-qq-direct',
      title: `随机曲目 ${idx}`,
      artist: '测试歌手',
      duration: 200_000,
    }));

    await usePlayerStore.getState().playQueue(queue, 0);
    while (usePlayerStore.getState().playMode !== 'shuffle') {
      await usePlayerStore.getState().cyclePlayMode();
    }

    const roundOne: string[] = [usePlayerStore.getState().currentTrack!.id];
    for (let i = 1; i < queue.length; i += 1) {
      await usePlayerStore.getState().next();
      roundOne.push(usePlayerStore.getState().currentTrack!.id);
    }

    // 第一轮 8 首必须互不重复
    expect(new Set(roundOne).size).toBe(queue.length);

    // 上一首应准确回退到上一首随机播过的曲目，再点下一首恢复到队尾
    await usePlayerStore.getState().previous(true);
    expect(usePlayerStore.getState().currentTrack?.id).toBe(roundOne[queue.length - 2]);
    await usePlayerStore.getState().next();
    expect(usePlayerStore.getState().currentTrack?.id).toBe(roundOne[queue.length - 1]);

    // 跨入第二轮：首曲绝不等于第一轮最后一首，且第二轮 8 首同样互不重复
    const roundTwo: string[] = [];
    for (let i = 0; i < queue.length; i += 1) {
      await usePlayerStore.getState().next();
      roundTwo.push(usePlayerStore.getState().currentTrack!.id);
    }
    expect(roundTwo[0]).not.toBe(roundOne[roundOne.length - 1]);
    expect(new Set(roundTwo).size).toBe(queue.length);
  });
});

const memoryStorage = new Map<string, string>();
const MOCK_PREFIX = 'file:///mock-cache/';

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

jest.mock('@/core/plugin/PluginManager', () => ({
  pluginManager: {
    safeGetMediaSource: jest.fn(async (track: { id: string; pluginId: string }) => ({
      ok: true as const,
      pluginId: track.pluginId,
      data: { url: `${MOCK_PREFIX}${track.id}.flac` },
    })),
  },
}));

import {
  buildCacheTrackKey,
  useOfflineCacheStore,
} from '@/store/offlineCacheStore';
import type { MusicItem } from '@/types/plugin';

function makeTrack(id: string): MusicItem {
  return {
    id,
    pluginId: 'qq-music-direct',
    title: `Track ${id}`,
    artist: 'Artist',
  };
}

describe('offlineCacheStore', () => {
  beforeEach(async () => {
    memoryStorage.clear();
    await useOfflineCacheStore.getState().clearAllCache();
    await useOfflineCacheStore.getState().setMaxCacheMb(500);
  });

  it('边听边存写入后可命中缓存并支持清空', async () => {
    const track = makeTrack('t1');
    const sampleUri = `${MOCK_PREFIX}t1.mp3`;
    const saved = await useOfflineCacheStore
      .getState()
      .cacheTrackFromSource(track, { url: sampleUri }, 'high');

    expect(saved).toBe(true);
    const cached = useOfflineCacheStore.getState().getCachedSource(track);
    expect(cached?.url).toBe(sampleUri);

    await useOfflineCacheStore.getState().clearAllCache();
    expect(useOfflineCacheStore.getState().getCachedSource(track)).toBeNull();
  });

  it('超过 maxCacheMb 上限时按 LRU 淘汰最久未播曲目', async () => {
    // 最小上限 100MB，每首 lossless 估算 28MB，放入 4 首（112MB > 100MB）应淘汰最早的 old-1
    await useOfflineCacheStore.getState().setMaxCacheMb(100);

    const t1 = makeTrack('old-1');
    const t2 = makeTrack('mid-2');
    const t3 = makeTrack('mid-3');
    const t4 = makeTrack('new-4');

    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1000);
    await useOfflineCacheStore
      .getState()
      .cacheTrackFromSource(t1, { url: `${MOCK_PREFIX}1.flac` }, 'lossless');
    nowSpy.mockReturnValue(2000);
    await useOfflineCacheStore
      .getState()
      .cacheTrackFromSource(t2, { url: `${MOCK_PREFIX}2.flac` }, 'lossless');
    nowSpy.mockReturnValue(3000);
    await useOfflineCacheStore
      .getState()
      .cacheTrackFromSource(t3, { url: `${MOCK_PREFIX}3.flac` }, 'lossless');
    nowSpy.mockReturnValue(4000);
    await useOfflineCacheStore
      .getState()
      .cacheTrackFromSource(t4, { url: `${MOCK_PREFIX}4.flac` }, 'lossless');
    nowSpy.mockRestore();

    const entries = useOfflineCacheStore.getState().entries;
    expect(entries[buildCacheTrackKey(t1)]).toBeUndefined();
    expect(entries[buildCacheTrackKey(t4)]).toBeDefined();
  });

  it('downloadTracksBatch 返回成功缓存的曲目数量', async () => {
    const count = await useOfflineCacheStore
      .getState()
      .downloadTracksBatch([makeTrack('b1'), makeTrack('b2')], 'high');
    expect(count).toBe(2);
  });
});

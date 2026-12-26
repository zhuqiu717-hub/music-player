const memoryStorage = new Map<string, string>();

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

import {
  MAX_RECENT_PLAYED,
  useRecentPlayedStore,
} from '@/store/recentPlayedStore';
import type { MusicItem } from '@/types/plugin';

function makeTrack(idx: number): MusicItem {
  return {
    id: `song-${idx}`,
    pluginId: idx % 2 === 0 ? 'qq-music-direct' : 'netease-music-direct',
    title: `歌曲 ${idx}`,
    artist: `歌手 ${idx}`,
    album: `专辑 ${idx}`,
    duration: 200_000,
  };
}

describe('recentPlayedStore', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    memoryStorage.clear();
    useRecentPlayedStore.setState({
      hydrated: false,
      entries: [],
      tracks: [],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('应按最近播放倒序去重记录，并严格截断最多 50 首', () => {
    const store = useRecentPlayedStore.getState();

    for (let i = 1; i <= 65; i += 1) {
      store.recordTrack(makeTrack(i), 1000 + i);
    }

    const afterFill = useRecentPlayedStore.getState();
    expect(afterFill.tracks).toHaveLength(MAX_RECENT_PLAYED);
    expect(afterFill.tracks[0].id).toBe('song-65');
    expect(afterFill.tracks[49].id).toBe('song-16');

    // 重新播放已存在的曲目时应置顶且不重复
    store.recordTrack(makeTrack(20), 9999);
    const afterReplay = useRecentPlayedStore.getState();
    expect(afterReplay.tracks).toHaveLength(MAX_RECENT_PLAYED);
    expect(afterReplay.tracks[0].id).toBe('song-20');
    expect(afterReplay.tracks.filter((t) => t.id === 'song-20')).toHaveLength(1);
  });

  it('应支持单首删除、清空记录与 AsyncStorage 持久化恢复', async () => {
    const store = useRecentPlayedStore.getState();
    store.recordTrack(makeTrack(1), 100);
    store.recordTrack(makeTrack(2), 200);
    store.recordTrack(makeTrack(3), 300);

    jest.advanceTimersByTime(300);

    // 模拟冷启动重新 hydrate
    useRecentPlayedStore.setState({ hydrated: false, entries: [], tracks: [] });
    await useRecentPlayedStore.getState().hydrate();
    expect(useRecentPlayedStore.getState().tracks.map((t) => t.id)).toEqual([
      'song-3',
      'song-2',
      'song-1',
    ]);

    useRecentPlayedStore.getState().removeTrack('qq-music-direct', 'song-2');
    expect(useRecentPlayedStore.getState().tracks.map((t) => t.id)).toEqual([
      'song-3',
      'song-1',
    ]);

    useRecentPlayedStore.getState().clearAll();
    expect(useRecentPlayedStore.getState().tracks).toHaveLength(0);
  });
});

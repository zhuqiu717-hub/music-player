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
  buildCustomAlbumEntryId,
  buildCustomTrackEntryId,
  createDefaultShelves,
  FAVORITE_HERO_SELECTION,
  flattenCustomHeroTracks,
  groupTracksIntoAlbums,
  useCustomHeroStore,
} from '@/store/customHeroStore';
import type { MusicItem } from '@/types/plugin';

const SAMPLE_TRACK_1: MusicItem = {
  id: 'qq-1',
  pluginId: 'builtin-qq-direct',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  coverUrl: 'https://example.com/yehuimei.jpg',
};

const SAMPLE_TRACK_2: MusicItem = {
  id: 'qq-2',
  pluginId: 'builtin-qq-direct',
  title: '东风破',
  artist: '周杰伦',
  album: '叶惠美',
  coverUrl: 'https://example.com/yehuimei.jpg',
};

const SAMPLE_TRACK_3: MusicItem = {
  id: 'ne-1',
  pluginId: 'builtin-netease-direct',
  title: 'Yellow',
  artist: 'Coldplay',
  album: 'Parachutes',
  coverUrl: 'https://example.com/parachutes.jpg',
};

const MOCK_RESIDUAL_TRACK: MusicItem = {
  id: 'mock-track-jj-01',
  pluginId: 'builtin-mock',
  title: '不为谁而作的歌',
  artist: '林俊杰',
};

describe('customHeroStore (multi-shelf)', () => {
  beforeEach(() => {
    memoryStorage.clear();
    useCustomHeroStore.setState({
      activeSelection: FAVORITE_HERO_SELECTION,
      shelves: createDefaultShelves(),
      hydrated: false,
    });
  });

  it('默认提供 3 个自定义分组，各分组数据独立并支持单曲/专辑去重合并', async () => {
    const store = useCustomHeroStore.getState();
    expect(store.shelves.map((s) => s.name)).toEqual([
      '自定义 1',
      '自定义 2',
      '自定义 3',
    ]);

    expect(await store.addTrack('custom-1', SAMPLE_TRACK_3)).toBe(true);
    expect(await store.addTrack('custom-1', SAMPLE_TRACK_3)).toBe(false);

    expect(
      await store.addAlbum('custom-1', {
        pluginId: SAMPLE_TRACK_1.pluginId,
        albumName: '叶惠美',
        artist: '周杰伦',
        coverUrl: SAMPLE_TRACK_1.coverUrl,
        tracks: [SAMPLE_TRACK_1],
      })
    ).toBe(true);

    expect(
      await store.addAlbum('custom-1', {
        pluginId: SAMPLE_TRACK_2.pluginId,
        albumName: '叶惠美',
        artist: '周杰伦',
        coverUrl: SAMPLE_TRACK_2.coverUrl,
        tracks: [SAMPLE_TRACK_2],
      })
    ).toBe(true);

    // custom-2 独立添加，不影响 custom-1
    expect(await store.addTrack('custom-2', SAMPLE_TRACK_1)).toBe(true);

    const { shelves } = useCustomHeroStore.getState();
    const shelf1 = shelves.find((s) => s.id === 'custom-1')!;
    const shelf2 = shelves.find((s) => s.id === 'custom-2')!;
    expect(shelf1.entries).toHaveLength(2);
    expect(shelf1.entries[0].kind).toBe('album');
    expect(shelf1.entries[0].entryId).toBe(
      buildCustomAlbumEntryId('builtin-qq-direct', '叶惠美', '周杰伦')
    );
    expect(shelf1.entries[0].tracks).toHaveLength(2);
    expect(shelf1.entries[1].entryId).toBe(buildCustomTrackEntryId(SAMPLE_TRACK_3));
    expect(shelf2.entries).toHaveLength(1);

    expect(flattenCustomHeroTracks(shelf1.entries).map((t) => t.id)).toEqual([
      'qq-1',
      'qq-2',
      'ne-1',
    ]);
  });

  it('支持新建、重命名、删除自定义分组，并至少保留 1 个自定义分组', async () => {
    const store = useCustomHeroStore.getState();
    const created = await store.createShelf('深夜循环');
    expect(created).not.toBeNull();
    expect(useCustomHeroStore.getState().shelves).toHaveLength(4);
    expect(useCustomHeroStore.getState().activeSelection).toBe(created!.id);

    await store.renameShelf(created!.id, '车载华语');
    expect(
      useCustomHeroStore.getState().shelves.find((s) => s.id === created!.id)?.name
    ).toBe('车载华语');

    await store.deleteShelf(created!.id);
    expect(useCustomHeroStore.getState().shelves).toHaveLength(3);
    expect(useCustomHeroStore.getState().activeSelection).not.toBe(created!.id);

    await store.deleteShelf('custom-3');
    await store.deleteShelf('custom-2');
    // 仅剩 1 个时不可再删
    await store.deleteShelf('custom-1');
    expect(useCustomHeroStore.getState().shelves).toHaveLength(1);
  });

  it('按专辑分组并拒绝添加历史 builtin-mock 曲目', async () => {
    const grouped = groupTracksIntoAlbums([
      SAMPLE_TRACK_1,
      SAMPLE_TRACK_2,
      SAMPLE_TRACK_3,
      MOCK_RESIDUAL_TRACK,
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].albumName).toBe('叶惠美');
    expect(grouped[0].tracks).toHaveLength(2);

    expect(
      await useCustomHeroStore.getState().addTrack('custom-1', MOCK_RESIDUAL_TRACK)
    ).toBe(false);
    expect(useCustomHeroStore.getState().shelves[0].entries).toHaveLength(0);
  });

  it('兼容迁移旧版 v1 持久化数据到自定义 1 并过滤 builtin-mock 残留', async () => {
    memoryStorage.set(
      '@tablet_music/custom_hero_v1',
      JSON.stringify({
        mode: 'custom',
        entries: [
          {
            entryId: 'track::builtin-mock::mock-track-jj-01',
            kind: 'track',
            title: '残留测试歌',
            subtitle: '林俊杰',
            primaryTrack: MOCK_RESIDUAL_TRACK,
            tracks: [MOCK_RESIDUAL_TRACK],
            addedAt: 1,
          },
          {
            entryId: buildCustomTrackEntryId(SAMPLE_TRACK_1),
            kind: 'track',
            title: SAMPLE_TRACK_1.title,
            subtitle: SAMPLE_TRACK_1.artist,
            primaryTrack: SAMPLE_TRACK_1,
            tracks: [SAMPLE_TRACK_1],
            addedAt: 2,
          },
        ],
      })
    );

    await useCustomHeroStore.getState().hydrate();
    const state = useCustomHeroStore.getState();
    expect(state.activeSelection).toBe('custom-1');
    expect(state.shelves).toHaveLength(3);
    expect(state.shelves[0].entries).toHaveLength(1);
    expect(state.shelves[0].entries[0].primaryTrack.id).toBe('qq-1');

    await state.addTrack('custom-1', SAMPLE_TRACK_3);
    await state.moveEntry('custom-1', buildCustomTrackEntryId(SAMPLE_TRACK_1), 'top');
    expect(useCustomHeroStore.getState().shelves[0].entries[0].primaryTrack.id).toBe(
      'qq-1'
    );

    await state.removeEntry('custom-1', buildCustomTrackEntryId(SAMPLE_TRACK_1));
    expect(useCustomHeroStore.getState().shelves[0].entries).toHaveLength(1);
  });

  it('整单按专辑/按单曲批量加入时保留各自独立专辑封面，不合并成单封面', async () => {
    const store = useCustomHeroStore.getState();
    const albums = groupTracksIntoAlbums([SAMPLE_TRACK_1, SAMPLE_TRACK_2, SAMPLE_TRACK_3]);
    const addedAlbums = await store.addAlbumsBatch('custom-1', albums);
    expect(addedAlbums).toBe(2);

    const shelf1 = useCustomHeroStore.getState().shelves.find((s) => s.id === 'custom-1')!;
    expect(shelf1.entries).toHaveLength(2);
    expect(shelf1.entries.map((e) => e.coverUrl)).toEqual([
      'https://example.com/yehuimei.jpg',
      'https://example.com/parachutes.jpg',
    ]);

    const addedTracks = await store.addTracksBatch('custom-2', [
      SAMPLE_TRACK_1,
      SAMPLE_TRACK_2,
      SAMPLE_TRACK_3,
    ]);
    expect(addedTracks).toBe(3);
    const shelf2 = useCustomHeroStore.getState().shelves.find((s) => s.id === 'custom-2')!;
    expect(shelf2.entries).toHaveLength(3);

    await store.removeEntriesBatch(
      'custom-2',
      shelf2.entries.map((e) => e.entryId)
    );
    expect(
      useCustomHeroStore.getState().shelves.find((s) => s.id === 'custom-2')!.entries
    ).toHaveLength(0);
  });
});

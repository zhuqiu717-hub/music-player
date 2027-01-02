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

jest.mock('@/data/albumWallCovers', () => ({
  ALBUM_WALL_COVERS: [
    {
      id: 'wall-01',
      title: 'Mercury - Act 1',
      artist: 'Imagine Dragons',
      searchQuery: 'Imagine Dragons',
      accentColor: '#C9A463',
      source: 1,
    },
    {
      id: 'wall-02',
      title: 'Yellow',
      artist: 'Coldplay',
      searchQuery: 'Yellow',
      accentColor: '#E59A3C',
      source: 2,
    },
  ],
}));

import {
  buildAlbumWallItems,
  extractUniqueWallCovers,
  useAlbumWallStore,
} from '@/store/albumWallStore';
import type { MusicItem } from '@/types/plugin';

const TRACK_A: MusicItem = {
  id: 'qq-1',
  pluginId: 'builtin-qq-direct',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  coverUrl: 'https://example.com/yehuimei.jpg',
};

const TRACK_A_DUP_ALBUM: MusicItem = {
  id: 'qq-2',
  pluginId: 'builtin-qq-direct',
  title: '东风破',
  artist: '周杰伦',
  album: '叶惠美',
  coverUrl: 'https://example.com/yehuimei.jpg',
};

const TRACK_B: MusicItem = {
  id: 'ne-1',
  pluginId: 'builtin-netease-direct',
  title: '慢灵魂',
  artist: '卢广仲',
  album: '慢灵魂',
  coverUrl: 'https://example.com/slowsoul.jpg',
};

const MOCK_TRACK: MusicItem = {
  id: 'mock-1',
  pluginId: 'builtin-mock',
  title: '测试歌',
  artist: 'Mock',
  coverUrl: 'https://example.com/mock.jpg',
};

describe('albumWallStore', () => {
  beforeEach(() => {
    memoryStorage.clear();
    useAlbumWallStore.setState({
      includeBuiltin: true,
      importedPlaylists: [],
      hydrated: false,
    });
  });

  it('从歌单曲目中按专辑与封面 URL 去重，并忽略 builtin-mock 曲目', () => {
    const covers = extractUniqueWallCovers('pl-key', [
      TRACK_A,
      TRACK_A_DUP_ALBUM,
      TRACK_B,
      MOCK_TRACK,
    ]);
    expect(covers).toHaveLength(2);
    expect(covers.map((c) => c.title)).toEqual(['叶惠美', '慢灵魂']);
  });

  it('导入歌单默认切为仅展示导入封面，并支持与内置混排、移除及恢复默认', async () => {
    const store = useAlbumWallStore.getState();

    const importedCount = await store.importPlaylistTracks({
      key: 'builtin-qq-direct::fav',
      name: '我喜欢',
      pluginId: 'builtin-qq-direct',
      playlistId: 'fav',
      tracks: [TRACK_A, TRACK_A_DUP_ALBUM, TRACK_B],
    });
    expect(importedCount).toBe(2);

    let state = useAlbumWallStore.getState();
    expect(state.includeBuiltin).toBe(false);
    expect(
      buildAlbumWallItems(state.importedPlaylists, state.includeBuiltin)
    ).toHaveLength(2);

    // 开启混排后交错合并内置封面
    await store.setIncludeBuiltin(true);
    state = useAlbumWallStore.getState();
    expect(
      buildAlbumWallItems(state.importedPlaylists, state.includeBuiltin)
    ).toHaveLength(4);

    // 移除全部导入歌单后自动恢复内置精选
    await store.removeImportedPlaylist('builtin-qq-direct::fav');
    state = useAlbumWallStore.getState();
    expect(state.importedPlaylists).toHaveLength(0);
    expect(state.includeBuiltin).toBe(true);
    expect(
      buildAlbumWallItems(state.importedPlaylists, state.includeBuiltin)
    ).toHaveLength(2);
  });

  it('重启后可从持久化存储恢复已导入歌单并过滤残留 mock 项', async () => {
    await useAlbumWallStore.getState().importPlaylistTracks({
      key: 'builtin-qq-direct::p1',
      name: '自建歌单',
      pluginId: 'builtin-qq-direct',
      playlistId: 'p1',
      tracks: [TRACK_A],
    });

    useAlbumWallStore.setState({
      includeBuiltin: true,
      importedPlaylists: [],
      hydrated: false,
    });

    await useAlbumWallStore.getState().hydrate();
    const restored = useAlbumWallStore.getState();
    expect(restored.hydrated).toBe(true);
    expect(restored.includeBuiltin).toBe(false);
    expect(restored.importedPlaylists).toHaveLength(1);
    expect(restored.importedPlaylists[0].covers[0].track.id).toBe('qq-1');

    await restored.resetToBuiltin();
    expect(useAlbumWallStore.getState().importedPlaylists).toHaveLength(0);
    expect(useAlbumWallStore.getState().includeBuiltin).toBe(true);
  });

  it('应持久化保存并恢复用户选择的专辑封面大小', async () => {
    await useAlbumWallStore.getState().setCoverSize('xs');
    expect(useAlbumWallStore.getState().coverSize).toBe('xs');

    useAlbumWallStore.setState({ coverSize: 'md', hydrated: false });
    await useAlbumWallStore.getState().hydrate();
    expect(useAlbumWallStore.getState().coverSize).toBe('xs');
  });
});

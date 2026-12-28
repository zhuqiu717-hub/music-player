jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

jest.mock('@/data/albumWallCovers', () => ({
  ALBUM_WALL_COVERS: [],
}));

import type { AlbumWallItem } from '@/data/albumWallCovers';
import { arrangeAlbumWallItems } from '@/store/albumWallStore';
import type { MusicItem } from '@/types/plugin';

const COVER_BLUE = 'file:///mock-covers/blue.jpg';
const COVER_RED = 'file:///mock-covers/red.jpg';
const COVER_GREEN = 'file:///mock-covers/green.jpg';
const COVER_FRESH = 'file:///mock-covers/fresh.jpg';

const ITEMS: AlbumWallItem[] = [
  {
    id: 'blue',
    title: 'Blue Album',
    artist: 'A',
    searchQuery: 'Blue Album A',
    source: { uri: COVER_BLUE },
    accentColor: '#0000FF',
  },
  {
    id: 'red',
    title: 'Red Album',
    artist: 'B',
    searchQuery: 'Red Album B',
    source: { uri: COVER_RED },
    accentColor: '#FF0000',
  },
  {
    id: 'green',
    title: 'Green Album',
    artist: 'C',
    searchQuery: 'Green Album C',
    source: { uri: COVER_GREEN },
    accentColor: '#00FF00',
  },
];

describe('arrangeAlbumWallItems', () => {
  it('色相排布按 HSL 色相从红到绿到蓝排序', () => {
    const arranged = arrangeAlbumWallItems(ITEMS, {
      sortMode: 'color',
      pinnedIds: [],
    });
    expect(arranged.map((i) => i.id)).toEqual(['red', 'green', 'blue']);
  });

  it('置顶封面始终按置顶顺序排在最前，覆盖其他排序模式', () => {
    const arranged = arrangeAlbumWallItems(ITEMS, {
      sortMode: 'color',
      pinnedIds: ['blue', 'green'],
    });
    expect(arranged.map((i) => i.id)).toEqual(['blue', 'green', 'red']);
  });

  it('最近常听模式将最近播放曲目封面前置并自动去重', () => {
    const recent: MusicItem[] = [
      {
        id: 'r1',
        pluginId: 'qq-music-direct',
        title: 'Fresh Track',
        artist: 'New Artist',
        album: 'Fresh Album',
        coverUrl: COVER_FRESH,
      },
      {
        id: 'r2',
        pluginId: 'qq-music-direct',
        title: 'Dup Blue',
        artist: 'A',
        coverUrl: COVER_BLUE,
      },
    ];

    const arranged = arrangeAlbumWallItems(ITEMS, {
      sortMode: 'recent',
      pinnedIds: [],
      recentTracks: recent,
    });
    expect(arranged[0].id).toBe('recent::qq-music-direct::r1');
    expect(arranged).toHaveLength(4);
  });
});

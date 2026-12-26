jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

import { buildPersistedQueueWindow } from '@/services/storage/storage';
import type { MusicItem } from '@/types/plugin';

function makeTrack(i: number, overrides?: Partial<MusicItem>): MusicItem {
  return {
    id: `t-${i}`,
    pluginId: 'qq-music-direct',
    title: `歌曲 ${i}`,
    artist: `歌手 ${i}`,
    ...overrides,
  };
}

describe('storage buildPersistedQueueWindow', () => {
  it('空队列应返回空数组与 -1 索引', () => {
    expect(buildPersistedQueueWindow([], 5)).toEqual({ queue: [], currentIndex: -1 });
  });

  it('超大歌单应围绕当前播放索引截断最多 200 首并精准重映射索引', () => {
    const bigQueue = Array.from({ length: 1200 }, (_, i) => makeTrack(i));
    const winMid = buildPersistedQueueWindow(bigQueue, 500, 200);
    expect(winMid.queue).toHaveLength(200);
    expect(winMid.queue[winMid.currentIndex].id).toBe('t-500');
    expect(winMid.currentIndex).toBe(100);

    const winStart = buildPersistedQueueWindow(bigQueue, 3, 200);
    expect(winStart.queue).toHaveLength(200);
    expect(winStart.queue[0].id).toBe('t-0');
    expect(winStart.queue[winStart.currentIndex].id).toBe('t-3');

    const winEnd = buildPersistedQueueWindow(bigQueue, 1198, 200);
    expect(winEnd.queue).toHaveLength(200);
    expect(winEnd.queue[199].id).toBe('t-1199');
    expect(winEnd.queue[winEnd.currentIndex].id).toBe('t-1198');
  });

  it('应清理超大 Base64 封面与冗余 extra 字段以防撑爆 CursorWindow', () => {
    const hugeDataUri = `data:image/jpeg;base64,${'A'.repeat(70 * 1024)}`;
    const hugeExtra = { songId: '123', songmid: 'mid001', junk: 'X'.repeat(2048) };
    const res = buildPersistedQueueWindow(
      [makeTrack(1, { coverUrl: hugeDataUri, extra: hugeExtra })],
      0
    );
    expect(res.queue[0].coverUrl).toBeUndefined();
    expect(res.queue[0].extra).toEqual({ songId: '123', songmid: 'mid001' });
  });
});

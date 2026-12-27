import { sortComments } from '../commentSort';
import type { TrackComment } from '@/types/plugin';

const SAMPLE_COMMENTS: TrackComment[] = [
  {
    id: 'c1',
    author: '老听众',
    content: '五年前听的第一首歌',
    likedCount: 520,
    timeText: '2021-06-01',
    timestampMs: Date.parse('2021-06-01T10:00:00Z'),
    isHot: true,
  },
  {
    id: 'c2',
    author: '新乐迷',
    content: '刚刚刷到太好听了',
    likedCount: 12,
    timeText: '2026-12-27',
    timestampMs: Date.parse('2026-12-27T12:00:00Z'),
    isHot: false,
  },
  {
    id: 'c3',
    author: '热评王',
    content: '前奏一响DNA动了',
    likedCount: 9999,
    timeText: '2023-08-15',
    timestampMs: Date.parse('2023-08-15T08:00:00Z'),
    isHot: true,
  },
  {
    id: 'c4',
    author: '纯文本日期',
    content: '只带日期字符串也能排',
    likedCount: 40,
    timeText: '2025-11-20',
    isHot: false,
  },
];

describe('sortComments', () => {
  it('按热度排序时应按点赞数从高到低排列', () => {
    const sorted = sortComments(SAMPLE_COMMENTS, 'hot');
    expect(sorted.map((c) => c.id)).toEqual(['c3', 'c1', 'c4', 'c2']);
  });

  it('按时间排序时应按最新时间倒序排列并兼容纯 timeText 解析', () => {
    const sorted = sortComments(SAMPLE_COMMENTS, 'time');
    expect(sorted.map((c) => c.id)).toEqual(['c2', 'c4', 'c3', 'c1']);
  });
});

import type { MusicItem } from '@/types/plugin';
import { sortIndexedTracks, sortTracks } from '@/utils/trackSort';

const SAMPLE_TRACKS: MusicItem[] = [
  { id: '1', pluginId: 'p', title: '晴天', artist: '周杰伦', album: '叶惠美' },
  { id: '2', pluginId: 'p', title: 'Yellow', artist: 'Coldplay', album: 'Parachutes' },
  { id: '3', pluginId: 'p', title: '爱在西元前', artist: '周杰伦', album: '范特西' },
  { id: '4', pluginId: 'p', title: '100种生活', artist: '卢广仲', album: '100种生活' },
  { id: '5', pluginId: 'p', title: 'Bright Lights', artist: 'Adam', album: '' },
];

describe('trackSort', () => {
  it('默认排列应保持原始顺序', () => {
    const result = sortTracks(SAMPLE_TRACKS, 'default');
    expect(result.map((t) => t.id)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('按歌曲名字排列应支持正序与倒序且稳定排序', () => {
    const asc = sortTracks(SAMPLE_TRACKS, 'title', 'asc');
    const desc = sortTracks(SAMPLE_TRACKS, 'title', 'desc');
    expect(asc.map((t) => t.id)).not.toEqual(['1', '2', '3', '4', '5']);
    expect(desc.map((t) => t.id)).toEqual([...asc].reverse().map((t) => t.id));
    // 数字开头应排在字母前
    expect(asc[0].id).toBe('4');
  });

  it('按歌手姓名排列应将同歌手聚在一起并按中文拼音与英文顺序稳定排列', () => {
    const asc = sortTracks(SAMPLE_TRACKS, 'artist', 'asc');
    const jayIndices = asc
      .map((t, idx) => (t.artist === '周杰伦' ? idx : -1))
      .filter((i) => i >= 0);
    expect(jayIndices).toHaveLength(2);
    expect(jayIndices[1] - jayIndices[0]).toBe(1);

    // 同歌手按歌名拼音次级排序（爱在西元前 A < 晴天 Q）
    expect(asc[jayIndices[0]].title).toBe('爱在西元前');
    expect(asc[jayIndices[1]].title).toBe('晴天');

    // 中文按拼音（卢 L < 周 Z），英文按字母（Adam < Coldplay）
    const luIdx = asc.findIndex((t) => t.artist === '卢广仲');
    const adamIdx = asc.findIndex((t) => t.artist === 'Adam');
    const coldplayIdx = asc.findIndex((t) => t.artist === 'Coldplay');
    expect(luIdx).toBeLessThan(jayIndices[0]);
    expect(adamIdx).toBeLessThan(coldplayIdx);
  });

  it('sortIndexedTracks 应精确保留每一首曲目的原始队列索引', () => {
    const indexed = sortIndexedTracks(SAMPLE_TRACKS, 'artist', 'asc');
    expect(indexed).toHaveLength(SAMPLE_TRACKS.length);
    for (const entry of indexed) {
      expect(SAMPLE_TRACKS[entry.originalIndex]).toEqual(entry.item);
    }
    const adamEntry = indexed.find((e) => e.item.artist === 'Adam');
    const coldplayEntry = indexed.find((e) => e.item.artist === 'Coldplay');
    expect(adamEntry?.originalIndex).toBe(4);
    expect(coldplayEntry?.originalIndex).toBe(1);
  });

  it('按专辑名称排列应支持正序与倒序，并将空专辑名排在最后', () => {
    const asc = sortTracks(SAMPLE_TRACKS, 'album', 'asc');
    const desc = sortTracks(SAMPLE_TRACKS, 'album', 'desc');
    expect(asc[asc.length - 1].id).toBe('5');
    expect(desc[0].id).toBe('5');
    expect(asc[0].id).toBe('4');
  });
});

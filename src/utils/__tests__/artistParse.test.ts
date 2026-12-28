import { splitArtists } from '@/utils/artistParse';

describe('splitArtists', () => {
  it('按常见分隔符拆分多歌手并去重', () => {
    expect(splitArtists('周杰伦 / 费玉清')).toEqual(['周杰伦', '费玉清']);
    expect(splitArtists('林俊杰、蔡卓妍')).toEqual(['林俊杰', '蔡卓妍']);
    expect(splitArtists('The Weeknd, Daft Punk')).toEqual(['The Weeknd', 'Daft Punk']);
    expect(splitArtists('Jay Chou feat. A-Mei')).toEqual(['Jay Chou', 'A-Mei']);
    expect(splitArtists('A & B / A')).toEqual(['A', 'B']);
  });

  it('单歌手或空字符串正常返回', () => {
    expect(splitArtists('陈奕迅')).toEqual(['陈奕迅']);
    expect(splitArtists('')).toEqual([]);
  });
});

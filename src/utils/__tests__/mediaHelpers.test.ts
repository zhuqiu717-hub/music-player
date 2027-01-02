import {
  extractCookieValue,
  formatDateYmd,
  getOptimizedCoverUrl,
  isCdnResizedCoverUrl,
  toHttpsUrl,
} from '@/utils/mediaHelpers';

describe('mediaHelpers', () => {
  it('toHttpsUrl 应安全归一化协议相对地址与 http 地址并过滤非法值', () => {
    expect(toHttpsUrl('//p1.music.126.net/a.jpg')).toBe('https://p1.music.126.net/a.jpg');
    expect(toHttpsUrl('http://y.gtimg.cn/a.jpg')).toBe('https://y.gtimg.cn/a.jpg');
    expect(toHttpsUrl('https://y.gtimg.cn/a.jpg')).toBe('https://y.gtimg.cn/a.jpg');
    expect(toHttpsUrl('0')).toBeUndefined();
    expect(toHttpsUrl('')).toBeUndefined();
    expect(toHttpsUrl('javascript:alert(1)')).toBeUndefined();
  });

  it('extractCookieValue 应准确提取包含等号的 Cookie 值', () => {
    const cookie = 'os=pc; MUSIC_U=abc==; __csrf=xyz123';
    expect(extractCookieValue(cookie, 'MUSIC_U')).toBe('abc==');
    expect(extractCookieValue(cookie, '__csrf')).toBe('xyz123');
    expect(extractCookieValue(cookie, 'MISSING')).toBe('');
  });

  it('formatDateYmd 应格式化有效时间戳并安全忽略 NaN', () => {
    const ms = new Date(2026, 11, 5).getTime();
    expect(formatDateYmd(ms)).toBe('2026-12-05');
    expect(formatDateYmd(Number.NaN)).toBe('');
  });

  it('getOptimizedCoverUrl 应按渲染尺寸降采样网易云与 QQ 音乐封面', () => {
    expect(
      getOptimizedCoverUrl('https://p1.music.126.net/abc/123.jpg', 46)
    ).toBe('https://p1.music.126.net/abc/123.jpg?param=180y180');

    expect(
      getOptimizedCoverUrl('https://p1.music.126.net/abc/123.jpg?param=900y900', 120)
    ).toBe('https://p1.music.126.net/abc/123.jpg?param=320y320');

    expect(
      getOptimizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R500x500M000001abc.jpg',
        46
      )
    ).toBe('https://y.gtimg.cn/music/photo_new/T002R150x150M000001abc.jpg');

    expect(
      getOptimizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R500x500M000001abc.jpg',
        120
      )
    ).toBe('https://y.gtimg.cn/music/photo_new/T002R300x300M000001abc.jpg');

    expect(
      getOptimizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R500x500M000001abc.jpg',
        360
      )
    ).toBe('https://y.gtimg.cn/music/photo_new/T002R800x800M000001abc.jpg');

    expect(getOptimizedCoverUrl('file:///data/local.jpg', 46)).toBe('file:///data/local.jpg');
  });

  it('getOptimizedCoverUrl 应支持 maxPixelSize 收敛斜插卡片与缩略图显存上限', () => {
    expect(
      getOptimizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R800x800M000001abc.jpg',
        180,
        300
      )
    ).toBe('https://y.gtimg.cn/music/photo_new/T002R300x300M000001abc.jpg');

    expect(
      getOptimizedCoverUrl('https://p1.music.126.net/abc/123.jpg', 180, 320)
    ).toBe('https://p1.music.126.net/abc/123.jpg?param=320y320');

    expect(
      getOptimizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R800x800M000001abc.jpg',
        46,
        160
      )
    ).toBe('https://y.gtimg.cn/music/photo_new/T002R150x150M000001abc.jpg');

    expect(
      isCdnResizedCoverUrl('https://p1.music.126.net/abc/123.jpg?param=320y320')
    ).toBe(true);
    expect(
      isCdnResizedCoverUrl(
        'https://y.gtimg.cn/music/photo_new/T002R300x300M000001abc.jpg'
      )
    ).toBe(true);
    expect(isCdnResizedCoverUrl('file:///data/local.jpg')).toBe(false);
  });
});

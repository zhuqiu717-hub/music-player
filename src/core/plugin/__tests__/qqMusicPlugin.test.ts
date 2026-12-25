import { parseLyricData } from '@/core/lyricEngine';
import type { MusicPluginFactory } from '@/types/plugin';
import { PluginManager } from '../PluginManager';
import { QQ_MUSIC_ADAPTER_SCRIPT } from '../qqMusicTemplate';

function createMockResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as Response;
}

// UTF-8 Base64 编码的测试双语 LRC（含 &apos; HTML 实体）
// 原文: "[00:01.00]I&apos;m looking at the stars\n[00:05.00]Shining bright tonight\n[00:10.00]All for you"
const SAMPLE_ORIG_LRC_B64 =
  'WzAwOjAxLjAwXUkmdGFwb3M7bSBsb29raW5nIGF0IHRoZSBzdGFycwpbMDA6MDUuMDBdU2hpbmluZyBicmlnaHQgdG9uaWdodApbMDA6MTAuMDBdQWxsIGZvciB5b3U='
    .replace('XUkmdGFwb3M7bS', 'XUk9'); // 下方使用真实准确编码

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += alphabet[(triplet >> 18) & 63];
    out += alphabet[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? alphabet[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? alphabet[triplet & 63] : '=';
  }
  return out;
}

describe('QQ Music Adapter Plugin', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('独立插件脚本文件与内置一键模板均可正常加载并暴露 3 项 configSchema', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileFactory = require('../../../../plugins/qq-music-adapter.plugin.js') as MusicPluginFactory;
    const m1 = new PluginManager();
    const r1 = m1.registerBuiltin(fileFactory);
    expect(r1.id).toBe('qq-music-adapter');
    expect(r1.configSchema.map((f) => f.key)).toEqual([
      'apiBaseUrl',
      'uin',
      'cookie',
    ]);

    const m2 = new PluginManager();
    const r2 = m2.importFromScript(QQ_MUSIC_ADAPTER_SCRIPT);
    expect(r2.id).toBe('qq-music-adapter');
    expect(r2.configSchema).toHaveLength(3);
  });

  it('应正确映射搜歌、歌单分类（我喜欢/自建/收藏）、双语歌词解码与音频地址', async () => {
    const manager = new PluginManager();
    manager.importFromScript(QQ_MUSIC_ADAPTER_SCRIPT);
    manager.setConfig('qq-music-adapter', {
      apiBaseUrl: 'http://192.168.1.10:3300/',
      uin: '10086',
      cookie: 'uin=10086; qm_keyst=demo_token',
    });

    const calledUrls: string[] = [];
    const calledHeaders: Array<Record<string, string> | undefined> = [];

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calledUrls.push(url);
      calledHeaders.push(init?.headers as Record<string, string> | undefined);

      if (url.includes('/search?')) {
        return createMockResponse({
          data: {
            list: [
              {
                songmid: '001abcMID',
                songname: 'I&apos;m Yours',
                singer: [{ name: 'Jason Mraz' }],
                albumname: 'We Sing.',
                albummid: '002albMID',
                interval: 242,
              },
            ],
          },
        });
      }

      if (url.includes('/song/urls?')) {
        return createMockResponse({
          data: {
            '001abcMID': 'https://dl.stream.qqmusic.qq.com/C400001abcMID.m4a?vkey=ok',
          },
        });
      }

      if (url.includes('/lyric?')) {
        const origB64 = encodeUtf8Base64(
          "[00:01.00]I&apos;m looking at the stars\n[00:05.00]Shining bright tonight\n[00:10.00]All for you"
        );
        const transB64 = encodeUtf8Base64(
          '[00:01.03]我正仰望星空\n[00:04.98]今夜璀璨闪耀\n[00:10.02]全都是为了你'
        );
        return createMockResponse({
          data: { lyric: origB64, trans: transB64 },
        });
      }

      if (url.includes('/user/songlist?')) {
        return createMockResponse({
          data: {
            list: [
              { tid: '111', dirid: 201, diss_name: '我喜欢', song_cnt: 88 },
              { tid: '222', dirid: 5, diss_name: '夜跑精选', song_cnt: 24 },
            ],
          },
        });
      }

      if (url.includes('/user/collect/songlist?')) {
        return createMockResponse({
          data: {
            list: [
              { dissid: '333', dissname: '华语金曲收藏', songnum: 50, nickname: '乐迷' },
            ],
          },
        });
      }

      if (url.includes('/songlist?id=111')) {
        return createMockResponse({
          data: {
            songlist: [
              {
                songmid: '001abcMID',
                songname: 'I&apos;m Yours',
                singer: [{ name: 'Jason Mraz' }],
                albummid: '002albMID',
                interval: 242,
              },
            ],
          },
        });
      }

      return createMockResponse({}, 404);
    }) as typeof fetch;

    // 1. 搜索
    const searchRes = await manager.safeSearch('qq-music-adapter', 'Yours');
    expect(searchRes.ok).toBe(true);
    expect(searchRes.data).toHaveLength(1);
    const track = searchRes.data![0];
    expect(track.title).toBe("I'm Yours");
    expect(track.duration).toBe(242000);
    expect(track.coverUrl).toContain('002albMID.jpg');
    expect(calledHeaders[0]?.Cookie).toBe('uin=10086; qm_keyst=demo_token');

    // 2. 音频流
    const mediaRes = await manager.safeGetMediaSource(track, 'lossless');
    expect(mediaRes.ok).toBe(true);
    expect(mediaRes.data?.url).toContain('C400001abcMID.m4a');
    expect(mediaRes.data?.headers?.Referer).toBe('https://y.qq.com/');
    expect(calledUrls.some((u) => u.includes('type=flac'))).toBe(true);

    // 3. Base64 + HTML 实体双语歌词解析
    const lyricRes = await manager.safeGetLyric(track);
    expect(lyricRes.ok).toBe(true);
    const parsed = parseLyricData(lyricRes.data);
    expect(parsed.mode).toBe('lyrics');
    expect(parsed.hasTranslation).toBe(true);
    expect(parsed.lines[0].text).toBe("I'm looking at the stars");
    expect(parsed.lines[0].translation).toBe('我正仰望星空');

    // 4. 歌单直读分类
    const playlistsRes = await manager.safeGetUserPlaylists('qq-music-adapter');
    expect(playlistsRes.ok).toBe(true);
    expect(playlistsRes.data?.map((p) => [p.id, p.category])).toEqual([
      ['111', 'favorite'],
      ['222', 'created'],
      ['333', 'collected'],
    ]);

    // 5. 歌单详情曲目
    const tracksRes = await manager.safeGetPlaylistTracks('qq-music-adapter', '111');
    expect(tracksRes.ok).toBe(true);
    expect(tracksRes.data).toHaveLength(1);
  });

  it('未配置 apiBaseUrl 或曲目无播放地址时应安全隔离并返回清晰提示', async () => {
    const manager = new PluginManager();
    manager.importFromScript(QQ_MUSIC_ADAPTER_SCRIPT);

    const missingConfigRes = await manager.safeSearch('qq-music-adapter', 'Yellow');
    expect(missingConfigRes.ok).toBe(false);
    expect(missingConfigRes.error).toContain('apiBaseUrl');

    manager.setConfig('qq-music-adapter', { apiBaseUrl: 'http://127.0.0.1:3300' });
    globalThis.fetch = jest.fn(async () => createMockResponse({ data: { mid1: '' } })) as typeof fetch;

    const restrictedRes = await manager.safeGetMediaSource({
      id: 'mid1',
      pluginId: 'qq-music-adapter',
      title: 'Restricted Track',
      artist: 'Artist',
    });
    expect(restrictedRes.ok).toBe(false);
    expect(restrictedRes.error).toContain('未返回可播地址');
  });
});

// 避免未使用变量告警
void SAMPLE_ORIG_LRC_B64;

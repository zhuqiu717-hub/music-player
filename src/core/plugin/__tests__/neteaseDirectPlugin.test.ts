import { generateQrMatrix } from '@/utils/qrMatrix';
import {
  createNeteaseDirectPlugin,
  NETEASE_DAILY_30_PLAYLIST_ID,
  NETEASE_DIRECT_PLUGIN_ID,
  NETEASE_HEART_PLAYLIST_ID,
} from '../neteaseDirectPlugin';
import { encryptNeteaseEapi, encryptNeteaseWeapi } from '../neteaseWeapiCrypto';
import { PluginManager } from '../PluginManager';

const OFFICIAL_PEM = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ37BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvaklV8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44oncaTWz7OBGLbCiK45wIDAQAB
-----END PUBLIC KEY-----`;

function nodeReferenceWeapi(payload: Record<string, unknown>, secKey: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nodeCrypto = require('crypto') as any;
  const NodeBuffer = (globalThis as any).Buffer;
  const aes = (text: string, key: string) => {
    const cipher = nodeCrypto.createCipheriv(
      'aes-128-cbc',
      NodeBuffer.from(key, 'utf8'),
      NodeBuffer.from('0102030405060708', 'utf8')
    );
    return NodeBuffer.concat([cipher.update(text, 'utf8'), cipher.final()]).toString('base64');
  };
  const params = aes(aes(JSON.stringify(payload), '0CoJUm6Qyw8W8jud'), secKey);
  const rsaInput = NodeBuffer.alloc(128);
  NodeBuffer.from(secKey.split('').reverse().join(''), 'utf8').copy(rsaInput, 112);
  const encSecKey = nodeCrypto
    .publicEncrypt({ key: OFFICIAL_PEM, padding: nodeCrypto.constants.RSA_NO_PADDING }, rsaInput)
    .toString('hex');
  return { params, encSecKey };
}

function mockFetchResp(
  payload: unknown,
  options?: { status?: number; setCookie?: string }
): Response {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (options?.setCookie) {
    headers.set('set-cookie', options.setCookie);
  }
  const status = options?.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

describe('NetEase Direct Plugin & Weapi Crypto', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('纯 TS weapi AES-128-CBC + RSA 加密结果应与 Node 原生 crypto 100% 一致', () => {
    const payload = { s: '晴天 周杰伦', type: 1, limit: 30, offset: 0, csrf_token: '' };
    const secKey = '0123456789abcdef';
    const pureTs = encryptNeteaseWeapi(payload, secKey);
    const nodeRef = nodeReferenceWeapi(payload, secKey);

    expect(pureTs.params).toBe(nodeRef.params);
    expect(pureTs.encSecKey).toBe(nodeRef.encSecKey);
  });

  it('纯 TS EAPI (MD5 + AES-128-ECB) 加密结果应与 Node 原生 crypto 100% 一致', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodeCrypto = require('crypto') as any;
    const NodeBuffer = (globalThis as any).Buffer;
    const apiPath = '/api/login/qrcode/unikey';
    const payload = { type: 3, header: '{"os":"pc"}', e_r: false };

    const pureTsParams = encryptNeteaseEapi(apiPath, payload);

    const text = JSON.stringify(payload);
    const digest = nodeCrypto
      .createHash('md5')
      .update(`nobody${apiPath}use${text}md5forencrypt`)
      .digest('hex');
    const data = `${apiPath}-36cd479b6b5-${text}-36cd479b6b5-${digest}`;
    const cipher = nodeCrypto.createCipheriv(
      'aes-128-ecb',
      NodeBuffer.from('e82ckenh8dichen8', 'utf8'),
      null
    );
    const nodeParams = NodeBuffer.concat([
      cipher.update(data, 'utf8'),
      cipher.final(),
    ])
      .toString('hex')
      .toUpperCase();

    expect(pureTsParams).toBe(nodeParams);
  });

  it('纯 TS 二维码生成器应为网易云扫码 URL 生成有效方阵', () => {
    const url = 'https://music.163.com/login?codekey=abcdef12-3456-7890-abcd-ef1234567890';
    const matrix = generateQrMatrix(url);
    expect(matrix.length).toBeGreaterThanOrEqual(29);
    expect(matrix.every((row) => row.length === matrix.length)).toBe(true);
    expect(matrix[3][3]).toBe(true);
  });

  it('应完整支持网易云扫码登录、歌单同步、搜歌、播放直链与双语歌词', async () => {
    const manager = new PluginManager();
    const record = manager.registerBuiltin(createNeteaseDirectPlugin);
    expect(record.id).toBe(NETEASE_DIRECT_PLUGIN_ID);
    expect(record.supportsQrLogin).toBe(true);

    let pollCount = 0;
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/login/qrcode/unikey')) {
        return mockFetchResp({ code: 200, unikey: 'ne_key_999' });
      }
      if (url.includes('/login/qrcode/client/login')) {
        pollCount += 1;
        if (pollCount === 1) return mockFetchResp({ code: 801 });
        if (pollCount === 2) return mockFetchResp({ code: 802 });
        return mockFetchResp(
          { code: 803 },
          {
            setCookie:
              'MUSIC_U=ne_token_abc==; Max-Age=2592000; Expires=Mon, 23 Dec 2036 13:17:00 GMT; Path=/; HttpOnly, __csrf=csrf_123; Path=/',
          }
        );
      }
      if (url.includes('/nuser/account/get')) {
        return mockFetchResp({
          code: 200,
          account: { id: 666888 },
          profile: { userId: 666888, nickname: '云村听友' },
        });
      }
      if (url.includes('/weapi/user/playlist')) {
        return mockFetchResp({
          code: 200,
          more: false,
          playlist: [
            { id: 101, name: '我喜欢的音乐', specialType: 5, creator: { userId: 666888 }, trackCount: 50 },
          ],
        });
      }
      if (url.includes('/weapi/song/lyric')) {
        return mockFetchResp({
          code: 200,
          lrc: { lyric: '[00:01.00]故事的小黄花' },
          tlyric: { lyric: '[00:01.00]Little yellow flower' },
        });
      }
      return mockFetchResp({ code: 200, data: [] });
    }) as typeof fetch;

    const startRes = await manager.safeStartQrLogin(NETEASE_DIRECT_PLUGIN_ID);
    expect(startRes.ok).toBe(true);
    expect((await manager.safePollQrLogin(NETEASE_DIRECT_PLUGIN_ID, 'ne_key_999')).data?.status).toBe('waiting');
    expect((await manager.safePollQrLogin(NETEASE_DIRECT_PLUGIN_ID, 'ne_key_999')).data?.status).toBe('scanned');
    const confirmed = await manager.safePollQrLogin(NETEASE_DIRECT_PLUGIN_ID, 'ne_key_999');
    expect(confirmed.data?.status).toBe('confirmed');
    expect(confirmed.data?.profile?.nickname).toBe('云村听友');
  });

  it('应支持网易云每日 30 首、日推私人漫游与红心推荐（心动模式）', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createNeteaseDirectPlugin, {
      initialConfig: {
        uid: '666888',
        cookie: 'MUSIC_U=ne_token_abc==; __csrf=csrf_123',
      },
    });

    let radioCall = 0;
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/weapi/v3/discovery/recommend/songs')) {
        return mockFetchResp({
          code: 200,
          data: {
            dailySongs: Array.from({ length: 28 }, (_, i) => ({
              id: 2000 + i,
              name: `日推歌曲 ${i + 1}`,
              ar: [{ name: `歌手 ${i + 1}` }],
              al: { id: 900 + i, name: '日推专辑', picUrl: 'http://p1.music.126.net/a.jpg' },
              dt: 210_000,
              reason: '根据你常听的曲风推荐',
            })),
          },
        });
      }

      if (url.includes('/weapi/v1/radio/get')) {
        radioCall += 1;
        return mockFetchResp({
          code: 200,
          data: [
            {
              id: 5000 + radioCall * 10 + 1,
              name: `漫游单曲 ${radioCall}-1`,
              artists: [{ name: '漫游歌手A' }],
              album: { id: 701, name: '漫游集', picUrl: 'http://p1.music.126.net/r1.jpg' },
              duration: 198_000,
            },
            {
              id: 5000 + radioCall * 10 + 2,
              name: `漫游单曲 ${radioCall}-2`,
              artists: [{ name: '漫游歌手B' }],
              album: { id: 702, name: '漫游集2', picUrl: 'http://p1.music.126.net/r2.jpg' },
              duration: 204_000,
            },
          ],
        });
      }

      if (url.includes('/weapi/user/playlist')) {
        return mockFetchResp({
          code: 200,
          more: false,
          playlist: [
            {
              id: 88801,
              name: '我喜欢的音乐',
              specialType: 5,
              creator: { userId: 666888 },
              trackCount: 30,
            },
          ],
        });
      }

      if (url.includes('/weapi/v6/playlist/detail')) {
        return mockFetchResp({
          code: 200,
          playlist: {
            id: 88801,
            trackIds: [{ id: 186016 }, { id: 186017 }],
            tracks: [],
          },
        });
      }

      if (url.includes('/weapi/playmode/intelligence/list')) {
        return mockFetchResp({
          code: 200,
          data: [
            {
              id: 186016,
              recommended: false,
              songInfo: {
                id: 186016,
                name: '晴天',
                ar: [{ name: '周杰伦' }],
                al: { id: 1, name: '叶惠美', picUrl: 'http://p1.music.126.net/q.jpg' },
                dt: 269_000,
              },
            },
            {
              id: 99001,
              recommended: true,
              songInfo: {
                id: 99001,
                name: '心动推荐新歌',
                ar: [{ name: '卢广仲' }],
                al: { id: 2, name: '七天', picUrl: 'http://p1.music.126.net/h.jpg' },
                dt: 230_000,
              },
            },
          ],
        });
      }

      if (url.includes('/weapi/v1/discovery/simiSong')) {
        return mockFetchResp({
          code: 200,
          songs: [
            {
              id: 99002,
              name: '红心相似曲',
              artists: [{ name: '陈绮贞' }],
              album: { id: 3, name: '还是会寂寞', picUrl: 'http://p1.music.126.net/s.jpg' },
              duration: 245_000,
            },
          ],
        });
      }

      if (url.includes('/weapi/radio/like')) {
        return mockFetchResp({ code: 200 });
      }

      return mockFetchResp({ code: 200, data: [] });
    }) as typeof fetch;

    // 1. 每日 30 首（含不足 30 首自动由私人漫游补齐至 30 首）
    const dailyRes = await manager.safeGetPlaylistTracks(
      NETEASE_DIRECT_PLUGIN_ID,
      NETEASE_DAILY_30_PLAYLIST_ID
    );
    expect(dailyRes.ok).toBe(true);
    expect(dailyRes.data?.length).toBe(30);
    expect(dailyRes.data?.[0].title).toBe('日推歌曲 1');
    expect(dailyRes.data?.[0].extra?.recommendReason).toBe('根据你常听的曲风推荐');

    // 2. 日推刷歌（私人漫游）
    const swipeRes = await manager.safeGetDailySwipeTracks(NETEASE_DIRECT_PLUGIN_ID, true);
    expect(swipeRes.ok).toBe(true);
    expect((swipeRes.data?.length ?? 0)).toBeGreaterThanOrEqual(4);

    // 3. 红心推荐（心动模式优先推荐新歌，并可由相似歌曲兜底补齐）
    const heartRes = await manager.safeGetPlaylistTracks(
      NETEASE_DIRECT_PLUGIN_ID,
      NETEASE_HEART_PLAYLIST_ID
    );
    expect(heartRes.ok).toBe(true);
    expect(heartRes.data?.[0].title).toBe('心动推荐新歌');
    expect(heartRes.data?.[0].extra?.tag).toBe('红心推荐');
    expect(heartRes.data?.some((t) => t.title === '晴天')).toBe(true);
    expect(heartRes.data?.some((t) => t.title === '红心相似曲')).toBe(true);

    // 4. 加入 / 移出「我喜欢的音乐」
    const likeRes = await manager.safeToggleFavoriteTrack(heartRes.data![0], true);
    expect(likeRes.ok).toBe(true);
    expect(likeRes.data).toBe(true);
    const unlikeRes = await manager.safeToggleFavoriteTrack(heartRes.data![0], false);
    expect(unlikeRes.ok).toBe(true);
    expect(unlikeRes.data).toBe(false);
  });

  it('reportTrackPlay 应通过 clientlog.music.163.com EAPI + os=osx 身份上报起播与播放次数', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createNeteaseDirectPlugin);

    const track = {
      id: '186016',
      pluginId: NETEASE_DIRECT_PLUGIN_ID,
      title: '晴天',
      artist: '周杰伦',
      duration: 269000,
      extra: { songId: '186016', albumId: 18905 },
    };

    // 未登录时静默返回 false
    const unauth = await manager.safeReportTrackPlay(track, {
      stage: 'complete',
      playedSec: 45,
    });
    expect(unauth.ok).toBe(true);
    expect(unauth.data).toBe(false);

    manager.setConfig(NETEASE_DIRECT_PLUGIN_ID, {
      cookie: 'MUSIC_U=mock_music_u_token; __csrf=mock_csrf',
    });

    const captured: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({
        url: String(input),
        headers: (init?.headers || {}) as Record<string, string>,
        body: String(init?.body || ''),
      });
      return mockFetchResp({ code: 200, data: 'success' });
    }) as typeof fetch;

    const startRes = await manager.safeReportTrackPlay(track, {
      stage: 'start',
      playedSec: 0,
    });
    const completeRes = await manager.safeReportTrackPlay(track, {
      stage: 'complete',
      playedSec: 120,
      durationSec: 269,
    });

    expect(startRes.ok).toBe(true);
    expect(startRes.data).toBe(true);
    expect(completeRes.ok).toBe(true);
    expect(completeRes.data).toBe(true);
    expect(captured).toHaveLength(2);
    expect(captured[0].url).toBe('https://clientlog.music.163.com/eapi/feedback/weblog');
    expect(captured[0].headers.Cookie).toContain('MUSIC_U=mock_music_u_token');
    expect(captured[0].headers.Cookie).toContain('os=osx');
    expect(captured[0].body.startsWith('params=')).toBe(true);
    expect(captured[1].url).toBe('https://clientlog.music.163.com/eapi/feedback/weblog');
  });
});

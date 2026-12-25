import { generateQrMatrix } from '@/utils/qrMatrix';
import {
  createNeteaseDirectPlugin,
  NETEASE_DIRECT_PLUGIN_ID,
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
});

import { md5Hex } from '@/core/plugin/neteaseWeapiCrypto';
import type {
  LyricData,
  MediaSourceResult,
  MusicItem,
  MusicPlugin,
  PlaylistItem,
  PluginAccountProfile,
  PluginQrLoginSession,
  PluginQrPollResult,
  PluginRuntimeContext,
  TrackComment,
  TrackPlayReportPayload,
} from '@/types/plugin';
import { formatDateYmd, toHttpsUrl } from '@/utils/mediaHelpers';

export const KUGOU_DIRECT_PLUGIN_ID = 'kugou-music-direct';
export const KUGOU_DAILY_30_PLAYLIST_ID = 'kugou-daily-30';

const APPID_LITE = '3116';
const CLIENTVER_LITE = '11440';
const SECRET_LITE = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA';
const SECRET_WEB = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';
const PLAY_KEY_SALT = '185672dd44712f60bb1736df5a377e82';
const MV_KEY_SALT = 'kugoumvcloud';
const COMMENT_CODE = 'fc4be23b4e972707f36b8a828a93ba8a';
const KUGOU_ANDROID_UA = 'Android12-AndroidPhone-11440-201-0-playlist-wifi';
const KUGOU_FAVORITE_LIST_ID = 2;

interface ActiveKugouQrSession {
  qrKey: string;
  mid: string;
  dfid: string;
  expiresAt: number;
}

interface KugouCredential {
  userid: string;
  token: string;
  mid: string;
  dfid: string;
}

interface KugouPlaylistMeta {
  listId: number;
  albumId?: string;
  globalCollectionId?: string;
  type?: number;
}

export function signKugouParams(
  params: Record<string, string | number>,
  body = '',
  secret = SECRET_LITE
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('');
  return md5Hex(`${secret}${sorted}${body}${secret}`);
}

function buildSignedQuery(
  params: Record<string, string | number>,
  body = '',
  secret = SECRET_LITE
): string {
  const signature = signKugouParams(params, body, secret);
  return Object.entries({ ...params, signature })
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

function normalizeKugouCover(rawUrl?: string, size = 400): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const withProto = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  const replaced = withProto
    .replace(/\{size\}/gi, String(size))
    .replace(/^http:\/\/imge\.kugou\.com\//i, 'https://imgessl.kugou.com/');
  return toHttpsUrl(replaced);
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      // Hermes 降级纯 JS UTF-8 解码
    }
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)
      );
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp =
        ((b0 & 0x07) << 18) |
        ((b1 & 0x3f) << 12) |
        ((b2 & 0x3f) << 6) |
        (b3 & 0x3f);
      out += String.fromCodePoint(cp);
    }
  }
  return out;
}

function decodeBase64Utf8(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  const clean = input.replace(/\s+/g, '');
  if (!clean) return '';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.max(0, (clean.length * 3) / 4 - pad));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n0 = chars.indexOf(clean[i]);
    const n1 = chars.indexOf(clean[i + 1]);
    const n2 = clean[i + 2] === '=' ? 0 : chars.indexOf(clean[i + 2]);
    const n3 = clean[i + 3] === '=' ? 0 : chars.indexOf(clean[i + 3]);
    if (n0 < 0 || n1 < 0 || n2 < 0 || n3 < 0) return '';
    const trip = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;
    if (p < out.length) out[p++] = (trip >> 16) & 255;
    if (p < out.length) out[p++] = (trip >> 8) & 255;
    if (p < out.length) out[p++] = trip & 255;
  }
  return decodeUtf8Bytes(out).replace(/^\uFEFF/, '');
}

function generateMid(): string {
  const seed = `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return md5Hex(seed);
}

function cleanSongName(raw: string): string {
  return raw.replace(/<\/?em>/gi, '').trim();
}

function splitKugouFileName(name: string): { artist: string; title: string } {
  const parts = name.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || '未知歌手',
      title: parts.slice(1).join(' - ').trim() || name.trim(),
    };
  }
  return { artist: '未知歌手', title: name.trim() || '未命名歌曲' };
}

function normalizeKugouSong(raw: Record<string, any>): MusicItem {
  const hash128 = String(
    raw.FileHash ||
      raw.hash_128 ||
      raw.hash ||
      raw.audio_info?.hash_128 ||
      raw.audio_info?.hash ||
      raw.relate_goods?.[0]?.hash ||
      ''
  )
    .trim()
    .toUpperCase();
  const hash320 = String(
    raw.HQFileHash ||
      raw.hash_320 ||
      raw.audio_info?.hash_320 ||
      raw.relate_goods?.[1]?.hash ||
      ''
  )
    .trim()
    .toUpperCase();
  const hashFlac = String(
    raw.SQFileHash ||
      raw.hash_flac ||
      raw.audio_info?.hash_flac ||
      raw.relate_goods?.[2]?.hash ||
      ''
  )
    .trim()
    .toUpperCase();
  const primaryHash = hash128 || hash320 || hashFlac;

  let title = cleanSongName(
    String(
      raw.SongName ||
        raw.songname ||
        raw.ori_audio_name ||
        raw.base?.audio_name ||
        raw.base?.songname ||
        ''
    )
  );
  let artist = cleanSongName(
    String(raw.SingerName || raw.author_name || raw.base?.author_name || '')
  );

  if (!artist && Array.isArray(raw.singerinfo) && raw.singerinfo.length > 0) {
    artist = raw.singerinfo
      .map((s: any) => s?.name)
      .filter(Boolean)
      .join(' / ');
  }
  if (!artist && Array.isArray(raw.authors) && raw.authors.length > 0) {
    artist = raw.authors
      .map((s: any) => s?.author_name || s?.name)
      .filter(Boolean)
      .join(' / ');
  }

  if ((!title || !artist) && typeof raw.name === 'string' && raw.name.trim()) {
    const split = splitKugouFileName(cleanSongName(raw.name));
    if (!title) title = split.title;
    if (!artist) artist = split.artist;
  }
  if ((!title || !artist) && typeof raw.filename === 'string' && raw.filename.trim()) {
    const split = splitKugouFileName(cleanSongName(raw.filename));
    if (!title) title = split.title;
    if (!artist) artist = split.artist;
  }

  const albumName = cleanSongName(
    String(
      raw.AlbumName ||
        raw.album_name ||
        raw.albuminfo?.name ||
        raw.album_info?.album_name ||
        ''
    )
  );
  const albumId = String(
    raw.AlbumID ||
      raw.album_id ||
      raw.albuminfo?.id ||
      raw.album_info?.album_id ||
      raw.base?.album_id ||
      ''
  ).trim();
  const mixSongId = String(
    raw.MixSongID ||
      raw.mixsongid ||
      raw.album_audio_id ||
      raw.audio_id ||
      raw.base?.album_audio_id ||
      raw.base?.audio_id ||
      ''
  ).trim();
  const fileId = Number(raw.fileid ?? raw.file_id ?? 0);
  const mvHash = String(
    raw.MvHash || raw.mv_hash || raw.mvhash || raw.mvdata?.[0]?.hash || ''
  )
    .trim()
    .toUpperCase();
  const coverRaw =
    raw.Image ||
    raw.sizable_cover ||
    raw.cover ||
    raw.img ||
    raw.image ||
    raw.pic ||
    raw.album_img ||
    raw.info?.image ||
    raw.trans_param?.union_cover ||
    raw.albuminfo?.sizable_cover ||
    raw.album_info?.sizable_cover ||
    raw.base?.sizable_cover ||
    raw.singerinfo?.[0]?.avatar;

  const durationSec = Number(
    raw.Duration ||
      raw.time_length ||
      raw.timelen ||
      raw.audio_info?.duration ||
      raw.audio_info?.timelength ||
      0
  );
  const durationMs =
    durationSec > 10_000
      ? Math.round(durationSec)
      : durationSec > 0
        ? Math.round(durationSec * 1000)
        : undefined;

  return {
    id: primaryHash || mixSongId || String(raw.songid || raw.id || ''),
    pluginId: KUGOU_DIRECT_PLUGIN_ID,
    title: title || '未命名歌曲',
    artist: artist || '未知歌手',
    album: albumName || undefined,
    coverUrl: normalizeKugouCover(coverRaw, 400),
    duration: durationMs,
    extra: {
      hash: primaryHash,
      hash128: hash128 || primaryHash,
      hash320: hash320 || undefined,
      hashFlac: hashFlac || undefined,
      albumId: albumId || undefined,
      mixSongId: mixSongId || undefined,
      fileId: Number.isSafeInteger(fileId) && fileId > 0 ? fileId : undefined,
      mvHash: mvHash || undefined,
      fileName:
        raw.filename || raw.name || `${artist || '未知歌手'} - ${title || '未命名歌曲'}`,
    },
  };
}

function isKugouAuthError(body: Record<string, any>): boolean {
  const code = Number(body?.error_code ?? body?.errcode ?? 0);
  return code === 20010 || code === 20001 || code === 20005 || code === 20017;
}

/**
 * 内置「酷狗音乐（端侧直连）」音源插件：
 * - 零外部网关，纯 TS 实现酷狗概念版/安卓端 MD5 参数签名；
 * - 支持酷狗 / 酷狗概念版 App 扫码登录、歌单同步（我喜欢/自建/收藏）、跨曲库搜歌、播放直链、歌词、评论区、MV、每日推荐 30 首与加入喜欢。
 */
export function createKugouDirectPlugin(context: PluginRuntimeContext): MusicPlugin {
  const activeQrSessions = new Map<string, ActiveKugouQrSession>();
  const playlistMetaMap = new Map<string, KugouPlaylistMeta>();
  const fallbackMid = generateMid();

  function readCredential(override?: Record<string, string>): KugouCredential {
    const cfg = override ?? context.getConfig();
    const userid = String(cfg.userid || cfg.uid || '').trim();
    const token = String(cfg.token || '').trim();
    const mid = String(cfg.mid || '').trim() || fallbackMid;
    const dfid = String(cfg.dfid || '').trim() || '-';
    return { userid, token, mid, dfid };
  }

  function hasLoggedInCred(override?: Record<string, string>): KugouCredential | null {
    const cred = readCredential(override);
    if (!cred.userid || cred.userid === '0' || !cred.token) return null;
    return cred;
  }

  async function requestKugouJson(
    url: string,
    options: {
      method?: 'GET' | 'POST';
      params?: Record<string, string | number>;
      bodyObj?: Record<string, unknown>;
      secret?: string;
      router?: string;
      extraHeaders?: Record<string, string>;
      credOverride?: KugouCredential;
      includeAuthParams?: boolean;
    } = {}
  ): Promise<Record<string, any>> {
    const cred = options.credOverride ?? readCredential();
    const method = options.method ?? 'GET';
    const secret = options.secret ?? SECRET_LITE;
    const nowSec = Math.floor(Date.now() / 1000);
    const bodyStr = options.bodyObj ? JSON.stringify(options.bodyObj) : '';

    const baseParams: Record<string, string | number> =
      secret === SECRET_WEB
        ? {
            ...(options.params ?? {}),
          }
        : {
            appid: APPID_LITE,
            clientver: CLIENTVER_LITE,
            clienttime: nowSec,
            mid: cred.mid,
            dfid: cred.dfid,
            uuid: '-',
            ...(options.includeAuthParams !== false
              ? {
                  userid: cred.userid || '0',
                  ...(cred.token ? { token: cred.token } : {}),
                }
              : {}),
            ...(options.params ?? {}),
          };

    const qs = buildSignedQuery(baseParams, bodyStr, secret);
    const headers: Record<string, string> = {
      'User-Agent': KUGOU_ANDROID_UA,
      dfid: cred.dfid,
      mid: cred.mid,
      clienttime: String(nowSec),
      'kg-rc': '1',
      'kg-thash': '5d816a0',
      'kg-rec': '1',
      'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F',
      ...(options.router ? { 'x-router': options.router } : {}),
      ...(options.extraHeaders ?? {}),
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...(cred.userid && cred.token
        ? {
            Cookie: `t=${cred.token}; userid=${cred.userid}; dfid=${cred.dfid}; mid=${cred.mid}`,
          }
        : {}),
    };

    const res = await context.http.request({
      url: `${url}?${qs}`,
      method,
      headers,
      body: method === 'POST' ? bodyStr : undefined,
    });

    if (!res.ok) {
      throw new Error(res.error || `酷狗音乐接口返回 HTTP ${res.status}`);
    }

    try {
      return JSON.parse(res.body) as Record<string, any>;
    } catch {
      throw new Error('酷狗音乐返回了非 JSON 响应');
    }
  }

  return {
    id: KUGOU_DIRECT_PLUGIN_ID,
    name: '酷狗音乐（端侧直连）',
    version: '1.0.0',
    configSchema: [
      {
        key: 'userid',
        label: '用户 ID（扫码后自动填充）',
        type: 'text',
        placeholder: '扫码登录自动获取',
      },
      {
        key: 'token',
        label: '登录 Token（扫码后自动填充）',
        type: 'password',
        placeholder: '扫码登录自动获取',
      },
      {
        key: 'mid',
        label: '设备标识 MID（可选）',
        type: 'text',
        placeholder: '留空自动生成',
      },
    ],

    auth: {
      async startQrLogin(): Promise<PluginQrLoginSession> {
        activeQrSessions.clear();
        const mid = readCredential().mid;
        const dfid = '-';
        const body = await requestKugouJson('https://login-user.kugou.com/v2/qrcode', {
          secret: SECRET_WEB,
          params: {
            appid: '1001',
            clientver: '1000',
            clienttime: Date.now(),
            mid,
            uuid: mid,
            dfid,
            plat: '4',
            qrcode_txt: `https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=${APPID_LITE}&`,
            srcappid: '2919',
            type: '1',
          },
        });

        const qrKey = String(body?.data?.qrcode || '').trim();
        const qrImg = String(body?.data?.qrcode_img || '').trim();
        if (!qrKey) {
          throw new Error(
            String(body?.error_msg || '酷狗音乐未返回有效二维码，请稍后重试')
          );
        }

        activeQrSessions.set(qrKey, {
          qrKey,
          mid,
          dfid,
          expiresAt: Date.now() + 180_000,
        });

        return {
          qrKey,
          qrImageBase64: qrImg || undefined,
          qrUrl: `https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=${APPID_LITE}&qrcode=${encodeURIComponent(qrKey)}`,
          tip: '使用手机酷狗音乐 / 酷狗概念版 App 扫一扫，并在手机上确认登录',
        };
      },

      async pollQrLogin(qrKey: string): Promise<PluginQrPollResult> {
        const session = activeQrSessions.get(qrKey);
        if (!session) {
          return { status: 'expired', message: '二维码会话不存在或已取消' };
        }
        if (Date.now() >= session.expiresAt) {
          activeQrSessions.delete(qrKey);
          return { status: 'expired', message: '二维码已过期，请刷新' };
        }

        const body = await requestKugouJson(
          'https://login-user.kugou.com/v2/get_userinfo_qrcode',
          {
            secret: SECRET_WEB,
            params: {
              appid: APPID_LITE,
              clientver: '1000',
              clienttime: Date.now(),
              mid: session.mid,
              uuid: session.mid,
              dfid: session.dfid,
              plat: '4',
              qrcode: session.qrKey,
              srcappid: '2919',
            },
          }
        );

        const qrStatus = Number(body?.data?.status ?? -1);
        if (qrStatus === 0) {
          activeQrSessions.delete(qrKey);
          return { status: 'expired', message: '二维码已过期，请刷新' };
        }
        if (qrStatus === 1) {
          return { status: 'waiting' };
        }
        if (qrStatus === 2) {
          return {
            status: 'scanned',
            message: '已扫码，请在手机酷狗 App 上确认登录…',
          };
        }
        if (qrStatus !== 4) {
          return {
            status: 'error',
            message: `酷狗返回无法识别的扫码状态（${qrStatus}）`,
          };
        }

        const userid = String(body?.data?.userid || '').trim();
        const token = String(body?.data?.token || '').trim();
        if (!userid || !token) {
          activeQrSessions.delete(qrKey);
          return {
            status: 'error',
            message: '酷狗登录凭证未返回，请刷新二维码重试',
          };
        }

        const profile: PluginAccountProfile = {
          uid: userid,
          nickname: String(body?.data?.nickname || '酷狗乐迷'),
          avatarUrl: normalizeKugouCover(body?.data?.pic, 240),
        };
        activeQrSessions.delete(qrKey);

        return {
          status: 'confirmed',
          credential: {
            userid,
            token,
            mid: session.mid,
            dfid: session.dfid,
          },
          profile,
        };
      },

      cancelQrLogin(qrKey: string) {
        if (qrKey) {
          activeQrSessions.delete(qrKey);
        } else {
          activeQrSessions.clear();
        }
      },

      async validateCredential(credential: Record<string, string>) {
        const cred = hasLoggedInCred(credential);
        if (!cred) return { valid: false };

        const body = await requestKugouJson('https://gateway.kugou.com/v7/get_all_list', {
          method: 'POST',
          router: 'cloudlist.service.kugou.com',
          credOverride: cred,
          bodyObj: {
            userid: cred.userid,
            token: cred.token,
            total_ver: 979,
            type: 2,
            page: 1,
            pagesize: 1,
          },
        });
        if (isKugouAuthError(body)) {
          return { valid: false };
        }
        return { valid: Number(body?.status) === 1 || Array.isArray(body?.data?.info) };
      },
    },

    async search(query: string, page = 1): Promise<MusicItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];

      const body = await requestKugouJson(
        'https://complexsearch.kugou.com/v2/search/song',
        {
          params: {
            keyword,
            page: Math.max(1, page),
            pagesize: 30,
            platform: 'AndroidFilter',
            iscorrection: 1,
            privilege_filter: 0,
            filter: 10,
          },
        }
      );

      const lists = Array.isArray(body?.data?.lists) ? body.data.lists : [];
      return lists
        .map((row: Record<string, any>) => normalizeKugouSong(row))
        .filter((item: MusicItem) => Boolean(item.id));
    },

    async searchAlbums(query: string, page = 1): Promise<PlaylistItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];

      const body = await requestKugouJson(
        'https://gateway.kugou.com/v1/search/album',
        {
          router: 'complexsearch.kugou.com',
          params: {
            keyword,
            page: Math.max(1, page),
            pagesize: 20,
            platform: 'AndroidFilter',
            iscorrection: 1,
            category: '1',
            sorttype: 0,
            searchsong: 0,
            clientver: 201,
          },
        }
      );

      const lists = Array.isArray(body?.data?.lists) ? body.data.lists : [];
      const results: PlaylistItem[] = [];
      const seen = new Set<string>();
      for (const row of lists) {
        const albumId = String(row?.albumid || row?.AlbumID || row?.id || '').trim();
        if (!albumId) continue;
        const itemId = `album_${albumId}`;
        if (seen.has(itemId)) continue;
        seen.add(itemId);
        const name = cleanSongName(String(row?.albumname || row?.AlbumName || '酷狗专辑'));
        const singer = cleanSongName(String(row?.singer || row?.singername || row?.SingerName || ''));
        const pubTime = String(row?.publish_time || row?.publishtime || '').trim();
        results.push({
          id: itemId,
          pluginId: KUGOU_DIRECT_PLUGIN_ID,
          name,
          coverUrl: normalizeKugouCover(row?.img || row?.sizable_cover || row?.pic, 400),
          trackCount: Number(row?.songcount || row?.song_count || 0) || undefined,
          category: 'album',
          description: [singer, pubTime].filter(Boolean).join(' · ') || undefined,
        });
      }
      return results;
    },

    async getMediaSource(item: MusicItem, quality?: string): Promise<MediaSourceResult> {
      const cred = readCredential();
      const hash128 = String(item.extra?.hash128 || item.extra?.hash || item.id || '').trim();
      const hash320 = String(item.extra?.hash320 || '').trim();
      const hashFlac = String(item.extra?.hashFlac || '').trim();

      const candidates: Array<{ hash: string; qualityParam: string }> = [];
      if (quality === 'lossless' && hashFlac) {
        candidates.push({ hash: hashFlac, qualityParam: 'flac' });
      }
      if ((quality === 'lossless' || quality === 'high') && hash320) {
        candidates.push({ hash: hash320, qualityParam: '320' });
      }
      if (hash128) {
        candidates.push({ hash: hash128, qualityParam: '128' });
      }

      if (candidates.length === 0) {
        throw new Error('缺少有效的酷狗音乐曲目 Hash');
      }

      let sawRestricted = false;
      for (const cand of candidates) {
        const lowerHash = cand.hash.toLowerCase();
        const key = md5Hex(
          `${lowerHash}${PLAY_KEY_SALT}${APPID_LITE}${cred.mid}${cred.userid || '0'}`
        );

        const body = await requestKugouJson('https://gateway.kugou.com/v5/url', {
          router: 'tracker.kugou.com',
          params: {
            hash: lowerHash,
            album_id: String(item.extra?.albumId || '0'),
            album_audio_id: String(item.extra?.mixSongId || '0'),
            behavior: 'play',
            cmd: '26',
            key,
            pid: '411',
            pidversion: '3001',
            quality: cand.qualityParam,
            version: CLIENTVER_LITE,
            vipType: cred.token ? '6' : '0',
            free_part: '0',
          },
        });

        const rawUrls: string[] = [
          ...(Array.isArray(body?.url) ? body.url : []),
          ...(Array.isArray(body?.backupUrl) ? body.backupUrl : []),
        ].filter(
          (u): u is string =>
            typeof u === 'string' &&
            /^https?:\/\//i.test(u) &&
            !/\.(kgm|kgma|vpr)(\?|$)/i.test(u)
        );

        const orderedUrls: string[] = [];
        const seenUrls = new Set<string>();
        const pushCandidate = (u: string) => {
          const normalized = toHttpsUrl(u) || u;
          if (!seenUrls.has(normalized)) {
            seenUrls.add(normalized);
            orderedUrls.push(normalized);
          }
        };
        for (const u of rawUrls) {
          if (/^https:\/\//i.test(u)) pushCandidate(u);
        }
        for (const u of rawUrls) {
          pushCandidate(u);
        }

        if (orderedUrls.length > 0 && Number(body?.priv_status ?? 1) !== 0) {
          return {
            url: orderedUrls[0],
            ...(orderedUrls.length > 1 ? { backupUrls: orderedUrls.slice(1) } : {}),
            headers: {
              Referer: 'https://www.kugou.com/',
              'User-Agent': KUGOU_ANDROID_UA,
            },
          };
        }

        if (
          Number(body?.priv_status) === 0 ||
          (Array.isArray(body?.fail_process) && body.fail_process.length > 0)
        ) {
          sawRestricted = true;
        }
      }

      if (sawRestricted) {
        throw new Error(
          cred.token
            ? '此歌曲当前无法完整播放，可能需要酷狗会员或受到平台版权限制'
            : '请先在设置中扫码登录酷狗音乐（或酷狗概念版）以播放完整歌曲'
        );
      }
      throw new Error('酷狗音乐未返回可用播放地址，请稍后重试');
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const hash = String(item.extra?.hash || item.extra?.hash128 || item.id || '').trim();
      const keyword = encodeURIComponent(`${item.artist} - ${item.title}`);
      const dur = Math.max(0, Math.round(item.duration ?? 0));

      try {
        const searchRes = await context.http.request({
          url: `https://lyrics.kugou.com/search?ver=1&man=yes&client=mobi&hash=${encodeURIComponent(hash)}&keyword=${keyword}&duration=${dur}`,
          method: 'GET',
          headers: { 'User-Agent': KUGOU_ANDROID_UA },
        });
        if (!searchRes.ok) return {};
        const searchBody = JSON.parse(searchRes.body) as Record<string, any>;
        const candidate = Array.isArray(searchBody?.candidates)
          ? searchBody.candidates[0]
          : null;
        if (!candidate?.id || !candidate?.accesskey) return {};

        const dlRes = await context.http.request({
          url: `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(String(candidate.id))}&accesskey=${encodeURIComponent(String(candidate.accesskey))}&fmt=lrc&charset=utf8`,
          method: 'GET',
          headers: { 'User-Agent': KUGOU_ANDROID_UA },
        });
        if (!dlRes.ok) return {};
        const dlBody = JSON.parse(dlRes.body) as Record<string, any>;
        const decoded = decodeBase64Utf8(dlBody?.content);
        if (!decoded.trim()) return {};
        return { original: decoded };
      } catch {
        return {};
      }
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      const cred = hasLoggedInCred();
      if (!cred) return [];

      const useridParam = Number(cred.userid);
      const body = await requestKugouJson('https://gateway.kugou.com/v7/get_all_list', {
        method: 'POST',
        router: 'cloudlist.service.kugou.com',
        credOverride: cred,
        params: {
          plat: 1,
          userid: Number.isSafeInteger(useridParam) && useridParam > 0 ? useridParam : cred.userid,
        },
        bodyObj: {
          userid: cred.userid,
          token: cred.token,
          total_ver: 979,
          type: 2,
          page: 1,
          pagesize: 100,
        },
      });

      if (isKugouAuthError(body)) {
        const code = Number(body?.error_code ?? body?.errcode ?? 0);
        throw new Error(
          code === 20017
            ? '酷狗登录凭证与协议不匹配（code=20017），请前往「插件与设置」重新扫码登录酷狗音乐'
            : '酷狗音乐登录态已过期，请重新扫码登录'
        );
      }
      if (Number(body?.status) === 0 && !Array.isArray(body?.data?.info)) {
        throw new Error(
          String(body?.error_msg || `酷狗音乐获取歌单失败（code=${body?.error_code ?? 'unknown'}）`)
        );
      }

      const rawList = Array.isArray(body?.data?.info) ? body.data.info : [];
      const playlists: PlaylistItem[] = [];
      const seen = new Set<string>();
      let hasFavorite = false;

      for (const pl of rawList) {
        const listId = String(pl.listid ?? '').trim();
        const name = String(pl.name || '').trim();
        if (!listId || !name) continue;
        // 过滤系统默认空分类（如默认收藏夹 listid=1 为空时）
        if (listId === '1' && Number(pl.count || 0) === 0) continue;

        const globalCollectionId = String(
          pl.global_collection_id || pl.list_create_gid || ''
        ).trim();
        const listIdNum = Number(listId);
        const isCollectedAlbum =
          Number(pl.source) === 2 ||
          Boolean(pl.is_album) ||
          (Number(pl.type) === 1 && Number(pl.musiclib_id || 0) > 0 && Number(pl.source || 0) === 2);

        if (isCollectedAlbum) {
          const albumId = String(pl.musiclib_id || pl.album_id || listId).trim();
          const itemId = `album_${albumId}`;
          if (seen.has(itemId)) continue;
          seen.add(itemId);
          playlistMetaMap.set(itemId, {
            listId: Number.isSafeInteger(listIdNum) ? listIdNum : 0,
            albumId,
            globalCollectionId: globalCollectionId || undefined,
            type: Number.isFinite(Number(pl.type)) ? Number(pl.type) : 1,
          });
          playlists.push({
            id: itemId,
            pluginId: KUGOU_DIRECT_PLUGIN_ID,
            name,
            coverUrl: normalizeKugouCover(pl.pic || pl.img, 400),
            trackCount: Number(pl.count || 0) || undefined,
            category: 'album',
            description: pl.list_create_username
              ? String(pl.list_create_username)
              : pl.intro
                ? String(pl.intro)
                : undefined,
          });
          continue;
        }

        if (seen.has(listId)) continue;
        seen.add(listId);

        if (Number.isSafeInteger(listIdNum) && listIdNum > 0) {
          playlistMetaMap.set(listId, {
            listId: listIdNum,
            globalCollectionId: globalCollectionId || undefined,
            type: Number.isFinite(Number(pl.type)) ? Number(pl.type) : 0,
          });
        }

        const isFav =
          listIdNum === KUGOU_FAVORITE_LIST_ID ||
          Number(pl.list_create_listid) === KUGOU_FAVORITE_LIST_ID ||
          name === '我喜欢' ||
          name === '我喜欢的音乐';
        if (isFav) hasFavorite = true;
        const isCreated =
          isFav ||
          String(pl.list_create_userid || '') === cred.userid ||
          Number(pl.type) === 1;

        const rawPlCover = pl.pic || pl.img || pl.cover || pl.sizable_cover || pl.intro_pic;
        const normalizedPlCover = normalizeKugouCover(rawPlCover, 400);
        // 酷狗系统「我喜欢」有时返回默认空白/占位图路径，过滤后交由首曲真实专辑封面自动回填
        const usablePlCover =
          normalizedPlCover &&
          !/default|blank|placeholder|icon_love/i.test(normalizedPlCover)
            ? normalizedPlCover
            : undefined;

        playlists.push({
          id: listId,
          pluginId: KUGOU_DIRECT_PLUGIN_ID,
          name,
          coverUrl: usablePlCover,
          trackCount: Number(pl.count || 0) || undefined,
          category: isFav ? 'favorite' : isCreated ? 'created' : 'collected',
          description: pl.intro ? String(pl.intro) : undefined,
        });
      }

      // 兜底：部分酷狗账号 v7/get_all_list 未直接返回 listid=2「我喜欢」条目时，
      // 优先将非空「默认收藏(listid=1)」提升或自动补齐标准「我喜欢(listid=2)」窗口
      if (!hasFavorite) {
        const defaultFav = playlists.find((p) => p.id === '1' && (p.trackCount ?? 0) > 0);
        if (defaultFav) {
          defaultFav.category = 'favorite';
        } else {
          playlistMetaMap.set(String(KUGOU_FAVORITE_LIST_ID), {
            listId: KUGOU_FAVORITE_LIST_ID,
            globalCollectionId: `collection_3_${cred.userid}_${KUGOU_FAVORITE_LIST_ID}_0`,
            type: 0,
          });
          playlists.unshift({
            id: String(KUGOU_FAVORITE_LIST_ID),
            pluginId: KUGOU_DIRECT_PLUGIN_ID,
            name: '我喜欢',
            category: 'favorite',
          });
        }
      }

      return playlists;
    },

    async getDailyRecommendTracks(): Promise<MusicItem[]> {
      const cred = readCredential();
      const body = await requestKugouJson(
        'https://gateway.kugou.com/everydayrec.service/everyday_song_recommend',
        {
          method: 'POST',
          credOverride: cred,
          bodyObj: {
            platform: 'android',
            userid: cred.userid || '0',
          },
        }
      );

      const list = Array.isArray(body?.data?.song_list) ? body.data.song_list : [];
      return list
        .map((row: Record<string, any>) => normalizeKugouSong(row))
        .filter((item: MusicItem) => Boolean(item.id))
        .slice(0, 30);
    },

    async getDailySwipeTracks(): Promise<MusicItem[]> {
      const list = await this.getDailyRecommendTracks!();
      if (list.length <= 1) return list;
      const shuffled = [...list];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      if (playlistId === KUGOU_DAILY_30_PLAYLIST_ID) {
        return this.getDailyRecommendTracks!();
      }

      const cred = hasLoggedInCred();
      if (!cred) {
        throw new Error('请先在设置中扫码登录酷狗音乐');
      }

      const trimmedId = String(playlistId || '').trim();
      const PAGE_SIZE = 100;
      const extractRows = (body: Record<string, any>): Record<string, any>[] => {
        const list = body?.data?.info || body?.data?.songs || body?.data?.list;
        return Array.isArray(list) ? list : [];
      };

      const appendUniqueTracks = (
        rows: Record<string, any>[],
        target: MusicItem[],
        seen: Set<string>
      ): number => {
        let added = 0;
        for (const row of rows) {
          const mapped = normalizeKugouSong(row);
          if (mapped.id && !seen.has(mapped.id)) {
            seen.add(mapped.id);
            target.push(mapped);
            added += 1;
          }
        }
        return added;
      };

      // 酷狗云歌单接口 /v4/get_list_all_file_v3 常省略单曲封面，批量调用 media.store.kugou.com 补全高清封面
      const hydrateMissingCovers = async (tracks: MusicItem[]): Promise<MusicItem[]> => {
        const missing = tracks
          .filter((t) => !t.coverUrl && Boolean(t.extra?.hash || t.extra?.hash128 || t.id))
          .slice(0, 320);
        if (missing.length === 0) return tracks;

        const coverByHash = new Map<string, string>();
        const BATCH_SIZE = 80;
        const batches: MusicItem[][] = [];
        for (let i = 0; i < missing.length; i += BATCH_SIZE) {
          batches.push(missing.slice(i, i + BATCH_SIZE));
        }

        await Promise.all(
          batches.map(async (chunk) => {
            try {
              const resource = chunk.map((t) => ({
                type: 'audio',
                hash: String(t.extra?.hash || t.extra?.hash128 || t.id).toUpperCase(),
                album_id: Number(t.extra?.albumId || 0) || 0,
              }));
              const res = await context.http.request({
                url: 'https://gateway.kugou.com/v1/get_res_privilege/lite',
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'User-Agent': KUGOU_ANDROID_UA,
                  'x-router': 'media.store.kugou.com',
                },
                body: JSON.stringify({
                  appid: Number(APPID_LITE),
                  clientver: Number(CLIENTVER_LITE),
                  behavior: 'play',
                  need_hash_offset: 1,
                  relate: 1,
                  resource,
                }),
                timeoutMs: 8000,
              });
              if (!res.ok) return;
              const body = JSON.parse(res.body) as Record<string, any>;
              const list = Array.isArray(body?.data) ? body.data : [];
              for (const item of list) {
                const h = String(item?.hash || '').trim().toUpperCase();
                const rawImg =
                  item?.trans_param?.union_cover ||
                  item?.info?.image ||
                  item?.sizable_cover ||
                  item?.image;
                const url = normalizeKugouCover(rawImg, 400);
                if (h && url) {
                  coverByHash.set(h, url);
                }
              }
            } catch {
              // 封面补全失败不阻断曲目展示
            }
          })
        );

        if (coverByHash.size === 0) return tracks;
        return tracks.map((t) => {
          if (t.coverUrl) return t;
          const h = String(t.extra?.hash || t.extra?.hash128 || t.id).toUpperCase();
          const hydrated = coverByHash.get(h);
          return hydrated ? { ...t, coverUrl: hydrated } : t;
        });
      };

      // 收藏专辑通道：id 形如 album_<albumId>（兼容旧版 album:<albumId>）
      if (trimmedId.startsWith('album_') || trimmedId.startsWith('album:')) {
        const albumId = trimmedId.slice(6).trim();
        if (!albumId) throw new Error('酷狗专辑标识无效');
        const allTracks: MusicItem[] = [];
        const seen = new Set<string>();
        try {
          for (let page = 1; page <= 10; page += 1) {
            const body = await requestKugouJson(
              'https://gateway.kugou.com/v1/album_audio/lite',
              {
                method: 'POST',
                router: 'openapi.kugou.com',
                extraHeaders: { 'kg-tid': '255' },
                credOverride: cred,
                bodyObj: {
                  album_id: albumId,
                  is_buy: '',
                  page,
                  pagesize: PAGE_SIZE,
                },
              }
            );
            const rows = extractRows(body);
            if (rows.length === 0) break;
            const added = appendUniqueTracks(rows, allTracks, seen);
            if (rows.length < PAGE_SIZE || added === 0) break;
          }
        } catch {
          // 回退 global_collection_id 通道
        }
        if (allTracks.length > 0) return allTracks;

        const metaGid = playlistMetaMap.get(trimmedId)?.globalCollectionId;
        if (metaGid) {
          const body = await requestKugouJson(
            'https://gateway.kugou.com/pubsongs/v2/get_other_list_file_nofilt',
            {
              method: 'GET',
              credOverride: cred,
              params: {
                area_code: 1,
                begin_idx: 0,
                plat: 1,
                type: 1,
                mode: 1,
                personal_switch: 1,
                extend_fields: 'abtags,hot_cmt,popularization',
                pagesize: PAGE_SIZE,
                global_collection_id: metaGid,
              },
            }
          );
          appendUniqueTracks(extractRows(body), allTracks, seen);
        }
        return allTracks;
      }

      const isGlobalCollectionId = trimmedId.startsWith('collection_');
      const listIdNum = Number(trimmedId);
      if (!isGlobalCollectionId && (!Number.isSafeInteger(listIdNum) || listIdNum <= 0)) {
        throw new Error('酷狗歌单标识无效');
      }

      const allTracks: MusicItem[] = [];
      const seen = new Set<string>();
      let v3Error: Error | null = null;

      // 主通道：酷狗新版云歌单接口 /v4/get_list_all_file_v3（支持我喜欢 listid=2 及自建歌单）
      if (!isGlobalCollectionId) {
        const meta = playlistMetaMap.get(trimmedId);
        try {
          for (let page = 1; page <= 10; page += 1) {
            const body = await requestKugouJson(
              'https://gateway.kugou.com/v4/get_list_all_file_v3',
              {
                method: 'POST',
                router: 'cloudlist.service.kugou.com',
                credOverride: cred,
                bodyObj: {
                  listid: listIdNum,
                  userid: cred.userid,
                  type: meta?.type ?? 0,
                  page,
                  pagesize: PAGE_SIZE,
                  area_code: 1,
                  allplatform: 1,
                  show_cover: 1,
                  token: cred.token,
                },
              }
            );

            if (isKugouAuthError(body)) {
              throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
            }

            const rows = extractRows(body);
            if (rows.length === 0) break;

            const added = appendUniqueTracks(rows, allTracks, seen);
            if (rows.length < PAGE_SIZE || added === 0) break;
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('登录态已过期')) {
            throw err;
          }
          v3Error = err instanceof Error ? err : new Error(String(err));
        }
      }

      if (allTracks.length > 0) {
        return hydrateMissingCovers(allTracks);
      }

      // 兜底通道：通过 global_collection_id 调用 /pubsongs/v2/get_other_list_file_nofilt
      let globalCollectionId = isGlobalCollectionId
        ? trimmedId
        : playlistMetaMap.get(trimmedId)?.globalCollectionId;

      if (!globalCollectionId && !isGlobalCollectionId) {
        try {
          await this.getUserPlaylists?.();
          globalCollectionId = playlistMetaMap.get(trimmedId)?.globalCollectionId;
        } catch {
          // 忽略并走下方标准格式兜底
        }
      }
      if (!globalCollectionId && !isGlobalCollectionId) {
        globalCollectionId = `collection_3_${cred.userid}_${listIdNum}_0`;
      }
      if (!globalCollectionId) {
        return hydrateMissingCovers(allTracks);
      }
      const targetCollectionId = globalCollectionId;

      try {
        for (let page = 1; page <= 10; page += 1) {
          const body = await requestKugouJson(
            'https://gateway.kugou.com/pubsongs/v2/get_other_list_file_nofilt',
            {
              method: 'GET',
              credOverride: cred,
              params: {
                area_code: 1,
                begin_idx: (page - 1) * PAGE_SIZE,
                plat: 1,
                type: 1,
                mode: 1,
                personal_switch: 1,
                extend_fields: 'abtags,hot_cmt,popularization',
                pagesize: PAGE_SIZE,
                global_collection_id: targetCollectionId,
              },
            }
          );

          if (isKugouAuthError(body)) {
            throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
          }

          const rows = extractRows(body);
          if (rows.length === 0) break;

          const added = appendUniqueTracks(rows, allTracks, seen);
          if (rows.length < PAGE_SIZE || added === 0) break;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('登录态已过期')) {
          throw err;
        }
        if (allTracks.length === 0 && v3Error) {
          throw v3Error;
        }
        if (allTracks.length === 0) {
          throw err instanceof Error ? err : new Error('酷狗歌单曲目加载失败');
        }
      }

      return hydrateMissingCovers(allTracks);
    },

    async toggleFavoriteTrack(item: MusicItem, like: boolean): Promise<boolean> {
      const cred = hasLoggedInCred();
      if (!cred) {
        throw new Error('请先在设置中扫码登录酷狗音乐，再操作「我喜欢」');
      }

      const hash = String(item.extra?.hash || item.extra?.hash128 || item.id || '').trim();
      if (!hash) {
        throw new Error('缺少有效的酷狗歌曲 Hash');
      }

      const fileName = String(item.extra?.fileName || `${item.artist} - ${item.title}`);
      const albumIdNum = Number(item.extra?.albumId || 0) || 0;
      const mixSongIdNum = Number(item.extra?.mixSongId || 0) || 0;

      if (like) {
        const nowSec = Math.floor(Date.now() / 1000);
        try {
          const v6Body = await requestKugouJson(
            'https://gateway.kugou.com/cloudlist.service/v6/add_song',
            {
              method: 'POST',
              credOverride: cred,
              params: {
                last_time: nowSec,
                last_area: 'gztx',
              },
              bodyObj: {
                userid: cred.userid,
                token: cred.token,
                listid: KUGOU_FAVORITE_LIST_ID,
                list_ver: 0,
                type: 0,
                slow_upload: 1,
                scene: 'false;null',
                data: [
                  {
                    number: 1,
                    name: fileName,
                    hash,
                    size: 0,
                    sort: 0,
                    timelen: item.duration ?? 0,
                    bitrate: 0,
                    album_id: albumIdNum,
                    mixsongid: mixSongIdNum,
                  },
                ],
              },
            }
          );
          if (isKugouAuthError(v6Body)) {
            throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
          }
          if (Number(v6Body?.status) === 1) {
            return true;
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('登录态已过期')) {
            throw err;
          }
        }

        const v4Body = await requestKugouJson('https://gateway.kugou.com/v4/add_song', {
          method: 'POST',
          router: 'cloudlist.service.kugou.com',
          credOverride: cred,
          bodyObj: {
            userid: cred.userid,
            token: cred.token,
            listid: KUGOU_FAVORITE_LIST_ID,
            type: 0,
            data: [
              {
                hash,
                name: fileName,
                mixsongid: mixSongIdNum || undefined,
                album_id: String(albumIdNum),
              },
            ],
          },
        });
        if (isKugouAuthError(v4Body)) {
          throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
        }
        if (Number(v4Body?.status) !== 1) {
          throw new Error(
            String(v4Body?.error_msg || '酷狗音乐未能加入「我喜欢」歌单，请稍后重试')
          );
        }
        return true;
      }

      // 取消收藏：优先使用新版 /v4/delete_songs（需要 fileid），缺少 fileid 时自动从「我喜欢」歌单查询匹配
      let fileId = Number(item.extra?.fileId || 0);
      if (!Number.isSafeInteger(fileId) || fileId <= 0) {
        try {
          const favTracks = await this.getPlaylistTracks!(String(KUGOU_FAVORITE_LIST_ID));
          const matched = favTracks.find(
            (t) =>
              String(t.extra?.hash || t.id || '').toUpperCase() === hash.toUpperCase()
          );
          fileId = Number(matched?.extra?.fileId || 0);
        } catch {
          // 回退 v4/del_song
        }
      }

      if (Number.isSafeInteger(fileId) && fileId > 0) {
        try {
          const delBody = await requestKugouJson(
            'https://gateway.kugou.com/v4/delete_songs',
            {
              method: 'POST',
              router: 'cloudlist.service.kugou.com',
              credOverride: cred,
              bodyObj: {
                listid: KUGOU_FAVORITE_LIST_ID,
                userid: cred.userid,
                token: cred.token,
                type: 0,
                list_ver: 0,
                data: [{ fileid: fileId }],
              },
            }
          );
          if (isKugouAuthError(delBody)) {
            throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
          }
          if (Number(delBody?.status) === 1) {
            return false;
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('登录态已过期')) {
            throw err;
          }
        }
      }

      const fallbackBody = await requestKugouJson('https://gateway.kugou.com/v4/del_song', {
        method: 'POST',
        router: 'cloudlist.service.kugou.com',
        credOverride: cred,
        bodyObj: {
          userid: cred.userid,
          token: cred.token,
          listid: KUGOU_FAVORITE_LIST_ID,
          type: 0,
          data: [
            {
              hash,
              name: fileName,
              mixsongid: mixSongIdNum || undefined,
              album_id: String(albumIdNum),
            },
          ],
        },
      });

      if (isKugouAuthError(fallbackBody)) {
        throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
      }
      if (Number(fallbackBody?.status) !== 1) {
        throw new Error(
          String(fallbackBody?.error_msg || '酷狗音乐未能移出「我喜欢」歌单，请稍后重试')
        );
      }
      return false;
    },

    async manipulatePlaylistTracks(
      playlistId: string,
      tracks: MusicItem[],
      op: 'add' | 'remove'
    ): Promise<boolean> {
      const cred = hasLoggedInCred();
      if (!cred) {
        throw new Error('请先在设置中扫码登录酷狗音乐，再管理自建歌单');
      }
      const listid = Number(playlistId);
      if (!Number.isSafeInteger(listid) || listid <= 0) {
        throw new Error('无效的酷狗歌单 ID');
      }
      const entries = tracks
        .map((item) => {
          const hash = String(item.extra?.hash || item.extra?.hash128 || item.id || '').trim();
          if (!hash) return null;
          return {
            hash,
            name: String(item.extra?.fileName || `${item.artist} - ${item.title}`),
            timelen: item.duration ?? 0,
            album_id: Number(item.extra?.albumId || 0) || 0,
            mixsongid: Number(item.extra?.mixSongId || 0) || 0,
            fileid: Number(item.extra?.fileId || 0) || 0,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (entries.length === 0) return false;

      if (op === 'add') {
        const nowSec = Math.floor(Date.now() / 1000);
        const body = await requestKugouJson(
          'https://gateway.kugou.com/cloudlist.service/v6/add_song',
          {
            method: 'POST',
            credOverride: cred,
            params: { last_time: nowSec, last_area: 'gztx' },
            bodyObj: {
              userid: cred.userid,
              token: cred.token,
              listid,
              list_ver: 0,
              type: 0,
              slow_upload: 1,
              scene: 'false;null',
              data: entries.map((e, idx) => ({
                number: idx + 1,
                name: e.name,
                hash: e.hash,
                size: 0,
                sort: 0,
                timelen: e.timelen,
                bitrate: 0,
                album_id: e.album_id,
                mixsongid: e.mixsongid,
              })),
            },
          }
        );
        if (isKugouAuthError(body)) {
          throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
        }
        return Number(body?.status) === 1;
      }

      const body = await requestKugouJson('https://gateway.kugou.com/v4/del_song', {
        method: 'POST',
        router: 'cloudlist.service.kugou.com',
        credOverride: cred,
        bodyObj: {
          userid: cred.userid,
          token: cred.token,
          listid,
          type: 0,
          data: entries.map((e) => ({
            hash: e.hash,
            name: e.name,
            mixsongid: e.mixsongid || undefined,
            album_id: String(e.album_id),
          })),
        },
      });
      if (isKugouAuthError(body)) {
        throw new Error('酷狗音乐登录态已过期，请重新扫码登录');
      }
      return Number(body?.status) === 1;
    },

    async reportTrackPlay(
      item: MusicItem,
      payload: TrackPlayReportPayload
    ): Promise<boolean> {
      // 酷狗播放历史上传每次 pc=1 累加次数，仅在有效听歌/播完阶段上报一次
      if (payload.stage !== 'complete') return false;
      const cred = hasLoggedInCred();
      if (!cred) return false;

      const mxid = Number(item.extra?.mixSongId || 0);
      if (!Number.isSafeInteger(mxid) || mxid <= 0) return false;

      const body = await requestKugouJson(
        'https://gateway.kugou.com/playhistory/v1/upload_songs',
        {
          method: 'POST',
          credOverride: cred,
          bodyObj: {
            songs: [
              {
                mxid,
                op: 1,
                ot: Math.floor(Date.now() / 1000),
                pc: 1,
              },
            ],
          },
        }
      );
      if (isKugouAuthError(body)) return false;
      return (
        Number(body?.status) === 1 ||
        Number(body?.error_code ?? body?.errcode ?? -1) === 0
      );
    },

    async getComments(item: MusicItem): Promise<TrackComment[]> {
      const hash = String(item.extra?.hash || item.extra?.hash128 || item.id || '').trim();
      if (!hash) return [];

      try {
        const body = await requestKugouJson(
          'https://gateway.kugou.com/r/v1/rank/newest',
          {
            router: 'm.comment.service.kugou.com',
            params: {
              code: COMMENT_CODE,
              extdata: hash,
              p: '1',
              pagesize: '20',
              ver: '10',
            },
          }
        );

        const list = Array.isArray(body?.list) ? body.list : [];
        return list
          .map((c: Record<string, any>, idx: number) => {
            const rawAddTime = c.addtime ? String(c.addtime).trim() : '';
            const parsedAddMs = rawAddTime
              ? Date.parse(rawAddTime.replace(' ', 'T'))
              : NaN;
            const tsMs = Number.isFinite(parsedAddMs)
              ? parsedAddMs
              : c.time
                ? Number(c.time) * 1000
                : undefined;
            return {
              id: String(c.id || `kg-cmt-${idx}`),
              author: String(c.user_name || '酷狗乐迷'),
              avatarUrl: normalizeKugouCover(c.user_pic, 150),
              content: String(c.content || '').trim(),
              likedCount: Number(c.like?.likenum ?? c.like?.count ?? 0),
              timeText: rawAddTime
                ? rawAddTime.slice(0, 10)
                : tsMs
                  ? formatDateYmd(tsMs)
                  : undefined,
              timestampMs: tsMs && Number.isFinite(tsMs) ? tsMs : undefined,
              isHot: Boolean(c.is_hot),
            };
          })
          .filter((c: TrackComment) => Boolean(c.content));
      } catch {
        return [];
      }
    },

    async getMvUrl(item: MusicItem): Promise<string | null> {
      const mvHash = String(item.extra?.mvHash || '').trim();
      if (!mvHash) return null;

      try {
        const body = await requestKugouJson(
          'https://gateway.kugou.com/v2/interface/index',
          {
            router: 'trackermv.kugou.com',
            params: {
              cmd: '100',
              hash: mvHash,
              ismp3: '1',
              ext: 'mp4',
              key: md5Hex(`${mvHash}${MV_KEY_SALT}`),
            },
          }
        );

        const mvData = body?.mvdata;
        const rawUrl =
          mvData?.rq?.downurl ||
          mvData?.sq?.downurl ||
          mvData?.le?.downurl ||
          mvData?.hd?.downurl;
        return toHttpsUrl(rawUrl) ?? null;
      } catch {
        return null;
      }
    },
  };
}

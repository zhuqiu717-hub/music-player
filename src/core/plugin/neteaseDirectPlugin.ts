import { mergeCookieStrings } from '@/core/plugin/pluginHttp';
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
} from '@/types/plugin';
import { encryptNeteaseWeapi } from './neteaseWeapiCrypto';

export const NETEASE_DIRECT_PLUGIN_ID = 'netease-music-direct';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// 严格对齐和音默认初始 Cookie（不伪造 NMTID，让服务端在 unikey 响应中自然签发真实 NMTID）
const DEFAULT_COOKIE = 'os=pc; appver=3.0.18';

interface ActiveNeteaseQrSession {
  key: string;
  cookie: string;
  expiresAt: number;
  exchanging?: Promise<PluginQrPollResult>;
}

function formatDateYmd(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extractCookieValue(cookieStr: string, key: string): string {
  for (const part of String(cookieStr || '').split(';')) {
    const trimmed = part.trim();
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    if (trimmed.slice(0, idx).trim() === key) {
      return trimmed.slice(idx + 1).trim();
    }
  }
  return '';
}

function toHttpsUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed.replace(/^http:\/\//i, 'https://');
}

function mapNeteaseQuality(quality?: string): Array<{ level: string; encodeType: string }> {
  if (quality === 'lossless') {
    return [
      { level: 'lossless', encodeType: 'flac' },
      { level: 'exhigh', encodeType: 'mp3' },
      { level: 'standard', encodeType: 'mp3' },
    ];
  }
  if (quality === 'high') {
    return [
      { level: 'exhigh', encodeType: 'mp3' },
      { level: 'standard', encodeType: 'mp3' },
    ];
  }
  return [{ level: 'standard', encodeType: 'mp3' }];
}

function isAuthExpiredError(err: unknown): boolean {
  return err instanceof Error && (err as Error & { isAuthError?: boolean }).isAuthError === true;
}

function normalizeNeteaseSong(raw: Record<string, any>): MusicItem {
  const id = String(raw.id || '');
  const artistsRaw = raw.ar || raw.artists || [];
  const artist = Array.isArray(artistsRaw)
    ? artistsRaw.map((a: any) => a?.name).filter(Boolean).join(' / ')
    : '未知歌手';
  const albumObj = raw.al || raw.album;
  const durationMs = Number(raw.dt || raw.duration || 0);

  return {
    id,
    pluginId: NETEASE_DIRECT_PLUGIN_ID,
    title: String(raw.name || '未命名歌曲'),
    artist: artist || '未知歌手',
    album: albumObj?.name ? String(albumObj.name) : undefined,
    coverUrl: toHttpsUrl(albumObj?.picUrl),
    duration: durationMs > 0 ? durationMs : undefined,
    extra: {
      songId: id,
      albumId: albumObj?.id,
      mvId: Number(raw.mv || raw.mvid || 0),
    },
  };
}

/**
 * 内置「网易云音乐（端侧直连）」音源插件（100% 对齐和音 Harmony weapi 架构）：
 * - 全程走 POST https://music.163.com/weapi/<path>（双重 AES-128-CBC + 无填充 RSA-1024）；
 * - 扫码登录：weapi/login/qrcode/unikey (type:3) -> 携带服务端下发真实 NMTID 轮询 weapi/login/qrcode/client/login (type:3) -> 803 提取 MUSIC_U -> weapi/nuser/account/get；
 * - 业务直连：user/playlist、v6/playlist/detail + v3/song/detail、cloudsearch/pc、song/lyric、song/enhance/player/url/v1、评论区与 MV。
 */
export function createNeteaseDirectPlugin(context: PluginRuntimeContext): MusicPlugin {
  const activeQrSessions = new Map<string, ActiveNeteaseQrSession>();

  async function callWeapi(
    path: string,
    payload: Record<string, unknown> = {},
    cookieOverride?: string
  ): Promise<{ body: Record<string, any>; cookie: string }> {
    const baseCookie =
      (cookieOverride ?? context.getConfigValue('cookie') ?? '').trim() || DEFAULT_COOKIE;
    const csrfToken = extractCookieValue(baseCookie, '__csrf');
    const encrypted = encryptNeteaseWeapi({
      ...payload,
      csrf_token: csrfToken,
    });

    const formBody =
      `params=${encodeURIComponent(encrypted.params)}&encSecKey=${encodeURIComponent(encrypted.encSecKey)}`;

    const res = await context.http.request({
      url: `https://music.163.com/weapi/${path}`,
      method: 'POST',
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://music.163.com/',
        Origin: 'https://music.163.com',
        Cookie: baseCookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formBody,
    });

    if (!res.ok) {
      throw new Error(res.error || `网易云音乐接口返回 HTTP ${res.status}`);
    }

    let body: Record<string, any>;
    try {
      body = JSON.parse(res.body);
    } catch {
      throw new Error('网易云音乐返回了非 JSON 响应');
    }

    if (body.code === 301) {
      const err = new Error('网易云音乐登录态已过期，请重新扫码登录') as Error & {
        isAuthError?: boolean;
      };
      err.isAuthError = true;
      throw err;
    }
    if (![200, 800, 801, 802, 803].includes(Number(body.code))) {
      throw new Error(`网易云音乐暂时无法完成请求（${Number(body.code) || '未知'}）`);
    }

    const incomingParts: string[] = [];
    if (Array.isArray(res.setCookies) && res.setCookies.length > 0) {
      incomingParts.push(...res.setCookies);
    } else if (res.setCookie) {
      incomingParts.push(res.setCookie);
    }
    if (typeof body.cookie === 'string' && body.cookie.trim()) {
      incomingParts.push(body.cookie);
    }
    const mergedCookie =
      incomingParts.length > 0
        ? mergeCookieStrings(baseCookie, incomingParts)
        : baseCookie;

    return { body, cookie: mergedCookie };
  }

  async function fetchProfile(cookie: string): Promise<PluginAccountProfile> {
    const { body } = await callWeapi('nuser/account/get', {}, cookie);
    const userId = body?.profile?.userId;
    if (!userId || !body?.account) {
      throw new Error('网易云音乐登录态已失效，请重新扫码登录');
    }
    return {
      uid: String(userId),
      nickname: String(body.profile.nickname || '网易云用户'),
      avatarUrl: toHttpsUrl(body.profile.avatarUrl),
    };
  }

  function hasValidCookie(): string | null {
    const cookie = (context.getConfigValue('cookie') || '').trim();
    if (!cookie || !extractCookieValue(cookie, 'MUSIC_U')) return null;
    return cookie;
  }

  return {
    id: NETEASE_DIRECT_PLUGIN_ID,
    name: '网易云音乐（端侧直连）',
    version: '1.0.0',
    configSchema: [
      {
        key: 'uid',
        label: '用户 UID（扫码后自动填充）',
        type: 'text',
        placeholder: '扫码登录自动获取',
      },
      {
        key: 'cookie',
        label: '网易云 Cookie（扫码后自动填充）',
        type: 'password',
        placeholder: 'MUSIC_U=...; __csrf=...',
      },
    ],

    auth: {
      async startQrLogin(): Promise<PluginQrLoginSession> {
        activeQrSessions.clear();
        const { body, cookie } = await callWeapi(
          'login/qrcode/unikey',
          { type: 3 },
          DEFAULT_COOKIE
        );
        const unikey = String(body.unikey || body.data?.unikey || '');
        if (!unikey) {
          throw new Error('网易云音乐未返回有效二维码，请重试');
        }

        const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(unikey)}`;
        activeQrSessions.set(unikey, {
          key: unikey,
          cookie,
          expiresAt: Date.now() + 180_000,
        });

        return {
          qrKey: unikey,
          qrUrl,
          tip: '使用手机网易云音乐 App 扫一扫，并在手机上确认登录',
        };
      },

      async pollQrLogin(qrKey: string): Promise<PluginQrPollResult> {
        const session = activeQrSessions.get(qrKey);
        if (!session) {
          return { status: 'expired', message: '二维码会话不存在或已取消' };
        }
        // 若正在进行 803 登录态交换，直接复用同一 Promise，防止慢网轮询误判已过期
        if (session.exchanging) {
          return session.exchanging;
        }
        if (Date.now() >= session.expiresAt) {
          activeQrSessions.delete(qrKey);
          return { status: 'expired', message: '二维码已过期，请刷新' };
        }

        const { body, cookie } = await callWeapi(
          'login/qrcode/client/login',
          { key: session.key, type: 3 },
          session.cookie
        );
        session.cookie = cookie;

        const code = Number(body.code);
        if (code === 800) {
          activeQrSessions.delete(qrKey);
          return { status: 'expired', message: '二维码已过期，请刷新' };
        }
        if (code === 801) {
          return { status: 'waiting' };
        }
        if (code === 802) {
          return { status: 'scanned', message: '已扫码，请在手机网易云音乐上确认登录…' };
        }
        if (code !== 803) {
          return { status: 'error', message: `网易云返回无法识别的扫码状态（${code}）` };
        }

        if (!extractCookieValue(cookie, 'MUSIC_U')) {
          activeQrSessions.delete(qrKey);
          return { status: 'error', message: '网易云登录凭证（MUSIC_U）未返回，请刷新二维码重试' };
        }

        const exchangeTask = (async (): Promise<PluginQrPollResult> => {
          let profile: PluginAccountProfile = { uid: '', nickname: '网易云用户' };
          try {
            profile = await fetchProfile(cookie);
          } catch {
            // 弱网环境下拿到有效 MUSIC_U 后不丢弃登录态，后续拉歌单时自动补拉 uid
          }
          activeQrSessions.delete(qrKey);
          return {
            status: 'confirmed',
            credential: {
              ...(profile.uid ? { uid: profile.uid } : {}),
              cookie,
            },
            profile,
          };
        })();
        session.exchanging = exchangeTask;
        return exchangeTask;
      },

      cancelQrLogin(qrKey: string) {
        activeQrSessions.delete(qrKey);
      },

      async validateCredential(credential: Record<string, string>) {
        const cookie = (credential.cookie || '').trim();
        if (!cookie || !extractCookieValue(cookie, 'MUSIC_U')) {
          return { valid: false };
        }
        try {
          const profile = await fetchProfile(cookie);
          return { valid: true, profile };
        } catch (err) {
          // 仅明确鉴权失效返回 valid:false；网络异常向上抛出以防误报“已过期”
          if (isAuthExpiredError(err)) {
            return { valid: false };
          }
          throw err;
        }
      },
    },

    async search(query: string, page = 1): Promise<MusicItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];
      const { body } = await callWeapi('cloudsearch/pc', {
        s: keyword,
        type: 1,
        limit: 30,
        offset: (page - 1) * 30,
        total: true,
      });
      const songs = body?.result?.songs;
      if (!Array.isArray(songs)) return [];
      return songs
        .map((s: Record<string, any>) => normalizeNeteaseSong(s))
        .filter((item) => Boolean(item.id));
    },

    async getMediaSource(item: MusicItem, quality?: string): Promise<MediaSourceResult> {
      const songId = Number(item.extra?.songId || item.id);
      if (!Number.isSafeInteger(songId) || songId <= 0) {
        throw new Error('缺少有效的网易云歌曲 ID');
      }
      const cookie = hasValidCookie();
      if (!cookie) {
        throw new Error('请先在设置中扫码登录网易云音乐');
      }

      const tiers = mapNeteaseQuality(quality);
      let sawRestricted = false;
      for (const tier of tiers) {
        const { body } = await callWeapi(
          'song/enhance/player/url/v1',
          {
            ids: JSON.stringify([songId]),
            level: tier.level,
            encodeType: tier.encodeType,
          },
          cookie
        );

        const entry = body?.data?.[0];
        if (
          entry?.freeTrialInfo ||
          entry?.code === 403 ||
          (entry && !entry.url && [1, 4].includes(Number(entry.fee)))
        ) {
          sawRestricted = true;
          continue;
        }

        const mediaUrl = toHttpsUrl(entry?.url);
        if (mediaUrl) {
          return {
            url: mediaUrl,
            headers: {
              Referer: 'https://music.163.com/',
              'User-Agent': DESKTOP_UA,
            },
          };
        }
      }

      if (sawRestricted) {
        throw new Error('此歌曲当前无法完整播放，可能需要会员或受到平台版权限制');
      }
      throw new Error('网易云音乐未返回可用播放地址，请稍后重试');
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const songId = Number(item.extra?.songId || item.id);
      if (!Number.isSafeInteger(songId) || songId <= 0) {
        return {};
      }

      try {
        const { body } = await callWeapi('song/lyric', {
          id: songId,
          lv: -1,
          tv: -1,
          rv: -1,
          yv: -1,
        });

        if (body?.nolyric || body?.pureMusic) {
          return { isInstrumental: true };
        }
        const original = String(body?.lrc?.lyric || '').trim();
        const translation = String(
          body?.tlyric?.lyric || body?.ytlrc?.lyric || ''
        ).trim();
        const romanization = String(
          body?.romalrc?.lyric || body?.yromalrc?.lyric || ''
        ).trim();
        const yrc = String(body?.yrc?.lyric || '').trim();
        if (!original && !yrc) return {};

        return {
          original: original || undefined,
          translation: translation || undefined,
          romanization: romanization || undefined,
          yrc: yrc || undefined,
        };
      } catch {
        return {};
      }
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      const cookie = hasValidCookie();
      if (!cookie) return [];

      let uid = (context.getConfigValue('uid') || '').trim();
      if (!uid) {
        const profile = await fetchProfile(cookie);
        uid = profile.uid;
      }

      const playlists: PlaylistItem[] = [];
      const seenIds = new Set<string>();
      for (let offset = 0; offset < 2000; offset += 100) {
        const { body } = await callWeapi(
          'user/playlist',
          { uid, offset, limit: 100, includeVideo: false },
          cookie
        );
        const list = body?.playlist;
        if (!Array.isArray(list) || list.length === 0) break;

        let addedInPage = 0;
        for (const pl of list) {
          const id = String(pl.id || '');
          if (!id || seenIds.has(id)) continue;
          seenIds.add(id);
          addedInPage += 1;
          const isCreated = String(pl.creator?.userId || '') === uid;
          // 仅本人创建的 specialType=5 歌单才是「我喜欢」，避免误把收藏他人的“我喜欢”归类错
          const isFav = isCreated && Number(pl.specialType) === 5;
          playlists.push({
            id,
            pluginId: NETEASE_DIRECT_PLUGIN_ID,
            name: String(pl.name || '网易云歌单'),
            description: pl.description ? String(pl.description) : undefined,
            coverUrl: toHttpsUrl(pl.coverImgUrl),
            trackCount: Number(pl.trackCount || 0) || undefined,
            category: isFav ? 'favorite' : isCreated ? 'created' : 'collected',
          });
        }

        if (!body.more || addedInPage === 0) break;
      }

      return playlists;
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      const id = Number(playlistId);
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error('网易云歌单标识无效');
      }
      const cookie = hasValidCookie() || DEFAULT_COOKIE;
      const { body } = await callWeapi('v6/playlist/detail', { id, n: 5000, s: 0 }, cookie);
      const trackIds: number[] = Array.isArray(body?.playlist?.trackIds)
        ? body.playlist.trackIds.map((t: any) => Number(t?.id)).filter((n: number) => n > 0)
        : [];

      // 先复用 v6/playlist/detail 已带回的完整曲目，只补拉缺失 ID
      const byId = new Map<string, MusicItem>();
      if (Array.isArray(body?.playlist?.tracks)) {
        for (const s of body.playlist.tracks) {
          const mapped = normalizeNeteaseSong(s);
          if (mapped.id) byId.set(mapped.id, mapped);
        }
      }

      if (trackIds.length === 0) {
        return Array.from(byId.values());
      }

      const missingIds = trackIds.filter((tid) => !byId.has(String(tid)));
      if (missingIds.length > 0) {
        const batches: number[][] = [];
        for (let i = 0; i < missingIds.length; i += 500) {
          batches.push(missingIds.slice(i, i + 500));
        }

        // 受控并发（最多 3 路）大幅提速大歌单加载，彻底避免 15s 超时
        const CONCURRENCY = 3;
        for (let i = 0; i < batches.length; i += CONCURRENCY) {
          const slice = batches.slice(i, i + CONCURRENCY);
          const responses = await Promise.all(
            slice.map((ids) =>
              callWeapi(
                'v3/song/detail',
                { c: JSON.stringify(ids.map((songId) => ({ id: songId }))) },
                cookie
              )
            )
          );
          for (const { body: detail } of responses) {
            if (Array.isArray(detail?.songs)) {
              for (const s of detail.songs) {
                const mapped = normalizeNeteaseSong(s);
                if (mapped.id) byId.set(mapped.id, mapped);
              }
            }
          }
        }
      }

      const ordered: MusicItem[] = [];
      const seen = new Set<string>();
      for (const tid of trackIds) {
        const key = String(tid);
        if (seen.has(key)) continue;
        const found = byId.get(key);
        if (found) {
          seen.add(key);
          ordered.push(found);
        }
      }
      return ordered;
    },

    async getComments(item: MusicItem): Promise<TrackComment[]> {
      const songId = Number(item.extra?.songId || item.id);
      if (!Number.isSafeInteger(songId) || songId <= 0) return [];

      const { body } = await callWeapi(`v1/resource/comments/R_SO_4_${songId}`, {
        rid: `R_SO_4_${songId}`,
        offset: 0,
        total: true,
        limit: 20,
      });

      const hotList: any[] = Array.isArray(body?.hotComments) ? body.hotComments : [];
      const newList: any[] = Array.isArray(body?.comments) ? body.comments : [];
      const merged = [
        ...hotList.map((c) => ({ ...c, __hot: true })),
        ...newList.map((c) => ({ ...c, __hot: false })),
      ];
      const seen = new Set<string>();
      const result: TrackComment[] = [];

      for (const c of merged) {
        const id = String(c.commentId || '');
        const content = String(c.content || '').trim();
        if (!id || !content || seen.has(id)) continue;
        seen.add(id);
        result.push({
          id,
          author: String(c.user?.nickname || '云村用户'),
          avatarUrl: toHttpsUrl(c.user?.avatarUrl),
          content,
          likedCount: Number(c.likedCount || 0),
          timeText:
            c.timeStr ||
            (c.time ? formatDateYmd(Number(c.time)) : undefined),
          isHot: Boolean(c.__hot),
        });
      }
      return result.slice(0, 30);
    },

    async getMvUrl(item: MusicItem): Promise<string | null> {
      const mvId = Number(item.extra?.mvId || 0);
      if (!Number.isSafeInteger(mvId) || mvId <= 0) return null;
      for (const resolution of [1080, 720, 480]) {
        try {
          const { body } = await callWeapi('song/enhance/play/mv/url', {
            id: mvId,
            r: resolution,
          });
          const directUrl = toHttpsUrl(body?.data?.url);
          if (directUrl) return directUrl;
        } catch {
          // 继续尝试更低清晰度
        }
      }
      return `https://music.163.com/#/mv?id=${mvId}`;
    },
  };
}

import { mergeCookieStrings } from '@/core/plugin/pluginHttp';
import {
  extractCookieValue,
  formatDateYmd,
  toHttpsUrl,
} from '@/utils/mediaHelpers';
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
import { encryptNeteaseEapi, encryptNeteaseWeapi } from './neteaseWeapiCrypto';

export const NETEASE_DIRECT_PLUGIN_ID = 'netease-music-direct';
export const NETEASE_DAILY_30_PLAYLIST_ID = 'netease-daily-30';
export const NETEASE_HEART_PLAYLIST_ID = 'netease-heart-recommend';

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

  async function fetchRadioBatch(
    cookie: string,
    rounds = 4,
    targetCount = 15
  ): Promise<MusicItem[]> {
    const collected: MusicItem[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < rounds; i += 1) {
      if (collected.length >= targetCount) break;
      try {
        const { body } = await callWeapi('v1/radio/get', {}, cookie);
        const list = Array.isArray(body?.data) ? body.data : [];
        let added = 0;
        for (const raw of list) {
          const mapped = normalizeNeteaseSong(raw);
          if (!mapped.id || seen.has(mapped.id)) continue;
          seen.add(mapped.id);
          collected.push(mapped);
          added += 1;
        }
        if (added === 0) break;
      } catch {
        break;
      }
    }
    return collected;
  }

  async function fetchDailySongsRaw(cookie: string): Promise<MusicItem[]> {
    const collected: MusicItem[] = [];
    const seen = new Set<string>();

    const appendSong = (raw: Record<string, any>, reason?: string) => {
      const mapped = normalizeNeteaseSong(raw);
      if (!mapped.id || seen.has(mapped.id)) return;
      seen.add(mapped.id);
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (cleanReason) {
        mapped.extra = {
          ...(mapped.extra ?? {}),
          recommendReason: cleanReason,
        };
      }
      collected.push(mapped);
    };

    try {
      const { body } = await callWeapi('v3/discovery/recommend/songs', {}, cookie);
      const reasonMap = new Map<string, string>();
      const reasonEntries = body?.data?.recommendReasons;
      if (Array.isArray(reasonEntries)) {
        for (const entry of reasonEntries) {
          const sid = String(entry?.songId || '');
          const reason = String(entry?.reason || '').trim();
          if (sid && reason) reasonMap.set(sid, reason);
        }
      }
      const dailySongs = Array.isArray(body?.data?.dailySongs)
        ? body.data.dailySongs
        : [];
      for (const s of dailySongs) {
        const sid = String(s?.id || '');
        appendSong(s, s?.reason || reasonMap.get(sid));
      }
    } catch (err) {
      if (isAuthExpiredError(err)) throw err;
    }

    if (collected.length === 0) {
      try {
        const { body } = await callWeapi(
          'v1/discovery/recommend/songs',
          { total: true },
          cookie
        );
        const recommendList = Array.isArray(body?.recommend)
          ? body.recommend
          : Array.isArray(body?.data?.dailySongs)
            ? body.data.dailySongs
            : [];
        for (const s of recommendList) {
          appendSong(s, s?.reason);
        }
      } catch (err) {
        if (isAuthExpiredError(err)) throw err;
      }
    }

    return collected;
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
            expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
          };
        })();
        session.exchanging = exchangeTask;
        return exchangeTask;
      },

      cancelQrLogin(qrKey: string) {
        activeQrSessions.delete(qrKey);
      },

      async refreshCredential(credential: Record<string, string>) {
        const cookie = (credential.cookie || '').trim();
        if (!cookie || !extractCookieValue(cookie, 'MUSIC_U')) {
          return null;
        }
        try {
          const { cookie: refreshedCookie } = await callWeapi('login/refresh', {}, cookie);
          if (!extractCookieValue(refreshedCookie, 'MUSIC_U')) {
            return null;
          }
          return {
            credential: {
              ...credential,
              cookie: refreshedCookie,
            },
            expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
          };
        } catch {
          return null;
        }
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

    async searchAlbums(query: string, page = 1): Promise<PlaylistItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];
      const { body } = await callWeapi('cloudsearch/pc', {
        s: keyword,
        type: 10,
        limit: 24,
        offset: (page - 1) * 24,
        total: true,
      });
      const albums = body?.result?.albums;
      if (!Array.isArray(albums)) return [];
      const results: PlaylistItem[] = [];
      const seen = new Set<string>();
      for (const alb of albums) {
        const rawId = String(alb?.id || '').trim();
        if (!rawId) continue;
        const itemId = `album_${rawId}`;
        if (seen.has(itemId)) continue;
        seen.add(itemId);
        const artistNames = Array.isArray(alb?.artists)
          ? alb.artists
              .map((a: any) => a?.name)
              .filter(Boolean)
              .join(' / ')
          : String(alb?.artist?.name || '');
        const pubTime = alb?.publishTime ? formatDateYmd(Number(alb.publishTime)) : '';
        results.push({
          id: itemId,
          pluginId: NETEASE_DIRECT_PLUGIN_ID,
          name: String(alb?.name || '网易云专辑'),
          coverUrl: toHttpsUrl(alb?.picUrl || alb?.blurPicUrl),
          trackCount: Number(alb?.size || 0) || undefined,
          category: 'album',
          description: [artistNames, pubTime].filter(Boolean).join(' · ') || undefined,
        });
      }
      return results;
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

      // 同步网易云收藏的专辑（隔离异常，避免影响歌单同步）
      try {
        for (let offset = 0; offset < 500; offset += 100) {
          const { body: albumBody } = await callWeapi(
            'album/sublist',
            { limit: 100, offset, total: true },
            cookie
          );
          const albums = Array.isArray(albumBody?.data) ? albumBody.data : [];
          if (albums.length === 0) break;

          let addedAlbums = 0;
          for (const alb of albums) {
            const rawId = String(alb?.id || '').trim();
            if (!rawId) continue;
            const itemId = `album_${rawId}`;
            if (seenIds.has(itemId)) continue;
            seenIds.add(itemId);
            addedAlbums += 1;

            const artistNames = Array.isArray(alb?.artists)
              ? alb.artists
                  .map((a: any) => a?.name)
                  .filter(Boolean)
                  .join(' / ')
              : '';
            playlists.push({
              id: itemId,
              pluginId: NETEASE_DIRECT_PLUGIN_ID,
              name: String(alb?.name || '网易云专辑'),
              description: artistNames || undefined,
              coverUrl: toHttpsUrl(alb?.picUrl || alb?.blurPicUrl),
              trackCount: Number(alb?.size || 0) || undefined,
              category: 'album',
            });
          }

          if (!albumBody?.hasMore || addedAlbums === 0) break;
        }
      } catch {
        // 收藏专辑异常不阻断歌单同步
      }

      return playlists;
    },

    async getDailyRecommendTracks(): Promise<MusicItem[]> {
      const cookie = hasValidCookie() || DEFAULT_COOKIE;
      const collected = await fetchDailySongsRaw(cookie);
      const seen = new Set(collected.map((t) => t.id));

      // 若日推列表不足 30 首，用网易云私人漫游补齐至 30 首，保证每日 30 首饱满体验
      if (collected.length < 30) {
        const radioExtra = await fetchRadioBatch(
          cookie,
          5,
          30 - collected.length + 4
        );
        for (const item of radioExtra) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          collected.push(item);
          if (collected.length >= 30) break;
        }
      }

      if (collected.length === 0) {
        throw new Error('暂时无法获取网易云每日推荐 30 首，请先扫码登录网易云音乐');
      }
      return collected.slice(0, 30);
    },

    async getDailySwipeTracks(firstPlay = true): Promise<MusicItem[]> {
      const cookie = hasValidCookie() || DEFAULT_COOKIE;
      const collected = await fetchRadioBatch(cookie, 4, 15);
      const seen = new Set(collected.map((t) => t.id));

      // 首次进入或私人漫游返回较少时，融合日推曲目确保连续刷歌体验
      if (collected.length < 6 && firstPlay) {
        try {
          const daily = await fetchDailySongsRaw(cookie);
          for (const item of daily) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            collected.push(item);
            if (collected.length >= 20) break;
          }
        } catch {
          // 忽略降级失败
        }
      }

      if (collected.length === 0) {
        throw new Error('暂时无法获取网易云日推漫游歌曲，请检查网络或重新登录');
      }
      return collected;
    },

    async getHeartRecommendTracks(): Promise<MusicItem[]> {
      const cookie = hasValidCookie();
      if (!cookie) {
        throw new Error('请先在设置中扫码登录网易云音乐，再开启红心推荐（心动模式）');
      }

      const playlists = await this.getUserPlaylists!();
      const favPlaylist =
        playlists.find((p) => p.category === 'favorite') ??
        playlists.find((p) => p.category === 'created') ??
        playlists[0];

      if (!favPlaylist) {
        throw new Error('未找到你的红心歌单，请先在网易云音乐中收藏几首喜欢的歌曲');
      }

      const favIdNum = Number(favPlaylist.id);
      const { body: detailBody } = await callWeapi(
        'v6/playlist/detail',
        { id: favIdNum, n: 30, s: 0 },
        cookie
      );

      const rawTrackIds: number[] = Array.isArray(detailBody?.playlist?.trackIds)
        ? detailBody.playlist.trackIds
            .map((t: any) => Number(t?.id))
            .filter((n: number) => Number.isSafeInteger(n) && n > 0)
        : [];
      const fallbackEmbedded: MusicItem[] = Array.isArray(detailBody?.playlist?.tracks)
        ? detailBody.playlist.tracks
            .map((s: Record<string, any>) => normalizeNeteaseSong(s))
            .filter((item: MusicItem) => Boolean(item.id))
        : [];

      const seedPool =
        rawTrackIds.length > 0
          ? rawTrackIds.slice(0, 30)
          : fallbackEmbedded.map((t) => Number(t.id)).filter((n) => n > 0);

      if (seedPool.length === 0) {
        throw new Error('「我喜欢的音乐」暂无红心歌曲，请先红心几首歌后再开启心动推荐');
      }

      const seedSongId = seedPool[Math.floor(Math.random() * seedPool.length)];
      const recommendedList: MusicItem[] = [];
      const likedMixList: MusicItem[] = [];
      const seen = new Set<string>();

      try {
        const { body: heartBody } = await callWeapi(
          'playmode/intelligence/list',
          {
            songId: seedSongId,
            type: 'fromPlayOne',
            playlistId: favIdNum,
            startMusicId: seedSongId,
            count: 30,
          },
          cookie
        );

        const entries = Array.isArray(heartBody?.data) ? heartBody.data : [];
        for (const entry of entries) {
          const songObj = entry?.songInfo || entry;
          if (!songObj || typeof songObj !== 'object') continue;
          const mapped = normalizeNeteaseSong(songObj);
          if (!mapped.id || seen.has(mapped.id)) continue;
          seen.add(mapped.id);
          if (entry?.recommended) {
            mapped.extra = {
              ...(mapped.extra ?? {}),
              tag: '红心推荐',
              heartRecommended: true,
            };
            recommendedList.push(mapped);
          } else {
            mapped.extra = {
              ...(mapped.extra ?? {}),
              tag: '心动红心',
              heartRecommended: false,
            };
            likedMixList.push(mapped);
          }
        }
      } catch (err) {
        if (isAuthExpiredError(err)) throw err;
      }

      // 优先展示网易云根据红心生成的推荐新歌，再穿插红心伴随曲目
      const result: MusicItem[] = [...recommendedList, ...likedMixList];

      // 降级兜底：若心动接口返回偏少，根据红心种子拉取相似歌曲补齐
      if (result.length < 15) {
        const simiSeeds = seedPool.slice(0, 3);
        for (const sid of simiSeeds) {
          if (result.length >= 30) break;
          try {
            const { body: simiBody } = await callWeapi(
              'v1/discovery/simiSong',
              { songid: sid, limit: 15, offset: 0 },
              cookie
            );
            const simiSongs = Array.isArray(simiBody?.songs) ? simiBody.songs : [];
            for (const raw of simiSongs) {
              const mapped = normalizeNeteaseSong(raw);
              if (!mapped.id || seen.has(mapped.id)) continue;
              seen.add(mapped.id);
              mapped.extra = {
                ...(mapped.extra ?? {}),
                tag: '红心相似',
                heartRecommended: true,
              };
              result.push(mapped);
              if (result.length >= 30) break;
            }
          } catch {
            // 忽略单颗种子失败
          }
        }
      }

      if (result.length < 10) {
        const radioExtra = await fetchRadioBatch(cookie, 3, 20 - result.length);
        for (const item of radioExtra) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          result.push(item);
        }
      }

      if (result.length === 0) {
        throw new Error('暂时无法生成网易云红心推荐，请稍后重试');
      }
      return result.slice(0, 40);
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      if (playlistId === NETEASE_DAILY_30_PLAYLIST_ID) {
        return this.getDailyRecommendTracks!();
      }
      if (playlistId === NETEASE_HEART_PLAYLIST_ID) {
        return this.getHeartRecommendTracks!();
      }

      const cookie = hasValidCookie() || DEFAULT_COOKIE;
      if (playlistId.startsWith('album_') || playlistId.startsWith('album:')) {
        const albumId = Number(playlistId.slice(6));
        if (!Number.isSafeInteger(albumId) || albumId <= 0) {
          throw new Error('网易云专辑标识无效');
        }
        const { body } = await callWeapi(`v1/album/${albumId}`, {}, cookie);
        const songs = Array.isArray(body?.songs) ? body.songs : [];
        return songs
          .map((s: Record<string, any>) => normalizeNeteaseSong(s))
          .filter((item: MusicItem) => Boolean(item.id));
      }

      const id = Number(playlistId);
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error('网易云歌单标识无效');
      }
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

        // 受控并发（最多 3 路）+ 单批失败独立重试 1 次，避免个别页抖动导致整张大歌单作废
        const CONCURRENCY = 3;
        let lastBatchError: unknown = null;
        for (let i = 0; i < batches.length; i += CONCURRENCY) {
          const slice = batches.slice(i, i + CONCURRENCY);
          const settled = await Promise.allSettled(
            slice.map((ids) =>
              callWeapi(
                'v3/song/detail',
                { c: JSON.stringify(ids.map((songId) => ({ id: songId }))) },
                cookie
              )
            )
          );
          for (let j = 0; j < settled.length; j += 1) {
            let outcome = settled[j];
            if (outcome.status === 'rejected') {
              try {
                const retried = await callWeapi(
                  'v3/song/detail',
                  { c: JSON.stringify(slice[j].map((songId) => ({ id: songId }))) },
                  cookie
                );
                outcome = { status: 'fulfilled', value: retried };
              } catch (err) {
                lastBatchError = err;
              }
            }
            if (outcome.status === 'fulfilled') {
              const detail = outcome.value.body;
              if (Array.isArray(detail?.songs)) {
                for (const s of detail.songs) {
                  const mapped = normalizeNeteaseSong(s);
                  if (mapped.id) byId.set(mapped.id, mapped);
                }
              }
            }
          }
        }
        if (byId.size === 0 && lastBatchError) {
          throw lastBatchError;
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

    async toggleFavoriteTrack(item: MusicItem, like: boolean): Promise<boolean> {
      const cookie = hasValidCookie();
      if (!cookie) {
        throw new Error('请先在设置中扫码登录网易云音乐，再操作「我喜欢的音乐」');
      }

      const songId = Number(item.extra?.songId || item.id);
      if (!Number.isSafeInteger(songId) || songId <= 0) {
        throw new Error('缺少有效的网易云歌曲 ID');
      }

      try {
        await callWeapi(
          'radio/like',
          {
            alg: 'itembased',
            trackId: songId,
            like,
            time: '3',
          },
          cookie
        );
        return like;
      } catch (err) {
        if (isAuthExpiredError(err)) throw err;
      }

      // 兜底：通过「我喜欢的音乐」歌单直接增删曲目
      const playlists = await this.getUserPlaylists!();
      const favPlaylist = playlists.find((p) => p.category === 'favorite');
      if (!favPlaylist) {
        throw new Error('未找到你的网易云「我喜欢的音乐」歌单');
      }
      await callWeapi(
        'playlist/manipulate/tracks',
        {
          op: like ? 'add' : 'del',
          pid: Number(favPlaylist.id),
          trackIds: JSON.stringify([songId]),
          imme: 'true',
        },
        cookie
      );
      return like;
    },

    async manipulatePlaylistTracks(
      playlistId: string,
      tracks: MusicItem[],
      op: 'add' | 'remove'
    ): Promise<boolean> {
      const cookie = hasValidCookie();
      if (!cookie) {
        throw new Error('请先在设置中扫码登录网易云音乐，再管理自建歌单');
      }
      const pid = Number(playlistId);
      if (!Number.isSafeInteger(pid) || pid <= 0) {
        throw new Error('无效的网易云歌单 ID');
      }
      const songIds = tracks
        .map((t) => Number(t.extra?.songId || t.id))
        .filter((id) => Number.isSafeInteger(id) && id > 0);
      if (songIds.length === 0) return false;

      await callWeapi(
        'playlist/manipulate/tracks',
        {
          op: op === 'add' ? 'add' : 'del',
          pid,
          trackIds: JSON.stringify(songIds),
          imme: 'true',
        },
        cookie
      );
      return true;
    },

    async createUserPlaylist(name: string): Promise<PlaylistItem | null> {
      const cookie = hasValidCookie();
      if (!cookie) {
        throw new Error('请先在设置中扫码登录网易云音乐，再新建歌单');
      }
      const trimmed = name.trim();
      if (!trimmed) throw new Error('歌单名称不能为空');
      const { body } = await callWeapi(
        'playlist/create',
        { name: trimmed, privacy: 0, type: 'NORMAL' },
        cookie
      );
      const created = body?.playlist;
      const id = String(created?.id || body?.id || '').trim();
      if (!id) return null;
      return {
        id,
        pluginId: NETEASE_DIRECT_PLUGIN_ID,
        name: String(created?.name || trimmed),
        coverUrl: toHttpsUrl(created?.coverImgUrl),
        trackCount: Number(created?.trackCount || 0),
        category: 'created',
      };
    },

    async reportTrackPlay(
      item: MusicItem,
      payload: TrackPlayReportPayload
    ): Promise<boolean> {
      const cookie = hasValidCookie();
      if (!cookie) return false;

      const songId = Number(item.extra?.songId || item.id);
      if (!Number.isSafeInteger(songId) || songId <= 0) return false;

      const sourceId = String(item.extra?.albumId || songId);
      const logs = JSON.stringify([
        payload.stage === 'start'
          ? {
              action: 'startplay',
              json: {
                id: songId,
                type: 'song',
                mainsite: '1',
                mainsiteWeb: '1',
                content: `id=${sourceId}`,
              },
            }
          : {
              action: 'play',
              json: {
                type: 'song',
                wifi: 0,
                download: 0,
                id: songId,
                time: Math.max(1, Math.floor(payload.playedSec || 0)),
                end: 'playend',
                source: 'list',
                sourceId,
                mainsite: '1',
                mainsiteWeb: '1',
                content: `id=${sourceId}`,
              },
            },
      ]);

      // 网易云 2026 听歌排行/最近播放仅接受 clientlog.music.163.com 的 EAPI + macOS 桌面端身份（os=osx）
      const scrobbleCookie = mergeCookieStrings(cookie, [
        'os=osx',
        'appver=3.1.10.5100',
        'osver=15.5',
        'channel=netease',
      ]);
      const eapiHeader = JSON.stringify({
        os: 'osx',
        appver: '3.1.10.5100',
        osver: '15.5',
        channel: 'netease',
        requestId: `${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      });
      const encryptedParams = encryptNeteaseEapi('/api/feedback/weblog', {
        logs,
        header: eapiHeader,
        e_r: false,
      });

      const res = await context.http.request({
        url: 'https://clientlog.music.163.com/eapi/feedback/weblog',
        method: 'POST',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) NeteaseMusic/3.1.10.5100',
          Cookie: scrobbleCookie,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: `params=${encodeURIComponent(encryptedParams)}`,
      });

      if (!res.ok) return false;
      try {
        const parsed = JSON.parse(res.body) as Record<string, any>;
        return Number(parsed?.code) === 200;
      } catch {
        return res.status >= 200 && res.status < 300;
      }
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
        const tsMs = c.time ? Number(c.time) : undefined;
        result.push({
          id,
          author: String(c.user?.nickname || '云村用户'),
          avatarUrl: toHttpsUrl(c.user?.avatarUrl),
          content,
          likedCount: Number(c.likedCount || 0),
          timeText:
            c.timeStr ||
            (tsMs ? formatDateYmd(tsMs) : undefined),
          timestampMs: tsMs && Number.isFinite(tsMs) ? tsMs : undefined,
          isHot: Boolean(c.__hot),
        });
      }
      return result.slice(0, 40);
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

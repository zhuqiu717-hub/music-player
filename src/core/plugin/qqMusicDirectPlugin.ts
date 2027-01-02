import type {
  DailySwipeContext,
  LyricData,
  MediaSourceResult,
  MusicItem,
  MusicPlugin,
  PlaylistItem,
  PluginAccountProfile,
  PluginQrLoginSession,
  PluginQrPollResult,
  PluginRuntimeContext,
  RadioCategoryGroup,
  RadioStationItem,
  TrackComment,
  TrackPlayReportPayload,
} from '@/types/plugin';
import {
  extractCookieValue,
  formatDateYmd,
  toHttpsUrl as toHttpsCover,
} from '@/utils/mediaHelpers';
import {
  connectQqQrMqttChannel,
  type QqQrMqttSession,
  type WebSocketFactory,
} from './qqMqttQrClient';

export const QQ_DIRECT_PLUGIN_ID = 'qq-music-direct';
export const QQ_DAILY_30_PLAYLIST_ID = 'qq-daily-30';
export const QQ_DEFAULT_RADIO_ID = '99';

const QQ_FALLBACK_RADIO_GROUPS: RadioCategoryGroup[] = [
  {
    id: 'mobile-mode',
    title: '推荐模式',
    stations: [
      { id: '99', title: '猜你喜欢', groupName: '推荐模式' },
      { id: '101', title: '随心听', groupName: '推荐模式' },
      { id: '199', title: '热歌', groupName: '推荐模式' },
      { id: '126', title: '新歌', groupName: '推荐模式' },
      { id: '127', title: '经典怀旧', groupName: '推荐模式' },
      { id: '448', title: '独立唱作人', groupName: '推荐模式' },
      { id: '567', title: '抖音神曲', groupName: '推荐模式' },
      { id: '673', title: '情感治愈站', groupName: '推荐模式' },
      { id: '550', title: '情歌', groupName: '推荐模式' },
      { id: '307', title: '精选招牌歌', groupName: '推荐模式' },
      { id: '568', title: '热门翻唱', groupName: '推荐模式' },
      { id: '570', title: 'LIVE现场', groupName: '推荐模式' },
      { id: '270', title: 'KTV必点歌', groupName: '推荐模式' },
      { id: '167', title: '网络流行', groupName: '推荐模式' },
      { id: '447', title: 'B榜热单', groupName: '推荐模式' },
    ],
  },
  {
    id: 'mobile-scene',
    title: '场景',
    stations: [
      { id: '368', title: '睡前', groupName: '场景' },
      { id: '682', title: '助眠白噪音', groupName: '场景' },
      { id: '686', title: '深度催眠', groupName: '场景' },
      { id: '322', title: '起床', groupName: '场景' },
      { id: '347', title: '车载', groupName: '场景' },
      { id: '100', title: '跑步模式', groupName: '场景' },
      { id: '269', title: '健身', groupName: '场景' },
      { id: '317', title: '学习', groupName: '场景' },
      { id: '318', title: '工作', groupName: '场景' },
      { id: '141', title: '咖啡馆', groupName: '场景' },
      { id: '325', title: '雨天', groupName: '场景' },
      { id: '192', title: '旅行', groupName: '场景' },
      { id: '335', title: '夜店', groupName: '场景' },
      { id: '314', title: '门店', groupName: '场景' },
      { id: '702', title: '安抚哄睡', groupName: '场景' },
      { id: '703', title: '宝宝胎教', groupName: '场景' },
    ],
  },
  {
    id: 'mobile-mood',
    title: '心情',
    stations: [
      { id: '217', title: '治愈', groupName: '心情' },
      { id: '140', title: '快乐', groupName: '心情' },
      { id: '136', title: '忧伤', groupName: '心情' },
      { id: '211', title: '平静', groupName: '心情' },
      { id: '572', title: '兴奋', groupName: '心情' },
      { id: '137', title: '寂寞', groupName: '心情' },
    ],
  },
  {
    id: 'mobile-lang',
    title: '语种',
    stations: [
      { id: '118', title: '国语', groupName: '语种' },
      { id: '119', title: '粤语', groupName: '语种' },
      { id: '120', title: '英语', groupName: '语种' },
      { id: '149', title: '日语', groupName: '语种' },
      { id: '150', title: '韩语', groupName: '语种' },
    ],
  },
  {
    id: 'mobile-genre',
    title: '流派',
    stations: [
      { id: '345', title: '流行', groupName: '流派' },
      { id: '444', title: '欧美流行', groupName: '流派' },
      { id: '346', title: '民谣', groupName: '流派' },
      { id: '223', title: 'Hip-Hop', groupName: '流派' },
      { id: '523', title: '华语嘻哈', groupName: '流派' },
      { id: '173', title: 'R&B', groupName: '流派' },
      { id: '134', title: '电音', groupName: '流派' },
      { id: '130', title: '摇滚', groupName: '流派' },
      { id: '365', title: '古风', groupName: '流派' },
      { id: '190', title: '中国风', groupName: '流派' },
      { id: '129', title: '纯音乐', groupName: '流派' },
      { id: '132', title: '爵士', groupName: '流派' },
      { id: '131', title: '古典', groupName: '流派' },
      { id: '215', title: 'DJ舞曲', groupName: '流派' },
      { id: '195', title: '舞曲', groupName: '流派' },
      { id: '133', title: '乡村', groupName: '流派' },
      { id: '602', title: '金属', groupName: '流派' },
      { id: '613', title: '民族音乐', groupName: '流派' },
      { id: '364', title: '民歌', groupName: '流派' },
    ],
  },
  {
    id: 'mobile-theme',
    title: '主题',
    stations: [
      { id: '554', title: '影视原声', groupName: '主题' },
      { id: '552', title: '游戏', groupName: '主题' },
      { id: '569', title: '综艺', groupName: '主题' },
      { id: '610', title: '国漫原声', groupName: '主题' },
      { id: '611', title: '经典日漫', groupName: '主题' },
      { id: '612', title: '日漫新番', groupName: '主题' },
      { id: '584', title: '音乐故事', groupName: '主题' },
    ],
  },
  {
    id: 'mobile-era',
    title: '年代',
    stations: [
      { id: '122', title: '70后', groupName: '年代' },
      { id: '123', title: '80后', groupName: '年代' },
      { id: '124', title: '90后', groupName: '年代' },
      { id: '298', title: '00后', groupName: '年代' },
      { id: '341', title: '儿童', groupName: '年代' },
    ],
  },
  {
    id: 'mobile-instrument',
    title: '乐器',
    stations: [
      { id: '174', title: '钢琴', groupName: '乐器' },
      { id: '175', title: '吉他', groupName: '乐器' },
      { id: '176', title: '小提琴', groupName: '乐器' },
      { id: '207', title: '古筝', groupName: '乐器' },
      { id: '225', title: '笛子', groupName: '乐器' },
      { id: '181', title: '萨克斯', groupName: '乐器' },
    ],
  },
  {
    id: 'mobile-label',
    title: '厂牌',
    stations: [
      { id: '663', title: '华纳音乐', groupName: '厂牌' },
      { id: '558', title: '滚石唱片', groupName: '厂牌' },
      { id: '571', title: '华研音乐', groupName: '厂牌' },
      { id: '430', title: 'SMTOWN', groupName: '厂牌' },
    ],
  },
];

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

interface QqCredential {
  musicid: string;
  musickey: string;
  loginType: number;
}

interface ActiveQrSession {
  qrcodeId: string;
  channel: QqQrMqttSession;
  expiresAt: number;
  exchanging?: Promise<PluginQrPollResult>;
}

function djbHash(input: string, seed = 0): number {
  let h = seed;
  for (let i = 0; i < input.length; i += 1) {
    h = ((h << 5) + h + input.charCodeAt(i)) & 0x7fffffff;
  }
  return h;
}

function buildQueryUrl(base: string, params: Record<string, string | number>): string {
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${base}?${qs}`;
}

function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input || '';
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|apos|quot|amp|lt|gt|nbsp);/g,
    (match, entity: string) => {
      if (entity[0] === '#') {
        const cp =
          entity[1] === 'x' || entity[1] === 'X'
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return match;
          }
        }
        return match;
      }
      switch (entity) {
        case 'apos':
          return "'";
        case 'quot':
          return '"';
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'nbsp':
          return ' ';
        default:
          return match;
      }
    }
  );
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      // Hermes 部分版本可能不完整支持 TextDecoder，回退到纯 JS UTF-8 解码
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

function decodeBase64Utf8IfNeeded(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes('[') || !/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
    return text;
  }
  try {
    const clean = trimmed.replace(/\s+/g, '');
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    const out = new Uint8Array((clean.length * 3) / 4 - pad);
    let p = 0;
    for (let i = 0; i < clean.length; i += 4) {
      const n0 = chars.indexOf(clean[i]);
      const n1 = chars.indexOf(clean[i + 1]);
      const n2 = clean[i + 2] === '=' ? 0 : chars.indexOf(clean[i + 2]);
      const n3 = clean[i + 3] === '=' ? 0 : chars.indexOf(clean[i + 3]);
      if (n0 < 0 || n1 < 0 || n2 < 0 || n3 < 0) return text;
      const trip = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;
      if (p < out.length) out[p++] = (trip >> 16) & 255;
      if (p < out.length) out[p++] = (trip >> 8) & 255;
      if (p < out.length) out[p++] = trip & 255;
    }
    const decoded = decodeUtf8Bytes(out);
    return decoded.includes('[') ? decoded : text;
  } catch {
    return text;
  }
}

function buildCoverUrl(albumMid?: string): string | undefined {
  if (!albumMid || albumMid === '0' || /^0+$/.test(albumMid)) return undefined;
  return `https://y.gtimg.cn/music/photo_new/T002R500x500M000${encodeURIComponent(albumMid)}.jpg`;
}

function randomGuid(): string {
  const part = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return `${part()}${part()}${part()}${part()}`;
}

function buildAppAuthorizationLink(qrcodeId: string): string {
  const page = `https://y.qq.com/m/client/qr_code_login/authorize.html?qrcode_id=${encodeURIComponent(qrcodeId)}`;
  const params = encodeURIComponent(JSON.stringify({ url: page, _from_outside: '1' }));
  return `qqmusic://qq.com/ui/openUrl?p=${params}&source=${encodeURIComponent(page)}`;
}

function normalizeRawSong(raw: Record<string, any>): MusicItem {
  const songmid = String(raw.mid || raw.songmid || '');
  const albummid = String(raw.album?.mid || raw.album?.pmid || raw.albummid || '');
  const albumName = raw.album?.name || raw.albumname || undefined;
  const durationSec = Number(raw.interval || 0);
  const singers = Array.isArray(raw.singer)
    ? raw.singer.map((s: any) => s?.name).filter(Boolean).join(' / ')
    : '未知歌手';

  return {
    id: songmid,
    pluginId: QQ_DIRECT_PLUGIN_ID,
    title: decodeHtmlEntities(String(raw.name || raw.songname || '未命名歌曲')),
    artist: decodeHtmlEntities(singers || '未知歌手'),
    album: albumName ? decodeHtmlEntities(String(albumName)) : undefined,
    coverUrl: buildCoverUrl(albummid),
    duration: durationSec > 0 ? durationSec * 1000 : undefined,
    extra: {
      songmid,
      songid: raw.id || raw.songid,
      albummid,
      mediaMid: raw.file?.media_mid || raw.strMediaMid || songmid,
      mvVid: String(raw.mv?.vid || raw.vid || ''),
    },
  };
}

export interface QQMusicDirectPluginOptions {
  wsFactory?: WebSocketFactory;
}

/**
 * 内置「QQ 音乐（端侧直连）」音源插件：
 * - 零外部网关、零原生代码改动；
 * - 登录：通过 QQ 音乐 App 扫码（musicu.fcg CreateQRCode + MQTT v5 WebSocket 通道）或手动填入 Cookie；
 * - 业务：直连 u.y.qq.com/cgi-bin/musicu.fcg 与 c.y.qq.com，支持歌单同步、搜歌、歌词与播放直链。
 */
export function createQQMusicDirectPlugin(
  context: PluginRuntimeContext,
  options?: QQMusicDirectPluginOptions
): MusicPlugin {
  const activeQrSessions = new Map<string, ActiveQrSession>();
  let qrStartSeq = 0;
  // 手机端「猜你喜欢」会话游标：支持雷达推荐分页 + 首页推荐流 v_cache/v_uniq 翻页去重
  let mobileFeedPage = 1;
  let mobileFeedCache: number[] = [];
  let mobileFeedUniq: number[] = [];
  let mobileRadarPage = 1;
  const mobileSessionSeenIds = new Set<string>();

  function closeQrSession(qrKey?: string) {
    if (qrKey) {
      const existing = activeQrSessions.get(qrKey);
      if (existing) {
        existing.channel.close();
        activeQrSessions.delete(qrKey);
      }
      return;
    }
    for (const [key, sess] of activeQrSessions.entries()) {
      sess.channel.close();
      activeQrSessions.delete(key);
    }
  }

  function readCredential(override?: Record<string, string>): QqCredential | null {
    const cfg = override ?? context.getConfig();
    const cookie = (cfg.cookie || '').trim();
    // 优先读取显式 cookie/uin 字段，防止用户手动粘贴新 Cookie 后被旧扫码隐藏字段覆盖
    const musicid = (
      extractCookieValue(cookie, 'uin') ||
      extractCookieValue(cookie, 'qqmusic_uin') ||
      cfg.uin ||
      cfg.musicid ||
      ''
    )
      .replace(/^[oO]0*/, '')
      .trim();
    const musickey = (
      extractCookieValue(cookie, 'qqmusic_key') ||
      extractCookieValue(cookie, 'qm_keyst') ||
      cfg.musickey ||
      ''
    ).trim();
    const loginTypeRaw =
      extractCookieValue(cookie, 'tmeLoginType') || cfg.loginType || '6';
    const loginType = Number(loginTypeRaw) || 6;

    if (!musicid || !musickey) return null;
    return { musicid, musickey, loginType };
  }

  function buildCookieHeader(cred: QqCredential | null): string {
    if (!cred?.musickey) return '';
    return `uin=${cred.musicid}; qqmusic_key=${cred.musickey}; qm_keyst=${cred.musickey}; tmeLoginType=${cred.loginType}`;
  }

  let cachedRadioCategories: { fetchedAt: number; groups: RadioCategoryGroup[] } | null = null;
  const RADIO_CATEGORIES_TTL_MS = 10 * 60 * 1000;

  async function requestMusicu(
    module: string,
    method: string,
    param: Record<string, unknown>,
    cred: QqCredential | null = null,
    extraComm: Record<string, unknown> = {}
  ): Promise<Record<string, any>> {
    const headers: Record<string, string> = {
      'User-Agent': DESKTOP_UA,
      Referer: 'https://y.qq.com/',
      Origin: 'https://y.qq.com',
      'Content-Type': 'application/json',
    };
    const cookieHeader = buildCookieHeader(cred);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const comm: Record<string, unknown> = {
      cv: 13020508,
      v: 13020508,
      ct: '11',
      tmeAppID: 'qqmusic',
      format: 'json',
      inCharset: 'utf-8',
      outCharset: 'utf-8',
      uid: cred?.musicid || '0',
      ...(cred?.musickey
        ? {
            qq: cred.musicid,
            authst: cred.musickey,
            tmeLoginType: cred.loginType,
            loginUin: cred.musicid,
          }
        : {}),
      ...extraComm,
    };
    if ('v' in extraComm && extraComm.v === undefined) {
      delete comm.v;
    }

    const body = JSON.stringify({
      comm,
      req: {
        module,
        method,
        param,
      },
    });

    const res = await context.http.request({
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      method: 'POST',
      headers,
      body,
    });

    if (!res.ok) {
      throw new Error(res.error || `QQ 音乐接口返回 HTTP ${res.status}`);
    }

    let json: any;
    try {
      json = JSON.parse(res.body);
    } catch {
      throw new Error('QQ 音乐返回了非 JSON 响应');
    }

    const reqNode = json?.req;
    const code = reqNode?.code ?? json?.code;
    if ([1000, 104400, 104401].includes(code)) {
      throw new Error('QQ 音乐登录态已过期，请重新扫码登录');
    }
    if (json?.code !== 0 || !reqNode || reqNode.code !== 0) {
      throw new Error(`QQ 音乐请求未完成（${Number(code) || '未知'}），请稍后重试`);
    }
    return reqNode.data ?? {};
  }

  async function requestWebApi(
    endpoint: string,
    params: Record<string, string | number>,
    cred: QqCredential | null
  ): Promise<Record<string, any>> {
    const musicid = cred?.musicid || '0';
    const musickey = cred?.musickey || '';
    const headers: Record<string, string> = {
      'User-Agent': DESKTOP_UA,
      Referer: 'https://y.qq.com/portal/profile.html',
    };
    const cookieHeader = buildCookieHeader(cred);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const url = buildQueryUrl(endpoint, {
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: 0,
      platform: 'yqq.json',
      needNewCode: 0,
      loginUin: musicid,
      g_tk: djbHash(musickey, 5381),
      ...params,
    });

    const res = await context.http.request({
      url,
      method: 'GET',
      headers,
    });

    if (!res.ok) {
      throw new Error(res.error || `QQ 音乐网页接口返回 HTTP ${res.status}`);
    }

    let json: any;
    try {
      json = JSON.parse(res.body);
    } catch {
      throw new Error('QQ 音乐网页接口返回了非 JSON 响应');
    }

    if ([1000, 1001, 104400, 104401].includes(json?.code)) {
      throw new Error('QQ 音乐登录态已过期，请重新扫码登录');
    }
    if (json?.code !== 0 || !json?.data) {
      throw new Error(`QQ 音乐请求未完成（${Number(json?.code) || '未知'}）`);
    }
    return json.data;
  }

  async function fetchProfile(cred: QqCredential): Promise<PluginAccountProfile> {
    const data = await requestMusicu(
      'music.UserInfo.userInfoServer',
      'GetLoginUserInfo',
      {},
      cred
    );
    const nickname =
      data.info?.nick ||
      data.nick ||
      data.nickname ||
      data.name ||
      data.userInfo?.nick ||
      'QQ 音乐用户';
    return {
      uid: cred.musicid,
      nickname: String(nickname),
    };
  }

  return {
    id: QQ_DIRECT_PLUGIN_ID,
    name: 'QQ 音乐（端侧直连）',
    version: '1.0.0',
    configSchema: [
      {
        key: 'uin',
        label: 'QQ 号 / UIN（扫码后自动填充）',
        type: 'text',
        placeholder: '扫码登录自动获取，也可手动填写',
      },
      {
        key: 'cookie',
        label: 'QQ 音乐 Cookie（扫码后自动填充）',
        type: 'password',
        placeholder: 'uin=...; qqmusic_key=...; qm_keyst=...',
      },
    ],

    auth: {
      async startQrLogin(): Promise<PluginQrLoginSession> {
        const mySeq = ++qrStartSeq;
        // 开始新扫码前关闭旧的 MQTT 连接
        closeQrSession();

        const qrData = await requestMusicu(
          'music.login.LoginServer',
          'CreateQRCode',
          { tmeAppID: 'qqmusic', ct: 11, cv: 14090008 },
          null,
          { ct: 23, cv: 0 }
        );

        const qrcodeId = String(qrData.qrcodeID || '');
        const rawBase64 = String(qrData.qrcode || '').split(',').pop() || '';
        if (!/^[A-Za-z0-9_-]{1,256}$/.test(qrcodeId) || !rawBase64) {
          throw new Error('QQ 音乐未返回有效二维码，请重试');
        }

        const channel = await connectQqQrMqttChannel(qrcodeId, options?.wsFactory);
        if (mySeq !== qrStartSeq) {
          channel.close();
          throw new Error('扫码会话已切换，请使用最新二维码');
        }
        activeQrSessions.set(qrcodeId, {
          qrcodeId,
          channel,
          expiresAt: Date.now() + 180_000,
        });

        return {
          qrKey: qrcodeId,
          qrImageBase64: `data:image/png;base64,${rawBase64}`,
          qrUrl: buildAppAuthorizationLink(qrcodeId),
          tip: '请用手机打开「QQ 音乐 App → 扫一扫」确认登录；如本机已安装 QQ 音乐也可点击下方按钮一键授权。',
        };
      },

      async pollQrLogin(qrKey: string): Promise<PluginQrPollResult> {
        const session = activeQrSessions.get(qrKey);
        if (!session) {
          return { status: 'expired', message: '二维码会话不存在或已取消' };
        }
        // 若正在换取 musickey，复用同一 Promise 避免轮询重入误判已过期
        if (session.exchanging) {
          return session.exchanging;
        }
        // 若已收到扫码 cookies，即使本机刚从后台切回也不应按本地 180s 计时误判过期
        if (!session.channel.cookies && Date.now() >= session.expiresAt) {
          closeQrSession(qrKey);
          return { status: 'expired', message: '二维码已过期，请刷新' };
        }

        const { channel } = session;
        if (!channel.cookies && channel.error) {
          const message = channel.error;
          closeQrSession(qrKey);
          return { status: 'error', message };
        }

        if (!channel.cookies) {
          if (channel.status === 'expired') {
            closeQrSession(qrKey);
            return { status: 'expired', message: '二维码已过期或已取消' };
          }
          if (channel.status === 'scanned') {
            return { status: 'scanned', message: '已扫码，请在手机 QQ 音乐中点击确认登录…' };
          }
          return { status: 'waiting' };
        }

        const rawUin = String(channel.cookies.qqmusic_uin?.value || '');
        const rawToken = String(channel.cookies.qqmusic_key?.value || '');

        if (!/^\d+$/.test(rawUin) || !rawToken) {
          closeQrSession(qrKey);
          return { status: 'error', message: 'QQ 音乐返回的账号标识无效，请重新扫码' };
        }

        const exchangeTask = (async (): Promise<PluginQrPollResult> => {
          try {
            const loginRes = await requestMusicu(
              'music.login.LoginServer',
              'Login',
              {
                musicid: Number(rawUin),
                qrCodeID: session.qrcodeId,
                token: rawToken,
              },
              null,
              { tmeLoginType: 6 }
            );

            const cred: QqCredential = {
              musicid: String(loginRes.str_musicid || loginRes.musicid || ''),
              musickey: String(loginRes.musickey || loginRes.music_key || ''),
              loginType: Number(loginRes.loginType ?? loginRes.login_type ?? 6),
            };

            if (!cred.musicid || !cred.musickey) {
              closeQrSession(qrKey);
              return { status: 'error', message: 'QQ 音乐登录未完成，请重新扫码' };
            }

            const refreshKey = String(loginRes.refresh_key || loginRes.refreshKey || '').trim();
            const refreshToken = String(
              loginRes.refresh_token || loginRes.refreshToken || ''
            ).trim();
            const encryptUin = String(loginRes.encryptUin || loginRes.euin || '').trim();
            const rawExpiredAt = Number(loginRes.expired_at ?? loginRes.expiredAt ?? 0);
            const expiresAt =
              Number.isFinite(rawExpiredAt) && rawExpiredAt > 0
                ? rawExpiredAt > 1e12
                  ? rawExpiredAt
                  : rawExpiredAt * 1000
                : Date.now() + 20 * 60 * 60 * 1000;

            let profile: PluginAccountProfile = { uid: cred.musicid, nickname: 'QQ 音乐用户' };
            try {
              profile = await fetchProfile(cred);
            } catch {
              // 获取昵称失败不阻塞登录成功
            }

            closeQrSession(qrKey);
            return {
              status: 'confirmed',
              credential: {
                uin: cred.musicid,
                musicid: cred.musicid,
                musickey: cred.musickey,
                loginType: String(cred.loginType),
                ...(refreshKey ? { refresh_key: refreshKey } : {}),
                ...(refreshToken ? { refresh_token: refreshToken } : {}),
                ...(encryptUin ? { encryptUin } : {}),
                cookie: buildCookieHeader(cred),
              },
              profile,
              expiresAt,
            };
          } catch (err) {
            // 同机跳转 QQ 音乐 App 授权时，后台网络请求常被系统挂起报错：
            // 保留已收到的 cookies 与会话，待切回前台后自动重试换取正式 musickey，绝不误判“二维码已过期”
            session.exchanging = undefined;
            session.expiresAt = Math.max(session.expiresAt, Date.now() + 60_000);
            throw err;
          }
        })();
        session.exchanging = exchangeTask;
        return exchangeTask;
      },

      cancelQrLogin(qrKey: string) {
        if (!qrKey) qrStartSeq += 1;
        closeQrSession(qrKey || undefined);
      },

      async refreshCredential(credential: Record<string, string>) {
        const cred = readCredential(credential);
        const refreshKey = String(credential.refresh_key || '').trim();
        const refreshToken = String(credential.refresh_token || '').trim();
        if (!cred || (!refreshKey && !refreshToken)) {
          return null;
        }
        try {
          const refreshRes = await requestMusicu(
            'music.login.LoginServer',
            'Login',
            {
              ...(refreshKey ? { refresh_key: refreshKey } : {}),
              ...(refreshToken ? { refresh_token: refreshToken } : {}),
              musickey: cred.musickey,
              musicid: Number(cred.musicid),
              loginMode: 2,
            },
            cred,
            { tmeLoginType: cred.loginType }
          );
          const nextMusicId = String(
            refreshRes.str_musicid || refreshRes.musicid || cred.musicid
          ).trim();
          const nextMusicKey = String(
            refreshRes.musickey || refreshRes.music_key || ''
          ).trim();
          if (!nextMusicId || !nextMusicKey) {
            return null;
          }
          const nextRefreshKey = String(
            refreshRes.refresh_key || refreshRes.refreshKey || refreshKey
          ).trim();
          const nextRefreshToken = String(
            refreshRes.refresh_token || refreshRes.refreshToken || refreshToken
          ).trim();
          const nextLoginType = Number(
            refreshRes.loginType ?? refreshRes.login_type ?? cred.loginType
          );
          const nextCred: QqCredential = {
            musicid: nextMusicId,
            musickey: nextMusicKey,
            loginType: nextLoginType,
          };
          const rawExpiredAt = Number(refreshRes.expired_at ?? refreshRes.expiredAt ?? 0);
          const expiresAt =
            Number.isFinite(rawExpiredAt) && rawExpiredAt > 0
              ? rawExpiredAt > 1e12
                ? rawExpiredAt
                : rawExpiredAt * 1000
              : Date.now() + 20 * 60 * 60 * 1000;

          return {
            credential: {
              ...credential,
              uin: nextCred.musicid,
              musicid: nextCred.musicid,
              musickey: nextCred.musickey,
              loginType: String(nextCred.loginType),
              ...(nextRefreshKey ? { refresh_key: nextRefreshKey } : {}),
              ...(nextRefreshToken ? { refresh_token: nextRefreshToken } : {}),
              cookie: buildCookieHeader(nextCred),
            },
            expiresAt,
          };
        } catch {
          return null;
        }
      },

      async validateCredential(credential: Record<string, string>) {
        const cred = readCredential(credential);
        if (!cred) return { valid: false };
        try {
          const profile = await fetchProfile(cred);
          return { valid: true, profile };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/过期|失效|1000|104400|104401/.test(msg)) {
            return { valid: false };
          }
          throw err;
        }
      },
    },

    async search(query: string, page = 1): Promise<MusicItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];
      const cred = readCredential();

      const desktopParam = {
        grp: 1,
        query: keyword,
        page_num: page,
        num_per_page: 30,
        search_type: 0,
      };

      const attempts: Array<() => Promise<any>> = [
        // 实测 ct:'19' + cv:'1859' + 下划线参数 (page_num/num_per_page/grp) 不会触发 is_filter:-9
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            desktopParam,
            cred,
            { ct: '19', cv: '1859' }
          ),
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            desktopParam,
            cred
          ),
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            { query: keyword, pageNum: page, numPerPage: 30, search_type: 0 },
            cred,
            { ct: 24, cv: 0 }
          ),
      ];

      let lastErr: unknown;
      for (const run of attempts) {
        try {
          const data = await run();
          if (Number(data?.meta?.is_filter) < 0) {
            lastErr = new Error('QQ 音乐搜索通道被过滤，尝试切换通道');
            continue;
          }
          const list = data?.body?.song?.list || data?.song?.list;
          if (Array.isArray(list)) {
            return list
              .map((song: Record<string, any>) => normalizeRawSong(song))
              .filter((item: MusicItem) => Boolean(item.id));
          }
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('QQ 音乐搜索失败');
    },

    async searchAlbums(query: string, page = 1): Promise<PlaylistItem[]> {
      const keyword = (query || '').trim();
      if (!keyword) return [];
      const cred = readCredential();
      const desktopParam = {
        grp: 1,
        query: keyword,
        page_num: page,
        num_per_page: 24,
        search_type: 2,
      };
      // 不带冲突的安卓端 comm.v 字段，避免 DoSearchForQQMusicDesktop 偶发返回 code=2001；并保留多通道回退
      const attempts: Array<() => Promise<any>> = [
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            desktopParam,
            cred,
            { ct: '19', cv: '1859', v: undefined }
          ),
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            desktopParam,
            cred,
            { ct: '19', cv: '1859' }
          ),
        () =>
          requestMusicu(
            'music.search.SearchCgiService',
            'DoSearchForQQMusicDesktop',
            desktopParam,
            cred
          ),
      ];

      let lastErr: unknown;
      for (const run of attempts) {
        try {
          const data = await run();
          const list = data?.body?.album?.list || data?.album?.list;
          if (!Array.isArray(list) || list.length === 0) continue;
          const results: PlaylistItem[] = [];
          const seen = new Set<string>();
          for (const alb of list) {
            const albumMid = String(alb?.albumMID || alb?.albummid || '').trim();
            const albumId = String(alb?.albumID || alb?.albumid || '').trim();
            const key = albumMid || albumId;
            if (!key) continue;
            const itemId = `album_${key}`;
            if (seen.has(itemId)) continue;
            seen.add(itemId);
            const name = decodeHtmlEntities(String(alb?.albumName || alb?.albumname || 'QQ 音乐专辑'));
            const singer = decodeHtmlEntities(String(alb?.singerName || alb?.singername || ''));
            const pubTime = String(alb?.publicTime || '').trim();
            results.push({
              id: itemId,
              pluginId: QQ_DIRECT_PLUGIN_ID,
              name,
              coverUrl: toHttpsCover(alb?.albumPic) || buildCoverUrl(albumMid) || undefined,
              trackCount: Number(alb?.song_count ?? alb?.songnum ?? 0) || undefined,
              category: 'album',
              description: [singer, pubTime].filter(Boolean).join(' · ') || undefined,
            });
          }
          if (results.length > 0) return results;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr instanceof Error) throw lastErr;
      return [];
    },

    async getMediaSource(item: MusicItem, quality?: string): Promise<MediaSourceResult> {
      const songmid = String(item.extra?.songmid || item.id || '').trim();
      const mediaMid = String(item.extra?.mediaMid || songmid).trim();
      if (!songmid) {
        throw new Error('缺少曲目 songmid，无法请求播放地址');
      }
      const cred = readCredential();
      if (!cred) {
        throw new Error('请先在设置中扫码登录 QQ 音乐');
      }

      const filenameCandidates: Array<string | undefined> =
        quality === 'lossless'
          ? [`F000${mediaMid}.flac`, `M800${mediaMid}.mp3`, `M500${mediaMid}.mp3`, undefined]
          : quality === 'high'
            ? [`M800${mediaMid}.mp3`, `M500${mediaMid}.mp3`, undefined]
            : [undefined, `M500${mediaMid}.mp3`];

      const isEncryptedAudio = (nameOrUrl: string): boolean =>
        /\.(mgg|mflac|qmc\d?)(\?|$)/i.test(nameOrUrl);

      let sawRestricted = false;
      for (const filename of filenameCandidates) {
        const param: Record<string, unknown> = {
          guid: randomGuid(),
          songmid: [songmid],
          songtype: [0],
          uin: cred.musicid,
          loginflag: 1,
          platform: '20',
          ...(filename ? { filename: [filename] } : {}),
        };
        const data = await requestMusicu('music.vkey.GetVkey', 'UrlGetVkey', param, cred, {
          ct: 19,
        });
        const info = data?.midurlinfo?.[0];
        const infoFilename = String(info?.filename || '');
        if (
          infoFilename.startsWith('RS02') ||
          isEncryptedAudio(infoFilename) ||
          info?.result === 104003 ||
          (info && !info.purl && info.result && info.result !== 0)
        ) {
          sawRestricted = true;
          continue;
        }
        const purl = String(info?.purl || '').trim();
        if (!purl || isEncryptedAudio(purl)) {
          if (purl && isEncryptedAudio(purl)) sawRestricted = true;
          continue;
        }

        const sipList: string[] = Array.isArray(data?.sip)
          ? data.sip.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
          : [];
        // 优先保留原生 https 节点和稳定主节点，同时收集全部 sip 作为备用轮询地址
        const orderedBases: string[] = [];
        const seenBases = new Set<string>();
        const pushBase = (rawBase: string) => {
          const normalized = rawBase.trim().replace(/^http:\/\//i, 'https://');
          const safe = normalized.endsWith('/') ? normalized : `${normalized}/`;
          if (!seenBases.has(safe)) {
            seenBases.add(safe);
            orderedBases.push(safe);
          }
        };
        for (const sip of sipList) {
          if (/^https:\/\//i.test(sip.trim())) pushBase(sip);
        }
        pushBase('https://dl.stream.qqmusic.qq.com/');
        for (const sip of sipList) {
          pushBase(sip);
        }

        const candidateUrls: string[] = [];
        const seenUrls = new Set<string>();
        if (/^https?:\/\//i.test(purl)) {
          const httpsPurl = purl.replace(/^http:\/\//i, 'https://');
          seenUrls.add(httpsPurl);
          candidateUrls.push(httpsPurl);
        } else {
          const cleanPurl = purl.replace(/^\/+/, '');
          for (const base of orderedBases) {
            const full = `${base}${cleanPurl}`;
            if (!seenUrls.has(full)) {
              seenUrls.add(full);
              candidateUrls.push(full);
            }
          }
        }

        if (candidateUrls.length > 0) {
          return {
            url: candidateUrls[0],
            ...(candidateUrls.length > 1 ? { backupUrls: candidateUrls.slice(1) } : {}),
            headers: {
              Referer: 'https://y.qq.com/',
              'User-Agent': DESKTOP_UA,
            },
          };
        }
      }

      if (sawRestricted) {
        throw new Error('QQ 音乐未提供此歌曲的完整播放权限（可能需要会员、购买或受版权限制）');
      }
      throw new Error('QQ 音乐未返回可用播放地址，请稍后重试');
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const songmid = String(item.extra?.songmid || item.id || '').trim();
      if (!songmid) return {};
      const songid = Number(item.extra?.songid || 0);

      // 优先走新版 musicu GetPlayLyricInfo 接口：可完整返回外语翻译（trans）与罗马音（roma）
      try {
        const param: Record<string, unknown> = {
          songMID: songmid,
          trans: 1,
          roma: 1,
          qrc: 0,
          crypt: 0,
          lrc_t: 0,
          trans_t: 0,
          roma_t: 0,
        };
        if (Number.isSafeInteger(songid) && songid > 0) {
          param.songID = songid;
        }
        const data = await requestMusicu(
          'music.musichallSong.PlayLyricInfo',
          'GetPlayLyricInfo',
          param,
          readCredential()
        );
        const original = decodeHtmlEntities(
          decodeBase64Utf8IfNeeded(String(data?.lyric || ''))
        ).trim();
        const translation = decodeHtmlEntities(
          decodeBase64Utf8IfNeeded(String(data?.trans || ''))
        ).trim();
        const rawRoma = decodeHtmlEntities(
          decodeBase64Utf8IfNeeded(String(data?.roma || ''))
        ).trim();
        const romanization = rawRoma.includes('[') ? rawRoma : '';

        if (original) {
          return {
            original,
            translation: translation || undefined,
            romanization: romanization || undefined,
          };
        }
      } catch {
        // 回退至经典 fcg_query_lyric_new.fcg 接口
      }

      const url = buildQueryUrl('https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg', {
        songmid,
        format: 'json',
        nobase64: '1',
      });

      const res = await context.http.request({
        url,
        method: 'GET',
        headers: {
          'User-Agent': DESKTOP_UA,
          Referer: 'https://y.qq.com/',
        },
      });

      if (!res.ok) return {};
      let json: any;
      try {
        const cleaned = res.body.trim().replace(/^[a-zA-Z0-9_]+\(([\s\S]*)\);?$/, '$1');
        json = JSON.parse(cleaned);
      } catch {
        return {};
      }

      if (json?.code !== 0) return {};
      const original = decodeHtmlEntities(decodeBase64Utf8IfNeeded(String(json.lyric || ''))).trim();
      const translation = decodeHtmlEntities(decodeBase64Utf8IfNeeded(String(json.trans || ''))).trim();

      if (!original) return {};
      return {
        original,
        translation: translation || undefined,
      };
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      const cred = readCredential();
      // 未登录时安静返回空数组，避免触发全局歌单刷新报错
      if (!cred) return [];

      const byId = new Map<string, PlaylistItem>();
      let hasFavorite = false;

      const pushPlaylist = (
        raw: Record<string, any>,
        defaultCategory: 'favorite' | 'created' | 'collected'
      ) => {
        const rawId = raw.dissid || raw.tid || raw.disstid || raw.id;
        const id = String(rawId || '');
        if (!id || id === '0' || !/^\d+$/.test(id)) return;
        const isFav = Number(raw.dirid) === 201 || defaultCategory === 'favorite';
        if (isFav) hasFavorite = true;
        const existing = byId.get(id);
        const name = decodeHtmlEntities(
          String(raw.diss_name || raw.title || raw.dissname || raw.name || 'QQ 音乐歌单')
        );
        const rawCover =
          raw.diss_cover ||
          raw.diss_cover_url ||
          raw.laypic ||
          raw.logo ||
          raw.picurl ||
          raw.pic_url ||
          raw.pic ||
          raw.cover ||
          raw.cover_url;
        byId.set(id, {
          id,
          pluginId: QQ_DIRECT_PLUGIN_ID,
          name,
          description: raw.desc ? decodeHtmlEntities(String(raw.desc)) : existing?.description,
          coverUrl: toHttpsCover(rawCover) || existing?.coverUrl || undefined,
          trackCount:
            Number(
              raw.song_cnt ??
                raw.songnum ??
                raw.song_count ??
                raw.total_song_num ??
                raw.num0 ??
                0
            ) || undefined,
          category: existing?.category === 'favorite' || isFav ? 'favorite' : defaultCategory,
        });
      };

      // 1. 自建歌单（含 dirid=201 我喜欢）
      for (let sin = 0; sin < 2000; sin += 200) {
        const data = await requestWebApi(
          'https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss',
          { hostuin: cred.musicid, hostUin: 0, sin, size: 200, ein: sin + 199 },
          cred
        );
        const list = Array.isArray(data.disslist) ? data.disslist : [];
        for (const item of list) pushPlaylist(item, 'created');
        const total = data.total ?? data.totoal;
        if (list.length < 200 || (total != null && Number(total) <= sin + list.length)) break;
      }

      // 2. 若未返回“我喜欢”，从个人主页接口兜底补齐
      if (!hasFavorite) {
        try {
          const home = await requestWebApi(
            'https://c6.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg',
            {
              cid: 205360838,
              ct: 20,
              cv: 4747474,
              userid: cred.musicid,
              reqfrom: 1,
              reqtype: 0,
              hostUin: 0,
            },
            cred
          );
          const myFav = home?.mymusic?.[0];
          if (myFav?.id && String(myFav.id) !== '0') {
            pushPlaylist({ ...myFav, name: '我喜欢' }, 'favorite');
          }
        } catch {
          // 兜底失败不阻塞其余歌单返回
        }
      }

      // 3. 收藏歌单（隔离异常，避免接口受限时丢弃已拉取的自建与我喜欢歌单）
      try {
        for (let sin = 0; sin < 2000; sin += 200) {
          const data = await requestWebApi(
            'https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg',
            {
              ct: 20,
              cid: 205360956,
              userid: cred.musicid,
              reqtype: 3,
              sin,
              size: 200,
              ein: sin + 199,
            },
            cred
          );
          const list = Array.isArray(data.cdlist) ? data.cdlist : [];
          for (const item of list) pushPlaylist(item, 'collected');
          const total = data.totaldiss;
          if (list.length < 200 || (total != null && Number(total) <= sin + list.length)) break;
        }
      } catch {
        // 收藏歌单异常不阻断自建/我喜欢返回
      }

      // 3.5 收藏专辑（reqtype=2，隔离异常）
      try {
        for (let sin = 0; sin < 1000; sin += 200) {
          const data = await requestWebApi(
            'https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg',
            {
              ct: 20,
              cid: 205360956,
              userid: cred.musicid,
              reqtype: 2,
              sin,
              size: 200,
              ein: sin + 199,
            },
            cred
          );
          const list = Array.isArray(data.albumlist)
            ? data.albumlist
            : Array.isArray(data.list)
              ? data.list
              : [];
          for (const alb of list) {
            const albumMid = String(alb?.albummid || alb?.album_mid || alb?.mid || '').trim();
            const albumId = String(alb?.albumid || alb?.album_id || alb?.id || '').trim();
            const key = albumMid || albumId;
            if (!key) continue;
            const itemId = `album_${key}`;
            if (byId.has(itemId)) continue;
            const name = decodeHtmlEntities(
              String(alb?.albumname || alb?.album_name || alb?.name || 'QQ 音乐专辑')
            );
            const singer = decodeHtmlEntities(
              String(alb?.singername || alb?.singer_name || alb?.singer?.[0]?.name || '')
            );
            const rawCover = alb?.pic || alb?.picurl || alb?.cover;
            byId.set(itemId, {
              id: itemId,
              pluginId: QQ_DIRECT_PLUGIN_ID,
              name,
              description: singer || undefined,
              coverUrl: toHttpsCover(rawCover) || buildCoverUrl(albumMid) || undefined,
              trackCount: Number(alb?.songnum ?? alb?.song_count ?? 0) || undefined,
              category: 'album',
            });
          }
          const total = data.totalalbum;
          if (list.length < 200 || (total != null && Number(total) <= sin + list.length)) break;
        }
      } catch {
        // 收藏专辑异常不阻断其余歌单返回
      }

      // 4. 若「我喜欢」歌单未返回封面，自动取该歌单首曲专辑封面作为封面
      for (const pl of byId.values()) {
        if (pl.category === 'favorite' && !pl.coverUrl) {
          try {
            const firstData = await requestMusicu(
              'music.srfDissInfo.DissInfo',
              'CgiGetDiss',
              {
                disstid: Number(pl.id),
                dirid: 0,
                tag: true,
                song_begin: 0,
                song_num: 1,
                userinfo: true,
                orderlist: true,
                onlysonglist: false,
              },
              cred
            );
            const cd = firstData.cdlist?.[0] || firstData;
            const firstSong = (cd.songlist || cd.songList || firstData.songlist)?.[0];
            if (firstSong) {
              const normalized = normalizeRawSong(firstSong);
              if (normalized.coverUrl) {
                pl.coverUrl = normalized.coverUrl;
              }
            }
          } catch {
            // 忽略封面兜底失败
          }
        }
      }

      return Array.from(byId.values());
    },

    async getDailySwipeCategories(): Promise<RadioCategoryGroup[]> {
      if (
        cachedRadioCategories &&
        Date.now() - cachedRadioCategories.fetchedAt < RADIO_CATEGORIES_TTL_MS
      ) {
        return cachedRadioCategories.groups;
      }

      const cred = readCredential();
      try {
        const data = await requestMusicu(
          'pf.radiosvr',
          'GetRadiolist',
          { ct: '24' },
          cred
        );
        const rawGroups = Array.isArray(data?.radio_list) ? data.radio_list : [];
        const liveById = new Map<string, RadioStationItem>();
        const extraGroups: RadioCategoryGroup[] = [];

        for (const grp of rawGroups) {
          const groupTitle = String(grp?.title || grp?.name || '').trim();
          const rawStations = Array.isArray(grp?.list) ? grp.list : [];
          if (!groupTitle || rawStations.length === 0) continue;

          for (const st of rawStations) {
            const sid = String(st?.id ?? '').trim();
            const title = String(st?.title ?? '').trim();
            if (!sid || !title || liveById.has(sid)) continue;
            liveById.set(sid, {
              id: sid,
              title,
              coverUrl: toHttpsCover(st?.pic_url),
              listenNum: Number(st?.listenNum || 0) || undefined,
              groupName: groupTitle,
            });
          }
        }

        if (liveById.size > 0) {
          const usedIds = new Set<string>();
          const mobileGroups: RadioCategoryGroup[] = QQ_FALLBACK_RADIO_GROUPS.map((g) => ({
            id: g.id,
            title: g.title,
            stations: g.stations.map((st) => {
              usedIds.add(st.id);
              const live = liveById.get(st.id);
              return live
                ? {
                    ...live,
                    title: st.title || live.title,
                    groupName: g.title,
                  }
                : st;
            }),
          }));

          // 保留官方实时接口下发的其余电台（如特色曲风/地方流派），放入「更多电台」避免遗漏
          const remaining: RadioStationItem[] = [];
          for (const [sid, st] of liveById.entries()) {
            if (!usedIds.has(sid)) {
              remaining.push({ ...st, groupName: '更多电台' });
            }
          }
          if (remaining.length > 0) {
            extraGroups.push({
              id: 'mobile-more',
              title: '更多电台',
              stations: remaining,
            });
          }

          const merged = [...mobileGroups, ...extraGroups];
          cachedRadioCategories = { fetchedAt: Date.now(), groups: merged };
          return merged;
        }
      } catch {
        // 弱网或接口波动时回退手机端内置 9 大分类，保证分类切换永不空白
      }

      return QQ_FALLBACK_RADIO_GROUPS;
    },

    async getSimilarTracks(item: MusicItem): Promise<MusicItem[]> {
      const cred = readCredential();
      const songId = Number(item.extra?.songId ?? item.extra?.id ?? 0);
      if (!Number.isSafeInteger(songId) || songId <= 0) {
        return [];
      }
      try {
        const data = await requestMusicu(
          'music.recommend.TrackRelationServer',
          'GetSimilarSongs',
          { songid: songId },
          cred
        );
        const rawList = Array.isArray(data?.vecSong)
          ? data.vecSong
          : Array.isArray(data?.tracks)
            ? data.tracks
            : [];
        const seen = new Set<string>([item.id]);
        const result: MusicItem[] = [];
        for (const entry of rawList) {
          const rawSong = entry?.track || entry?.songInfo || entry;
          const mapped = normalizeRawSong(rawSong as Record<string, any>);
          if (!mapped.id || seen.has(mapped.id)) continue;
          seen.add(mapped.id);
          mapped.extra = {
            ...(mapped.extra ?? {}),
            tag: '相似推荐',
            mobileRecSource: 'similar',
          };
          result.push(mapped);
          if (result.length >= 12) break;
        }
        return result;
      } catch {
        return [];
      }
    },

    async getDailySwipeTracks(
      firstPlay = true,
      stationId?: string,
      swipeContext?: DailySwipeContext
    ): Promise<MusicItem[]> {
      const cred = readCredential();
      const parsedId = Number(stationId);
      const radioId =
        Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : 99;

      const dislikedSet = new Set<string>();
      if (Array.isArray(swipeContext?.dislikedTrackIds)) {
        for (const rawId of swipeContext.dislikedTrackIds) {
          const trimmed = String(rawId || '').trim();
          if (!trimmed) continue;
          dislikedSet.add(trimmed);
          const sep = trimmed.lastIndexOf('::');
          if (sep >= 0) dislikedSet.add(trimmed.slice(sep + 2));
        }
      }

      // 分类电台（非猜你喜欢 id=99）直接走官方 pf.radiosvr 分类电台流
      if (radioId !== 99) {
        const seen = new Set<string>();
        const tracks: MusicItem[] = [];
        try {
          const data = await requestMusicu(
            'pf.radiosvr',
            'GetRadiosonglist',
            {
              id: radioId,
              firstplay: firstPlay ? 1 : 0,
              num: 20,
            },
            cred
          );
          const list = data?.track_list || data?.tracks || data?.songlist;
          if (Array.isArray(list)) {
            for (const raw of list) {
              const mapped = normalizeRawSong(raw as Record<string, any>);
              if (
                mapped.id &&
                !seen.has(mapped.id) &&
                !dislikedSet.has(mapped.id)
              ) {
                seen.add(mapped.id);
                tracks.push(mapped);
              }
            }
          }
        } catch {
          // ignore
        }
        return tracks;
      }

      // 手机端 QQ 音乐「猜你喜欢」多路召回推送逻辑：
      // 1. 手机端雷达推荐（TrackRelationServer.GetRadarSong）
      // 2. 手机端首页个性化流（RecommendFeed.get_recommend_feed + v_cache/v_uniq 游标翻页）
      // 3. 正反馈种子相似歌曲扩散（TrackRelationServer.GetSimilarSongs）
      // 4. 官方个性电台（pf.radiosvr.GetRadiosonglist id=99）稳态兜底
      if (firstPlay) {
        mobileFeedPage = 1;
        mobileFeedCache = [];
        mobileFeedUniq = [];
        mobileRadarPage = 1;
        mobileSessionSeenIds.clear();
      }

      const seedNumericIds: number[] = [];
      if (Array.isArray(swipeContext?.positiveSeedTracks)) {
        for (const seed of swipeContext.positiveSeedTracks) {
          const sid = Number(seed?.extra?.songId ?? seed?.extra?.id ?? 0);
          if (Number.isSafeInteger(sid) && sid > 0 && !seedNumericIds.includes(sid)) {
            seedNumericIds.push(sid);
          }
        }
      }

      const mapRawList = (
        list: unknown,
        sourceTag: string,
        sourceKey: 'radar' | 'feed' | 'similar' | 'radio'
      ): MusicItem[] => {
        if (!Array.isArray(list)) return [];
        const out: MusicItem[] = [];
        for (const entry of list) {
          const rawSong =
            (entry as Record<string, any>)?.track ||
            (entry as Record<string, any>)?.songInfo ||
            entry;
          const mapped = normalizeRawSong(rawSong as Record<string, any>);
          if (!mapped.id || dislikedSet.has(mapped.id)) continue;
          mapped.extra = {
            ...(mapped.extra ?? {}),
            tag: sourceTag,
            mobileRecSource: sourceKey,
          };
          out.push(mapped);
        }
        return out;
      };

      const fetchRadarChannel = async (): Promise<MusicItem[]> => {
        try {
          const pageToUse = mobileRadarPage;
          mobileRadarPage += 1;
          const data = await requestMusicu(
            'music.recommend.TrackRelationServer',
            'GetRadarSong',
            {
              Page: pageToUse,
              ReqType: 0,
              FavSongs: seedNumericIds.slice(0, 10),
              EntranceSongs: seedNumericIds.slice(0, 3),
            },
            cred
          );
          return mapRawList(
            data?.vecSong || data?.tracks || data?.songlist || data?.list,
            '雷达猜你喜欢',
            'radar'
          );
        } catch {
          return [];
        }
      };

      const fetchFeedChannel = async (): Promise<MusicItem[]> => {
        try {
          const pageToUse = mobileFeedPage;
          mobileFeedPage += 1;
          const feed = await requestMusicu(
            'music.recommend.RecommendFeed',
            'get_recommend_feed',
            {
              direction: firstPlay ? 0 : 1,
              page: pageToUse,
              v_cache: mobileFeedCache.slice(-60),
              v_uniq: mobileFeedUniq.slice(-60),
              s_num: 0,
            },
            cred
          );
          const shelves = Array.isArray(feed?.v_shelf) ? feed.v_shelf : [];
          const songIds: number[] = [];
          for (const sh of shelves) {
            const niches = Array.isArray(sh?.v_niche) ? sh.v_niche : [];
            for (const n of niches) {
              const cards = Array.isArray(n?.v_card) ? n.v_card : [];
              for (const card of cards) {
                if (card?.type === 200) {
                  const sid = Number(card.id);
                  if (Number.isSafeInteger(sid) && sid > 0 && !songIds.includes(sid)) {
                    songIds.push(sid);
                  }
                }
              }
            }
          }
          if (songIds.length === 0) return [];
          const batchIds = songIds.slice(0, 16);
          mobileFeedCache = [...mobileFeedCache, ...batchIds].slice(-120);
          mobileFeedUniq = [...mobileFeedUniq, ...batchIds].slice(-120);
          const detail = await requestMusicu(
            'music.trackInfo.UniformRuleCtrl',
            'CgiGetTrackInfo',
            { ids: batchIds, types: batchIds.map(() => 0) },
            cred
          );
          return mapRawList(detail?.tracks, '个性推荐流', 'feed');
        } catch {
          return [];
        }
      };

      const fetchSimilarChannel = async (): Promise<MusicItem[]> => {
        if (seedNumericIds.length === 0) return [];
        const pickIdx = (mobileRadarPage + mobileFeedPage) % seedNumericIds.length;
        const seedId = seedNumericIds[pickIdx];
        try {
          const data = await requestMusicu(
            'music.recommend.TrackRelationServer',
            'GetSimilarSongs',
            { songid: seedId },
            cred
          );
          return mapRawList(
            data?.vecSong || data?.tracks,
            '红心相似扩散',
            'similar'
          ).slice(0, 8);
        } catch {
          return [];
        }
      };

      const fetchRadio99Channel = async (): Promise<MusicItem[]> => {
        try {
          const data = await requestMusicu(
            'pf.radiosvr',
            'GetRadiosonglist',
            {
              id: 99,
              firstplay: firstPlay ? 1 : 0,
              num: 20,
            },
            cred
          );
          return mapRawList(
            data?.track_list || data?.tracks || data?.songlist,
            '个性电台',
            'radio'
          );
        } catch {
          return [];
        }
      };

      const [radarTracks, similarTracks, feedTracks, radioTracks] = await Promise.all([
        fetchRadarChannel(),
        fetchSimilarChannel(),
        fetchFeedChannel(),
        fetchRadio99Channel(),
      ]);

      // 多路轮询混排（手机端推荐体感：雷达 + 相似扩散 + 首页流 + 个性电台交错穿插）
      const buckets = [radarTracks, similarTracks, feedTracks, radioTracks].filter(
        (b) => b.length > 0
      );
      const merged: MusicItem[] = [];
      const seenInBatch = new Set<string>();
      const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);

      for (let i = 0; i < maxLen && merged.length < 24; i += 1) {
        for (const bucket of buckets) {
          const item = bucket[i];
          if (!item || seenInBatch.has(item.id) || mobileSessionSeenIds.has(item.id)) {
            continue;
          }
          seenInBatch.add(item.id);
          merged.push(item);
          if (merged.length >= 24) break;
        }
      }

      // 若本次新歌因历史去重偏少，允许补入同批未重复的候选避免空屏
      if (merged.length < 10) {
        for (const bucket of buckets) {
          for (const item of bucket) {
            if (!item || seenInBatch.has(item.id)) continue;
            seenInBatch.add(item.id);
            merged.push(item);
            if (merged.length >= 20) break;
          }
          if (merged.length >= 20) break;
        }
      }

      for (const item of merged) {
        mobileSessionSeenIds.add(item.id);
      }
      if (mobileSessionSeenIds.size > 240) {
        const keep = Array.from(mobileSessionSeenIds).slice(-160);
        mobileSessionSeenIds.clear();
        keep.forEach((id) => mobileSessionSeenIds.add(id));
      }

      return merged;
    },

    async getDailyRecommendTracks(): Promise<MusicItem[]> {
      const cred = readCredential();
      const seen = new Set<string>();
      const tracks: MusicItem[] = [];

      const appendSongs = (list: unknown) => {
        if (!Array.isArray(list)) return;
        for (const raw of list) {
          if (tracks.length >= 30) break;
          const mapped = normalizeRawSong(raw as Record<string, any>);
          if (mapped.id && !seen.has(mapped.id)) {
            seen.add(mapped.id);
            tracks.push(mapped);
          }
        }
      };

      let feedShelves: any[] = [];
      let daily30DissId = 0;

      // 1. 拉取 QQ 音乐个性化推荐流，定位「每日30首」歌单 ID（dirid=202）
      try {
        const feed = await requestMusicu(
          'music.recommend.RecommendFeed',
          'get_recommend_feed',
          { direction: 0, page: 1, v_cache: [], v_uniq: [], s_num: 0 },
          cred
        );
        feedShelves = Array.isArray(feed?.v_shelf) ? feed.v_shelf : [];
        for (const sh of feedShelves) {
          const niches = Array.isArray(sh?.v_niche) ? sh.v_niche : [];
          for (const n of niches) {
            const cards = Array.isArray(n?.v_card) ? n.v_card : [];
            for (const card of cards) {
              if (
                String(card?.miscellany?.dirid || '') === '202' ||
                /每日\s*30/.test(String(card?.title || ''))
              ) {
                const candidate = Number(card?.id || 0);
                if (Number.isSafeInteger(candidate) && candidate > 0) {
                  daily30DissId = candidate;
                }
              }
            }
          }
        }
      } catch {
        // 推荐流异常时继续尝试后续兜底通道
      }

      // 2. 优先直读账号专属「每日30首」AI 歌单（disstid 或 dirid=202）
      if (daily30DissId > 0) {
        try {
          const data = await requestMusicu(
            'music.srfDissInfo.DissInfo',
            'CgiGetDiss',
            {
              disstid: daily30DissId,
              dirid: 0,
              tag: true,
              song_begin: 0,
              song_num: 30,
              userinfo: true,
              orderlist: true,
              onlysonglist: false,
            },
            cred
          );
          const cd = data?.cdlist?.[0] || data;
          appendSongs(cd?.songlist || cd?.songList || data?.songlist);
        } catch {
          // 继续尝试 aiDissInfo
        }
      }

      if (tracks.length < 30 && cred) {
        try {
          const aiData = await requestMusicu(
            'music.srfDissInfo.aiDissInfo',
            'uniform_get_Dissinfo',
            {
              dirid: 202,
              disstid: daily30DissId,
              song_begin: 0,
              song_num: 30,
              onlysonglist: 0,
              userinfo: 1,
              tag: 1,
              orderlist: 1,
              new_format: 1,
              platform: 'yqq',
            },
            cred
          );
          appendSongs(aiData?.songlist || aiData?.cdlist?.[0]?.songlist);
        } catch {
          // 继续走个性化推荐单曲货架
        }
      }

      // 3. 从 RecommendFeed 首页个性化推荐曲目货架（type=200）批量补全真实可播单曲
      if (tracks.length < 30 && feedShelves.length > 0) {
        const songIds: number[] = [];
        for (const sh of feedShelves) {
          const niches = Array.isArray(sh?.v_niche) ? sh.v_niche : [];
          for (const n of niches) {
            const cards = Array.isArray(n?.v_card) ? n.v_card : [];
            for (const card of cards) {
              if (card?.type === 200) {
                const sid = Number(card.id);
                if (Number.isSafeInteger(sid) && sid > 0 && !songIds.includes(sid)) {
                  songIds.push(sid);
                }
              }
            }
          }
        }
        const needCount = 30 - tracks.length;
        const batchIds = songIds.slice(0, Math.min(36, needCount + 6));
        if (batchIds.length > 0) {
          try {
            const detail = await requestMusicu(
              'music.trackInfo.UniformRuleCtrl',
              'CgiGetTrackInfo',
              { ids: batchIds, types: batchIds.map(() => 0) },
              cred
            );
            appendSongs(detail?.tracks);
          } catch {
            // 忽略异常继续走电台补齐
          }
        }
      }

      // 4. 若仍不足 30 首，用 QQ 音乐官方「猜你喜欢」个性电台（id=99）补足至 30 首
      if (tracks.length < 30) {
        try {
          const radioData = await requestMusicu(
            'pf.radiosvr',
            'GetRadiosonglist',
            { id: 99, firstplay: 1, num: 30 },
            cred
          );
          appendSongs(
            radioData?.track_list || radioData?.tracks || radioData?.songlist
          );
        } catch {
          // ignore
        }
      }

      return tracks.slice(0, 30);
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      if (playlistId === QQ_DAILY_30_PLAYLIST_ID) {
        return this.getDailyRecommendTracks!();
      }
      const cred = readCredential();

      // 收藏专辑通道：id 形如 album_<albumMid> 或 album_<albumId>（兼容旧版 album: 前缀）
      if (playlistId.startsWith('album_') || playlistId.startsWith('album:')) {
        const rawKey = playlistId.slice(6).trim();
        if (!rawKey) throw new Error('QQ 音乐专辑标识无效');
        const isNumericId = /^\d+$/.test(rawKey);
        const allSongs: MusicItem[] = [];
        const seen = new Set<string>();
        const PAGE_SIZE = 100;
        try {
          for (let begin = 0; begin < 500; begin += PAGE_SIZE) {
            const data = await requestMusicu(
              'music.musichallAlbum.AlbumSongList',
              'GetAlbumSongList',
              {
                albumMid: isNumericId ? '' : rawKey,
                albumID: isNumericId ? Number(rawKey) : 0,
                begin,
                num: PAGE_SIZE,
                order: 2,
              },
              cred,
              { ct: '19', cv: '1859' }
            );
            const list = Array.isArray(data?.songList)
              ? data.songList
              : Array.isArray(data?.songlist)
                ? data.songlist
                : [];
            if (list.length === 0) break;
            let added = 0;
            for (const entry of list) {
              const rawSong = entry?.songInfo || entry;
              const mapped = normalizeRawSong(rawSong as Record<string, any>);
              if (mapped.id && !seen.has(mapped.id)) {
                seen.add(mapped.id);
                allSongs.push(mapped);
                added += 1;
              }
            }
            const total = Number(data?.totalNum ?? 0);
            if (list.length < PAGE_SIZE || added === 0 || (total > 0 && begin + list.length >= total)) {
              break;
            }
          }
        } catch {
          // 交由下方旧版专辑详情 CGI 兜底
        }

        if (allSongs.length === 0) {
          try {
            const fallback = await requestWebApi(
              'https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_info_cp.fcg',
              isNumericId ? { albumid: rawKey } : { albummid: rawKey },
              cred
            );
            const list = Array.isArray(fallback?.list) ? fallback.list : [];
            for (const rawSong of list) {
              const mapped = normalizeRawSong(rawSong as Record<string, any>);
              if (mapped.id && !seen.has(mapped.id)) {
                seen.add(mapped.id);
                allSongs.push(mapped);
              }
            }
          } catch {
            // ignore
          }
        }
        return allSongs;
      }

      const dissId = Number(playlistId);
      if (!/^\d+$/.test(String(playlistId)) || !Number.isSafeInteger(dissId) || dissId <= 0) {
        throw new Error('QQ 音乐歌单标识无效');
      }
      const fetchPage = async (begin: number, firstPage = false) => {
        const data = await requestMusicu(
          'music.srfDissInfo.DissInfo',
          'CgiGetDiss',
          {
            disstid: dissId,
            dirid: 0,
            tag: firstPage,
            song_begin: begin,
            song_num: 100,
            userinfo: firstPage,
            orderlist: true,
            onlysonglist: !firstPage,
          },
          cred
        );
        const cd = data.cdlist?.[0] || data;
        const list = cd.songlist || cd.songList || data.songlist;
        const total = Number(cd.total_song_num ?? cd.songnum ?? data.total_song_num ?? 0);
        return { list: Array.isArray(list) ? list : [], total };
      };

      const seen = new Set<string>();
      const tracks: MusicItem[] = [];
      const appendList = (list: any[]) => {
        for (const song of list) {
          const mapped = normalizeRawSong(song);
          if (mapped.id && !seen.has(mapped.id)) {
            seen.add(mapped.id);
            tracks.push(mapped);
          }
        }
      };

      const first = await fetchPage(0, true);
      appendList(first.list);
      if (first.list.length < 100 || (first.total > 0 && first.list.length >= first.total)) {
        return tracks;
      }

      const maxTotal = Math.min(first.total > 0 ? first.total : 5000, 5000);
      const begins: number[] = [];
      for (let begin = 100; begin < maxTotal; begin += 100) {
        begins.push(begin);
      }

      const CONCURRENCY = 3;
      let lastPageError: unknown = null;
      for (let i = 0; i < begins.length; i += CONCURRENCY) {
        const slice = begins.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(
          slice.map((b) => fetchPage(b, false))
        );
        let reachedEnd = false;
        for (let j = 0; j < settled.length; j += 1) {
          let outcome = settled[j];
          if (outcome.status === 'rejected') {
            // 单页瞬时抖动重试 1 次，避免 15 页里抖 1 页导致全单作废
            try {
              const retried = await fetchPage(slice[j], false);
              outcome = { status: 'fulfilled', value: retried };
            } catch (err) {
              lastPageError = err;
            }
          }
          if (outcome.status === 'fulfilled') {
            appendList(outcome.value.list);
            if (outcome.value.list.length < 100) reachedEnd = true;
          }
        }
        if (reachedEnd) break;
      }

      if (tracks.length === 0 && lastPageError) {
        throw lastPageError;
      }

      return tracks;
    },

    async toggleFavoriteTrack(item: MusicItem, like: boolean): Promise<boolean> {
      const cred = readCredential();
      if (!cred) {
        throw new Error('请先在设置中扫码登录 QQ 音乐，再操作「我喜欢」');
      }

      const songmid = String(item.extra?.songmid || item.id || '').trim();
      let songId = Number(item.extra?.songid || item.extra?.songId || 0);
      if (!songId && songmid) {
        try {
          const detail = await requestMusicu(
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_mid: songmid, song_type: 0 },
            cred
          );
          songId = Number(detail?.track_info?.id || 0);
        } catch {
          // ignore
        }
      }

      if (!Number.isSafeInteger(songId) || songId <= 0) {
        throw new Error('缺少有效的 QQ 音乐歌曲数字 ID，暂无法写入「我喜欢」');
      }

      const method = like ? 'AddSonglist' : 'DelSonglist';
      await requestMusicu(
        'music.musicasset.PlaylistDetailWrite',
        method,
        {
          dirId: 201,
          v_songInfo: [{ songType: 0, songId }],
        },
        cred
      );
      return like;
    },

    async manipulatePlaylistTracks(
      playlistId: string,
      tracks: MusicItem[],
      op: 'add' | 'remove'
    ): Promise<boolean> {
      const cred = readCredential();
      if (!cred) {
        throw new Error('请先在设置中扫码登录 QQ 音乐，再管理自建歌单');
      }
      const dirId = Number(playlistId);
      if (!Number.isSafeInteger(dirId) || dirId <= 0) {
        throw new Error('无效的 QQ 音乐歌单 ID');
      }
      const songInfos: Array<{ songType: number; songId: number }> = [];
      for (const item of tracks) {
        let songId = Number(item.extra?.songid || item.extra?.songId || 0);
        const songmid = String(item.extra?.songmid || item.id || '').trim();
        if (!songId && songmid) {
          try {
            const detail = await requestMusicu(
              'music.pf_song_detail_svr',
              'get_song_detail_yqq',
              { song_mid: songmid, song_type: 0 },
              cred
            );
            songId = Number(detail?.track_info?.id || 0);
          } catch {
            // ignore
          }
        }
        if (Number.isSafeInteger(songId) && songId > 0) {
          songInfos.push({ songType: 0, songId });
        }
      }
      if (songInfos.length === 0) return false;

      await requestMusicu(
        'music.musicasset.PlaylistDetailWrite',
        op === 'add' ? 'AddSonglist' : 'DelSonglist',
        {
          dirId,
          v_songInfo: songInfos,
        },
        cred
      );
      return true;
    },

    async createUserPlaylist(name: string): Promise<PlaylistItem | null> {
      const cred = readCredential();
      if (!cred) {
        throw new Error('请先在设置中扫码登录 QQ 音乐，再新建歌单');
      }
      const trimmed = name.trim();
      if (!trimmed) throw new Error('歌单名称不能为空');
      const data = await requestMusicu(
        'music.musicasset.PlaylistBaseWrite',
        'AddPlaylist',
        { dirName: trimmed },
        cred
      );
      const id = String(data?.result?.dirId || data?.dirId || '').trim();
      if (!id) return null;
      return {
        id,
        pluginId: QQ_DIRECT_PLUGIN_ID,
        name: trimmed,
        trackCount: 0,
        category: 'created',
      };
    },

    async reportTrackPlay(
      item: MusicItem,
      payload: TrackPlayReportPayload
    ): Promise<boolean> {
      // QQ 音乐听歌记录/播放次数接口每次上报即累加 listenCnt，仅在有效听歌/播完阶段上报一次避免重复计数
      if (payload.stage !== 'complete') return false;
      const cred = readCredential();
      if (!cred) return false;

      const songmid = String(item.extra?.songmid || item.id || '').trim();
      let songId = Number(item.extra?.songid || item.extra?.songId || 0);
      if (!songId && songmid) {
        try {
          const detail = await requestMusicu(
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_mid: songmid, song_type: 0 },
            cred
          );
          songId = Number(detail?.track_info?.id || 0);
        } catch {
          // ignore
        }
      }
      if (!Number.isSafeInteger(songId) || songId <= 0) return false;

      const res = await requestMusicu(
        'music.musicasset.PlayRecentlyWrite',
        'ReportPlayRecentlyInfo',
        {
          data: [
            {
              id: String(songId),
              lastTime: Math.floor(Date.now() / 1000),
              listenCnt: 1,
              type: 2,
            },
          ],
        },
        cred
      );
      return res?.ret === undefined || Number(res.ret) === 0;
    },

    async getComments(item: MusicItem): Promise<TrackComment[]> {
      let songId = Number(item.extra?.songid || 0);
      const songmid = String(item.extra?.songmid || item.id || '').trim();
      if (!songId && songmid) {
        try {
          const detail = await requestMusicu(
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_mid: songmid },
            readCredential()
          );
          songId = Number(detail?.track_info?.id || 0);
        } catch {
          // ignore
        }
      }
      if (!songId) return [];

      const url = buildQueryUrl('https://c.y.qq.com/base/fcgi-bin/fcg_global_comment_h5.fcg', {
        biztype: 1,
        topid: songId,
        cmd: 8,
        needmusiccrit: 0,
        pagenum: 0,
        pagesize: 25,
        lasthotcommentid: '',
        domain: 'qq.com',
        ct: 24,
        cv: 10101010,
      });

      const res = await context.http.request({
        url,
        method: 'GET',
        headers: {
          'User-Agent': DESKTOP_UA,
          Referer: 'https://y.qq.com/',
        },
      });
      if (!res.ok) return [];
      try {
        const json = JSON.parse(res.body);
        const hotList: any[] = json?.hot_comment?.commentlist || [];
        const newList: any[] = json?.comment?.commentlist || [];
        const merged = [
          ...hotList.map((c) => ({ ...c, __hot: true })),
          ...newList.map((c) => ({ ...c, __hot: false })),
        ];
        const seen = new Set<string>();
        const result: TrackComment[] = [];
        for (const c of merged) {
          const id = String(c.commentid || c.rootcommentid || '');
          const content = decodeHtmlEntities(String(c.rootcommentcontent || c.middlecommentcontent?.[0]?.subcommentcontent || '')).trim();
          if (!id || !content || seen.has(id)) continue;
          seen.add(id);
          const tsMs = c.time ? Number(c.time) * 1000 : undefined;
          result.push({
            id,
            author: decodeHtmlEntities(String(c.nick || 'QQ 音乐用户')),
            avatarUrl: toHttpsCover(c.avatarurl),
            content,
            likedCount: Number(c.praisenum || 0),
            timeText: tsMs ? formatDateYmd(tsMs) : undefined,
            timestampMs: tsMs && Number.isFinite(tsMs) ? tsMs : undefined,
            isHot: Boolean(c.__hot),
          });
        }
        return result.slice(0, 40);
      } catch {
        return [];
      }
    },

    async getMvUrl(item: MusicItem): Promise<string | null> {
      let vid = String(item.extra?.mvVid || '').trim();
      const songmid = String(item.extra?.songmid || item.id || '').trim();
      if (!vid && songmid) {
        try {
          const detail = await requestMusicu(
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_mid: songmid },
            readCredential()
          );
          vid = String(detail?.track_info?.mv?.vid || '').trim();
        } catch {
          // ignore
        }
      }
      if (!vid || vid === '0') return null;
      return `https://y.qq.com/n/ryqq/mv/${encodeURIComponent(vid)}`;
    },
  };
}

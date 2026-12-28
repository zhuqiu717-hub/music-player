export interface MusicItem {
  id: string;
  pluginId: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  duration?: number; // 毫秒
  extra?: Record<string, any>; // 存放各平台自有字段（如 songmid、mediaMid）
}

export interface PlaylistItem {
  id: string;
  pluginId: string;
  name: string;
  coverUrl?: string;
  trackCount?: number;
  category: 'favorite' | 'created' | 'collected' | 'album'; // 对应：我喜欢 / 自建歌单 / 收藏歌单 / 收藏专辑
  description?: string;
}

export interface DailySwipeContext {
  /** 会话中已红心或完播的正反馈种子歌曲（用于手机端雷达/相似扩散） */
  positiveSeedTracks?: MusicItem[];
  /** 已标记「不喜欢」的曲目 ID 集合 */
  dislikedTrackIds?: string[];
  /** 近期已刷过的曲目 ID 集合（用于跨批次去重） */
  recentTrackIds?: string[];
}

export interface LyricData {
  original?: string; // 原文 LRC
  translation?: string; // 中文翻译 LRC
  romanization?: string; // 罗马音/音译 LRC（适配日语、韩语等）
  yrc?: string; // 逐字 YRC 时间轴（如 [startMs,durMs](wordStart,wordDur,0)字）
  isInstrumental?: boolean; // 是否为纯音乐
}

export interface PluginConfigField {
  key: string; // 如 'apiBaseUrl', 'cookie', 'uin'
  label: string;
  type: 'text' | 'password' | 'url';
  placeholder?: string;
}

export interface MediaSourceResult {
  url: string;
  /** 同一音质下的备用 CDN 直链，主节点播放报 Source error 时自动轮询切换 */
  backupUrls?: string[];
  headers?: Record<string, string>;
}

export interface TrackComment {
  id: string;
  author: string;
  avatarUrl?: string;
  content: string;
  likedCount: number;
  timeText?: string;
  timestampMs?: number;
  isHot?: boolean;
}

export interface RadioStationItem {
  id: string;
  title: string;
  coverUrl?: string;
  listenNum?: number;
  groupName?: string;
}

export interface RadioCategoryGroup {
  id: string;
  title: string;
  stations: RadioStationItem[];
}

export interface PluginHttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** 仅限幂等读取在短暂网络/502/503/504 错误时允许重试 1 次 */
  retry?: boolean;
}

export interface PluginHttpResponse {
  ok: boolean;
  status: number;
  body: string;
  headers: Record<string, string>;
  setCookie: string;
  /** 原生分开的多条 Set-Cookie 数组（若运行时支持 getSetCookie），彻底避免逗号拼接歧义 */
  setCookies?: string[];
  error?: string;
}

export interface PluginHttpClient {
  /**
   * 统一网络请求桥：
   * - React Native 原生端（Android/iOS）直接使用原生 fetch，免受浏览器 CORS 限制，支持自定义 Referer / Origin / Cookie；
   * - Web 预览端自动兼容标准 fetch，并保留超时中止与响应头归一化。
   */
  request: (options: PluginHttpRequestOptions) => Promise<PluginHttpResponse>;
}

export interface PluginAccountProfile {
  uid: string;
  nickname: string;
  avatarUrl?: string;
  vipLabel?: string;
}

export interface PluginQrLoginSession {
  qrKey: string;
  /** 二维码编码内容（传入后客户端纯 TS 自动渲染矢量二维码，零外部依赖） */
  qrUrl?: string;
  /** 若服务端直接返回二维码图片 data:image/...;base64 可直接展示 */
  qrImageBase64?: string;
  tip?: string;
}

export interface PluginQrPollResult {
  status: 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error';
  message?: string;
  /** 登录成功后返回需写入插件配置的凭证键值对（如 { cookie, uid, refreshToken }） */
  credential?: Record<string, string>;
  profile?: PluginAccountProfile;
  expiresAt?: number;
}

export interface PluginAuthProvider {
  /** 发起扫码登录，获取二维码载荷 */
  startQrLogin?: () => Promise<PluginQrLoginSession>;
  /** 轮询扫码状态 */
  pollQrLogin?: (qrKey: string) => Promise<PluginQrPollResult>;
  /** 取消扫码会话，及时释放长连接/轮询资源 */
  cancelQrLogin?: (qrKey: string) => void;
  /** 凭证临期或失效时自动续签 */
  refreshCredential?: (
    credential: Record<string, string>
  ) => Promise<{ credential: Record<string, string>; expiresAt?: number } | null>;
  /** 校验当前凭证并拉取账号昵称/头像 */
  validateCredential?: (
    credential: Record<string, string>
  ) => Promise<{ valid: boolean; profile?: PluginAccountProfile }>;
}

export type TrackPlayReportStage = 'start' | 'complete';

export interface TrackPlayReportPayload {
  /** 'start' 表示起播（同步最近播放），'complete' 表示达到有效听歌阈值或播完（同步播放次数/听歌排行） */
  stage: TrackPlayReportStage;
  /** 本次实际累计播放时长（秒） */
  playedSec: number;
  /** 歌曲总时长（秒，可选） */
  durationSec?: number;
  /** 触发原因 */
  reason?: 'start' | 'threshold' | 'finish' | 'switch';
}

export interface MusicPlugin {
  id: string;
  name: string;
  version: string;
  // 插件所需配置项（例如代理地址、用户 Cookie），由设置页动态生成表单
  configSchema?: PluginConfigField[];
  // 可选账号登录协议（支持扫码登录、凭证校验与临期自动续签）
  auth?: PluginAuthProvider;

  // 核心能力
  search(query: string, page?: number): Promise<MusicItem[]>;
  searchAlbums?(query: string, page?: number): Promise<PlaylistItem[]>;
  getMediaSource(item: MusicItem, quality?: string): Promise<MediaSourceResult>;
  getLyric(item: MusicItem): Promise<LyricData>;

  // 歌单直读能力（可选实现，接入外部音源后直接读取账号歌单）
  getUserPlaylists?(): Promise<PlaylistItem[]>;
  getPlaylistTracks?(playlistId: string, page?: number): Promise<MusicItem[]>;

  // 个性化推荐能力（可选实现：日推 30 首、每日刷歌电台流、电台分类列表、红心/心动推荐、相似推荐、加入/移出我喜欢）
  getDailyRecommendTracks?(): Promise<MusicItem[]>;
  getDailySwipeTracks?(
    firstPlay?: boolean,
    stationId?: string,
    swipeContext?: DailySwipeContext
  ): Promise<MusicItem[]>;
  getDailySwipeCategories?(): Promise<RadioCategoryGroup[]>;
  getHeartRecommendTracks?(): Promise<MusicItem[]>;
  getSimilarTracks?(item: MusicItem): Promise<MusicItem[]>;
  toggleFavoriteTrack?(item: MusicItem, like: boolean): Promise<boolean>;

  // 自建歌单写入能力（可选实现：向指定歌单批量添加/移出歌曲、新建自建歌单）
  manipulatePlaylistTracks?(
    playlistId: string,
    tracks: MusicItem[],
    op: 'add' | 'remove'
  ): Promise<boolean>;
  createUserPlaylist?(name: string): Promise<PlaylistItem | null>;

  // 播放次数 / 听歌历史同步至账号端（可选实现）
  reportTrackPlay?(item: MusicItem, payload: TrackPlayReportPayload): Promise<boolean>;

  // 评论区与 MV 链接（可选实现）
  getComments?(item: MusicItem): Promise<TrackComment[]>;
  getMvUrl?(item: MusicItem): Promise<string | null>;
}

export type PluginConfigValues = Record<string, string>;

export type PluginOrigin = 'builtin' | 'url' | 'script';

export interface InstalledPluginRecord {
  id: string;
  name: string;
  version: string;
  origin: PluginOrigin;
  enabled: boolean;
  sourceUrl?: string;
  scriptCode?: string;
  configSchema: PluginConfigField[];
  supportsQrLogin?: boolean;
  installedAt: number;
  lastError?: string | null;
}

export interface PluginRuntimeContext {
  /** 获取当前插件的配置项（实时读取，确保用户在设置页更新 Cookie/代理地址后立即生效） */
  getConfig: () => Readonly<PluginConfigValues>;
  /** 读取单个配置值 */
  getConfigValue: (key: string) => string | undefined;
  /** 受控原生 fetch */
  fetch: typeof fetch;
  /** 增强型原生 HTTP 客户端（支持超时、Set-Cookie 提取与原生自定义 Referer/Cookie） */
  http: PluginHttpClient;
  /** 隔离日志输出 */
  log: (...args: unknown[]) => void;
}

export type MusicPluginFactory = (context: PluginRuntimeContext) => MusicPlugin;

export interface SafePluginCallResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  pluginId: string;
}

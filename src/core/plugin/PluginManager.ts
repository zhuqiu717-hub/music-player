import type {
  DailySwipeContext,
  InstalledPluginRecord,
  LyricData,
  MediaSourceResult,
  MusicItem,
  MusicPlugin,
  PlaylistItem,
  PluginAccountProfile,
  PluginConfigValues,
  PluginOrigin,
  PluginQrLoginSession,
  PluginQrPollResult,
  PluginRuntimeContext,
  RadioCategoryGroup,
  SafePluginCallResult,
  TrackComment,
  TrackPlayReportPayload,
} from '@/types/plugin';
import { createPluginHttpClient } from './pluginHttp';
import { evaluatePluginScript, validateMusicPlugin } from './pluginRuntime';

// 外层超时严格大于内层 pluginHttp（8.5s × 2 + 退避 ≈ 17.4s），彻底消除超时倒挂
const DEFAULT_CALL_TIMEOUT_MS = 20000;
const PLAYLIST_CALL_TIMEOUT_MS = 45000;
const CREDENTIAL_REFRESH_TIMEOUT_MS = 8000;
const QR_START_TIMEOUT_MS = 25000;
const MAX_REMOTE_SCRIPT_BYTES = 512 * 1024; // 512KB

function getTimeoutForAction(actionName: string): number {
  if (
    actionName === 'getPlaylistTracks' ||
    actionName === 'getUserPlaylists' ||
    actionName === 'getDailyRecommendTracks' ||
    actionName === 'getDailySwipeTracks' ||
    actionName === 'getHeartRecommendTracks'
  ) {
    return PLAYLIST_CALL_TIMEOUT_MS;
  }
  if (
    actionName === 'auth.refreshCredential' ||
    actionName === 'auth.validateCredential'
  ) {
    return CREDENTIAL_REFRESH_TIMEOUT_MS;
  }
  if (actionName === 'auth.startQrLogin') {
    return QR_START_TIMEOUT_MS;
  }
  return DEFAULT_CALL_TIMEOUT_MS;
}

interface RegisteredPluginEntry {
  record: InstalledPluginRecord;
  instance: MusicPlugin;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
  onTimeout?: () => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        onTimeout?.();
      } catch {
        // ignore
      }
      reject(new Error(`${label} 超时 (${timeoutMs}ms)`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * 音源插件管理器：
 * 1. 管理内置插件与动态导入插件（URL / 粘贴 JS 脚本）；
 * 2. 将插件配置（Cookie / 代理地址等）动态注入插件上下文；
 * 3. 对所有插件方法调用进行异常隔离与超时保护，避免单插件异常导致 App 崩溃。
 */
export class PluginManager {
  private entries = new Map<string, RegisteredPluginEntry>();
  private configs = new Map<string, PluginConfigValues>();
  private inFlightReads = new Map<string, Promise<SafePluginCallResult<any>>>();
  private activeControllers = new Map<
    string,
    Set<{ controller: AbortController; startedAt: number }>
  >();

  private trackHttpController(
    getPluginId: () => string,
    controller: AbortController
  ): () => void {
    const pluginId = getPluginId();
    let bucket = this.activeControllers.get(pluginId);
    if (!bucket) {
      bucket = new Set();
      this.activeControllers.set(pluginId, bucket);
    }
    const item = { controller, startedAt: Date.now() };
    bucket.add(item);
    return () => {
      bucket?.delete(item);
      if (bucket && bucket.size === 0) {
        this.activeControllers.delete(pluginId);
      }
    };
  }

  private abortStaleControllers(
    pluginId: string,
    callStartedAt: number,
    timeoutMs: number
  ): void {
    const bucket = this.activeControllers.get(pluginId);
    if (!bucket || bucket.size === 0) return;
    // 仅掐断在本次超时调用前半窗口内发起的滞留连接，避免误伤刚刚并行发起的新请求
    const cutoff = callStartedAt + Math.max(50, Math.floor(timeoutMs * 0.5));
    for (const item of Array.from(bucket)) {
      if (item.startedAt <= cutoff) {
        try {
          item.controller.abort();
        } catch {
          // ignore
        }
      }
    }
  }

  createContext(pluginId: string): PluginRuntimeContext {
    const http = createPluginHttpClient((...args) => fetch(...args), {
      onControllerCreated: (controller) =>
        this.trackHttpController(() => pluginId, controller),
    });
    return {
      getConfig: () => ({ ...(this.configs.get(pluginId) ?? {}) }),
      getConfigValue: (key: string) => this.configs.get(pluginId)?.[key],
      fetch: (...args) => fetch(...args),
      http,
      log: (...args: unknown[]) => {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.log(`[Plugin:${pluginId}]`, ...args);
        }
      },
    };
  }

  /** 注册内置插件（如 MockPlugin） */
  registerBuiltin(
    factory: (context: PluginRuntimeContext) => MusicPlugin,
    options?: { enabled?: boolean; initialConfig?: PluginConfigValues }
  ): InstalledPluginRecord {
    // 先使用临时上下文获取 pluginId，再绑定真实 pluginId 上下文
    let boundId = 'builtin-pending';
    const http = createPluginHttpClient((...args) => fetch(...args), {
      onControllerCreated: (controller) =>
        this.trackHttpController(() => boundId, controller),
    });
    const lazyContext: PluginRuntimeContext = {
      getConfig: () => ({ ...(this.configs.get(boundId) ?? {}) }),
      getConfigValue: (key: string) => this.configs.get(boundId)?.[key],
      fetch: (...args) => fetch(...args),
      http,
      log: (...args: unknown[]) => {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.log(`[Plugin:${boundId}]`, ...args);
        }
      },
    };

    const instance = validateMusicPlugin(factory(lazyContext));
    boundId = instance.id;

    if (options?.initialConfig) {
      this.configs.set(instance.id, {
        ...(this.configs.get(instance.id) ?? {}),
        ...options.initialConfig,
      });
    }

    const record: InstalledPluginRecord = {
      id: instance.id,
      name: instance.name,
      version: instance.version,
      origin: 'builtin',
      enabled: options?.enabled ?? true,
      configSchema: instance.configSchema ?? [],
      supportsQrLogin: Boolean(instance.auth?.startQrLogin && instance.auth?.pollQrLogin),
      installedAt: Date.now(),
      lastError: null,
    };

    this.entries.set(instance.id, { record, instance });
    return record;
  }

  /** 通过 JS 脚本代码动态导入或恢复插件 */
  importFromScript(
    scriptCode: string,
    options?: {
      origin?: PluginOrigin;
      sourceUrl?: string;
      enabled?: boolean;
      installedAt?: number;
      initialConfig?: PluginConfigValues;
    }
  ): InstalledPluginRecord {
    let boundId = 'dynamic-pending';
    const http = createPluginHttpClient((...args) => fetch(...args), {
      onControllerCreated: (controller) =>
        this.trackHttpController(() => boundId, controller),
    });
    const lazyContext: PluginRuntimeContext = {
      getConfig: () => ({ ...(this.configs.get(boundId) ?? {}) }),
      getConfigValue: (key: string) => this.configs.get(boundId)?.[key],
      fetch: (...args) => fetch(...args),
      http,
      log: (...args: unknown[]) => {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.log(`[Plugin:${boundId}]`, ...args);
        }
      },
    };

    const instance = evaluatePluginScript(scriptCode, lazyContext);
    boundId = instance.id;

    const existing = this.entries.get(instance.id);
    if (existing?.record.origin === 'builtin') {
      throw new Error(`无法覆盖内置插件 ID: ${instance.id}`);
    }

    if (options?.initialConfig) {
      this.configs.set(instance.id, {
        ...(this.configs.get(instance.id) ?? {}),
        ...options.initialConfig,
      });
    }

    // 覆盖已有插件前尝试取消遗留的扫码会话
    if (existing) {
      try {
        existing.instance.auth?.cancelQrLogin?.('');
      } catch {
        // ignore
      }
    }

    const record: InstalledPluginRecord = {
      id: instance.id,
      name: instance.name,
      version: instance.version,
      origin: options?.origin ?? 'script',
      sourceUrl: options?.sourceUrl,
      scriptCode,
      enabled: options?.enabled ?? true,
      configSchema: instance.configSchema ?? [],
      supportsQrLogin: Boolean(instance.auth?.startQrLogin && instance.auth?.pollQrLogin),
      installedAt: options?.installedAt ?? Date.now(),
      lastError: null,
    };

    this.entries.set(instance.id, { record, instance });
    return record;
  }

  /** 通过远程 URL 拉取 JS 脚本并动态安装插件（含整体超时与大小上限保护） */
  async importFromUrl(url: string): Promise<InstalledPluginRecord> {
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error('插件地址必须以 http:// 或 https:// 开头');
    }

    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), DEFAULT_CALL_TIMEOUT_MS)
      : null;

    try {
      const response = await withTimeout(
        (async () => {
          const res = await fetch(trimmed, {
            signal: controller ? controller.signal : undefined,
          });
          if (!res.ok) {
            throw new Error(`下载插件失败 (HTTP ${res.status})`);
          }
          const contentLen = Number(res.headers?.get?.('content-length') ?? 0);
          if (contentLen > MAX_REMOTE_SCRIPT_BYTES) {
            throw new Error('插件脚本体积超过 512KB 安全上限');
          }
          const text = await res.text();
          if (text.length > MAX_REMOTE_SCRIPT_BYTES) {
            throw new Error('插件脚本体积超过 512KB 安全上限');
          }
          return text;
        })(),
        DEFAULT_CALL_TIMEOUT_MS,
        '拉取远程插件脚本'
      );

      return this.importFromScript(response, {
        origin: 'url',
        sourceUrl: trimmed,
        enabled: true,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  setEnabled(pluginId: string, enabled: boolean): void {
    const entry = this.entries.get(pluginId);
    if (!entry) return;
    entry.record = { ...entry.record, enabled };
  }

  uninstall(pluginId: string): boolean {
    const entry = this.entries.get(pluginId);
    if (!entry) return false;
    if (entry.record.origin === 'builtin') {
      throw new Error('内置演示插件不支持卸载，可将其关闭禁用');
    }
    try {
      entry.instance.auth?.cancelQrLogin?.('');
    } catch {
      // ignore
    }
    this.entries.delete(pluginId);
    this.configs.delete(pluginId);
    return true;
  }

  setConfig(pluginId: string, config: PluginConfigValues): void {
    this.configs.set(pluginId, { ...config });
  }

  getConfig(pluginId: string): PluginConfigValues {
    return { ...(this.configs.get(pluginId) ?? {}) };
  }

  getAllConfigs(): Record<string, PluginConfigValues> {
    const result: Record<string, PluginConfigValues> = {};
    this.configs.forEach((value, key) => {
      result[key] = { ...value };
    });
    return result;
  }

  getAllRecords(): InstalledPluginRecord[] {
    return Array.from(this.entries.values()).map((entry) => ({ ...entry.record }));
  }

  getRecord(pluginId: string): InstalledPluginRecord | undefined {
    const entry = this.entries.get(pluginId);
    return entry ? { ...entry.record } : undefined;
  }

  getEnabledRecords(): InstalledPluginRecord[] {
    return this.getAllRecords().filter((record) => record.enabled);
  }

  private setPluginError(pluginId: string, error: string | null): void {
    const entry = this.entries.get(pluginId);
    if (entry) {
      entry.record = { ...entry.record, lastError: error };
    }
  }

  private async runIsolated<T>(
    pluginId: string,
    actionName: string,
    executor: (plugin: MusicPlugin) => Promise<T>
  ): Promise<SafePluginCallResult<T>> {
    const entry = this.entries.get(pluginId);
    if (!entry) {
      return { ok: false, pluginId, error: `插件未安装: ${pluginId}` };
    }
    if (!entry.record.enabled) {
      return { ok: false, pluginId, error: `插件已禁用: ${entry.record.name}` };
    }

    try {
      const timeoutMs = getTimeoutForAction(actionName);
      const callStartedAt = Date.now();
      const data = await withTimeout(
        Promise.resolve().then(() => executor(entry.instance)),
        timeoutMs,
        `${entry.record.name}.${actionName}`,
        () => this.abortStaleControllers(pluginId, callStartedAt, timeoutMs)
      );
      this.setPluginError(pluginId, null);
      return { ok: true, pluginId, data };
    } catch (error) {
      const message = formatError(error);
      this.setPluginError(pluginId, `[${actionName}] ${message}`);
      return { ok: false, pluginId, error: message };
    }
  }

  async safeSearch(
    pluginId: string,
    query: string,
    page = 1
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    return this.runIsolated(pluginId, 'search', async (plugin) => {
      const list = await plugin.search(query, page);
      if (!Array.isArray(list)) return [];
      return list.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
    });
  }

  async searchAllEnabled(
    query: string,
    page = 1,
    pluginIds?: string[]
  ): Promise<{ items: MusicItem[]; errors: Array<{ pluginId: string; error: string }> }> {
    const enabled = this.getEnabledRecords();
    const targets =
      Array.isArray(pluginIds) && pluginIds.length > 0
        ? pluginIds
            .map((id) => enabled.find((r) => r.id === id))
            .filter((r): r is InstalledPluginRecord => Boolean(r))
        : enabled;
    const results = await Promise.all(
      targets.map((record) => this.safeSearch(record.id, query, page))
    );

    const items: MusicItem[] = [];
    const errors: Array<{ pluginId: string; error: string }> = [];

    for (const res of results) {
      if (res.ok && res.data) {
        items.push(...res.data);
      } else if (res.error) {
        errors.push({ pluginId: res.pluginId, error: res.error });
      }
    }

    return { items, errors };
  }

  async safeSearchAlbums(
    pluginId: string,
    query: string,
    page = 1
  ): Promise<SafePluginCallResult<PlaylistItem[]>> {
    return this.runIsolated(pluginId, 'searchAlbums', async (plugin) => {
      if (typeof plugin.searchAlbums !== 'function') return [];
      const res = await plugin.searchAlbums(query, page);
      if (!Array.isArray(res)) return [];
      return res.map((album) => ({ ...album, pluginId: album.pluginId || plugin.id }));
    });
  }

  async searchAllEnabledAlbums(
    query: string,
    page = 1,
    pluginIds?: string[]
  ): Promise<{ items: PlaylistItem[]; errors: Array<{ pluginId: string; error: string }> }> {
    const enabled = this.getEnabledRecords();
    const targets =
      Array.isArray(pluginIds) && pluginIds.length > 0
        ? pluginIds
            .map((id) => enabled.find((r) => r.id === id))
            .filter((r): r is InstalledPluginRecord => Boolean(r))
        : enabled;
    const results = await Promise.all(
      targets.map((record) => this.safeSearchAlbums(record.id, query, page))
    );

    const items: PlaylistItem[] = [];
    const errors: Array<{ pluginId: string; error: string }> = [];

    for (const res of results) {
      if (res.ok && res.data) {
        items.push(...res.data);
      } else if (res.error) {
        errors.push({ pluginId: res.pluginId, error: res.error });
      }
    }

    return { items, errors };
  }

  private coalescedRead<T>(
    key: string,
    factory: () => Promise<SafePluginCallResult<T>>
  ): Promise<SafePluginCallResult<T>> {
    const existing = this.inFlightReads.get(key);
    if (existing) return existing as Promise<SafePluginCallResult<T>>;
    const promise = factory().finally(() => {
      this.inFlightReads.delete(key);
    });
    this.inFlightReads.set(key, promise);
    return promise;
  }

  async safeGetMediaSource(
    item: MusicItem,
    quality?: string
  ): Promise<SafePluginCallResult<MediaSourceResult>> {
    const dedupeKey = `media::${item.pluginId}::${item.id}::${quality ?? ''}`;
    return this.coalescedRead(dedupeKey, () =>
      this.runIsolated(item.pluginId, 'getMediaSource', async (plugin) => {
        const source = await plugin.getMediaSource(item, quality);
        if (!source || typeof source.url !== 'string' || !source.url.trim()) {
          throw new Error('插件未返回有效的音频播放地址');
        }
        return source;
      })
    );
  }

  async safeGetLyric(item: MusicItem): Promise<SafePluginCallResult<LyricData>> {
    const dedupeKey = `lyric::${item.pluginId}::${item.id}`;
    return this.coalescedRead(dedupeKey, () =>
      this.runIsolated(item.pluginId, 'getLyric', async (plugin) => {
        const lyric = await plugin.getLyric(item);
        return lyric ?? {};
      })
    );
  }

  async safeGetComments(item: MusicItem): Promise<SafePluginCallResult<TrackComment[]>> {
    return this.runIsolated(item.pluginId, 'getComments', async (plugin) => {
      if (typeof plugin.getComments !== 'function') return [];
      const list = await plugin.getComments(item);
      return Array.isArray(list) ? list : [];
    });
  }

  async safeGetMvUrl(item: MusicItem): Promise<SafePluginCallResult<string | null>> {
    return this.runIsolated(item.pluginId, 'getMvUrl', async (plugin) => {
      if (typeof plugin.getMvUrl !== 'function') return null;
      return plugin.getMvUrl(item);
    });
  }

  async safeGetUserPlaylists(
    pluginId: string
  ): Promise<SafePluginCallResult<PlaylistItem[]>> {
    const dedupeKey = `playlists::${pluginId}`;
    return this.coalescedRead(dedupeKey, () =>
      this.runIsolated(pluginId, 'getUserPlaylists', async (plugin) => {
        if (typeof plugin.getUserPlaylists !== 'function') {
          return [];
        }
        const list = await plugin.getUserPlaylists();
        if (!Array.isArray(list)) return [];
        return list.map((pl) => ({ ...pl, pluginId: pl.pluginId || plugin.id }));
      })
    );
  }

  async getAllEnabledPlaylists(): Promise<{
    playlists: PlaylistItem[];
    errors: Array<{ pluginId: string; error: string }>;
  }> {
    const enabled = this.getEnabledRecords();
    const results = await Promise.all(
      enabled.map((record) => this.safeGetUserPlaylists(record.id))
    );

    const playlists: PlaylistItem[] = [];
    const errors: Array<{ pluginId: string; error: string }> = [];

    for (const res of results) {
      if (res.ok && res.data) {
        playlists.push(...res.data);
      } else if (res.error) {
        errors.push({ pluginId: res.pluginId, error: res.error });
      }
    }

    return { playlists, errors };
  }

  async safeGetPlaylistTracks(
    pluginId: string,
    playlistId: string,
    page = 1
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    const dedupeKey = `playlistTracks::${pluginId}::${playlistId}::${page}`;
    return this.coalescedRead(dedupeKey, () =>
      this.runIsolated(pluginId, 'getPlaylistTracks', async (plugin) => {
        if (typeof plugin.getPlaylistTracks !== 'function') {
          return [];
        }
        const tracks = await plugin.getPlaylistTracks(playlistId, page);
        if (!Array.isArray(tracks)) return [];
        return tracks.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
      })
    );
  }

  async safeGetDailyRecommendTracks(
    pluginId: string
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    return this.runIsolated(pluginId, 'getDailyRecommendTracks', async (plugin) => {
      if (typeof plugin.getDailyRecommendTracks !== 'function') {
        return [];
      }
      const tracks = await plugin.getDailyRecommendTracks();
      if (!Array.isArray(tracks)) return [];
      return tracks.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
    });
  }

  async safeGetDailySwipeTracks(
    pluginId: string,
    firstPlay = true,
    stationId?: string,
    swipeContext?: DailySwipeContext
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    return this.runIsolated(pluginId, 'getDailySwipeTracks', async (plugin) => {
      if (typeof plugin.getDailySwipeTracks !== 'function') {
        return [];
      }
      const tracks = await plugin.getDailySwipeTracks(firstPlay, stationId, swipeContext);
      if (!Array.isArray(tracks)) return [];
      return tracks.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
    });
  }

  async safeGetDailySwipeCategories(
    pluginId: string
  ): Promise<SafePluginCallResult<RadioCategoryGroup[]>> {
    return this.runIsolated(pluginId, 'getDailySwipeCategories', async (plugin) => {
      if (typeof plugin.getDailySwipeCategories !== 'function') {
        return [];
      }
      const groups = await plugin.getDailySwipeCategories();
      return Array.isArray(groups) ? groups : [];
    });
  }

  async safeGetHeartRecommendTracks(
    pluginId: string
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    return this.runIsolated(pluginId, 'getHeartRecommendTracks', async (plugin) => {
      if (typeof plugin.getHeartRecommendTracks !== 'function') {
        return [];
      }
      const tracks = await plugin.getHeartRecommendTracks();
      if (!Array.isArray(tracks)) return [];
      return tracks.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
    });
  }

  async safeGetSimilarTracks(
    item: MusicItem
  ): Promise<SafePluginCallResult<MusicItem[]>> {
    return this.runIsolated(item.pluginId, 'getSimilarTracks', async (plugin) => {
      if (typeof plugin.getSimilarTracks !== 'function') {
        return [];
      }
      const tracks = await plugin.getSimilarTracks(item);
      if (!Array.isArray(tracks)) return [];
      return tracks.map((track) => ({ ...track, pluginId: track.pluginId || plugin.id }));
    });
  }

  async safeToggleFavoriteTrack(
    item: MusicItem,
    like: boolean
  ): Promise<SafePluginCallResult<boolean>> {
    return this.runIsolated(item.pluginId, 'toggleFavoriteTrack', async (plugin) => {
      if (typeof plugin.toggleFavoriteTrack !== 'function') {
        throw new Error('该音源插件暂不支持直接写入「我喜欢」歌单');
      }
      return Boolean(await plugin.toggleFavoriteTrack(item, like));
    });
  }

  async safeReportTrackPlay(
    item: MusicItem,
    payload: TrackPlayReportPayload
  ): Promise<SafePluginCallResult<boolean>> {
    return this.runIsolated(item.pluginId, 'reportTrackPlay', async (plugin) => {
      if (typeof plugin.reportTrackPlay !== 'function') {
        return false;
      }
      return Boolean(await plugin.reportTrackPlay(item, payload));
    });
  }

  async safeManipulatePlaylistTracks(
    pluginId: string,
    playlistId: string,
    tracks: MusicItem[],
    op: 'add' | 'remove'
  ): Promise<SafePluginCallResult<boolean>> {
    return this.runIsolated(pluginId, 'manipulatePlaylistTracks', async (plugin) => {
      if (typeof plugin.manipulatePlaylistTracks !== 'function') {
        throw new Error('该音源插件暂不支持写入自建歌单');
      }
      return Boolean(await plugin.manipulatePlaylistTracks(playlistId, tracks, op));
    });
  }

  async safeCreateUserPlaylist(
    pluginId: string,
    name: string
  ): Promise<SafePluginCallResult<PlaylistItem | null>> {
    return this.runIsolated(pluginId, 'createUserPlaylist', async (plugin) => {
      if (typeof plugin.createUserPlaylist !== 'function') {
        throw new Error('该音源插件暂不支持新建歌单');
      }
      return plugin.createUserPlaylist(name);
    });
  }

  async safeStartQrLogin(
    pluginId: string
  ): Promise<SafePluginCallResult<PluginQrLoginSession>> {
    return this.runIsolated(pluginId, 'auth.startQrLogin', async (plugin) => {
      if (!plugin.auth?.startQrLogin) {
        throw new Error('该插件未实现扫码登录协议');
      }
      return plugin.auth.startQrLogin();
    });
  }

  async safePollQrLogin(
    pluginId: string,
    qrKey: string
  ): Promise<SafePluginCallResult<PluginQrPollResult>> {
    return this.runIsolated(pluginId, 'auth.pollQrLogin', async (plugin) => {
      if (!plugin.auth?.pollQrLogin) {
        throw new Error('该插件未实现扫码轮询协议');
      }
      return plugin.auth.pollQrLogin(qrKey);
    });
  }

  safeCancelQrLogin(pluginId: string, qrKey: string): void {
    const entry = this.entries.get(pluginId);
    try {
      entry?.instance.auth?.cancelQrLogin?.(qrKey);
    } catch {
      // 忽略取消时的清理异常
    }
  }

  async safeRefreshCredential(
    pluginId: string,
    credential: Record<string, string>
  ): Promise<
    SafePluginCallResult<{ credential: Record<string, string>; expiresAt?: number } | null>
  > {
    return this.runIsolated(pluginId, 'auth.refreshCredential', async (plugin) => {
      if (!plugin.auth?.refreshCredential) return null;
      return plugin.auth.refreshCredential(credential);
    });
  }

  async safeValidateCredential(
    pluginId: string,
    credential: Record<string, string>
  ): Promise<SafePluginCallResult<{ valid: boolean; profile?: PluginAccountProfile }>> {
    return this.runIsolated(pluginId, 'auth.validateCredential', async (plugin) => {
      if (!plugin.auth?.validateCredential) {
        return { valid: Object.keys(credential).length > 0 };
      }
      return plugin.auth.validateCredential(credential);
    });
  }
}

export const pluginManager = new PluginManager();

import type {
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
  SafePluginCallResult,
} from '@/types/plugin';
import { createPluginHttpClient } from './pluginHttp';
import { evaluatePluginScript, validateMusicPlugin } from './pluginRuntime';

const DEFAULT_CALL_TIMEOUT_MS = 15000;

interface RegisteredPluginEntry {
  record: InstalledPluginRecord;
  instance: MusicPlugin;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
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

  createContext(pluginId: string): PluginRuntimeContext {
    const http = createPluginHttpClient((...args) => fetch(...args));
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
    const http = createPluginHttpClient((...args) => fetch(...args));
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
    const http = createPluginHttpClient((...args) => fetch(...args));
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

    if (options?.initialConfig) {
      this.configs.set(instance.id, {
        ...(this.configs.get(instance.id) ?? {}),
        ...options.initialConfig,
      });
    }

    const existing = this.entries.get(instance.id);
    if (existing?.record.origin === 'builtin') {
      throw new Error(`无法覆盖内置插件 ID: ${instance.id}`);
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

  /** 通过远程 URL 拉取 JS 脚本并动态安装插件 */
  async importFromUrl(url: string): Promise<InstalledPluginRecord> {
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error('插件地址必须以 http:// 或 https:// 开头');
    }

    const response = await withTimeout(
      fetch(trimmed),
      DEFAULT_CALL_TIMEOUT_MS,
      '拉取远程插件脚本'
    );

    if (!response.ok) {
      throw new Error(`下载插件失败 (HTTP ${response.status})`);
    }

    const scriptCode = await response.text();
    return this.importFromScript(scriptCode, {
      origin: 'url',
      sourceUrl: trimmed,
      enabled: true,
    });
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
      const data = await withTimeout(
        Promise.resolve().then(() => executor(entry.instance)),
        DEFAULT_CALL_TIMEOUT_MS,
        `${entry.record.name}.${actionName}`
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
    page = 1
  ): Promise<{ items: MusicItem[]; errors: Array<{ pluginId: string; error: string }> }> {
    const enabled = this.getEnabledRecords();
    const results = await Promise.all(
      enabled.map((record) => this.safeSearch(record.id, query, page))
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

  async safeGetMediaSource(
    item: MusicItem,
    quality?: string
  ): Promise<SafePluginCallResult<MediaSourceResult>> {
    return this.runIsolated(item.pluginId, 'getMediaSource', async (plugin) => {
      const source = await plugin.getMediaSource(item, quality);
      if (!source || typeof source.url !== 'string' || !source.url.trim()) {
        throw new Error('插件未返回有效的音频播放地址');
      }
      return source;
    });
  }

  async safeGetLyric(item: MusicItem): Promise<SafePluginCallResult<LyricData>> {
    return this.runIsolated(item.pluginId, 'getLyric', async (plugin) => {
      const lyric = await plugin.getLyric(item);
      return lyric ?? {};
    });
  }

  async safeGetUserPlaylists(
    pluginId: string
  ): Promise<SafePluginCallResult<PlaylistItem[]>> {
    return this.runIsolated(pluginId, 'getUserPlaylists', async (plugin) => {
      if (typeof plugin.getUserPlaylists !== 'function') {
        return [];
      }
      const list = await plugin.getUserPlaylists();
      if (!Array.isArray(list)) return [];
      return list.map((pl) => ({ ...pl, pluginId: pl.pluginId || plugin.id }));
    });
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
    return this.runIsolated(pluginId, 'getPlaylistTracks', async (plugin) => {
      if (typeof plugin.getPlaylistTracks !== 'function') {
        return [];
      }
      const tracks = await plugin.getPlaylistTracks(playlistId, page);
      if (!Array.isArray(tracks)) return [];
      return tracks.map((item) => ({ ...item, pluginId: item.pluginId || plugin.id }));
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

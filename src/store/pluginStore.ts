import { create } from 'zustand';
import {
  createKugouDirectPlugin,
  KUGOU_DIRECT_PLUGIN_ID,
} from '@/core/plugin/kugouDirectPlugin';
import { createLocalLibraryPlugin } from '@/core/plugin/localLibraryPlugin';
import {
  createNeteaseDirectPlugin,
  NETEASE_DIRECT_PLUGIN_ID,
} from '@/core/plugin/neteaseDirectPlugin';
import { pluginManager } from '@/core/plugin/PluginManager';
import {
  createQQMusicDirectPlugin,
  QQ_DIRECT_PLUGIN_ID,
} from '@/core/plugin/qqMusicDirectPlugin';
import {
  appStorage,
  type PersistedCustomPlugin,
  type PersistedPluginsState,
} from '@/services/storage/storage';
import { LOCAL_PLUGIN_ID } from '@/store/localLibraryStore';
import type { InstalledPluginRecord, PluginConfigValues } from '@/types/plugin';

const LEGACY_MOCK_PLUGIN_ID = 'builtin-mock';

interface PluginStoreState {
  plugins: InstalledPluginRecord[];
  configs: Record<string, PluginConfigValues>;
  hydrated: boolean;
  importing: boolean;
  error: string | null;

  hydrate: () => Promise<void>;
  importPluginFromUrl: (url: string) => Promise<InstalledPluginRecord>;
  importPluginFromScript: (scriptCode: string) => Promise<InstalledPluginRecord>;
  togglePluginEnabled: (pluginId: string, enabled: boolean) => Promise<void>;
  uninstallPlugin: (pluginId: string) => Promise<void>;
  updatePluginConfig: (pluginId: string, config: PluginConfigValues) => Promise<void>;
  syncFromManager: () => void;
  syncConfigsFromManager: () => void;
  clearError: () => void;
}

function buildPersistedPluginsState(records: InstalledPluginRecord[]): PersistedPluginsState {
  const builtinEnabledMap: Record<string, boolean> = {};
  const customPlugins: PersistedCustomPlugin[] = [];

  for (const record of records) {
    if (record.origin === 'builtin') {
      builtinEnabledMap[record.id] = record.enabled;
    } else if (record.scriptCode) {
      customPlugins.push({
        id: record.id,
        origin: record.origin,
        sourceUrl: record.sourceUrl,
        scriptCode: record.scriptCode,
        enabled: record.enabled,
        installedAt: record.installedAt,
      });
    }
  }

  return { builtinEnabledMap, customPlugins };
}

export const usePluginStore = create<PluginStoreState>((set, get) => ({
  plugins: [],
  configs: {},
  hydrated: false,
  importing: false,
  error: null,

  hydrate: async () => {
    if (get().hydrated) return;

    const [persistedPlugins, persistedConfigs] = await Promise.all([
      appStorage.loadPluginsState(),
      appStorage.loadPluginConfigs(),
    ]);

    // 先灌入所有配置，确保插件初始化与调用时可直接读取（跳过历史调试 Mock 配置）
    let hadLegacyMockData =
      LEGACY_MOCK_PLUGIN_ID in persistedPlugins.builtinEnabledMap ||
      LEGACY_MOCK_PLUGIN_ID in persistedConfigs;

    Object.entries(persistedConfigs).forEach(([pluginId, config]) => {
      if (pluginId === LEGACY_MOCK_PLUGIN_ID) return;
      pluginManager.setConfig(pluginId, config);
    });

    // 注册内置「本地曲库」插件（直接播放用户导入的本机音频 + .lrc 歌词）
    const localEnabled = persistedPlugins.builtinEnabledMap[LOCAL_PLUGIN_ID] ?? true;
    pluginManager.registerBuiltin(createLocalLibraryPlugin, {
      enabled: localEnabled,
    });

    // 注册内置「QQ 音乐（端侧直连）」插件（零网关扫码登录、直连同步歌单/搜歌/歌词/播放）
    const qqDirectEnabled = persistedPlugins.builtinEnabledMap[QQ_DIRECT_PLUGIN_ID] ?? true;
    pluginManager.registerBuiltin(createQQMusicDirectPlugin, {
      enabled: qqDirectEnabled,
      initialConfig: persistedConfigs[QQ_DIRECT_PLUGIN_ID],
    });

    // 注册内置「网易云音乐（端侧直连）」插件（零网关扫码登录、直连同步歌单/搜歌/歌词/播放）
    const neteaseDirectEnabled =
      persistedPlugins.builtinEnabledMap[NETEASE_DIRECT_PLUGIN_ID] ?? true;
    pluginManager.registerBuiltin(createNeteaseDirectPlugin, {
      enabled: neteaseDirectEnabled,
      initialConfig: persistedConfigs[NETEASE_DIRECT_PLUGIN_ID],
    });

    // 注册内置「酷狗音乐（端侧直连）」插件（零网关扫码登录、直连同步歌单/搜歌/歌词/播放/日推）
    const kugouDirectEnabled =
      persistedPlugins.builtinEnabledMap[KUGOU_DIRECT_PLUGIN_ID] ?? true;
    pluginManager.registerBuiltin(createKugouDirectPlugin, {
      enabled: kugouDirectEnabled,
      initialConfig: persistedConfigs[KUGOU_DIRECT_PLUGIN_ID],
    });

    // 恢复已安装的外部插件，单插件损坏时隔离错误（同时过滤历史调试 Mock 插件）
    const restoreErrors: string[] = [];
    for (const item of persistedPlugins.customPlugins) {
      if (item.id === LEGACY_MOCK_PLUGIN_ID) {
        hadLegacyMockData = true;
        continue;
      }
      try {
        pluginManager.importFromScript(item.scriptCode, {
          origin: item.origin,
          sourceUrl: item.sourceUrl,
          enabled: item.enabled,
          installedAt: item.installedAt,
          initialConfig: persistedConfigs[item.id],
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        restoreErrors.push(`${item.id}: ${message}`);
      }
    }

    const records = pluginManager.getAllRecords();
    const configs = pluginManager.getAllConfigs();

    // 若本地持久化中曾残留旧调试期 MockPlugin 配置，静默清理写回
    if (hadLegacyMockData) {
      void Promise.all([
        appStorage.savePluginsState(buildPersistedPluginsState(records)),
        appStorage.savePluginConfigs(configs),
      ]);
    }

    set({
      plugins: records,
      configs,
      hydrated: true,
      error: restoreErrors.length > 0 ? `部分插件恢复失败: ${restoreErrors.join('; ')}` : null,
    });
  },

  importPluginFromUrl: async (url) => {
    set({ importing: true, error: null });
    try {
      const record = await pluginManager.importFromUrl(url);
      const records = pluginManager.getAllRecords();
      await appStorage.savePluginsState(buildPersistedPluginsState(records));
      set({
        plugins: records,
        configs: pluginManager.getAllConfigs(),
        importing: false,
      });
      return record;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ importing: false, error: message });
      throw err;
    }
  },

  importPluginFromScript: async (scriptCode) => {
    set({ importing: true, error: null });
    try {
      const record = pluginManager.importFromScript(scriptCode, {
        origin: 'script',
        enabled: true,
      });
      const records = pluginManager.getAllRecords();
      await appStorage.savePluginsState(buildPersistedPluginsState(records));
      set({
        plugins: records,
        configs: pluginManager.getAllConfigs(),
        importing: false,
      });
      return record;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ importing: false, error: message });
      throw err;
    }
  },

  togglePluginEnabled: async (pluginId, enabled) => {
    pluginManager.setEnabled(pluginId, enabled);
    const records = pluginManager.getAllRecords();
    set({ plugins: records });
    await appStorage.savePluginsState(buildPersistedPluginsState(records));
  },

  uninstallPlugin: async (pluginId) => {
    try {
      pluginManager.uninstall(pluginId);
      const records = pluginManager.getAllRecords();
      const configs = pluginManager.getAllConfigs();
      set({ plugins: records, configs, error: null });
      await Promise.all([
        appStorage.savePluginsState(buildPersistedPluginsState(records)),
        appStorage.savePluginConfigs(configs),
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ error: message });
    }
  },

  updatePluginConfig: async (pluginId, config) => {
    pluginManager.setConfig(pluginId, config);
    const configs = pluginManager.getAllConfigs();
    set({ configs });
    await appStorage.savePluginConfigs(configs);
  },

  syncFromManager: () => {
    set({ plugins: pluginManager.getAllRecords() });
  },

  syncConfigsFromManager: () => {
    set({ configs: pluginManager.getAllConfigs() });
  },

  clearError: () => set({ error: null }),
}));

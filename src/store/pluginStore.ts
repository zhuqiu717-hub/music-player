import { create } from 'zustand';
import { createLocalLibraryPlugin } from '@/core/plugin/localLibraryPlugin';
import { createMockPlugin, MOCK_PLUGIN_ID } from '@/core/plugin/mockPlugin';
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

    // 先灌入所有配置，确保插件初始化与调用时可直接读取
    Object.entries(persistedConfigs).forEach(([pluginId, config]) => {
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

    // 注册内置演示插件（MockPlugin）
    const mockEnabled = persistedPlugins.builtinEnabledMap[MOCK_PLUGIN_ID] ?? true;
    pluginManager.registerBuiltin(createMockPlugin, {
      enabled: mockEnabled,
      initialConfig: persistedConfigs[MOCK_PLUGIN_ID],
    });

    // 恢复已安装的外部插件，单插件损坏时隔离错误
    const restoreErrors: string[] = [];
    for (const item of persistedPlugins.customPlugins) {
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

    set({
      plugins: pluginManager.getAllRecords(),
      configs: pluginManager.getAllConfigs(),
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

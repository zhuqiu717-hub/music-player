import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AccentToneId, ThemePaletteId } from '@/theme/palettes';
import type { LyricDisplayPreferences } from '@/types/lyric';
import type { PlayMode } from '@/types/player';
import type {
  MusicItem,
  PluginConfigValues,
  PluginOrigin,
} from '@/types/plugin';

const STORAGE_KEYS = {
  PLUGINS: '@tablet_music/plugins_v1',
  PLUGIN_CONFIGS: '@tablet_music/plugin_configs_v1',
  SETTINGS: '@tablet_music/settings_v1',
  QUEUE: '@tablet_music/player_queue_v1',
} as const;

export interface PersistedCustomPlugin {
  id: string;
  origin: Exclude<PluginOrigin, 'builtin'>;
  sourceUrl?: string;
  scriptCode: string;
  enabled: boolean;
  installedAt: number;
}

export interface PersistedPluginsState {
  customPlugins: PersistedCustomPlugin[];
  builtinEnabledMap: Record<string, boolean>;
}

export interface PersistedSettingsState extends LyricDisplayPreferences {
  playMode: PlayMode;
  preferredQuality: 'standard' | 'high' | 'lossless';
  themePalette: ThemePaletteId;
  accentTone: AccentToneId;
  customAccentHex?: string;
  customBackgroundUri?: string;
  useAlbumBackground: boolean;
  backgroundBlur: number;
  backgroundOpacity: number;
  fontScale: number;
  customTextColor?: string;
  ambientEdgeGlow: boolean;
  ambientEdgeIntensity: number;
}

export interface PersistedQueueState {
  queue: MusicItem[];
  currentIndex: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const MAX_PERSISTED_DATA_URI_LENGTH = 64 * 1024;

function sanitizeTrackForQueueStorage(track: MusicItem): MusicItem {
  // 防止本地 MP3 内嵌大体积 Base64 封面撑爆 Android AsyncStorage 2MB CursorWindow
  if (
    track.coverUrl &&
    track.coverUrl.startsWith('data:') &&
    track.coverUrl.length > MAX_PERSISTED_DATA_URI_LENGTH
  ) {
    return { ...track, coverUrl: undefined };
  }
  return track;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || parsed === undefined) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存储失败不阻塞播放器运行
  }
}

export const appStorage = {
  async loadPluginsState(): Promise<PersistedPluginsState> {
    const parsed = await readJson<unknown>(STORAGE_KEYS.PLUGINS, null);
    if (!isPlainObject(parsed)) {
      return { customPlugins: [], builtinEnabledMap: {} };
    }
    const customPlugins = Array.isArray(parsed.customPlugins)
      ? (parsed.customPlugins.filter(
          (item) =>
            isPlainObject(item) &&
            typeof item.id === 'string' &&
            typeof item.scriptCode === 'string'
        ) as unknown as PersistedCustomPlugin[])
      : [];
    const builtinEnabledMap: Record<string, boolean> = {};
    if (isPlainObject(parsed.builtinEnabledMap)) {
      for (const [k, v] of Object.entries(parsed.builtinEnabledMap)) {
        if (typeof v === 'boolean') builtinEnabledMap[k] = v;
      }
    }
    return { customPlugins, builtinEnabledMap };
  },

  savePluginsState(state: PersistedPluginsState): Promise<void> {
    return writeJson(STORAGE_KEYS.PLUGINS, state);
  },

  async loadPluginConfigs(): Promise<Record<string, PluginConfigValues>> {
    const parsed = await readJson<unknown>(STORAGE_KEYS.PLUGIN_CONFIGS, null);
    if (!isPlainObject(parsed)) return {};
    const result: Record<string, PluginConfigValues> = {};
    for (const [pluginId, cfg] of Object.entries(parsed)) {
      if (isPlainObject(cfg)) {
        const cleanCfg: PluginConfigValues = {};
        for (const [k, v] of Object.entries(cfg)) {
          if (typeof v === 'string') cleanCfg[k] = v;
        }
        result[pluginId] = cleanCfg;
      }
    }
    return result;
  },

  savePluginConfigs(configs: Record<string, PluginConfigValues>): Promise<void> {
    return writeJson(STORAGE_KEYS.PLUGIN_CONFIGS, configs);
  },

  async loadSettings(): Promise<PersistedSettingsState> {
    const defaults: PersistedSettingsState = {
      showTranslation: true,
      showRomanization: false,
      playMode: 'sequence',
      preferredQuality: 'high',
      themePalette: 'obsidian',
      accentTone: 'default',
      useAlbumBackground: false,
      backgroundBlur: 8,
      backgroundOpacity: 0.78,
      fontScale: 1,
      ambientEdgeGlow: true,
      ambientEdgeIntensity: 0.65,
    };
    const saved = await readJson<unknown>(STORAGE_KEYS.SETTINGS, null);
    if (!isPlainObject(saved)) return defaults;
    return { ...defaults, ...(saved as Partial<PersistedSettingsState>) };
  },

  saveSettings(settings: PersistedSettingsState): Promise<void> {
    return writeJson(STORAGE_KEYS.SETTINGS, settings);
  },

  async loadQueueState(): Promise<PersistedQueueState> {
    const parsed = await readJson<unknown>(STORAGE_KEYS.QUEUE, null);
    if (!isPlainObject(parsed)) {
      return { queue: [], currentIndex: -1 };
    }
    const queue = Array.isArray(parsed.queue)
      ? (parsed.queue.filter(
          (item) =>
            isPlainObject(item) &&
            typeof item.id === 'string' &&
            typeof item.pluginId === 'string' &&
            typeof item.title === 'string'
        ) as unknown as MusicItem[])
      : [];
    const rawIdx =
      typeof parsed.currentIndex === 'number' && Number.isFinite(parsed.currentIndex)
        ? Math.floor(parsed.currentIndex)
        : -1;
    const currentIndex =
      rawIdx >= 0 && rawIdx < queue.length ? rawIdx : queue.length > 0 ? 0 : -1;
    return { queue, currentIndex };
  },

  saveQueueState(state: PersistedQueueState): Promise<void> {
    return writeJson(STORAGE_KEYS.QUEUE, {
      queue: state.queue.map(sanitizeTrackForQueueStorage),
      currentIndex: state.currentIndex,
    });
  },
};

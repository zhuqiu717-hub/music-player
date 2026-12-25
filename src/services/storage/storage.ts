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
}

export interface PersistedQueueState {
  queue: MusicItem[];
  currentIndex: number;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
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
  loadPluginsState(): Promise<PersistedPluginsState> {
    return readJson<PersistedPluginsState>(STORAGE_KEYS.PLUGINS, {
      customPlugins: [],
      builtinEnabledMap: {},
    });
  },

  savePluginsState(state: PersistedPluginsState): Promise<void> {
    return writeJson(STORAGE_KEYS.PLUGINS, state);
  },

  loadPluginConfigs(): Promise<Record<string, PluginConfigValues>> {
    return readJson<Record<string, PluginConfigValues>>(
      STORAGE_KEYS.PLUGIN_CONFIGS,
      {}
    );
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
    };
    const saved = await readJson<Partial<PersistedSettingsState>>(
      STORAGE_KEYS.SETTINGS,
      {}
    );
    return { ...defaults, ...saved };
  },

  saveSettings(settings: PersistedSettingsState): Promise<void> {
    return writeJson(STORAGE_KEYS.SETTINGS, settings);
  },

  loadQueueState(): Promise<PersistedQueueState> {
    return readJson<PersistedQueueState>(STORAGE_KEYS.QUEUE, {
      queue: [],
      currentIndex: -1,
    });
  },

  saveQueueState(state: PersistedQueueState): Promise<void> {
    return writeJson(STORAGE_KEYS.QUEUE, state);
  },
};

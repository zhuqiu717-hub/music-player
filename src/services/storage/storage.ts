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
  lyricOffsetMs: number;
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
  syncPlayCount: boolean;
  crossfadeDurationSec: number;
  loudnessNormalization: boolean;
  fluidGradientBackground: boolean;
  auroraGlowUi: boolean;
  homeShelfViewModes: {
    recent: 'grid' | 'rack';
    favorite: 'grid' | 'rack';
    created: 'grid' | 'rack';
    collected: 'grid' | 'rack';
    album: 'grid' | 'rack';
  };
}

export interface PersistedQueueState {
  queue: MusicItem[];
  currentIndex: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const MAX_PERSISTED_DATA_URI_LENGTH = 64 * 1024;
const MAX_PERSISTED_QUEUE_LENGTH = 200;
const MAX_PERSISTED_EXTRA_JSON_LENGTH = 1024;

function sanitizeTrackForQueueStorage(track: MusicItem): MusicItem {
  let coverUrl = track.coverUrl;
  // 防止本地 MP3 内嵌大体积 Base64 封面撑爆 Android AsyncStorage 2MB CursorWindow
  if (
    coverUrl &&
    coverUrl.startsWith('data:') &&
    coverUrl.length > MAX_PERSISTED_DATA_URI_LENGTH
  ) {
    coverUrl = undefined;
  }

  let extra = track.extra;
  if (extra) {
    try {
      if (JSON.stringify(extra).length > MAX_PERSISTED_EXTRA_JSON_LENGTH) {
        const compact: Record<string, unknown> = {};
        for (const k of ['songId', 'songmid', 'mediaMid', 'albumId', 'albumMid', 'mvId', 'tag']) {
          if (extra[k] !== undefined) compact[k] = extra[k];
        }
        extra = Object.keys(compact).length > 0 ? compact : undefined;
      }
    } catch {
      extra = undefined;
    }
  }

  if (coverUrl === track.coverUrl && extra === track.extra) {
    return track;
  }
  return { ...track, coverUrl, extra };
}

/**
 * 持久化队列滑动窗口裁剪：大歌单（1,000+ 首）仅围绕当前播放位置保存最多 200 首并重映射索引，
 * 避免单个 AsyncStorage 行逼近 Android SQLite 2MB CursorWindow 上限。
 */
export function buildPersistedQueueWindow(
  queue: MusicItem[],
  currentIndex: number,
  maxItems = MAX_PERSISTED_QUEUE_LENGTH
): PersistedQueueState {
  if (queue.length === 0) {
    return { queue: [], currentIndex: -1 };
  }
  const safeIdx =
    Number.isFinite(currentIndex) && currentIndex >= 0 && currentIndex < queue.length
      ? Math.floor(currentIndex)
      : 0;

  if (queue.length <= maxItems) {
    return {
      queue: queue.map(sanitizeTrackForQueueStorage),
      currentIndex: safeIdx,
    };
  }

  const half = Math.floor(maxItems / 2);
  let start = Math.max(0, safeIdx - half);
  let end = start + maxItems;
  if (end > queue.length) {
    end = queue.length;
    start = Math.max(0, end - maxItems);
  }
  return {
    queue: queue.slice(start, end).map(sanitizeTrackForQueueStorage),
    currentIndex: safeIdx - start,
  };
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
      lyricOffsetMs: 0,
      themePalette: 'obsidian',
      accentTone: 'default',
      useAlbumBackground: false,
      backgroundBlur: 8,
      backgroundOpacity: 0.78,
      fontScale: 1,
      ambientEdgeGlow: true,
      ambientEdgeIntensity: 0.65,
      syncPlayCount: true,
      crossfadeDurationSec: 0,
      loudnessNormalization: true,
      fluidGradientBackground: true,
      auroraGlowUi: true,
      homeShelfViewModes: {
        recent: 'rack',
        favorite: 'rack',
        created: 'grid',
        collected: 'grid',
        album: 'grid',
      },
    };
    const saved = await readJson<unknown>(STORAGE_KEYS.SETTINGS, null);
    if (!isPlainObject(saved)) return defaults;
    const savedModes = isPlainObject(saved.homeShelfViewModes)
      ? saved.homeShelfViewModes
      : {};
    return {
      ...defaults,
      ...(saved as Partial<PersistedSettingsState>),
      homeShelfViewModes: {
        recent: savedModes.recent === 'grid' ? 'grid' : 'rack',
        favorite: savedModes.favorite === 'grid' ? 'grid' : 'rack',
        created: savedModes.created === 'rack' ? 'rack' : 'grid',
        collected: savedModes.collected === 'rack' ? 'rack' : 'grid',
        album: savedModes.album === 'rack' ? 'rack' : 'grid',
      },
    };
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
    return writeJson(
      STORAGE_KEYS.QUEUE,
      buildPersistedQueueWindow(state.queue, state.currentIndex)
    );
  },
};

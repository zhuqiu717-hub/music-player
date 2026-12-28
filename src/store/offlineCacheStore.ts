import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { pluginManager } from '@/core/plugin/PluginManager';
import type { MediaSourceResult, MusicItem } from '@/types/plugin';

const STORAGE_KEY = '@tablet_music/offline_cache_v1';
const DEFAULT_MAX_CACHE_MB = 500;
const ESTIMATED_BYTES_PER_QUALITY: Record<string, number> = {
  standard: 4 * 1024 * 1024,
  high: 9 * 1024 * 1024,
  lossless: 28 * 1024 * 1024,
};

export interface CachedTrackEntry {
  key: string;
  track: MusicItem;
  /** 本地磁盘路径（支持 expo-file-system 时）或高速直链引用 */
  localUri: string;
  isLocalFile: boolean;
  headers?: Record<string, string>;
  quality: string;
  sizeBytes: number;
  cachedAt: number;
  lastPlayedAt: number;
}

interface PersistedOfflineCache {
  autoCacheOnPlay: boolean;
  maxCacheMb: number;
  entries: CachedTrackEntry[];
}

export function buildCacheTrackKey(track: Pick<MusicItem, 'pluginId' | 'id'>): string {
  return `${track.pluginId}::${track.id}`;
}

function tryLoadExpoFileSystem(): any | null {
  try {
    // 动态探测可选 expo-file-system；未安装时自动降级为轻量直链缓存，零报错
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system');
    if (fs && typeof fs.downloadAsync === 'function' && fs.cacheDirectory) {
      return fs;
    }
  } catch {
    // ignore
  }
  return null;
}

function safeFileSlug(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
}

interface OfflineCacheStoreState {
  hydrated: boolean;
  autoCacheOnPlay: boolean;
  maxCacheMb: number;
  entries: Record<string, CachedTrackEntry>;
  downloadingKeys: Record<string, boolean>;

  hydrate: () => Promise<void>;
  setAutoCacheOnPlay: (enabled: boolean) => Promise<void>;
  setMaxCacheMb: (mb: number) => Promise<void>;
  getCachedSource: (track: MusicItem) => MediaSourceResult | null;
  cacheTrackFromSource: (
    track: MusicItem,
    source: MediaSourceResult,
    quality: string
  ) => Promise<boolean>;
  downloadTrack: (track: MusicItem, quality?: string) => Promise<boolean>;
  downloadTracksBatch: (tracks: MusicItem[], quality?: string) => Promise<number>;
  removeCachedTrack: (key: string) => Promise<void>;
  clearAllCache: () => Promise<void>;
}

let persistChain: Promise<void> = Promise.resolve();

function persistState(state: {
  autoCacheOnPlay: boolean;
  maxCacheMb: number;
  entries: Record<string, CachedTrackEntry>;
}): Promise<void> {
  const payload: PersistedOfflineCache = {
    autoCacheOnPlay: state.autoCacheOnPlay,
    maxCacheMb: state.maxCacheMb,
    entries: Object.values(state.entries),
  };
  persistChain = persistChain
    .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)))
    .catch(() => {});
  return persistChain;
}

function evictOverflowEntries(
  map: Record<string, CachedTrackEntry>,
  maxCacheMb: number
): { next: Record<string, CachedTrackEntry>; removed: CachedTrackEntry[] } {
  const limitBytes = Math.max(50, maxCacheMb) * 1024 * 1024;
  const list = Object.values(map).sort((a, b) => a.lastPlayedAt - b.lastPlayedAt);
  let total = list.reduce((sum, e) => sum + e.sizeBytes, 0);
  const removed: CachedTrackEntry[] = [];
  const next: Record<string, CachedTrackEntry> = { ...map };

  for (const item of list) {
    if (total <= limitBytes) break;
    delete next[item.key];
    total -= item.sizeBytes;
    removed.push(item);
  }
  return { next, removed };
}

export const useOfflineCacheStore = create<OfflineCacheStoreState>((set, get) => ({
  hydrated: false,
  autoCacheOnPlay: true,
  maxCacheMb: DEFAULT_MAX_CACHE_MB,
  entries: {},
  downloadingKeys: {},

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedOfflineCache>;
        const map: Record<string, CachedTrackEntry> = {};
        if (Array.isArray(parsed.entries)) {
          for (const item of parsed.entries) {
            if (item && typeof item.key === 'string' && item.track?.id && item.localUri) {
              map[item.key] = item;
            }
          }
        }
        set({
          autoCacheOnPlay:
            typeof parsed.autoCacheOnPlay === 'boolean' ? parsed.autoCacheOnPlay : true,
          maxCacheMb:
            typeof parsed.maxCacheMb === 'number' && parsed.maxCacheMb >= 50
              ? Math.round(parsed.maxCacheMb)
              : DEFAULT_MAX_CACHE_MB,
          entries: map,
          hydrated: true,
        });
        return;
      }
    } catch {
      // ignore
    }
    set({ hydrated: true });
  },

  setAutoCacheOnPlay: async (autoCacheOnPlay) => {
    set({ autoCacheOnPlay });
    await persistState(get());
  },

  setMaxCacheMb: async (mb) => {
    const clamped = Math.max(100, Math.min(4096, Math.round(mb)));
    const { next, removed } = evictOverflowEntries(get().entries, clamped);
    set({ maxCacheMb: clamped, entries: next });
    const fs = tryLoadExpoFileSystem();
    if (fs) {
      for (const r of removed) {
        if (r.isLocalFile) {
          void fs.deleteAsync(r.localUri, { idempotent: true }).catch(() => {});
        }
      }
    }
    await persistState(get());
  },

  getCachedSource: (track) => {
    const key = buildCacheTrackKey(track);
    const entry = get().entries[key];
    if (!entry) return null;
    // 仅当存在真实本地文件，或仍在 25 分钟有效期内的直链缓存时直接命中
    const isFreshRemote = !entry.isLocalFile && Date.now() - entry.cachedAt < 25 * 60 * 1000;
    if (!entry.isLocalFile && !isFreshRemote) {
      return null;
    }
    return {
      url: entry.localUri,
      headers: entry.isLocalFile ? undefined : entry.headers,
    };
  },

  cacheTrackFromSource: async (track, source, quality) => {
    if (!source.url || track.pluginId === 'local-device') return false;
    const key = buildCacheTrackKey(track);
    const existing = get().entries[key];
    if (existing?.isLocalFile && existing.quality === quality) {
      const updated = {
        ...get().entries,
        [key]: { ...existing, lastPlayedAt: Date.now() },
      };
      set({ entries: updated });
      void persistState(get());
      return true;
    }
    if (get().downloadingKeys[key]) return false;

    set((s) => ({ downloadingKeys: { ...s.downloadingKeys, [key]: true } }));
    try {
      let localUri = source.url;
      let isLocalFile = false;
      let sizeBytes = ESTIMATED_BYTES_PER_QUALITY[quality] ?? ESTIMATED_BYTES_PER_QUALITY.high;

      const fs = tryLoadExpoFileSystem();
      if (fs && /^https?:\/\//i.test(source.url)) {
        try {
          const dir = `${fs.cacheDirectory}chordy7-audio/`;
          await fs.makeDirectoryAsync(dir, { intermediates: true });
          const targetUri = `${dir}${safeFileSlug(key)}.audio`;
          const res = await fs.downloadAsync(source.url, targetUri, {
            headers: source.headers,
          });
          if (res?.status >= 200 && res?.status < 300 && res?.uri) {
            localUri = res.uri;
            isLocalFile = true;
            try {
              const info = await fs.getInfoAsync(res.uri);
              if (info?.exists && typeof info.size === 'number' && info.size > 0) {
                sizeBytes = info.size;
              }
            } catch {
              // ignore
            }
          }
        } catch {
          // 下载失败降级为直链缓存索引
        }
      }

      const now = Date.now();
      const nextMap: Record<string, CachedTrackEntry> = {
        ...get().entries,
        [key]: {
          key,
          track,
          localUri,
          isLocalFile,
          headers: isLocalFile ? undefined : source.headers,
          quality,
          sizeBytes,
          cachedAt: now,
          lastPlayedAt: now,
        },
      };
      const { next, removed } = evictOverflowEntries(nextMap, get().maxCacheMb);
      set({ entries: next });
      if (fs) {
        for (const r of removed) {
          if (r.isLocalFile) {
            void fs.deleteAsync(r.localUri, { idempotent: true }).catch(() => {});
          }
        }
      }
      await persistState(get());
      return true;
    } finally {
      set((s) => {
        const nextDl = { ...s.downloadingKeys };
        delete nextDl[key];
        return { downloadingKeys: nextDl };
      });
    }
  },

  downloadTrack: async (track, quality = 'high') => {
    const res = await pluginManager.safeGetMediaSource(track, quality);
    if (!res.ok || !res.data?.url) return false;
    return get().cacheTrackFromSource(track, res.data, quality);
  },

  downloadTracksBatch: async (tracks, quality = 'high') => {
    let okCount = 0;
    for (const track of tracks) {
      const ok = await get().downloadTrack(track, quality);
      if (ok) okCount += 1;
    }
    return okCount;
  },

  removeCachedTrack: async (key) => {
    const existing = get().entries[key];
    if (!existing) return;
    const next = { ...get().entries };
    delete next[key];
    set({ entries: next });
    const fs = tryLoadExpoFileSystem();
    if (fs && existing.isLocalFile) {
      void fs.deleteAsync(existing.localUri, { idempotent: true }).catch(() => {});
    }
    await persistState(get());
  },

  clearAllCache: async () => {
    const all = Object.values(get().entries);
    set({ entries: {}, downloadingKeys: {} });
    const fs = tryLoadExpoFileSystem();
    if (fs) {
      for (const item of all) {
        if (item.isLocalFile) {
          void fs.deleteAsync(item.localUri, { idempotent: true }).catch(() => {});
        }
      }
    }
    await persistState(get());
  },
}));

export function getTotalCacheSizeMb(entries: Record<string, CachedTrackEntry>): number {
  const bytes = Object.values(entries).reduce((sum, e) => sum + e.sizeBytes, 0);
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

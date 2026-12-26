import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { MusicItem } from '@/types/plugin';
import { unrefTimer } from '@/utils/timer';

export const RECENT_PLAYED_PLUGIN_ID = '__recent_played__';
export const RECENT_PLAYED_PLAYLIST_ID = 'recent-played-50';
export const MAX_RECENT_PLAYED = 50;

const STORAGE_KEY = '@tablet_music/recent_played_v1';

export interface RecentPlayedEntry {
  track: MusicItem;
  playedAt: number;
}

interface RecentPlayedStoreState {
  hydrated: boolean;
  entries: RecentPlayedEntry[];
  /** 扁平化的最近播放曲目列表（按最近播放倒序，最多 50 首） */
  tracks: MusicItem[];
  hydrate: () => Promise<void>;
  recordTrack: (track: MusicItem, playedAt?: number) => void;
  removeTrack: (pluginId: string, id: string) => void;
  clearAll: () => void;
}

function isValidTrack(raw: unknown): raw is MusicItem {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<MusicItem>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.pluginId === 'string' &&
    candidate.pluginId.length > 0 &&
    typeof candidate.title === 'string' &&
    typeof candidate.artist === 'string'
  );
}

function sanitizeTrack(track: MusicItem): MusicItem {
  return {
    id: track.id,
    pluginId: track.pluginId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    coverUrl: track.coverUrl,
    duration: track.duration,
    extra: track.extra ? { ...track.extra } : undefined,
  };
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function persistEntries(entries: RecentPlayedEntry[]) {
  if (persistTimer) {
    clearTimeout(persistTimer);
  }
  persistTimer = unrefTimer(
    setTimeout(() => {
      persistTimer = null;
      try {
        void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries)).catch(() => {});
      } catch {
        // 忽略单测或沙盒环境无持久化引擎时的异常
      }
    }, 180)
  );
}

export const useRecentPlayedStore = create<RecentPlayedStoreState>((set, get) => ({
  hydrated: false,
  entries: [],
  tracks: [],

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const seen = new Set<string>();
          const validEntries: RecentPlayedEntry[] = [];
          for (const item of parsed) {
            const track = item?.track;
            const playedAt = Number(item?.playedAt || 0);
            if (!isValidTrack(track)) continue;
            const key = `${track.pluginId}::${track.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            validEntries.push({
              track: sanitizeTrack(track),
              playedAt: playedAt > 0 ? playedAt : Date.now(),
            });
            if (validEntries.length >= MAX_RECENT_PLAYED) break;
          }
          set({
            hydrated: true,
            entries: validEntries,
            tracks: validEntries.map((e) => e.track),
          });
          return;
        }
      }
    } catch {
      // 损坏数据兜底为空列表
    }
    set({ hydrated: true });
  },

  recordTrack: (track, playedAt = Date.now()) => {
    if (!isValidTrack(track)) return;
    const clean = sanitizeTrack(track);
    const key = `${clean.pluginId}::${clean.id}`;
    const prev = get().entries;
    const next: RecentPlayedEntry[] = [
      { track: clean, playedAt },
      ...prev.filter((e) => `${e.track.pluginId}::${e.track.id}` !== key),
    ].slice(0, MAX_RECENT_PLAYED);

    set({
      entries: next,
      tracks: next.map((e) => e.track),
    });
    persistEntries(next);
  },

  removeTrack: (pluginId, id) => {
    const key = `${pluginId}::${id}`;
    const next = get().entries.filter(
      (e) => `${e.track.pluginId}::${e.track.id}` !== key
    );
    set({
      entries: next,
      tracks: next.map((e) => e.track),
    });
    persistEntries(next);
  },

  clearAll: () => {
    set({ entries: [], tracks: [] });
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      void AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    } catch {
      // ignore
    }
  },
}));

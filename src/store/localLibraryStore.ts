import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { LyricData, MusicItem } from '@/types/plugin';
import {
  mergeLyricTrack,
  normalizeMatchKey,
  parseAudioMetadataFromFilename,
  type LyricTrackRole,
} from '@/utils/localFileParser';

export const LOCAL_PLUGIN_ID = 'builtin-local';
export const LOCAL_PLAYLIST_ID = 'local-imported-tracks';

const STORAGE_KEY = '@tablet_music/local_tracks_v1';

export interface LocalTrackEntry {
  item: MusicItem;
  mediaUri: string;
  filename: string;
  baseKey: string;
  titleKey: string;
  lyric?: LyricData;
  addedAt: number;
}

interface AddLocalAudioInput {
  filename: string;
  mediaUri: string;
  title?: string;
  artist?: string;
  album?: string;
  coverUri?: string;
  lyric?: LyricData;
}

interface LocalLibraryState {
  entries: LocalTrackEntry[];
  hydrated: boolean;

  hydrate: () => Promise<void>;
  upsertTracks: (inputs: AddLocalAudioInput[]) => Promise<number>;
  attachLyricByKey: (
    baseKey: string,
    role: LyricTrackRole,
    content: string
  ) => Promise<boolean>;
  attachLyricsBatch: (
    items: Array<{ baseKey: string; role: LyricTrackRole; text: string }>
  ) => Promise<MusicItem[]>;
  attachLyricToTrack: (
    trackId: string,
    role: LyricTrackRole,
    content: string
  ) => Promise<void>;
  attachCoverByKey: (baseKey: string, coverUri: string) => Promise<boolean>;
  attachCoversBatch: (
    items: Array<{ baseKey: string; uri: string }>
  ) => Promise<number>;
  removeTrack: (trackId: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

const MAX_PERSISTED_LOCAL_COVER_DATA_URI = 64 * 1024;

function revokeWebBlobUrl(uri?: string): void {
  if (Platform.OS === 'web' && uri && uri.startsWith('blob:') && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(uri);
    } catch {
      // ignore
    }
  }
}

async function persistEntries(entries: LocalTrackEntry[]): Promise<void> {
  // Web 端 blob: URL 仅在当前浏览器会话内有效，不写入持久化避免刷新后出现失效地址；
  // 原生端剥离超大 Base64 封面防止撑爆 Android AsyncStorage 2MB CursorWindow。
  const persistable =
    Platform.OS === 'web'
      ? entries.filter((e) => !e.mediaUri.startsWith('blob:'))
      : entries.map((e) =>
          e.item.coverUrl &&
          e.item.coverUrl.startsWith('data:') &&
          e.item.coverUrl.length > MAX_PERSISTED_LOCAL_COVER_DATA_URI
            ? { ...e, item: { ...e.item, coverUrl: undefined } }
            : e
        );

  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // 忽略本地存储配额异常
  }
}

export const useLocalLibraryStore = create<LocalLibraryState>((set, get) => ({
  entries: [],
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalTrackEntry[];
        if (Array.isArray(parsed)) {
          set({ entries: parsed, hydrated: true });
          return;
        }
      }
    } catch {
      // 忽略损坏缓存
    }
    set({ hydrated: true });
  },

  upsertTracks: async (inputs) => {
    if (inputs.length === 0) return 0;

    const current = [...get().entries];
    let addedCount = 0;

    for (const input of inputs) {
      const meta = parseAudioMetadataFromFilename(input.filename);
      const existingIdx = current.findIndex(
        (e) =>
          e.filename === input.filename ||
          (meta.baseKey.length > 0 && e.baseKey === meta.baseKey)
      );

      const id =
        existingIdx >= 0
          ? current[existingIdx].item.id
          : `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const mergedLyric = input.lyric ?? current[existingIdx]?.lyric;
      const hasLyricText = Boolean(mergedLyric?.original?.trim());
      const hasTrans = Boolean(mergedLyric?.translation?.trim());
      const hasRoma = Boolean(mergedLyric?.romanization?.trim());
      const tag = hasLyricText
        ? hasRoma
          ? '本地 · 三轨歌词'
          : hasTrans
            ? '本地 · 双语歌词'
            : '本地 · 含 LRC'
        : '本地音频';

      const entry: LocalTrackEntry = {
        filename: input.filename,
        mediaUri: input.mediaUri,
        baseKey: meta.baseKey,
        titleKey: meta.titleKey,
        lyric: mergedLyric,
        addedAt: existingIdx >= 0 ? current[existingIdx].addedAt : Date.now(),
        item: {
          id,
          pluginId: LOCAL_PLUGIN_ID,
          title: input.title?.trim() || meta.title,
          artist: input.artist?.trim() || meta.artist,
          album: input.album?.trim() || '本地曲库',
          coverUrl: input.coverUri ?? current[existingIdx]?.item.coverUrl,
          extra: {
            tag,
            localFilename: input.filename,
          },
        },
      };

      if (existingIdx >= 0) {
        current[existingIdx] = entry;
      } else {
        current.unshift(entry);
        addedCount += 1;
      }
    }

    set({ entries: current });
    await persistEntries(current);
    return addedCount;
  },

  attachLyricByKey: async (baseKey, role, content) => {
    const normalized = normalizeMatchKey(baseKey);
    const current = [...get().entries];
    const idx = current.findIndex(
      (e) => e.baseKey === normalized || e.titleKey === normalized
    );
    if (idx === -1) return false;

    const nextLyric = mergeLyricTrack(current[idx].lyric, role, content);
    const hasTrans = Boolean(nextLyric.translation?.trim());
    const hasRoma = Boolean(nextLyric.romanization?.trim());
    const tag = hasRoma
      ? '本地 · 三轨歌词'
      : hasTrans
        ? '本地 · 双语歌词'
        : '本地 · 含 LRC';

    current[idx] = {
      ...current[idx],
      lyric: nextLyric,
      item: {
        ...current[idx].item,
        extra: { ...current[idx].item.extra, tag },
      },
    };

    set({ entries: current });
    await persistEntries(current);
    return true;
  },

  attachLyricToTrack: async (trackId, role, content) => {
    const current = [...get().entries];
    const idx = current.findIndex((e) => e.item.id === trackId);
    if (idx === -1) return;

    const nextLyric = mergeLyricTrack(current[idx].lyric, role, content);
    const hasTrans = Boolean(nextLyric.translation?.trim());
    const hasRoma = Boolean(nextLyric.romanization?.trim());
    const tag = hasRoma
      ? '本地 · 三轨歌词'
      : hasTrans
        ? '本地 · 双语歌词'
        : '本地 · 含 LRC';

    current[idx] = {
      ...current[idx],
      lyric: nextLyric,
      item: {
        ...current[idx].item,
        extra: { ...current[idx].item.extra, tag },
      },
    };

    set({ entries: current });
    await persistEntries(current);
  },

  attachCoverByKey: async (baseKey, coverUri) => {
    const normalized = normalizeMatchKey(baseKey);
    const current = [...get().entries];
    const idx = current.findIndex(
      (e) => e.baseKey === normalized || e.titleKey === normalized
    );
    if (idx === -1) return false;

    current[idx] = {
      ...current[idx],
      item: {
        ...current[idx].item,
        coverUrl: coverUri,
      },
    };

    set({ entries: current });
    await persistEntries(current);
    return true;
  },

  attachLyricsBatch: async (items) => {
    const current = [...get().entries];
    const matched: MusicItem[] = [];
    let dirty = false;

    for (const lrc of items) {
      const normalized = normalizeMatchKey(lrc.baseKey);
      if (!normalized) continue;
      const idx = current.findIndex(
        (e) => e.baseKey === normalized || e.titleKey === normalized
      );
      if (idx === -1) continue;

      const nextLyric = mergeLyricTrack(current[idx].lyric, lrc.role, lrc.text);
      const hasTrans = Boolean(nextLyric.translation?.trim());
      const hasRoma = Boolean(nextLyric.romanization?.trim());
      const tag = hasRoma
        ? '本地 · 三轨歌词'
        : hasTrans
          ? '本地 · 双语歌词'
          : '本地 · 含 LRC';

      current[idx] = {
        ...current[idx],
        lyric: nextLyric,
        item: {
          ...current[idx].item,
          extra: { ...current[idx].item.extra, tag },
        },
      };
      matched.push(current[idx].item);
      dirty = true;
    }

    if (dirty) {
      set({ entries: current });
      await persistEntries(current);
    }
    return matched;
  },

  attachCoversBatch: async (items) => {
    const current = [...get().entries];
    let count = 0;

    for (const img of items) {
      const normalized = normalizeMatchKey(img.baseKey);
      if (!normalized) continue;
      const idx = current.findIndex(
        (e) => e.baseKey === normalized || e.titleKey === normalized
      );
      if (idx === -1) continue;

      if (current[idx].item.coverUrl !== img.uri) {
        revokeWebBlobUrl(current[idx].item.coverUrl);
      }
      current[idx] = {
        ...current[idx],
        item: {
          ...current[idx].item,
          coverUrl: img.uri,
        },
      };
      count += 1;
    }

    if (count > 0) {
      set({ entries: current });
      await persistEntries(current);
    }
    return count;
  },

  removeTrack: async (trackId) => {
    const removed = get().entries.find((e) => e.item.id === trackId);
    if (removed) {
      revokeWebBlobUrl(removed.mediaUri);
      revokeWebBlobUrl(removed.item.coverUrl);
    }
    const next = get().entries.filter((e) => e.item.id !== trackId);
    set({ entries: next });
    await persistEntries(next);
  },

  clearAll: async () => {
    get().entries.forEach((e) => {
      revokeWebBlobUrl(e.mediaUri);
      revokeWebBlobUrl(e.item.coverUrl);
    });
    set({ entries: [] });
    await persistEntries([]);
  },
}));

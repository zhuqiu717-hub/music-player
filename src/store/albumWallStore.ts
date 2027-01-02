import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { WallCoverSizeKey } from '@/components/wall/albumWallLayout';
import {
  ALBUM_WALL_COVERS,
  type AlbumWallItem,
} from '@/data/albumWallCovers';
import type { MusicItem } from '@/types/plugin';

const STORAGE_KEY = '@tablet_music/album_wall_v1';
const LEGACY_MOCK_PLUGIN_ID = 'builtin-mock';
const MAX_COVERS_PER_PLAYLIST = 80;
const MAX_TOTAL_WALL_COVERS = 84;
const MAX_PERSISTED_DATA_URI_LENGTH = 64 * 1024;

const ACCENT_PALETTE = [
  '#8B9DF8',
  '#E09168',
  '#5BA8D8',
  '#A7C080',
  '#D989B5',
  '#E5B85C',
  '#6CC4A1',
  '#B392F0',
];

export interface ImportedWallCover {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  accentColor: string;
  track: MusicItem;
}

export interface ImportedWallPlaylist {
  key: string;
  name: string;
  pluginId: string;
  playlistId: string;
  covers: ImportedWallCover[];
  importedAt: number;
}

export type AlbumWallSortMode = 'classic' | 'recent' | 'color';

interface PersistedAlbumWallState {
  includeBuiltin: boolean;
  importedPlaylists: ImportedWallPlaylist[];
  pinnedIds?: string[];
  sortMode?: AlbumWallSortMode;
  coverSize?: WallCoverSizeKey;
}

interface AlbumWallStoreState {
  includeBuiltin: boolean;
  importedPlaylists: ImportedWallPlaylist[];
  pinnedIds: string[];
  sortMode: AlbumWallSortMode;
  coverSize: WallCoverSizeKey;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  setIncludeBuiltin: (value: boolean) => Promise<void>;
  setSortMode: (mode: AlbumWallSortMode) => Promise<void>;
  setCoverSize: (size: WallCoverSizeKey) => Promise<void>;
  togglePinCover: (id: string) => Promise<boolean>;
  importPlaylistTracks: (input: {
    key: string;
    name: string;
    pluginId: string;
    playlistId: string;
    tracks: MusicItem[];
  }) => Promise<number>;
  removeImportedPlaylist: (key: string) => Promise<void>;
  resetToBuiltin: () => Promise<void>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickAccentForKey(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length];
}

function isPersistableCoverUrl(url?: string): url is string {
  if (!url || !url.trim()) return false;
  if (url.startsWith('data:') && url.length > MAX_PERSISTED_DATA_URI_LENGTH) {
    return false;
  }
  return true;
}

/**
 * 从歌单曲目中提取去重后的专辑封面列表（按封面 URL + 专辑名去重，过滤无封面与历史 mock 项）
 */
export function extractUniqueWallCovers(
  playlistKey: string,
  tracks: MusicItem[],
  maxCount = MAX_COVERS_PER_PLAYLIST
): ImportedWallCover[] {
  const seenCoverUrls = new Set<string>();
  const seenAlbums = new Set<string>();
  const result: ImportedWallCover[] = [];

  for (const track of tracks) {
    if (!track || track.pluginId === LEGACY_MOCK_PLUGIN_ID) continue;
    if (!isPersistableCoverUrl(track.coverUrl)) continue;

    const normUrl = track.coverUrl.trim();
    const albumName = track.album?.trim() || track.title.trim();
    const albumKey = `${track.pluginId}::${albumName.toLowerCase()}::${(track.artist || '').trim().toLowerCase()}`;

    if (seenCoverUrls.has(normUrl) || seenAlbums.has(albumKey)) continue;
    seenCoverUrls.add(normUrl);
    seenAlbums.add(albumKey);

    result.push({
      id: `imp::${playlistKey}::${track.pluginId}::${track.id}`,
      title: albumName || track.title,
      artist: track.artist || '未知歌手',
      coverUrl: normUrl,
      accentColor:
        typeof track.extra?.accentTint === 'string'
          ? track.extra.accentTint
          : pickAccentForKey(albumKey),
      track,
    });

    if (result.length >= maxCount) break;
  }

  return result;
}

/**
 * 合并用户导入歌单封面与内置 51 张精选封面，生成专辑墙渲染数据源
 */
export function buildAlbumWallItems(
  importedPlaylists: ImportedWallPlaylist[],
  includeBuiltin: boolean
): AlbumWallItem[] {
  const seenUrls = new Set<string>();
  const importedItems: AlbumWallItem[] = [];

  for (const pl of importedPlaylists) {
    for (const c of pl.covers) {
      if (seenUrls.has(c.coverUrl)) continue;
      seenUrls.add(c.coverUrl);
      importedItems.push({
        id: c.id,
        title: c.title,
        artist: c.artist,
        searchQuery: `${c.artist} ${c.title}`.trim(),
        accentColor: c.accentColor,
        source: { uri: c.coverUrl },
        track: c.track,
      });
      if (importedItems.length >= MAX_TOTAL_WALL_COVERS) break;
    }
    if (importedItems.length >= MAX_TOTAL_WALL_COVERS) break;
  }

  if (importedItems.length === 0) {
    return ALBUM_WALL_COVERS;
  }
  if (!includeBuiltin) {
    return importedItems;
  }

  // 混排模式：将导入歌单封面与内置封面交错混合，上限控制在 MAX_TOTAL_WALL_COVERS 以保持流畅帧率
  const merged: AlbumWallItem[] = [];
  const maxLen = Math.max(importedItems.length, ALBUM_WALL_COVERS.length);
  for (let i = 0; i < maxLen && merged.length < MAX_TOTAL_WALL_COVERS; i += 1) {
    if (i < importedItems.length) {
      merged.push(importedItems[i]);
    }
    if (
      merged.length < MAX_TOTAL_WALL_COVERS &&
      i < ALBUM_WALL_COVERS.length
    ) {
      merged.push(ALBUM_WALL_COVERS[i]);
    }
  }
  return merged;
}

function hexToHue(hex?: string): number {
  if (!hex || !/^#?[0-9a-fA-F]{6}$/.test(hex.trim())) return 999;
  const clean = hex.trim().replace(/^#/, '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (Math.round(h * 60) + 360) % 360;
}

export function arrangeAlbumWallItems(
  baseItems: AlbumWallItem[],
  options: {
    sortMode: AlbumWallSortMode;
    pinnedIds: string[];
    recentTracks?: MusicItem[];
  }
): AlbumWallItem[] {
  let list = [...baseItems];
  if (options.sortMode === 'recent' && options.recentTracks && options.recentTracks.length > 0) {
    const existingUrls = new Set(
      list
        .map((c) =>
          c.source && typeof c.source === 'object' && 'uri' in c.source ? String(c.source.uri) : ''
        )
        .filter(Boolean)
    );
    const recentCovers: AlbumWallItem[] = [];
    for (const track of options.recentTracks) {
      if (!track.coverUrl || existingUrls.has(track.coverUrl)) continue;
      existingUrls.add(track.coverUrl);
      recentCovers.push({
        id: `recent::${track.pluginId}::${track.id}`,
        title: track.album || track.title,
        artist: track.artist,
        searchQuery: `${track.album || track.title} ${track.artist}`.trim(),
        source: { uri: track.coverUrl },
        accentColor: pickAccentForKey(`${track.pluginId}::${track.id}`),
        track,
      });
      if (recentCovers.length >= 24) break;
    }
    list = [...recentCovers, ...list];
  } else if (options.sortMode === 'color') {
    list.sort((a, b) => hexToHue(a.accentColor) - hexToHue(b.accentColor));
  }

  if (options.pinnedIds.length > 0) {
    const pinOrder = new Map(options.pinnedIds.map((id, idx) => [id, idx]));
    list.sort((a, b) => {
      const pa = pinOrder.has(a.id) ? pinOrder.get(a.id)! : 99999;
      const pb = pinOrder.has(b.id) ? pinOrder.get(b.id)! : 99999;
      return pa - pb;
    });
  }
  return list;
}

let hydratePromise: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function persistState(snapshot: PersistedAlbumWallState): Promise<void> {
  writeChain = writeChain
    .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)))
    .catch(() => {
      // ignore storage write errors
    });
  return writeChain;
}

export const useAlbumWallStore = create<AlbumWallStoreState>((set, get) => {
  const persistCurrent = (overrides?: Partial<PersistedAlbumWallState>) => {
    const s = get();
    return persistState({
      includeBuiltin: overrides?.includeBuiltin ?? s.includeBuiltin,
      importedPlaylists: overrides?.importedPlaylists ?? s.importedPlaylists,
      pinnedIds: overrides?.pinnedIds ?? s.pinnedIds,
      sortMode: overrides?.sortMode ?? s.sortMode,
      coverSize: overrides?.coverSize ?? s.coverSize,
    });
  };

  return {
    includeBuiltin: true,
    importedPlaylists: [],
    pinnedIds: [],
    sortMode: 'classic',
    coverSize: 'md',
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;
      if (hydratePromise) return hydratePromise;

      hydratePromise = (async () => {
        try {
          const raw = await AsyncStorage.getItem(STORAGE_KEY);
          if (!raw) {
            set({ hydrated: true });
            return;
          }
          const parsed = JSON.parse(raw) as unknown;
          if (!isPlainObject(parsed)) {
            set({ hydrated: true });
            return;
          }
          const includeBuiltin =
            typeof parsed.includeBuiltin === 'boolean'
              ? parsed.includeBuiltin
              : true;
          const importedPlaylists: ImportedWallPlaylist[] = [];
          if (Array.isArray(parsed.importedPlaylists)) {
            for (const item of parsed.importedPlaylists) {
              if (
                !isPlainObject(item) ||
                typeof item.key !== 'string' ||
                typeof item.name !== 'string' ||
                typeof item.pluginId !== 'string' ||
                typeof item.playlistId !== 'string' ||
                !Array.isArray(item.covers)
              ) {
                continue;
              }
              const validCovers: ImportedWallCover[] = item.covers.filter(
                (c): c is ImportedWallCover =>
                  isPlainObject(c) &&
                  typeof c.id === 'string' &&
                  typeof c.title === 'string' &&
                  typeof c.coverUrl === 'string' &&
                  isPlainObject(c.track) &&
                  typeof c.track.id === 'string' &&
                  typeof c.track.pluginId === 'string' &&
                  c.track.pluginId !== LEGACY_MOCK_PLUGIN_ID
              );
              if (validCovers.length === 0) continue;
              importedPlaylists.push({
                key: item.key,
                name: item.name,
                pluginId: item.pluginId,
                playlistId: item.playlistId,
                covers: validCovers,
                importedAt:
                  typeof item.importedAt === 'number' &&
                  Number.isFinite(item.importedAt)
                    ? item.importedAt
                    : Date.now(),
              });
            }
          }
          const pinnedIds = Array.isArray(parsed.pinnedIds)
            ? parsed.pinnedIds.filter((x): x is string => typeof x === 'string')
            : [];
          const sortMode: AlbumWallSortMode =
            parsed.sortMode === 'recent' || parsed.sortMode === 'color'
              ? parsed.sortMode
              : 'classic';
          const coverSize: WallCoverSizeKey =
            parsed.coverSize === 'xs' ||
            parsed.coverSize === 'sm' ||
            parsed.coverSize === 'md' ||
            parsed.coverSize === 'lg'
              ? parsed.coverSize
              : 'md';
          set({
            includeBuiltin,
            importedPlaylists,
            pinnedIds,
            sortMode,
            coverSize,
            hydrated: true,
          });
        } catch {
          set({ hydrated: true });
        }
      })().finally(() => {
        hydratePromise = null;
      });

      return hydratePromise;
    },

    setIncludeBuiltin: async (includeBuiltin) => {
      if (get().includeBuiltin === includeBuiltin) return;
      set({ includeBuiltin });
      await persistCurrent({ includeBuiltin });
    },

    setSortMode: async (sortMode) => {
      if (get().sortMode === sortMode) return;
      set({ sortMode });
      await persistCurrent({ sortMode });
    },

    setCoverSize: async (coverSize) => {
      if (get().coverSize === coverSize) return;
      set({ coverSize });
      await persistCurrent({ coverSize });
    },

    togglePinCover: async (id) => {
      const prev = get().pinnedIds;
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [id, ...prev].slice(0, 30);
      set({ pinnedIds: next });
      await persistCurrent({ pinnedIds: next });
      return !exists;
    },

    importPlaylistTracks: async ({ key, name, pluginId, playlistId, tracks }) => {
      const covers = extractUniqueWallCovers(key, tracks);
      if (covers.length === 0) return 0;

      const current = get().importedPlaylists;
      const entry: ImportedWallPlaylist = {
        key,
        name,
        pluginId,
        playlistId,
        covers,
        importedAt: Date.now(),
      };
      const existingIdx = current.findIndex((p) => p.key === key);
      const nextPlaylists =
        existingIdx >= 0
          ? current.map((p, idx) => (idx === existingIdx ? entry : p))
          : [entry, ...current];

      // 首次导入歌单时自动切换为「仅展示导入歌单」让用户直观看到自己歌单的封面墙（可在弹窗随时勾选混排内置 51 张）
      const nextIncludeBuiltin =
        current.length === 0 ? false : get().includeBuiltin;

      set({
        importedPlaylists: nextPlaylists,
        includeBuiltin: nextIncludeBuiltin,
      });
      await persistCurrent({
        includeBuiltin: nextIncludeBuiltin,
        importedPlaylists: nextPlaylists,
      });
      return covers.length;
    },

    removeImportedPlaylist: async (key) => {
      const nextPlaylists = get().importedPlaylists.filter((p) => p.key !== key);
      if (nextPlaylists.length === get().importedPlaylists.length) return;
      const nextIncludeBuiltin =
        nextPlaylists.length === 0 ? true : get().includeBuiltin;
      set({
        importedPlaylists: nextPlaylists,
        includeBuiltin: nextIncludeBuiltin,
      });
      await persistCurrent({
        includeBuiltin: nextIncludeBuiltin,
        importedPlaylists: nextPlaylists,
      });
    },

    resetToBuiltin: async () => {
      set({ importedPlaylists: [], includeBuiltin: true });
      await persistCurrent({ includeBuiltin: true, importedPlaylists: [] });
    },
  };
});

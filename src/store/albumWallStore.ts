import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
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

interface PersistedAlbumWallState {
  includeBuiltin: boolean;
  importedPlaylists: ImportedWallPlaylist[];
}

interface AlbumWallStoreState {
  includeBuiltin: boolean;
  importedPlaylists: ImportedWallPlaylist[];
  hydrated: boolean;

  hydrate: () => Promise<void>;
  setIncludeBuiltin: (value: boolean) => Promise<void>;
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

export const useAlbumWallStore = create<AlbumWallStoreState>((set, get) => ({
  includeBuiltin: true,
  importedPlaylists: [],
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
        set({ includeBuiltin, importedPlaylists, hydrated: true });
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
    await persistState({
      includeBuiltin,
      importedPlaylists: get().importedPlaylists,
    });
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
    await persistState({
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
    await persistState({
      includeBuiltin: nextIncludeBuiltin,
      importedPlaylists: nextPlaylists,
    });
  },

  resetToBuiltin: async () => {
    set({ importedPlaylists: [], includeBuiltin: true });
    await persistState({ includeBuiltin: true, importedPlaylists: [] });
  },
}));

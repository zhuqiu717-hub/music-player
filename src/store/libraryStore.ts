import { create } from 'zustand';
import { pluginManager } from '@/core/plugin/PluginManager';
import { usePluginStore } from '@/store/pluginStore';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

export function buildPlaylistKey(pluginId: string, playlistId: string): string {
  return `${pluginId}::${playlistId}`;
}

interface LibraryStoreState {
  playlists: PlaylistItem[];
  tracksByKey: Record<string, MusicItem[]>;
  loadingPlaylists: boolean;
  loadingTracksKey: string | null;
  loadingTracksMap: Record<string, boolean>;
  errors: Array<{ pluginId: string; error: string }>;

  fetchPlaylists: () => Promise<void>;
  fetchPlaylistTracks: (
    pluginId: string,
    playlistId: string,
    forceRefresh?: boolean
  ) => Promise<MusicItem[]>;
  applyLocalFavoriteToggle: (
    pluginId: string,
    track: MusicItem,
    liked: boolean
  ) => void;
  prunePluginCaches: (pluginId: string) => void;
  clearErrors: () => void;
}

const MAX_LIBRARY_ERRORS = 12;
let playlistsFetchSeq = 0;

function mergeLibraryErrors(
  prev: Array<{ pluginId: string; error: string }>,
  incoming: Array<{ pluginId: string; error: string }>
): Array<{ pluginId: string; error: string }> {
  const seen = new Set<string>();
  const merged: Array<{ pluginId: string; error: string }> = [];
  for (const item of [...incoming, ...prev]) {
    const k = `${item.pluginId}::${item.error}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
    if (merged.length >= MAX_LIBRARY_ERRORS) break;
  }
  return merged;
}

export const useLibraryStore = create<LibraryStoreState>((set, get) => ({
  playlists: [],
  tracksByKey: {},
  loadingPlaylists: false,
  loadingTracksKey: null,
  loadingTracksMap: {},
  errors: [],

  fetchPlaylists: async () => {
    const seq = ++playlistsFetchSeq;
    set({ loadingPlaylists: true });
    const { playlists, errors } = await pluginManager.getAllEnabledPlaylists();
    usePluginStore.getState().syncFromManager();
    // 忽略过期并发拉取，避免登录前旧请求覆盖登录后最新歌单
    if (seq !== playlistsFetchSeq) return;
    set({
      playlists,
      errors: mergeLibraryErrors([], errors),
      loadingPlaylists: false,
    });
  },

  fetchPlaylistTracks: async (pluginId, playlistId, forceRefresh = false) => {
    const key = buildPlaylistKey(pluginId, playlistId);
    const cached = get().tracksByKey[key];
    if (!forceRefresh && cached && cached.length > 0) {
      return cached;
    }

    set((state) => ({
      loadingTracksKey: key,
      loadingTracksMap: { ...state.loadingTracksMap, [key]: true },
    }));
    const result = await pluginManager.safeGetPlaylistTracks(pluginId, playlistId);
    usePluginStore.getState().syncFromManager();

    if (result.ok && result.data) {
      set((state) => {
        const nextMap = { ...state.loadingTracksMap };
        delete nextMap[key];
        return {
          tracksByKey: {
            ...state.tracksByKey,
            [key]: result.data!,
          },
          loadingTracksKey: state.loadingTracksKey === key ? null : state.loadingTracksKey,
          loadingTracksMap: nextMap,
        };
      });
      return result.data;
    }

    set((state) => {
      const nextMap = { ...state.loadingTracksMap };
      delete nextMap[key];
      return {
        errors: result.error
          ? mergeLibraryErrors(state.errors, [{ pluginId, error: result.error }])
          : state.errors,
        loadingTracksKey: state.loadingTracksKey === key ? null : state.loadingTracksKey,
        loadingTracksMap: nextMap,
      };
    });
    return cached ?? [];
  },

  applyLocalFavoriteToggle: (pluginId, track, liked) => {
    set((state) => {
      const fav = state.playlists.find(
        (p) => p.pluginId === pluginId && p.category === 'favorite'
      );
      if (!fav) return state;
      const key = buildPlaylistKey(fav.pluginId, fav.id);
      const existing = state.tracksByKey[key];
      let nextTracks: MusicItem[] | undefined = existing;
      let delta = 0;

      if (existing) {
        const alreadyIn = existing.some(
          (t) => t.id === track.id && t.pluginId === track.pluginId
        );
        if (liked && !alreadyIn) {
          nextTracks = [track, ...existing];
          delta = 1;
        } else if (!liked && alreadyIn) {
          nextTracks = existing.filter(
            (t) => !(t.id === track.id && t.pluginId === track.pluginId)
          );
          delta = -1;
        }
      } else {
        delta = liked ? 1 : -1;
      }

      const nextPlaylists = state.playlists.map((p) => {
        if (p.id === fav.id && p.pluginId === fav.pluginId) {
          const nextCount = Math.max(0, (p.trackCount ?? 0) + delta);
          return { ...p, trackCount: nextCount };
        }
        return p;
      });

      return {
        playlists: nextPlaylists,
        tracksByKey: nextTracks
          ? { ...state.tracksByKey, [key]: nextTracks }
          : state.tracksByKey,
      };
    });
  },

  prunePluginCaches: (pluginId) => {
    const prefix = `${pluginId}::`;
    set((state) => {
      const nextTracks: Record<string, MusicItem[]> = {};
      for (const [k, v] of Object.entries(state.tracksByKey)) {
        if (!k.startsWith(prefix)) nextTracks[k] = v;
      }
      return {
        playlists: state.playlists.filter((p) => p.pluginId !== pluginId),
        tracksByKey: nextTracks,
        errors: state.errors.filter((e) => e.pluginId !== pluginId),
      };
    });
  },

  clearErrors: () => set({ errors: [] }),
}));

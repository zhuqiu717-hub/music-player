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
  errors: Array<{ pluginId: string; error: string }>;

  fetchPlaylists: () => Promise<void>;
  fetchPlaylistTracks: (
    pluginId: string,
    playlistId: string,
    forceRefresh?: boolean
  ) => Promise<MusicItem[]>;
  clearErrors: () => void;
}

export const useLibraryStore = create<LibraryStoreState>((set, get) => ({
  playlists: [],
  tracksByKey: {},
  loadingPlaylists: false,
  loadingTracksKey: null,
  errors: [],

  fetchPlaylists: async () => {
    set({ loadingPlaylists: true });
    const { playlists, errors } = await pluginManager.getAllEnabledPlaylists();
    usePluginStore.getState().syncFromManager();
    set({
      playlists,
      errors,
      loadingPlaylists: false,
    });
  },

  fetchPlaylistTracks: async (pluginId, playlistId, forceRefresh = false) => {
    const key = buildPlaylistKey(pluginId, playlistId);
    const cached = get().tracksByKey[key];
    if (!forceRefresh && cached && cached.length > 0) {
      return cached;
    }

    set({ loadingTracksKey: key });
    const result = await pluginManager.safeGetPlaylistTracks(pluginId, playlistId);
    usePluginStore.getState().syncFromManager();

    if (result.ok && result.data) {
      set((state) => ({
        tracksByKey: {
          ...state.tracksByKey,
          [key]: result.data!,
        },
        loadingTracksKey: state.loadingTracksKey === key ? null : state.loadingTracksKey,
      }));
      return result.data;
    }

    set((state) => ({
      errors: result.error
        ? [...state.errors, { pluginId, error: result.error }]
        : state.errors,
      loadingTracksKey: state.loadingTracksKey === key ? null : state.loadingTracksKey,
    }));
    return cached ?? [];
  },

  clearErrors: () => set({ errors: [] }),
}));

import { create } from 'zustand';
import { KUGOU_DIRECT_PLUGIN_ID } from '@/core/plugin/kugouDirectPlugin';
import { NETEASE_DIRECT_PLUGIN_ID } from '@/core/plugin/neteaseDirectPlugin';
import { pluginManager } from '@/core/plugin/PluginManager';
import { QQ_DIRECT_PLUGIN_ID } from '@/core/plugin/qqMusicDirectPlugin';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { usePluginStore } from '@/store/pluginStore';
import { useRecommendationFeedbackStore } from '@/store/recommendationFeedbackStore';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

export function buildPlaylistKey(pluginId: string, playlistId: string): string {
  return `${pluginId}::${playlistId}`;
}

export function buildTrackFavoriteKey(
  track: Pick<MusicItem, 'pluginId' | 'id'>
): string {
  return `${track.pluginId}::${track.id}`;
}

export function supportsRemoteFavorite(pluginId?: string): boolean {
  return (
    pluginId === QQ_DIRECT_PLUGIN_ID ||
    pluginId === NETEASE_DIRECT_PLUGIN_ID ||
    pluginId === KUGOU_DIRECT_PLUGIN_ID
  );
}

function getPlatformFavoriteLabel(pluginId: string): string {
  if (pluginId === NETEASE_DIRECT_PLUGIN_ID) return '网易云「我喜欢的音乐」';
  if (pluginId === KUGOU_DIRECT_PLUGIN_ID) return '酷狗音乐「我喜欢」';
  if (pluginId === QQ_DIRECT_PLUGIN_ID) return 'QQ 音乐「我喜欢」';
  return '「我喜欢」';
}

interface LibraryStoreState {
  playlists: PlaylistItem[];
  tracksByKey: Record<string, MusicItem[]>;
  favoriteOverrides: Record<string, boolean>;
  favoriteBusyMap: Record<string, boolean>;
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
  ensureFavoriteLoaded: (pluginId: string) => Promise<void>;
  isTrackFavorited: (track: MusicItem | null | undefined) => boolean;
  toggleTrackFavorite: (
    track: MusicItem
  ) => Promise<{ ok: boolean; liked: boolean; message: string }>;
  applyLocalFavoriteToggle: (
    pluginId: string,
    track: MusicItem,
    liked: boolean
  ) => void;
  addTracksToPlaylist: (
    playlist: PlaylistItem,
    tracks: MusicItem[]
  ) => Promise<{ ok: boolean; message: string }>;
  removeTracksFromPlaylist: (
    playlist: PlaylistItem,
    tracks: MusicItem[]
  ) => Promise<{ ok: boolean; message: string }>;
  createUserPlaylist: (
    pluginId: string,
    name: string
  ) => Promise<{ ok: boolean; playlist?: PlaylistItem; message: string }>;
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
  favoriteOverrides: {},
  favoriteBusyMap: {},
  loadingPlaylists: false,
  loadingTracksKey: null,
  loadingTracksMap: {},
  errors: [],

  fetchPlaylists: async () => {
    const seq = ++playlistsFetchSeq;
    set({ loadingPlaylists: true });
    let { playlists, errors } = await pluginManager.getAllEnabledPlaylists();

    // 若已登录平台拉歌单出现鉴权过期/失败，自动尝试静默续签一次并重拉歌单
    const authFailedIds = Array.from(
      new Set(
        errors
          .filter((e) => /过期|失效|登录|301|1000|104400|104401|未授权|token/i.test(e.error))
          .map((e) => e.pluginId)
      )
    );
    if (authFailedIds.length > 0 && seq === playlistsFetchSeq) {
      const refreshedList = await Promise.all(
        authFailedIds.map((pid) =>
          useAccountVaultStore
            .getState()
            .ensureFreshCredential(pid, true)
            .catch(() => false)
        )
      );
      if (refreshedList.some(Boolean) && seq === playlistsFetchSeq) {
        const retried = await pluginManager.getAllEnabledPlaylists();
        playlists = retried.playlists;
        errors = retried.errors;
      }
    }

    usePluginStore.getState().syncFromManager();
    // 忽略过期并发拉取，避免登录前旧请求覆盖登录后最新歌单
    if (seq !== playlistsFetchSeq) return;
    set((state) => {
      // 若歌单接口本身未返回封面（如酷狗「我喜欢」），自动用已拉取曲目的首张有效封面回填
      const hydratedPlaylists = playlists.map((pl) => {
        if (pl.coverUrl) return pl;
        const cachedTracks = state.tracksByKey[buildPlaylistKey(pl.pluginId, pl.id)];
        const fallbackCover = cachedTracks?.find((t) => Boolean(t.coverUrl))?.coverUrl;
        return fallbackCover ? { ...pl, coverUrl: fallbackCover } : pl;
      });
      return {
        playlists: hydratedPlaylists,
        errors: mergeLibraryErrors([], errors),
        loadingPlaylists: false,
      };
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
      const firstTrackCover = result.data.find((t) => Boolean(t.coverUrl))?.coverUrl;
      set((state) => {
        const nextMap = { ...state.loadingTracksMap };
        delete nextMap[key];
        const nextPlaylists = firstTrackCover
          ? state.playlists.map((pl) =>
              pl.pluginId === pluginId && pl.id === playlistId && !pl.coverUrl
                ? { ...pl, coverUrl: firstTrackCover }
                : pl
            )
          : state.playlists;
        return {
          playlists: nextPlaylists,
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

  ensureFavoriteLoaded: async (pluginId) => {
    if (!supportsRemoteFavorite(pluginId)) return;
    const state = get();
    const fav = state.playlists.find(
      (p) => p.pluginId === pluginId && p.category === 'favorite'
    );
    if (!fav) return;
    const key = buildPlaylistKey(fav.pluginId, fav.id);
    if (state.tracksByKey[key] || state.loadingTracksMap[key]) return;
    await state.fetchPlaylistTracks(fav.pluginId, fav.id);
  },

  isTrackFavorited: (track) => {
    if (!track) return false;
    const state = get();
    const trackKey = buildTrackFavoriteKey(track);
    if (typeof state.favoriteOverrides[trackKey] === 'boolean') {
      return state.favoriteOverrides[trackKey];
    }
    const fav = state.playlists.find(
      (p) => p.pluginId === track.pluginId && p.category === 'favorite'
    );
    if (!fav) return false;
    const favTracks = state.tracksByKey[buildPlaylistKey(fav.pluginId, fav.id)];
    if (!favTracks) return false;
    return favTracks.some(
      (t) => t.id === track.id && t.pluginId === track.pluginId
    );
  },

  toggleTrackFavorite: async (track) => {
    const trackKey = buildTrackFavoriteKey(track);
    if (!supportsRemoteFavorite(track.pluginId)) {
      return { ok: false, liked: false, message: '本地曲库歌曲不支持云端收藏' };
    }
    if (get().favoriteBusyMap[trackKey]) {
      return { ok: false, liked: get().isTrackFavorited(track), message: '' };
    }
    const currentlyLiked = get().isTrackFavorited(track);
    const nextLiked = !currentlyLiked;
    const label = getPlatformFavoriteLabel(track.pluginId);

    set((state) => ({
      favoriteBusyMap: { ...state.favoriteBusyMap, [trackKey]: true },
      favoriteOverrides: { ...state.favoriteOverrides, [trackKey]: nextLiked },
    }));

    try {
      const res = await pluginManager.safeToggleFavoriteTrack(track, nextLiked);
      if (!res.ok) {
        set((state) => {
          const nextBusy = { ...state.favoriteBusyMap };
          delete nextBusy[trackKey];
          const nextOverrides = { ...state.favoriteOverrides };
          nextOverrides[trackKey] = currentlyLiked;
          return { favoriteBusyMap: nextBusy, favoriteOverrides: nextOverrides };
        });
        return {
          ok: false,
          liked: currentlyLiked,
          message: res.error || `更新${label}失败，请确认账号已登录`,
        };
      }

      get().applyLocalFavoriteToggle(track.pluginId, track, nextLiked);
      if (nextLiked) {
        useRecommendationFeedbackStore.getState().recordPositiveSeed(track);
      }

      set((state) => {
        const nextBusy = { ...state.favoriteBusyMap };
        delete nextBusy[trackKey];
        return {
          favoriteBusyMap: nextBusy,
          favoriteOverrides: { ...state.favoriteOverrides, [trackKey]: nextLiked },
        };
      });

      return {
        ok: true,
        liked: nextLiked,
        message: nextLiked ? `已收藏至${label}` : `已从${label}取消收藏`,
      };
    } catch (err) {
      set((state) => {
        const nextBusy = { ...state.favoriteBusyMap };
        delete nextBusy[trackKey];
        const nextOverrides = { ...state.favoriteOverrides };
        nextOverrides[trackKey] = currentlyLiked;
        return { favoriteBusyMap: nextBusy, favoriteOverrides: nextOverrides };
      });
      return {
        ok: false,
        liked: currentlyLiked,
        message: err instanceof Error ? err.message : `更新${label}失败`,
      };
    }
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
      const trackKey = buildTrackFavoriteKey(track);

      return {
        playlists: nextPlaylists,
        favoriteOverrides: { ...state.favoriteOverrides, [trackKey]: liked },
        tracksByKey: nextTracks
          ? { ...state.tracksByKey, [key]: nextTracks }
          : state.tracksByKey,
      };
    });
  },

  addTracksToPlaylist: async (playlist, tracks) => {
    const samePlatform = tracks.filter((t) => t.pluginId === playlist.pluginId);
    if (samePlatform.length === 0) {
      return { ok: false, message: '仅支持将同一平台的歌曲加入该歌单' };
    }
    const res = await pluginManager.safeManipulatePlaylistTracks(
      playlist.pluginId,
      playlist.id,
      samePlatform,
      'add'
    );
    if (!res.ok || !res.data) {
      return { ok: false, message: res.error || '加入歌单失败' };
    }
    const key = buildPlaylistKey(playlist.pluginId, playlist.id);
    set((state) => {
      const existing = state.tracksByKey[key];
      const seen = new Set((existing ?? []).map((t) => `${t.pluginId}::${t.id}`));
      const toInsert = samePlatform.filter((t) => !seen.has(`${t.pluginId}::${t.id}`));
      const nextTracks = existing ? [...toInsert, ...existing] : undefined;
      const nextPlaylists = state.playlists.map((p) =>
        p.pluginId === playlist.pluginId && p.id === playlist.id
          ? { ...p, trackCount: (p.trackCount ?? 0) + toInsert.length }
          : p
      );
      return {
        playlists: nextPlaylists,
        tracksByKey: nextTracks ? { ...state.tracksByKey, [key]: nextTracks } : state.tracksByKey,
      };
    });
    return { ok: true, message: `已添加 ${samePlatform.length} 首至「${playlist.name}」` };
  },

  removeTracksFromPlaylist: async (playlist, tracks) => {
    const samePlatform = tracks.filter((t) => t.pluginId === playlist.pluginId);
    if (samePlatform.length === 0) {
      return { ok: false, message: '没有可移出的同平台曲目' };
    }
    const res = await pluginManager.safeManipulatePlaylistTracks(
      playlist.pluginId,
      playlist.id,
      samePlatform,
      'remove'
    );
    if (!res.ok || !res.data) {
      return { ok: false, message: res.error || '移出歌单失败' };
    }
    const key = buildPlaylistKey(playlist.pluginId, playlist.id);
    const removeIds = new Set(samePlatform.map((t) => `${t.pluginId}::${t.id}`));
    set((state) => {
      const existing = state.tracksByKey[key];
      const nextTracks = existing
        ? existing.filter((t) => !removeIds.has(`${t.pluginId}::${t.id}`))
        : undefined;
      const nextPlaylists = state.playlists.map((p) =>
        p.pluginId === playlist.pluginId && p.id === playlist.id
          ? { ...p, trackCount: Math.max(0, (p.trackCount ?? 0) - samePlatform.length) }
          : p
      );
      return {
        playlists: nextPlaylists,
        tracksByKey: nextTracks ? { ...state.tracksByKey, [key]: nextTracks } : state.tracksByKey,
      };
    });
    return { ok: true, message: `已从「${playlist.name}」移出 ${samePlatform.length} 首` };
  },

  createUserPlaylist: async (pluginId, name) => {
    const res = await pluginManager.safeCreateUserPlaylist(pluginId, name);
    if (!res.ok || !res.data) {
      return { ok: false, message: res.error || '新建歌单失败' };
    }
    const created = res.data;
    set((state) => ({
      playlists: [created, ...state.playlists],
    }));
    return { ok: true, playlist: created, message: `已新建歌单「${created.name}」` };
  },

  prunePluginCaches: (pluginId) => {
    const prefix = `${pluginId}::`;
    set((state) => {
      const nextTracks: Record<string, MusicItem[]> = {};
      for (const [k, v] of Object.entries(state.tracksByKey)) {
        if (!k.startsWith(prefix)) nextTracks[k] = v;
      }
      const nextOverrides: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(state.favoriteOverrides)) {
        if (!k.startsWith(prefix)) nextOverrides[k] = v;
      }
      return {
        playlists: state.playlists.filter((p) => p.pluginId !== pluginId),
        tracksByKey: nextTracks,
        favoriteOverrides: nextOverrides,
        errors: state.errors.filter((e) => e.pluginId !== pluginId),
      };
    });
  },

  clearErrors: () => set({ errors: [] }),
}));

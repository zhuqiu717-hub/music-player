import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { prefixWebSyncId } from '@/core/webSync/domExtractors';
import {
  WEB_SYNC_PLUGIN_ID,
  type WebSyncPlatform,
  type WebSyncPlatformData,
} from '@/core/webSync/types';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

const WEB_SYNC_STORAGE_KEY = '@tablet_music/web_sync_v1';

function createEmptyPlatformData(platform: WebSyncPlatform): WebSyncPlatformData {
  return {
    platform,
    playlists: [],
    tracksByPlaylistId: {},
  };
}

function createEmptyAccounts(): Record<WebSyncPlatform, WebSyncPlatformData> {
  return {
    qq: createEmptyPlatformData('qq'),
    netease: createEmptyPlatformData('netease'),
  };
}

interface WebSyncStoreState {
  accounts: Record<WebSyncPlatform, WebSyncPlatformData>;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  savePlaylists: (
    platform: WebSyncPlatform,
    playlists: PlaylistItem[],
    nickname?: string
  ) => Promise<void>;
  savePlaylistTracks: (
    platform: WebSyncPlatform,
    playlistId: string,
    tracks: MusicItem[],
    playlistName?: string
  ) => Promise<void>;
  clearPlatform: (platform: WebSyncPlatform) => Promise<void>;
  getAllPlaylists: () => PlaylistItem[];
  getTracksForPlaylist: (playlistId: string) => MusicItem[];
  getAllTracks: () => MusicItem[];
  getPlatformStats: (platform: WebSyncPlatform) => {
    playlistCount: number;
    trackCount: number;
    nickname?: string;
    lastSyncedAt?: number;
  };
}

async function persistAccounts(
  accounts: Record<WebSyncPlatform, WebSyncPlatformData>
): Promise<void> {
  try {
    await AsyncStorage.setItem(WEB_SYNC_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // 忽略本地存储写入异常
  }
}

/**
 * 网页同步歌单本地持久化仓（Zustand + AsyncStorage）：
 * 按 qq / netease 两个独立槽位保存用户从官方网页主动扫描下来的歌单与曲目列表，
 * 不存储平台登录密码或私有 Token。
 */
export const useWebSyncStore = create<WebSyncStoreState>((set, get) => ({
  accounts: createEmptyAccounts(),
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(WEB_SYNC_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<
          Record<WebSyncPlatform, WebSyncPlatformData>
        >;
        if (parsed && typeof parsed === 'object') {
          set({
            accounts: {
              qq: {
                ...createEmptyPlatformData('qq'),
                ...(parsed.qq ?? {}),
                platform: 'qq',
              },
              netease: {
                ...createEmptyPlatformData('netease'),
                ...(parsed.netease ?? {}),
                platform: 'netease',
              },
            },
            hydrated: true,
          });
          return;
        }
      }
    } catch {
      // 忽略损坏缓存
    }
    set({ hydrated: true });
  },

  savePlaylists: async (platform, playlists, nickname) => {
    const prev = get().accounts[platform];
    const existingMap = new Map<string, PlaylistItem>();
    prev.playlists.forEach((pl) => existingMap.set(pl.id, pl));
    playlists.forEach((pl) => existingMap.set(pl.id, pl));

    const nextPlatform: WebSyncPlatformData = {
      ...prev,
      nickname: nickname?.trim() || prev.nickname,
      playlists: Array.from(existingMap.values()),
      lastSyncedAt: Date.now(),
    };
    const nextAccounts = { ...get().accounts, [platform]: nextPlatform };
    set({ accounts: nextAccounts });
    await persistAccounts(nextAccounts);
  },

  savePlaylistTracks: async (platform, playlistId, tracks, playlistName) => {
    const prefixedPlId = prefixWebSyncId(platform, playlistId);
    const prev = get().accounts[platform];
    const nextTracksMap = {
      ...prev.tracksByPlaylistId,
      [prefixedPlId]: tracks,
    };

    const existingIdx = prev.playlists.findIndex((p) => p.id === prefixedPlId);
    const nextPlaylists = [...prev.playlists];
    if (existingIdx >= 0) {
      nextPlaylists[existingIdx] = {
        ...nextPlaylists[existingIdx],
        trackCount: tracks.length,
        name: playlistName?.trim() || nextPlaylists[existingIdx].name,
      };
    } else {
      const label = playlistName?.trim() || (platform === 'qq' ? 'QQ 音乐歌单' : '网易云歌单');
      nextPlaylists.unshift({
        id: prefixedPlId,
        pluginId: WEB_SYNC_PLUGIN_ID,
        name: label,
        trackCount: tracks.length,
        category: /我喜欢|喜欢/.test(label) ? 'favorite' : 'created',
        description: `来自${platform === 'qq' ? 'QQ 音乐' : '网易云音乐'}网页同步`,
      });
    }

    const nextAccounts = {
      ...get().accounts,
      [platform]: {
        ...prev,
        playlists: nextPlaylists,
        tracksByPlaylistId: nextTracksMap,
        lastSyncedAt: Date.now(),
      },
    };
    set({ accounts: nextAccounts });
    await persistAccounts(nextAccounts);
  },

  clearPlatform: async (platform) => {
    const nextAccounts = {
      ...get().accounts,
      [platform]: createEmptyPlatformData(platform),
    };
    set({ accounts: nextAccounts });
    await persistAccounts(nextAccounts);
  },

  getAllPlaylists: () => {
    const { qq, netease } = get().accounts;
    return [...qq.playlists, ...netease.playlists];
  },

  getTracksForPlaylist: (playlistId) => {
    const { qq, netease } = get().accounts;
    return (
      qq.tracksByPlaylistId[playlistId] ??
      netease.tracksByPlaylistId[playlistId] ??
      []
    );
  },

  getAllTracks: () => {
    const { qq, netease } = get().accounts;
    const seen = new Set<string>();
    const all: MusicItem[] = [];
    const buckets = [
      ...Object.values(qq.tracksByPlaylistId),
      ...Object.values(netease.tracksByPlaylistId),
    ];
    for (const list of buckets) {
      for (const item of list) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          all.push(item);
        }
      }
    }
    return all;
  },

  getPlatformStats: (platform) => {
    const data = get().accounts[platform];
    const uniqueIds = new Set<string>();
    Object.values(data.tracksByPlaylistId).forEach((list) => {
      list.forEach((item) => uniqueIds.add(item.id));
    });
    return {
      playlistCount: data.playlists.length,
      trackCount: uniqueIds.size,
      nickname: data.nickname,
      lastSyncedAt: data.lastSyncedAt,
    };
  },
}));

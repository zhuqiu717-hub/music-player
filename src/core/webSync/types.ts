import type { MusicItem, PlaylistItem } from '@/types/plugin';

export type WebSyncPlatform = 'qq' | 'netease';

export const WEB_SYNC_PLUGIN_ID = 'builtin-web-sync';

export interface WebSyncPlatformConfig {
  id: WebSyncPlatform;
  name: string;
  shortName: string;
  entryUrl: string;
  hint: string;
  userAgent: string;
}

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const WEB_SYNC_PLATFORMS: Record<WebSyncPlatform, WebSyncPlatformConfig> = {
  qq: {
    id: 'qq',
    name: 'QQ 音乐',
    shortName: 'QQ',
    entryUrl: 'https://y.qq.com/n/ryqq/profile',
    hint: '请在官方网页登录 QQ 音乐后进入「我的音乐 / 歌单」页，点击上方「扫描歌单」或进入具体歌单后点击「扫描当前歌单曲目」。',
    userAgent: DESKTOP_CHROME_UA,
  },
  netease: {
    id: 'netease',
    name: '网易云音乐',
    shortName: '网易云',
    entryUrl: 'https://music.163.com/#/my/',
    hint: '请在官方网页登录网易云音乐并打开「我的音乐」，点击「扫描歌单」或打开具体歌单后点击「扫描当前歌单曲目」。',
    userAgent: DESKTOP_CHROME_UA,
  },
};

export interface RawScannedPlaylist {
  id?: string;
  name?: string;
  coverUrl?: string;
  trackCount?: number | string;
  category?: PlaylistItem['category'];
  description?: string;
}

export interface RawScannedTrack {
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  duration?: number | string;
}

export type WebSyncScanMessage =
  | {
      type: 'playlists';
      platform: WebSyncPlatform;
      nickname?: string;
      items: RawScannedPlaylist[];
    }
  | {
      type: 'tracks';
      platform: WebSyncPlatform;
      playlistId?: string;
      playlistName?: string;
      items: RawScannedTrack[];
    }
  | {
      type: 'error';
      platform: WebSyncPlatform;
      message: string;
    };

export interface WebSyncPlatformData {
  platform: WebSyncPlatform;
  nickname?: string;
  playlists: PlaylistItem[];
  tracksByPlaylistId: Record<string, MusicItem[]>;
  lastSyncedAt?: number;
}

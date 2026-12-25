import {
  LOCAL_PLAYLIST_ID,
  LOCAL_PLUGIN_ID,
  useLocalLibraryStore,
} from '@/store/localLibraryStore';
import type {
  LyricData,
  MusicItem,
  MusicPlugin,
  PlaylistItem,
} from '@/types/plugin';

/**
 * 内置「本地曲库」音源插件：
 * 直接驱动用户导入的本机音频（MP3/FLAC/WAV/M4A 等）与配对的 .lrc 歌词，
 * 无需任何服务器、Cookie 或第三方 API，自动融入「我的音乐」、3D 专辑滚动、搜索与歌词引擎。
 */
export function createLocalLibraryPlugin(): MusicPlugin {
  return {
    id: LOCAL_PLUGIN_ID,
    name: '本地曲库',
    version: '1.0.0',

    async search(query: string): Promise<MusicItem[]> {
      const entries = useLocalLibraryStore.getState().entries;
      const keyword = query.trim().toLowerCase();
      if (!keyword) {
        return entries.map((e) => e.item);
      }
      return entries
        .filter(({ item, filename }) => {
          const haystack = [item.title, item.artist, item.album ?? '', filename]
            .join(' ')
            .toLowerCase();
          return haystack.includes(keyword);
        })
        .map((e) => e.item);
    },

    async getMediaSource(item: MusicItem) {
      const found = useLocalLibraryStore
        .getState()
        .entries.find((e) => e.item.id === item.id);
      if (!found || !found.mediaUri) {
        throw new Error(`未找到本地音频文件: ${item.title}`);
      }
      return { url: found.mediaUri };
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const found = useLocalLibraryStore
        .getState()
        .entries.find((e) => e.item.id === item.id);
      if (!found || !found.lyric) {
        return { isInstrumental: true };
      }
      return found.lyric;
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      const entries = useLocalLibraryStore.getState().entries;
      if (entries.length === 0) {
        return [];
      }
      const firstCover = entries.find((e) => e.item.coverUrl)?.item.coverUrl;
      return [
        {
          id: LOCAL_PLAYLIST_ID,
          pluginId: LOCAL_PLUGIN_ID,
          name: '本地导入曲库',
          coverUrl: firstCover,
          trackCount: entries.length,
          category: 'created',
          description: '从本机直接导入的音频与配对 .lrc 歌词，离线免登录随时播放。',
        },
      ];
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      if (playlistId !== LOCAL_PLAYLIST_ID) return [];
      return useLocalLibraryStore.getState().entries.map((e) => e.item);
    },
  };
}

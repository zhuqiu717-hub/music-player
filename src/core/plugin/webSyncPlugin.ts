import { pickBestMatchedTrack } from '@/core/webSync/domExtractors';
import { WEB_SYNC_PLUGIN_ID } from '@/core/webSync/types';
import { useWebSyncStore } from '@/store/webSyncStore';
import type {
  LyricData,
  MediaSourceResult,
  MusicItem,
  MusicPlugin,
  PlaylistItem,
} from '@/types/plugin';
import { pluginManager } from './PluginManager';

async function findFallbackMatchedTrack(target: MusicItem): Promise<MusicItem | null> {
  const otherPlugins = pluginManager
    .getEnabledRecords()
    .filter((record) => record.id !== WEB_SYNC_PLUGIN_ID);

  if (otherPlugins.length === 0) return null;

  const queries = [
    `${target.title} ${target.artist}`.trim(),
    target.title.trim(),
  ].filter(Boolean);

  for (const query of queries) {
    const results = await Promise.all(
      otherPlugins.map((record) => pluginManager.safeSearch(record.id, query, 1))
    );
    const candidates: MusicItem[] = [];
    for (const res of results) {
      if (res.ok && res.data && res.data.length > 0) {
        candidates.push(...res.data);
      }
    }
    const matched = pickBestMatchedTrack(target, candidates);
    if (matched) return matched;
  }

  return null;
}

/**
 * 内置「网页同步歌单」音源插件：
 * - 将用户在官方网页通过只读 DOM 扫描同步的 QQ 音乐 / 网易云歌单直接接入「我的音乐」与搜索；
 * - 点播同步曲目时，若无直链则自动遍历其他已启用音源插件（如本地曲库或用户配置的外部插件），
 *   按「歌名 + 歌手」模糊打分匹配（pickBestMatchedTrack）获取可播音频流与歌词。
 */
export function createWebSyncPlugin(): MusicPlugin {
  return {
    id: WEB_SYNC_PLUGIN_ID,
    name: '网页同步歌单',
    version: '1.0.0',

    async search(query: string): Promise<MusicItem[]> {
      const all = useWebSyncStore.getState().getAllTracks();
      const keyword = query.trim().toLowerCase();
      if (!keyword) return all;
      return all.filter((item) => {
        const haystack = [item.title, item.artist, item.album ?? '']
          .join(' ')
          .toLowerCase();
        return haystack.includes(keyword);
      });
    },

    async getMediaSource(
      item: MusicItem,
      quality?: string
    ): Promise<MediaSourceResult> {
      const directUrl =
        typeof item.extra?.directUrl === 'string'
          ? item.extra.directUrl.trim()
          : '';
      if (directUrl) {
        return { url: directUrl };
      }

      const matched = await findFallbackMatchedTrack(item);
      if (!matched) {
        throw new Error(
          `未在其他已启用音源中找到「${item.title} - ${item.artist}」的可播音频，请先导入本地音频或启用其他音源插件`
        );
      }

      const sourceRes = await pluginManager.safeGetMediaSource(matched, quality);
      if (!sourceRes.ok || !sourceRes.data) {
        throw new Error(
          sourceRes.error ||
            `匹配到的音源「${matched.title}」无法获取播放地址`
        );
      }
      return sourceRes.data;
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const matched = await findFallbackMatchedTrack(item);
      if (!matched) {
        return {};
      }
      const lyricRes = await pluginManager.safeGetLyric(matched);
      return lyricRes.ok && lyricRes.data ? lyricRes.data : {};
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      return useWebSyncStore.getState().getAllPlaylists();
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      return useWebSyncStore.getState().getTracksForPlaylist(playlistId);
    },
  };
}

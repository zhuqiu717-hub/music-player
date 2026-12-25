import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { parseLyricData } from '@/core/lyricEngine';
import { trackPrefetchCache } from '@/core/prefetchCache';
import { useLibraryStore } from '@/store/libraryStore';
import {
  LOCAL_PLAYLIST_ID,
  LOCAL_PLUGIN_ID,
  useLocalLibraryStore,
} from '@/store/localLibraryStore';
import { usePlayerStore } from '@/store/playerStore';
import type { LyricData } from '@/types/plugin';
import { extractEmbeddedAudioMetadata } from '@/utils/embeddedAudioTagParser';
import {
  classifyLocalFile,
  decodeLrcBytes,
  mergeLyricTrack,
  normalizeMatchKey,
  parseAudioMetadataFromFilename,
  parseLyricFilename,
  stripExtension,
  type LyricTrackRole,
} from '@/utils/localFileParser';

interface PickedFileItem {
  name: string;
  uri: string;
  mimeType?: string;
  readBytes?: () => Promise<Uint8Array>;
}

export interface LocalImportSummary {
  cancelled: boolean;
  addedAudioCount: number;
  matchedLyricCount: number;
  matchedCoverCount: number;
  skippedCount: number;
}

function pickWebFiles(accept: string, multiple: boolean): Promise<PickedFileItem[] | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    input.onchange = () => {
      if (settled) return;
      settled = true;
      const files = Array.from(input.files ?? []);
      cleanup();
      if (files.length === 0) {
        resolve(null);
        return;
      }
      resolve(
        files.map((file) => {
          const isLyric = /\.(lrc|txt)$/i.test(file.name);
          return {
            name: file.name,
            // .lrc 文本不需要创建 blob URL，避免内存泄漏
            uri: isLyric ? '' : URL.createObjectURL(file),
            mimeType: file.type || undefined,
            readBytes: async () => {
              // 读取 MP3 ID3v2 标签仅需前 2MB，防止批量导入大文件 OOM
              const slice = isLyric ? file : file.slice(0, 2 * 1024 * 1024);
              return new Uint8Array(await slice.arrayBuffer());
            },
          };
        })
      );
    };

    input.oncancel = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    };

    document.body.appendChild(input);
    input.click();
  });
}

async function pickNativeFiles(
  multiple: boolean
): Promise<PickedFileItem[] | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    multiple,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return result.assets.map((asset) => ({
    name: asset.name,
    uri: asset.uri,
    mimeType: asset.mimeType,
    readBytes: async () => {
      const response = await fetch(asset.uri);
      const buf = await response.arrayBuffer();
      return new Uint8Array(buf);
    },
  }));
}

async function readPickedLyricText(file: PickedFileItem): Promise<string> {
  if (file.readBytes) {
    const bytes = await file.readBytes();
    return decodeLrcBytes(bytes);
  }
  const response = await fetch(file.uri);
  const buf = await response.arrayBuffer();
  return decodeLrcBytes(new Uint8Array(buf));
}

async function syncLocalLibraryViews(): Promise<void> {
  const library = useLibraryStore.getState();
  await library.fetchPlaylists();
  await library.fetchPlaylistTracks(LOCAL_PLUGIN_ID, LOCAL_PLAYLIST_ID, true);
}

/**
 * 批量选择并导入本地音频（MP3/FLAC/WAV/M4A 等）、同名 .lrc 歌词及可选封面图。
 * 支持一次同时多选歌曲与同名 .lrc，自动按文件名配对；也支持只选 .lrc 自动补配到已导入曲目。
 */
export async function pickAndImportLocalFiles(): Promise<LocalImportSummary> {
  const picked =
    Platform.OS === 'web'
      ? await pickWebFiles('audio/*,.lrc,.txt,image/*', true)
      : await pickNativeFiles(true);

  if (!picked || picked.length === 0) {
    return {
      cancelled: true,
      addedAudioCount: 0,
      matchedLyricCount: 0,
      matchedCoverCount: 0,
      skippedCount: 0,
    };
  }

  const audioFiles: PickedFileItem[] = [];
  const lyricFiles: Array<{ baseKey: string; role: LyricTrackRole; text: string }> = [];
  const imageFiles: Array<{ baseKey: string; uri: string }> = [];
  let skippedCount = 0;

  for (const file of picked) {
    const kind = classifyLocalFile(file.name, file.mimeType);
    if (kind === 'audio') {
      audioFiles.push(file);
    } else if (kind === 'lyric') {
      try {
        const text = await readPickedLyricText(file);
        const { baseKey, role } = parseLyricFilename(file.name);
        if (text.trim()) {
          lyricFiles.push({ baseKey, role, text });
        }
      } catch {
        skippedCount += 1;
      }
    } else if (kind === 'image') {
      imageFiles.push({
        baseKey: normalizeMatchKey(stripExtension(file.name)),
        uri: file.uri,
      });
    } else {
      skippedCount += 1;
    }
  }

  // 先整理本批次内匹配的歌词与封面
  const batchLyricsByKey = new Map<string, LyricData>();
  const remainingLyrics: Array<{ baseKey: string; role: LyricTrackRole; text: string }> = [];
  let matchedLyricCount = 0;
  let matchedCoverCount = 0;

  const audioKeySet = new Set<string>();
  const audioTitleKeySet = new Set<string>();
  audioFiles.forEach((f) => {
    const meta = parseAudioMetadataFromFilename(f.name);
    audioKeySet.add(meta.baseKey);
    audioTitleKeySet.add(meta.titleKey);
  });

  for (const lrc of lyricFiles) {
    if (audioKeySet.has(lrc.baseKey) || audioTitleKeySet.has(lrc.baseKey)) {
      const merged = mergeLyricTrack(
        batchLyricsByKey.get(lrc.baseKey),
        lrc.role,
        lrc.text
      );
      batchLyricsByKey.set(lrc.baseKey, merged);
      matchedLyricCount += 1;
    } else {
      remainingLyrics.push(lrc);
    }
  }

  const batchCoverByKey = new Map<string, string>();
  const remainingCovers: Array<{ baseKey: string; uri: string }> = [];
  for (const img of imageFiles) {
    if (audioKeySet.has(img.baseKey) || audioTitleKeySet.has(img.baseKey)) {
      batchCoverByKey.set(img.baseKey, img.uri);
      matchedCoverCount += 1;
    } else {
      remainingCovers.push(img);
    }
  }

  const store = useLocalLibraryStore.getState();

  const preparedAudioInputs: Array<{
    filename: string;
    mediaUri: string;
    title?: string;
    artist?: string;
    album?: string;
    coverUri?: string;
    lyric?: LyricData;
  }> = [];

  // 串行/限流读取内嵌 MP3 标签，避免一次性并发加载几十个大文件导致平板 OOM
  for (const file of audioFiles) {
    const meta = parseAudioMetadataFromFilename(file.name);
    let matchedLyric: LyricData | undefined;
    const byBase = batchLyricsByKey.get(meta.baseKey);
    const byTitle = batchLyricsByKey.get(meta.titleKey);
    if (byBase || byTitle) {
      matchedLyric = { ...(byTitle ?? {}), ...(byBase ?? {}) };
    }
    let matchedCover =
      batchCoverByKey.get(meta.baseKey) ?? batchCoverByKey.get(meta.titleKey);
    let embeddedTitle: string | undefined;
    let embeddedArtist: string | undefined;
    let embeddedAlbum: string | undefined;

    if (file.readBytes && /\.mp3$/i.test(file.name)) {
      try {
        const bytes = await file.readBytes();
        const embedded = extractEmbeddedAudioMetadata(bytes);
        embeddedTitle = embedded.title;
        embeddedArtist = embedded.artist;
        embeddedAlbum = embedded.album;
        if (!matchedCover && embedded.coverDataUri) {
          matchedCover = embedded.coverDataUri;
          matchedCoverCount += 1;
        }
        if (!matchedLyric && embedded.lyric) {
          matchedLyric = { original: embedded.lyric };
          matchedLyricCount += 1;
        }
      } catch {
        // 忽略内嵌标签读取异常，回退文件名解析
      }
    }

    preparedAudioInputs.push({
      filename: file.name,
      mediaUri: file.uri,
      title: embeddedTitle,
      artist: embeddedArtist,
      album: embeddedAlbum,
      coverUri: matchedCover,
      lyric: matchedLyric,
    });
  }

  const addedAudioCount = await store.upsertTracks(preparedAudioInputs);

  // 批量补配剩余歌词与封面，并失效旧歌词缓存确保重播立即可见
  if (remainingLyrics.length > 0) {
    const attachedKeys = await useLocalLibraryStore
      .getState()
      .attachLyricsBatch(remainingLyrics);
    matchedLyricCount += attachedKeys.length;
    attachedKeys.forEach((track) => trackPrefetchCache.invalidateLyric(track));
  }

  if (remainingCovers.length > 0) {
    matchedCoverCount += await useLocalLibraryStore
      .getState()
      .attachCoversBatch(remainingCovers);
  }

  await syncLocalLibraryViews();

  return {
    cancelled: false,
    addedAudioCount,
    matchedLyricCount,
    matchedCoverCount,
    skippedCount,
  };
}

/**
 * 为指定本地曲目单独选择并绑定一个 .lrc 歌词文件；
 * 若该曲目当前正在播放，立即实时刷新播放页歌词。
 */
export async function pickLyricForLocalTrack(
  trackId: string
): Promise<{ ok: boolean; message: string }> {
  const picked =
    Platform.OS === 'web'
      ? await pickWebFiles('.lrc,.txt', false)
      : await pickNativeFiles(false);

  if (!picked || picked.length === 0) {
    return { ok: false, message: '' };
  }

  const file = picked[0];
  const text = await readPickedLyricText(file);
  if (!text.trim()) {
    return { ok: false, message: '所选歌词文件内容为空' };
  }

  const { role } = parseLyricFilename(file.name);
  await useLocalLibraryStore.getState().attachLyricToTrack(trackId, role, text);
  await syncLocalLibraryViews();

  // 失效旧缓存（避免之前无歌词时被缓存成空/纯音乐）
  const updated = useLocalLibraryStore
    .getState()
    .entries.find((e) => e.item.id === trackId);
  if (updated) {
    trackPrefetchCache.invalidateLyric(updated.item);
  }

  // 若正在播放该本地曲目，立即热更新当前播放页歌词
  const player = usePlayerStore.getState();
  if (
    player.currentTrack?.pluginId === LOCAL_PLUGIN_ID &&
    player.currentTrack?.id === trackId &&
    updated?.lyric
  ) {
    const parsed = parseLyricData(updated.lyric);
    trackPrefetchCache.setCachedLyric(updated.item, updated.lyric, parsed);
    usePlayerStore.setState({ parsedLyric: parsed });
  }

  const roleLabel =
    role === 'translation' ? '中文译文' : role === 'romanization' ? '罗马音' : '原文';
  return { ok: true, message: `已绑定${roleLabel}歌词：${file.name}` };
}

import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { parseLyricData } from '@/core/lyricEngine';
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
        files.map((file) => ({
          name: file.name,
          uri: URL.createObjectURL(file),
          mimeType: file.type || undefined,
          readBytes: async () => new Uint8Array(await file.arrayBuffer()),
        }))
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

  const preparedAudioInputs = await Promise.all(
    audioFiles.map(async (file) => {
      const meta = parseAudioMetadataFromFilename(file.name);
      let matchedLyric =
        batchLyricsByKey.get(meta.baseKey) ?? batchLyricsByKey.get(meta.titleKey);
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

      return {
        filename: file.name,
        mediaUri: file.uri,
        title: embeddedTitle,
        artist: embeddedArtist,
        album: embeddedAlbum,
        coverUri: matchedCover,
        lyric: matchedLyric,
      };
    })
  );

  const addedAudioCount = await store.upsertTracks(preparedAudioInputs);

  // 未在本批次找到音频的歌词与封面，尝试补配到已有本地曲库
  for (const lrc of remainingLyrics) {
    const attached = await useLocalLibraryStore
      .getState()
      .attachLyricByKey(lrc.baseKey, lrc.role, lrc.text);
    if (attached) matchedLyricCount += 1;
  }

  for (const img of remainingCovers) {
    const attached = await useLocalLibraryStore
      .getState()
      .attachCoverByKey(img.baseKey, img.uri);
    if (attached) matchedCoverCount += 1;
  }

  await syncLocalLibraryViews();

  return {
    cancelled: false,
    addedAudioCount: addedAudioCount || audioFiles.length,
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

  // 若正在播放该曲目，立即热更新当前播放页歌词
  const player = usePlayerStore.getState();
  if (player.currentTrack?.id === trackId) {
    const updated = useLocalLibraryStore
      .getState()
      .entries.find((e) => e.item.id === trackId);
    if (updated?.lyric) {
      usePlayerStore.setState({ parsedLyric: parseLyricData(updated.lyric) });
    }
  }

  const roleLabel =
    role === 'translation' ? '中文译文' : role === 'romanization' ? '罗马音' : '原文';
  return { ok: true, message: `已绑定${roleLabel}歌词：${file.name}` };
}

import type { LyricData } from '@/types/plugin';

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'flac',
  'wav',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'webm',
]);

const LYRIC_EXTENSIONS = new Set(['lrc', 'txt']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export type LocalFileKind = 'audio' | 'lyric' | 'image' | 'unknown';
export type LyricTrackRole = 'original' | 'translation' | 'romanization';

export function getFileExtension(filename: string): string {
  const clean = filename.trim().split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  if (dot <= 0) return '';
  return clean.slice(dot + 1).toLowerCase();
}

export function classifyLocalFile(
  filename: string,
  mimeType?: string
): LocalFileKind {
  const ext = getFileExtension(filename);
  if (AUDIO_EXTENSIONS.has(ext) || mimeType?.startsWith('audio/')) {
    return 'audio';
  }
  if (LYRIC_EXTENSIONS.has(ext)) {
    return 'lyric';
  }
  if (IMAGE_EXTENSIONS.has(ext) || mimeType?.startsWith('image/')) {
    return 'image';
  }
  return 'unknown';
}

export function stripExtension(filename: string): string {
  const clean = filename.trim();
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(0, dot) : clean;
}

/**
 * 判断歌词文件角色（支持同名 .lrc / .trans.lrc / .zh.lrc / .roma.lrc）并提取归一化基准名。
 */
export function parseLyricFilename(filename: string): {
  baseKey: string;
  role: LyricTrackRole;
} {
  let stem = stripExtension(filename);
  let role: LyricTrackRole = 'original';

  if (/\.(trans|zh|cn|chs)$/i.test(stem)) {
    role = 'translation';
    stem = stem.replace(/\.(trans|zh|cn|chs)$/i, '');
  } else if (/\.(roma|romaji|jp_roma|pinyin)$/i.test(stem)) {
    role = 'romanization';
    stem = stem.replace(/\.(roma|romaji|jp_roma|pinyin)$/i, '');
  }

  return {
    baseKey: normalizeMatchKey(stem),
    role,
  };
}

/**
 * 从常见音频文件名中智能拆分歌手与歌名（如 "01. Coldplay - Yellow.mp3" -> Coldplay / Yellow）。
 */
export function parseAudioMetadataFromFilename(filename: string): {
  title: string;
  artist: string;
  baseKey: string;
  titleKey: string;
} {
  const stem = stripExtension(filename).trim();
  const withoutTrackNum = stem.replace(/^\d{1,3}[\s._-]+/, '').trim() || stem;

  // 仅当分隔符两侧存在空白时才拆分歌手与歌名，避免误切 "Anti-Hero.mp3"
  const sepMatch = withoutTrackNum.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch) {
    const artist = sepMatch[1].trim();
    const title = sepMatch[2].trim();
    return {
      artist: artist || '本地音乐',
      title: title || withoutTrackNum,
      baseKey: normalizeMatchKey(stem),
      titleKey: normalizeMatchKey(title || withoutTrackNum),
    };
  }

  return {
    artist: '本地音乐',
    title: withoutTrackNum || '未命名曲目',
    baseKey: normalizeMatchKey(stem),
    titleKey: normalizeMatchKey(withoutTrackNum),
  };
}

export function normalizeMatchKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/[\s_\-·()（）【】[\]]+/g, '')
    .trim();
}

/**
 * 自动解码本地 LRC 字节流：优先严格 UTF-8，若为旧版中文 GBK/GB18030 编码自动回退防乱码。
 */
export function decodeLrcBytes(bytes: Uint8Array): string {
  // 支持 Windows 记事本常见的 UTF-16 LE / BE BOM
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      try {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
      } catch {
        // fallback below
      }
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      try {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      } catch {
        // fallback below
      }
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

export function mergeLyricTrack(
  existing: LyricData | undefined,
  role: LyricTrackRole,
  content: string
): LyricData {
  const next: LyricData = { ...(existing ?? {}) };
  next[role] = content;
  if (content.trim().length > 0) {
    next.isInstrumental = false;
  }
  return next;
}

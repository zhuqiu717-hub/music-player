export interface EmbeddedAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  coverDataUri?: string;
  lyric?: string;
}

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let buf = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    buf +=
      BASE64_CHARS[(triplet >> 18) & 0x3f] +
      BASE64_CHARS[(triplet >> 12) & 0x3f] +
      (i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=') +
      (i + 2 < len ? BASE64_CHARS[triplet & 0x3f] : '=');
    if (buf.length >= 2048) {
      chunks.push(buf);
      buf = '';
    }
  }
  if (buf) chunks.push(buf);
  return chunks.join('');
}

function removeUnsyncBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    out[w++] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i += 1;
    }
  }
  return out.subarray(0, w);
}

function decodeUtf16(bytes: Uint8Array, defaultLittleEndian: boolean): string {
  if (bytes.length < 2) return '';
  let offset = 0;
  let le = defaultLittleEndian;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    le = true;
    offset = 2;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    le = false;
    offset = 2;
  }

  let out = '';
  for (let i = offset; i + 1 < bytes.length; i += 2) {
    const code = le
      ? bytes[i] | (bytes[i + 1] << 8)
      : (bytes[i] << 8) | bytes[i + 1];
    if (code === 0) continue;
    out += String.fromCharCode(code);
  }
  return out;
}

function decodeUtf8OrLatin1(bytes: Uint8Array, isUtf8: boolean): string {
  if (isUtf8 && typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes).replace(/\0/g, '');
    } catch {
      // fallback below
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0) continue;
    out += String.fromCharCode(b);
  }
  return out;
}

function decodeId3String(encoding: number, bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  if (encoding === 1) return decodeUtf16(bytes, true).trim();
  if (encoding === 2) return decodeUtf16(bytes, false).trim();
  if (encoding === 3) return decodeUtf8OrLatin1(bytes, true).trim();
  return decodeUtf8OrLatin1(bytes, false).trim();
}

function findNullTerminator(bytes: Uint8Array, start: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    }
    return bytes.length;
  }
  for (let i = start; i < bytes.length; i += 1) {
    if (bytes[i] === 0) return i;
  }
  return bytes.length;
}

function readSynchsafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUInt32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

/**
 * 纯 TypeScript 轻量解析 MP3 ID3v2.3 / ID3v2.4 内嵌元数据：
 * - 自动提取标题（TIT2）、歌手（TPE1）、专辑（TALB）
 * - 自动提取内嵌高清封面（APIC -> data:image/...;base64）
 * - 自动提取内嵌歌词（USLT 或 TXXX:LYRICS）
 */
export function extractEmbeddedAudioMetadata(
  bytes: Uint8Array
): EmbeddedAudioMetadata {
  const result: EmbeddedAudioMetadata = {};
  try {
    if (
      bytes.length < 10 ||
      bytes[0] !== 0x49 || // I
      bytes[1] !== 0x44 || // D
      bytes[2] !== 0x33 // 3
    ) {
      return result;
    }

    const majorVer = bytes[3];
    if (majorVer !== 3 && majorVer !== 4) {
      return result;
    }

    const flags = bytes[5];
    const tagSize = readSynchsafeInt(bytes, 6);
    const tagEnd = Math.min(bytes.length, 10 + tagSize);
    let pos = 10;

    // 跳过可选扩展头
    if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
      const extSize =
        majorVer === 4 ? readSynchsafeInt(bytes, pos) : readUInt32BE(bytes, pos);
      pos += majorVer === 4 ? extSize : 4 + extSize;
    }

    while (pos + 10 <= tagEnd) {
      if (bytes[pos] === 0) break;
      const frameId = String.fromCharCode(
        bytes[pos],
        bytes[pos + 1],
        bytes[pos + 2],
        bytes[pos + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        majorVer === 4
          ? readSynchsafeInt(bytes, pos + 4)
          : readUInt32BE(bytes, pos + 4);
      if (frameSize <= 0 || pos + 10 + frameSize > tagEnd) break;

      const formatFlags = bytes[pos + 9];
      let payload = bytes.subarray(pos + 10, pos + 10 + frameSize);
      // 处理 ID3v2.4 帧级 unsync 与 Data Length Indicator
      if (majorVer === 4 && (formatFlags & 0x02) !== 0) {
        payload = removeUnsyncBytes(payload);
      }
      if (majorVer === 4 && (formatFlags & 0x01) !== 0 && payload.length > 4) {
        payload = payload.subarray(4);
      }
      if ((flags & 0x80) !== 0 && majorVer === 3) {
        payload = removeUnsyncBytes(payload);
      }

      if (frameId === 'TIT2' && payload.length > 1) {
        const val = decodeId3String(payload[0], payload.subarray(1));
        if (val) result.title = val;
      } else if (frameId === 'TPE1' && payload.length > 1) {
        const val = decodeId3String(payload[0], payload.subarray(1));
        if (val) result.artist = val;
      } else if (frameId === 'TALB' && payload.length > 1) {
        const val = decodeId3String(payload[0], payload.subarray(1));
        if (val) result.album = val;
      } else if (frameId === 'APIC' && !result.coverDataUri && payload.length > 4) {
        const enc = payload[0];
        let p = 1;
        while (p < payload.length && payload[p] !== 0) p += 1;
        const rawMime = decodeUtf8OrLatin1(payload.subarray(1, p), false).trim();
        const mime =
          rawMime && rawMime.includes('/')
            ? rawMime
            : rawMime.toLowerCase().includes('png')
              ? 'image/png'
              : 'image/jpeg';
        p += 2; // 跳过 null 分隔符 + 1 字节 pictureType
        const descEnd = findNullTerminator(payload, p, enc);
        const imgStart = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
        if (imgStart < payload.length && payload.length - imgStart <= 1_500_000) {
          const imgBytes = payload.subarray(imgStart);
          result.coverDataUri = `data:${mime};base64,${bytesToBase64(imgBytes)}`;
        }
      } else if (frameId === 'USLT' && !result.lyric && payload.length > 5) {
        const enc = payload[0];
        // payload[1..3] 为 3 字节语言码
        const descEnd = findNullTerminator(payload, 4, enc);
        const lyricStart = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
        if (lyricStart < payload.length) {
          const text = decodeId3String(enc, payload.subarray(lyricStart));
          if (text) result.lyric = text;
        }
      } else if (frameId === 'TXXX' && !result.lyric && payload.length > 2) {
        const enc = payload[0];
        const descEnd = findNullTerminator(payload, 1, enc);
        const desc = decodeId3String(enc, payload.subarray(1, descEnd)).toLowerCase();
        if (desc === 'lyrics' || desc === 'unsyncedlyrics' || desc === 'lyric') {
          const valStart = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
          if (valStart < payload.length) {
            const text = decodeId3String(enc, payload.subarray(valStart));
            if (text) result.lyric = text;
          }
        }
      }

      pos += 10 + frameSize;
    }
  } catch {
    // 忽略异常头，回退文件名解析
  }

  return result;
}

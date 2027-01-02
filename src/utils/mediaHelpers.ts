/**
 * 跨插件共享的媒体/URL/Cookie/日期基础工具函数。
 */

export function formatDateYmd(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function extractCookieValue(cookieStr: string, key: string): string {
  for (const part of String(cookieStr || '').split(';')) {
    const trimmed = part.trim();
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    if (trimmed.slice(0, idx).trim() === key) {
      return trimmed.slice(idx + 1).trim();
    }
  }
  return '';
}

export function toHttpsUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed === '0') return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'https://');
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return undefined;
}

/**
 * 按渲染尺寸（dp）为 QQ 音乐与网易云音乐封面自动降采样缩略图规格，
 * 避免在小头像/缩略图/专辑墙里反复下载与解码 800–1200px 大原图。
 * 可选 maxPixelSize 用于为斜插唱片/缩略列表收敛像素上限，降低 GPU 纹理显存占用。
 */
export function getOptimizedCoverUrl(
  uri: string | undefined,
  displaySizeDp: number,
  maxPixelSize?: number
): string | undefined {
  if (!uri || typeof uri !== 'string') return uri;
  if (!/^https?:\/\//i.test(uri)) return uri;

  // 考虑 2x–2.5x 屏幕像素密度，按档位收敛到常见 CDN 命中尺寸以提高缓存复用率
  const rawPx = Math.max(60, Math.round(displaySizeDp * 2.2));
  const pxNeeded =
    maxPixelSize !== undefined && maxPixelSize > 0
      ? Math.min(maxPixelSize, rawPx)
      : rawPx;

  // 1. 网易云音乐 CDN (p1~p4.music.126.net)
  if (/music\.126\.net/i.test(uri)) {
    const bucket = pxNeeded <= 160 ? 180 : pxNeeded <= 320 ? 320 : pxNeeded <= 560 ? 500 : 800;
    const base = uri.replace(/[?&]param=\d+y\d+/gi, '').replace(/\?$/, '');
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}param=${bucket}y${bucket}`;
  }

  // 2. QQ 音乐专辑封面 (y.gtimg.cn/music/photo_new/T002R500x500M000...)
  if (/y\.gtimg\.cn\/music\/photo_new\/T002R\d+x\d+M000/i.test(uri)) {
    const bucket = pxNeeded <= 160 ? 150 : pxNeeded <= 320 ? 300 : pxNeeded <= 560 ? 500 : 800;
    return uri.replace(/T002R\d+x\d+M000/i, `T002R${bucket}x${bucket}M000`);
  }

  // 3. 酷狗音乐专辑封面 (imge.kugou.com/stdmusic/400/... 或 {size})
  if (/kugou\.com\/stdmusic\/(?:\d+|\{size\})\//i.test(uri)) {
    const bucket = pxNeeded <= 160 ? 150 : pxNeeded <= 320 ? 240 : 400;
    return uri.replace(/\/stdmusic\/(?:\d+|\{size\})\//i, `/stdmusic/${bucket}/`);
  }

  return uri;
}

/**
 * 判断封面 URL 是否已命中音乐平台 CDN 精确缩略图参数：
 * 已由 CDN 输出小尺寸图时，Android 端无需再走 Fresco `resizeMethod="resize"` 软缩放，
 * 既省去 CPU 重解码开销，又确保与 `Image.prefetch()` 命中同一份原生内存缓存键（0ms 秒显）。
 */
export function isCdnResizedCoverUrl(uri: string | undefined): boolean {
  if (!uri || typeof uri !== 'string') return false;
  return (
    /music\.126\.net.*[?&]param=\d+y\d+/i.test(uri) ||
    /y\.gtimg\.cn\/music\/photo_new\/T002R\d+x\d+M000/i.test(uri) ||
    /kugou\.com\/stdmusic\/\d+\//i.test(uri)
  );
}

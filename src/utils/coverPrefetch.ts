import { Image, Platform } from 'react-native';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

const MAX_CACHE_ENTRIES = 800;
const DEFAULT_BATCH_LIMIT = 24;
const prefetchedUrls = new Set<string>();

/**
 * 静默预取即将滑入视野的专辑封面：
 * - 与 CoverArtwork 使用完全一致的 getOptimizedCoverUrl(uri, displaySizeDp, maxPixelSize) URL 键；
 * - 配合 CoverArtwork 对 CDN 缩略图禁用 Android 软件 resize，确保 100% 命中原生 Fresco 内存缓存；
 * - 内置 O(1) Set 去重与批量限流，在滑动步进时也可零开销增量预取前方 6~8 张封面。
 */
export function prefetchCoverUrls(
  uris: Array<string | undefined>,
  displaySizeDp: number,
  maxPixelSize?: number,
  maxBatch: number = DEFAULT_BATCH_LIMIT
): void {
  if (Platform.OS === 'web') return;
  if (uris.length === 0) return;

  let dispatched = 0;
  for (let i = 0; i < uris.length && dispatched < maxBatch; i += 1) {
    const resolved = getOptimizedCoverUrl(uris[i], displaySizeDp, maxPixelSize);
    if (!resolved || !/^https?:\/\//i.test(resolved)) continue;
    if (prefetchedUrls.has(resolved)) continue;

    if (prefetchedUrls.size >= MAX_CACHE_ENTRIES) {
      const oldest = prefetchedUrls.values().next().value;
      if (oldest) prefetchedUrls.delete(oldest);
    }
    prefetchedUrls.add(resolved);
    dispatched += 1;

    try {
      void Image.prefetch(resolved).catch(() => {
        prefetchedUrls.delete(resolved);
      });
    } catch {
      prefetchedUrls.delete(resolved);
    }
  }
}

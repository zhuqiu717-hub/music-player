import type { MusicItem } from '@/types/plugin';

export type TrackSortMode = 'default' | 'title' | 'artist' | 'album';
export type TrackSortDirection = 'asc' | 'desc';

let cachedCollator: Intl.Collator | null | undefined;

function getChineseCollator(): Intl.Collator | null {
  if (cachedCollator !== undefined) return cachedCollator;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Collator === 'function') {
      cachedCollator = new Intl.Collator('zh-Hans-CN', {
        numeric: true,
        sensitivity: 'base',
      });
      return cachedCollator;
    }
  } catch {
    // 某些精简运行环境不支持 zh-Hans-CN Collator，回退到 localeCompare
  }
  cachedCollator = null;
  return null;
}

export function compareTrackText(aRaw?: string, bRaw?: string): number {
  const a = (aRaw ?? '').trim();
  const b = (bRaw ?? '').trim();
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  const collator = getChineseCollator();
  if (collator) {
    return collator.compare(a, b);
  }
  try {
    return a.localeCompare(b, 'zh-Hans-CN', {
      numeric: true,
      sensitivity: 'base',
    });
  } catch {
    return a.toLowerCase().localeCompare(b.toLowerCase());
  }
}

export function sortTracks<T extends MusicItem>(
  tracks: readonly T[],
  mode: TrackSortMode,
  direction: TrackSortDirection = 'asc'
): T[] {
  if (mode === 'default' || tracks.length <= 1) {
    return tracks.slice();
  }

  const sign = direction === 'desc' ? -1 : 1;
  const indexed = tracks.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    let cmp = 0;
    if (mode === 'title') {
      cmp = compareTrackText(a.item.title, b.item.title);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.artist, b.item.artist);
      }
    } else if (mode === 'artist') {
      cmp = compareTrackText(a.item.artist, b.item.artist);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.title, b.item.title);
      }
    } else if (mode === 'album') {
      cmp = compareTrackText(a.item.album, b.item.album);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.artist, b.item.artist);
      }
      if (cmp === 0) {
        cmp = compareTrackText(a.item.title, b.item.title);
      }
    }
    if (cmp !== 0) return cmp * sign;
    return a.idx - b.idx;
  });

  return indexed.map((entry) => entry.item);
}

export interface IndexedTrack<T extends MusicItem = MusicItem> {
  item: T;
  originalIndex: number;
}

export function sortIndexedTracks<T extends MusicItem>(
  tracks: readonly T[],
  mode: TrackSortMode,
  direction: TrackSortDirection = 'asc'
): IndexedTrack<T>[] {
  const indexed: IndexedTrack<T>[] = tracks.map((item, originalIndex) => ({
    item,
    originalIndex,
  }));

  if (mode === 'default' || indexed.length <= 1) {
    return indexed;
  }

  const sign = direction === 'desc' ? -1 : 1;
  indexed.sort((a, b) => {
    let cmp = 0;
    if (mode === 'title') {
      cmp = compareTrackText(a.item.title, b.item.title);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.artist, b.item.artist);
      }
    } else if (mode === 'artist') {
      cmp = compareTrackText(a.item.artist, b.item.artist);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.title, b.item.title);
      }
    } else if (mode === 'album') {
      cmp = compareTrackText(a.item.album, b.item.album);
      if (cmp === 0) {
        cmp = compareTrackText(a.item.artist, b.item.artist);
      }
      if (cmp === 0) {
        cmp = compareTrackText(a.item.title, b.item.title);
      }
    }
    if (cmp !== 0) return cmp * sign;
    return a.originalIndex - b.originalIndex;
  });

  return indexed;
}

export function getTrackSortLabel(
  mode: TrackSortMode,
  direction: TrackSortDirection = 'asc'
): string {
  if (mode === 'title') {
    return direction === 'desc' ? '按歌名 ↓' : '按歌名 ↑';
  }
  if (mode === 'artist') {
    return direction === 'desc' ? '按歌手 ↓' : '按歌手 ↑';
  }
  if (mode === 'album') {
    return direction === 'desc' ? '按专辑 ↓' : '按专辑 ↑';
  }
  return '默认排列';
}

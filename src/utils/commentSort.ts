import type { TrackComment } from '@/types/plugin';

export type CommentSortMode = 'hot' | 'time';

export function resolveCommentTimestamp(comment: TrackComment): number {
  if (typeof comment.timestampMs === 'number' && Number.isFinite(comment.timestampMs)) {
    return comment.timestampMs;
  }
  const raw = (comment.timeText || '').trim();
  if (!raw) return 0;
  const normalized = raw.replace(/[.\/]/g, '-').replace(' ', 'T');
  const parsed = Date.parse(normalized);
  if (Number.isFinite(parsed)) return parsed;
  const cnMatch = raw.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (cnMatch) {
    return new Date(Number(cnMatch[1]), Number(cnMatch[2]) - 1, Number(cnMatch[3])).getTime();
  }
  return 0;
}

export function sortComments(
  list: TrackComment[],
  mode: CommentSortMode
): TrackComment[] {
  if (list.length <= 1) return list;
  return [...list].sort((a, b) => {
    if (mode === 'time') {
      const timeDiff = resolveCommentTimestamp(b) - resolveCommentTimestamp(a);
      if (timeDiff !== 0) return timeDiff;
      return (b.likedCount ?? 0) - (a.likedCount ?? 0);
    }
    const likeDiff = (b.likedCount ?? 0) - (a.likedCount ?? 0);
    if (likeDiff !== 0) return likeDiff;
    const hotDiff = Number(Boolean(b.isHot)) - Number(Boolean(a.isHot));
    if (hotDiff !== 0) return hotDiff;
    return resolveCommentTimestamp(b) - resolveCommentTimestamp(a);
  });
}

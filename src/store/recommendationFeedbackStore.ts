import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { MusicItem } from '@/types/plugin';

const STORAGE_KEY = '@tablet_music/rec_feedback_v1';
const MAX_DISLIKED_TRACKS = 500;
const MAX_POSITIVE_SEEDS = 30;
const MAX_PENALTY_ENTRIES = 300;

interface PersistedRecommendationFeedback {
  dislikedTrackKeys: string[];
  artistPenaltyMap: Record<string, number>;
  albumPenaltyMap: Record<string, number>;
  positiveSeeds: MusicItem[];
}

interface RecommendationFeedbackState extends PersistedRecommendationFeedback {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  recordDislike: (track: MusicItem) => void;
  recordQuickSkip: (track: MusicItem) => void;
  recordPositiveSeed: (track: MusicItem) => void;
  isTrackDisliked: (track: MusicItem) => boolean;
  filterAndRankTracks: (tracks: MusicItem[], recentKeys?: Set<string>) => MusicItem[];
  clearAll: () => void;
}

export function buildFeedbackTrackKey(track: Pick<MusicItem, 'pluginId' | 'id'>): string {
  return `${track.pluginId}::${track.id}`;
}

function normalizeNameKey(raw?: string): string {
  return (raw || '').trim().toLowerCase();
}

function splitArtistKeys(artist?: string): string[] {
  return (artist || '')
    .split(/[\/、,&，]+/)
    .map((part) => normalizeNameKey(part))
    .filter((part) => part.length > 0 && part !== '未知歌手');
}

function trimPenaltyMap(map: Record<string, number>): Record<string, number> {
  const entries = Object.entries(map).filter(([, v]) => Number.isFinite(v) && v > 0.05);
  if (entries.length <= MAX_PENALTY_ENTRIES) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, MAX_PENALTY_ENTRIES));
}

function persistState(state: PersistedRecommendationFeedback) {
  const payload: PersistedRecommendationFeedback = {
    dislikedTrackKeys: state.dislikedTrackKeys.slice(-MAX_DISLIKED_TRACKS),
    artistPenaltyMap: trimPenaltyMap(state.artistPenaltyMap),
    albumPenaltyMap: trimPenaltyMap(state.albumPenaltyMap),
    positiveSeeds: state.positiveSeeds.slice(0, MAX_POSITIVE_SEEDS),
  };
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
}

export const useRecommendationFeedbackStore = create<RecommendationFeedbackState>(
  (set, get) => ({
    dislikedTrackKeys: [],
    artistPenaltyMap: {},
    albumPenaltyMap: {},
    positiveSeeds: [],
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedRecommendationFeedback>;
          set({
            dislikedTrackKeys: Array.isArray(parsed.dislikedTrackKeys)
              ? parsed.dislikedTrackKeys.filter((k): k is string => typeof k === 'string').slice(-MAX_DISLIKED_TRACKS)
              : [],
            artistPenaltyMap:
              parsed.artistPenaltyMap && typeof parsed.artistPenaltyMap === 'object'
                ? trimPenaltyMap(parsed.artistPenaltyMap)
                : {},
            albumPenaltyMap:
              parsed.albumPenaltyMap && typeof parsed.albumPenaltyMap === 'object'
                ? trimPenaltyMap(parsed.albumPenaltyMap)
                : {},
            positiveSeeds: Array.isArray(parsed.positiveSeeds)
              ? parsed.positiveSeeds.slice(0, MAX_POSITIVE_SEEDS)
              : [],
            hydrated: true,
          });
          return;
        }
      } catch {
        // 忽略本地损坏缓存
      }
      set({ hydrated: true });
    },

    recordDislike: (track) => {
      const trackKey = buildFeedbackTrackKey(track);
      set((state) => {
        const nextDisliked = state.dislikedTrackKeys.includes(trackKey)
          ? state.dislikedTrackKeys
          : [...state.dislikedTrackKeys, trackKey].slice(-MAX_DISLIKED_TRACKS);

        const nextArtists = { ...state.artistPenaltyMap };
        for (const artistKey of splitArtistKeys(track.artist)) {
          nextArtists[artistKey] = Math.min(12, (nextArtists[artistKey] ?? 0) + 2);
        }

        const nextAlbums = { ...state.albumPenaltyMap };
        const albumKey = normalizeNameKey(track.album);
        if (albumKey) {
          nextAlbums[albumKey] = Math.min(10, (nextAlbums[albumKey] ?? 0) + 2);
        }

        const nextSeeds = state.positiveSeeds.filter(
          (seed) => buildFeedbackTrackKey(seed) !== trackKey
        );

        const nextState = {
          dislikedTrackKeys: nextDisliked,
          artistPenaltyMap: trimPenaltyMap(nextArtists),
          albumPenaltyMap: trimPenaltyMap(nextAlbums),
          positiveSeeds: nextSeeds,
        };
        persistState(nextState);
        return nextState;
      });
    },

    recordQuickSkip: (track) => {
      const artistKeys = splitArtistKeys(track.artist);
      if (artistKeys.length === 0) return;
      set((state) => {
        const nextArtists = { ...state.artistPenaltyMap };
        for (const artistKey of artistKeys) {
          nextArtists[artistKey] = Math.min(8, (nextArtists[artistKey] ?? 0) + 0.5);
        }
        const nextState = {
          dislikedTrackKeys: state.dislikedTrackKeys,
          artistPenaltyMap: trimPenaltyMap(nextArtists),
          albumPenaltyMap: state.albumPenaltyMap,
          positiveSeeds: state.positiveSeeds,
        };
        persistState(nextState);
        return { artistPenaltyMap: nextState.artistPenaltyMap };
      });
    },

    recordPositiveSeed: (track) => {
      const trackKey = buildFeedbackTrackKey(track);
      set((state) => {
        const nextDisliked = state.dislikedTrackKeys.filter((k) => k !== trackKey);
        const nextArtists = { ...state.artistPenaltyMap };
        for (const artistKey of splitArtistKeys(track.artist)) {
          if (nextArtists[artistKey]) {
            const reduced = Math.max(0, nextArtists[artistKey] - 1.5);
            if (reduced <= 0.05) {
              delete nextArtists[artistKey];
            } else {
              nextArtists[artistKey] = reduced;
            }
          }
        }
        const nextSeeds = [
          track,
          ...state.positiveSeeds.filter((s) => buildFeedbackTrackKey(s) !== trackKey),
        ].slice(0, MAX_POSITIVE_SEEDS);

        const nextState = {
          dislikedTrackKeys: nextDisliked,
          artistPenaltyMap: nextArtists,
          albumPenaltyMap: state.albumPenaltyMap,
          positiveSeeds: nextSeeds,
        };
        persistState(nextState);
        return nextState;
      });
    },

    isTrackDisliked: (track) => {
      const key = buildFeedbackTrackKey(track);
      return get().dislikedTrackKeys.includes(key);
    },

    filterAndRankTracks: (tracks, recentKeys) => {
      const { dislikedTrackKeys, artistPenaltyMap, albumPenaltyMap } = get();
      const dislikedSet = new Set(dislikedTrackKeys);

      const nonDisliked = tracks.filter(
        (track) => !dislikedSet.has(buildFeedbackTrackKey(track))
      );
      if (nonDisliked.length === 0) return [];

      const computePenalty = (track: MusicItem): number => {
        let penalty = 0;
        for (const artistKey of splitArtistKeys(track.artist)) {
          penalty = Math.max(penalty, artistPenaltyMap[artistKey] ?? 0);
        }
        const albumKey = normalizeNameKey(track.album);
        if (albumKey) {
          penalty += (albumPenaltyMap[albumKey] ?? 0) * 0.6;
        }
        return penalty;
      };

      // 显式多次点不喜欢（歌手惩罚 >= 4）的曲目直接过滤；若会导致整批为空则退回降权排后
      const filtered = nonDisliked.filter((track) => computePenalty(track) < 4);
      const pool = filtered.length > 0 ? filtered : nonDisliked;

      return pool
        .map((track, idx) => {
          const penalty = computePenalty(track);
          const seenPenalty = recentKeys?.has(buildFeedbackTrackKey(track)) ? 2.2 : 0;
          const mobileBoost =
            track.extra?.mobileRecSource === 'similar'
              ? -0.45
              : track.extra?.mobileRecSource === 'radar'
                ? -0.25
                : 0;
          return {
            track,
            idx,
            score: penalty + seenPenalty + mobileBoost,
          };
        })
        .sort((a, b) => {
          if (Math.abs(a.score - b.score) > 0.05) {
            return a.score - b.score;
          }
          return a.idx - b.idx;
        })
        .map((entry) => entry.track);
    },

    clearAll: () => {
      set({
        dislikedTrackKeys: [],
        artistPenaltyMap: {},
        albumPenaltyMap: {},
        positiveSeeds: [],
      });
      void AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    },
  })
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseLyricData } from '@/core/lyricEngine';
import { pluginManager } from '@/core/plugin/PluginManager';
import type { ParsedLyric } from '@/types/lyric';
import type { PlayMode } from '@/types/player';
import type { LyricData, MediaSourceResult, MusicItem } from '@/types/plugin';

const MEDIA_TTL_MS = 10 * 60 * 1000; // 10 分钟（防止 CDN 临时链接过期）
const LYRIC_TTL_MS = 30 * 60 * 1000; // 30 分钟
const MAX_L1_ENTRIES = 60;
const MAX_L2_LYRIC_ENTRIES = 28;
const L2_LYRIC_STORAGE_KEY = '@tablet_music/l2_lyric_cache_v1';

interface CachedMediaEntry {
  source: MediaSourceResult;
  quality: string;
  cachedAt: number;
}

interface CachedLyricEntry {
  raw: LyricData;
  parsed: ParsedLyric;
  cachedAt: number;
}

interface PersistedLyricRecord {
  key: string;
  raw: LyricData;
  cachedAt: number;
}

function buildTrackCacheKey(track: MusicItem): string {
  return `${track.pluginId}::${track.id}`;
}

/**
 * 分层缓存与相邻曲目预取引擎（借鉴 LGMP prefetchAdjacentTracksNow 与分层离线缓存思路）：
 * - L1 内存 LRU 缓存：保存已解析的音频直链（10min TTL）与解析后歌词（30min TTL），切歌瞬间命中零等待；
 * - L2 本地轻量持久化层：将最近播放/预取的歌词缓存到 AsyncStorage（上限 28 首），重启后秒显歌词；
 * - 相邻预取防抖与并发去重：播放稳定 900ms 后自动预取队列下一首，快速连切时自动取消旧预取。
 */
class TrackPrefetchCache {
  private mediaL1 = new Map<string, CachedMediaEntry>();
  private lyricL1 = new Map<string, CachedLyricEntry>();
  private inFlight = new Map<string, Promise<void>>();
  private l2Hydrated = false;
  private l2Records: PersistedLyricRecord[] = [];
  private scheduleTimer: ReturnType<typeof setTimeout> | null = null;

  async hydrateL2(): Promise<void> {
    if (this.l2Hydrated) return;
    this.l2Hydrated = true;
    try {
      const raw = await AsyncStorage.getItem(L2_LYRIC_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedLyricRecord[];
      if (Array.isArray(parsed)) {
        this.l2Records = parsed.slice(0, MAX_L2_LYRIC_ENTRIES);
      }
    } catch {
      // 忽略缓存读取异常
    }
  }

  private async persistL2(key: string, raw: LyricData): Promise<void> {
    const now = Date.now();
    this.l2Records = [
      { key, raw, cachedAt: now },
      ...this.l2Records.filter((r) => r.key !== key),
    ].slice(0, MAX_L2_LYRIC_ENTRIES);
    try {
      await AsyncStorage.setItem(
        L2_LYRIC_STORAGE_KEY,
        JSON.stringify(this.l2Records)
      );
    } catch {
      // 忽略持久化配额异常
    }
  }

  private trimMap<T>(map: Map<string, T>): void {
    while (map.size > MAX_L1_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }

  getCachedMedia(track: MusicItem, quality: string): MediaSourceResult | null {
    const key = buildTrackCacheKey(track);
    const entry = this.mediaL1.get(key);
    if (!entry) return null;
    if (entry.quality !== quality || Date.now() - entry.cachedAt > MEDIA_TTL_MS) {
      this.mediaL1.delete(key);
      return null;
    }
    return entry.source;
  }

  setCachedMedia(track: MusicItem, quality: string, source: MediaSourceResult): void {
    const key = buildTrackCacheKey(track);
    this.mediaL1.delete(key);
    this.mediaL1.set(key, { source, quality, cachedAt: Date.now() });
    this.trimMap(this.mediaL1);
  }

  getCachedLyric(track: MusicItem): ParsedLyric | null {
    const key = buildTrackCacheKey(track);
    const l1 = this.lyricL1.get(key);
    if (l1 && Date.now() - l1.cachedAt <= LYRIC_TTL_MS) {
      return l1.parsed;
    }
    const l2 = this.l2Records.find((r) => r.key === key);
    if (l2) {
      const parsed = parseLyricData(l2.raw);
      this.lyricL1.set(key, { raw: l2.raw, parsed, cachedAt: Date.now() });
      return parsed;
    }
    return null;
  }

  setCachedLyric(track: MusicItem, raw: LyricData, parsed: ParsedLyric): void {
    const key = buildTrackCacheKey(track);
    this.lyricL1.delete(key);
    this.lyricL1.set(key, { raw, parsed, cachedAt: Date.now() });
    this.trimMap(this.lyricL1);
    void this.persistL2(key, raw);
  }

  async prefetchTrack(track: MusicItem, quality: string): Promise<void> {
    const key = `${buildTrackCacheKey(track)}@${quality}`;
    const existing = this.inFlight.get(key);
    if (existing) return existing;

    const task = (async () => {
      try {
        const needMedia = !this.getCachedMedia(track, quality);
        const needLyric = !this.getCachedLyric(track);
        if (!needMedia && !needLyric) return;

        const [mediaRes, lyricRes] = await Promise.all([
          needMedia ? pluginManager.safeGetMediaSource(track, quality) : Promise.resolve(null),
          needLyric ? pluginManager.safeGetLyric(track) : Promise.resolve(null),
        ]);

        if (mediaRes?.ok && mediaRes.data) {
          this.setCachedMedia(track, quality, mediaRes.data);
        }
        if (lyricRes?.ok && lyricRes.data) {
          this.setCachedLyric(track, lyricRes.data, parseLyricData(lyricRes.data));
        }
      } catch {
        // 预取失败静默忽略，不影响当前播放
      }
    })().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, task);
    return task;
  }

  cancelScheduledPrefetch(): void {
    if (this.scheduleTimer) {
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }
  }

  /**
   * 延迟 900ms 预取队列中的下一首曲目（支持顺序与单曲循环判断，快速连切自动防抖取消）。
   */
  scheduleAdjacentPrefetch(
    queue: MusicItem[],
    currentIndex: number,
    playMode: PlayMode,
    quality: string
  ): void {
    this.cancelScheduledPrefetch();
    if (queue.length <= 1 || currentIndex < 0 || playMode === 'loop') return;

    const nextIndex = (currentIndex + 1) % queue.length;
    const nextTrack = queue[nextIndex];
    if (!nextTrack) return;

    this.scheduleTimer = setTimeout(() => {
      this.scheduleTimer = null;
      void this.prefetchTrack(nextTrack, quality);
    }, 900);
  }
}

export const trackPrefetchCache = new TrackPrefetchCache();

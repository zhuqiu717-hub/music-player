import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseLyricData } from '@/core/lyricEngine';
import { pluginManager } from '@/core/plugin/PluginManager';
import type { ParsedLyric } from '@/types/lyric';
import type { PlayMode } from '@/types/player';
import type { LyricData, MediaSourceResult, MusicItem } from '@/types/plugin';
import { unrefTimer } from '@/utils/timer';

const MEDIA_TTL_MS = 4 * 60 * 1000; // 4 分钟（避开 QQ/网易云短效 vkey 临时链接在后台过期）
const LYRIC_TTL_MS = 30 * 60 * 1000; // 30 分钟
const MAX_L1_ENTRIES = 60;
const MAX_L2_LYRIC_ENTRIES = 28;
const L2_LYRIC_STORAGE_KEY = '@tablet_music/l2_lyric_cache_v2';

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
  private hydratePromise: Promise<void> | null = null;
  private l2Records: PersistedLyricRecord[] = [];
  private l2PersistTimer: ReturnType<typeof setTimeout> | null = null;
  private l2WriteChain: Promise<void> = Promise.resolve();
  private scheduleTimer: ReturnType<typeof setTimeout> | null = null;

  async hydrateL2(): Promise<void> {
    if (this.l2Hydrated) return;
    if (this.hydratePromise) return this.hydratePromise;

    this.hydratePromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(L2_LYRIC_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const now = Date.now();
          this.l2Records = parsed
            .filter(
              (item): item is PersistedLyricRecord =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as PersistedLyricRecord).key === 'string' &&
                typeof (item as PersistedLyricRecord).cachedAt === 'number' &&
                now - (item as PersistedLyricRecord).cachedAt <= LYRIC_TTL_MS
            )
            .slice(0, MAX_L2_LYRIC_ENTRIES);
        }
      } catch {
        // 忽略缓存读取异常
      } finally {
        this.l2Hydrated = true;
        this.hydratePromise = null;
      }
    })();

    return this.hydratePromise;
  }

  private schedulePersistL2(): void {
    if (this.l2PersistTimer) {
      clearTimeout(this.l2PersistTimer);
    }
    this.l2PersistTimer = unrefTimer(
      setTimeout(() => {
        this.l2PersistTimer = null;
        const snapshot = JSON.stringify(this.l2Records);
        this.l2WriteChain = this.l2WriteChain
          .then(() => AsyncStorage.setItem(L2_LYRIC_STORAGE_KEY, snapshot))
          .catch(() => {
            // 忽略持久化配额异常
          });
      }, 300)
    );
  }

  private persistL2(key: string, raw: LyricData): void {
    const now = Date.now();
    this.l2Records = [
      { key, raw, cachedAt: now },
      ...this.l2Records.filter((r) => r.key !== key),
    ].slice(0, MAX_L2_LYRIC_ENTRIES);
    this.schedulePersistL2();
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
    // 真正 LRU：命中时刷新到队尾
    this.mediaL1.delete(key);
    this.mediaL1.set(key, entry);
    return entry.source;
  }

  setCachedMedia(track: MusicItem, quality: string, source: MediaSourceResult): void {
    const key = buildTrackCacheKey(track);
    this.mediaL1.delete(key);
    this.mediaL1.set(key, { source, quality, cachedAt: Date.now() });
    this.trimMap(this.mediaL1);
  }

  invalidateMedia(track: MusicItem): void {
    this.mediaL1.delete(buildTrackCacheKey(track));
  }

  /** App 长时间后台休眠唤醒时清空全部短效音频直链缓存，保留歌词缓存 */
  clearMediaCache(): void {
    this.mediaL1.clear();
  }

  getCachedLyric(track: MusicItem): ParsedLyric | null {
    const key = buildTrackCacheKey(track);
    const now = Date.now();
    const l1 = this.lyricL1.get(key);
    if (l1) {
      if (now - l1.cachedAt <= LYRIC_TTL_MS) {
        this.lyricL1.delete(key);
        this.lyricL1.set(key, l1);
        return l1.parsed;
      }
      this.lyricL1.delete(key);
    }
    const l2Idx = this.l2Records.findIndex((r) => r.key === key);
    if (l2Idx >= 0) {
      const l2 = this.l2Records[l2Idx];
      if (now - l2.cachedAt > LYRIC_TTL_MS) {
        this.l2Records.splice(l2Idx, 1);
        this.schedulePersistL2();
        return null;
      }
      const parsed = parseLyricData(l2.raw, { adaptiveTolerance: true });
      this.lyricL1.delete(key);
      this.lyricL1.set(key, { raw: l2.raw, parsed, cachedAt: l2.cachedAt });
      this.trimMap(this.lyricL1);
      return parsed;
    }
    return null;
  }

  setCachedLyric(track: MusicItem, raw: LyricData, parsed: ParsedLyric): void {
    const key = buildTrackCacheKey(track);
    this.lyricL1.delete(key);
    this.lyricL1.set(key, { raw, parsed, cachedAt: Date.now() });
    this.trimMap(this.lyricL1);
    this.persistL2(key, raw);
  }

  invalidateLyric(track: MusicItem): void {
    const key = buildTrackCacheKey(track);
    this.lyricL1.delete(key);
    const prevLen = this.l2Records.length;
    this.l2Records = this.l2Records.filter((r) => r.key !== key);
    if (this.l2Records.length !== prevLen) {
      this.schedulePersistL2();
    }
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
          this.setCachedLyric(
            track,
            lyricRes.data,
            parseLyricData(lyricRes.data, { adaptiveTolerance: true })
          );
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
    // 随机模式下一首不可预测，单曲循环无需预取下一首，避免无效流媒体请求
    if (
      queue.length <= 1 ||
      currentIndex < 0 ||
      playMode === 'loop' ||
      playMode === 'shuffle'
    ) {
      return;
    }

    const nextIndex = (currentIndex + 1) % queue.length;
    const nextTrack = queue[nextIndex];
    if (!nextTrack) return;

    this.scheduleTimer = unrefTimer(
      setTimeout(() => {
        this.scheduleTimer = null;
        void this.prefetchTrack(nextTrack, quality);
      }, 900)
    );
  }
}

export const trackPrefetchCache = new TrackPrefetchCache();

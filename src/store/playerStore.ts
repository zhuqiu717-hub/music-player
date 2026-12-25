import { create } from 'zustand';
import { parseLyricData } from '@/core/lyricEngine';
import { pluginManager } from '@/core/plugin/PluginManager';
import { trackPrefetchCache } from '@/core/prefetchCache';
import { audioService } from '@/services/audio/AudioService';
import { appStorage } from '@/services/storage/storage';
import { usePluginStore } from '@/store/pluginStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { ParsedLyric } from '@/types/lyric';
import type { PlaybackStatus, PlayMode } from '@/types/player';
import type { MusicItem } from '@/types/plugin';

const EMPTY_LYRIC: ParsedLyric = parseLyricData(null);

function isSameTrack(a: MusicItem, b: MusicItem): boolean {
  return a.pluginId === b.pluginId && a.id === b.id;
}

interface PlayerStoreState {
  queue: MusicItem[];
  currentIndex: number;
  currentTrack: MusicItem | null;
  status: PlaybackStatus;
  positionMs: number;
  durationMs: number;
  playMode: PlayMode;
  parsedLyric: ParsedLyric;
  lyricLoading: boolean;
  errorMessage: string | null;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  playQueue: (tracks: MusicItem[], startIndex?: number) => Promise<void>;
  playTrack: (track: MusicItem, replaceQueue?: MusicItem[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  cyclePlayMode: () => Promise<void>;
  addToQueue: (track: MusicItem) => Promise<void>;
  removeFromQueue: (index: number) => Promise<void>;
  clearError: () => void;
}

let audioListenersBound = false;
let activeLoadToken = 0;
let desiredPlaying = false;
let hasLoadedCurrentTrack = false;

export const usePlayerStore = create<PlayerStoreState>((set, get) => {
  const loadAndPlayIndex = async (
    targetQueue: MusicItem[],
    targetIndex: number,
    autoPlay = true
  ) => {
    const track = targetQueue[targetIndex];
    if (!track) return;

    const loadToken = ++activeLoadToken;
    desiredPlaying = autoPlay;
    hasLoadedCurrentTrack = false;

    // 切歌瞬间立即停掉旧曲目，避免在拉取新歌地址期间两首歌继续叠加
    await audioService.stop();
    if (loadToken !== activeLoadToken) return;

    set({
      queue: targetQueue,
      currentIndex: targetIndex,
      currentTrack: track,
      status: autoPlay ? 'loading' : 'paused',
      positionMs: 0,
      durationMs: track.duration ?? 0,
      parsedLyric: EMPTY_LYRIC,
      lyricLoading: true,
      errorMessage: null,
    });

    void appStorage.saveQueueState({
      queue: targetQueue,
      currentIndex: targetIndex,
    });

    const quality = useSettingsStore.getState().preferredQuality;
    const cachedMedia = autoPlay
      ? trackPrefetchCache.getCachedMedia(track, quality)
      : null;
    const cachedLyric = trackPrefetchCache.getCachedLyric(track);

    if (cachedLyric) {
      set({ parsedLyric: cachedLyric, lyricLoading: false });
    }

    // 音频源与歌词并发拉取（优先命中 L1/L2 预取缓存，未命中时再走 PluginManager 异常隔离调用）
    const [mediaRes, lyricRes] = await Promise.all([
      autoPlay
        ? cachedMedia
          ? Promise.resolve({
              ok: true as const,
              data: cachedMedia,
              pluginId: track.pluginId,
              error: undefined as string | undefined,
            })
          : pluginManager.safeGetMediaSource(track, quality)
        : Promise.resolve(null),
      cachedLyric
        ? Promise.resolve(null)
        : pluginManager.safeGetLyric(track),
    ]);

    usePluginStore.getState().syncFromManager();

    // 若用户已快速切到下一首，忽略过期请求
    if (loadToken !== activeLoadToken) return;

    if (!cachedLyric) {
      const parsedLyric =
        lyricRes?.ok && lyricRes.data
          ? parseLyricData(lyricRes.data)
          : parseLyricData(null);
      if (lyricRes?.ok && lyricRes.data) {
        trackPrefetchCache.setCachedLyric(track, lyricRes.data, parsedLyric);
      }
      set({
        parsedLyric,
        lyricLoading: false,
      });
    }

    if (!autoPlay) return;

    if (!mediaRes || !mediaRes.ok || !mediaRes.data) {
      set({
        status: 'error',
        errorMessage: mediaRes?.error || '无法获取音频流地址',
      });
      return;
    }

    if (!cachedMedia) {
      trackPrefetchCache.setCachedMedia(track, quality, mediaRes.data);
    }

    try {
      await audioService.load({
        track,
        source: mediaRes.data,
        autoPlay: desiredPlaying,
      });
      if (loadToken !== activeLoadToken) return;
      hasLoadedCurrentTrack = true;
      set({
        status: desiredPlaying ? 'playing' : 'paused',
        errorMessage: null,
      });

      // 当前曲目起播成功后，自动调度预取队列下一首（防抖 900ms）
      trackPrefetchCache.scheduleAdjacentPrefetch(
        targetQueue,
        targetIndex,
        get().playMode,
        quality
      );
    } catch (err) {
      if (loadToken !== activeLoadToken) return;
      const message = err instanceof Error ? err.message : String(err);
      set({
        status: 'error',
        errorMessage: `音频播放失败: ${message}`,
      });
    }
  };

  const bindAudioEvents = () => {
    if (audioListenersBound) return;
    audioListenersBound = true;

    audioService.subscribeProgress((snapshot) => {
      const state = get();
      if (!state.currentTrack) return;

      const nextStatus: PlaybackStatus = !desiredPlaying
        ? 'paused'
        : snapshot.isBuffering
          ? 'buffering'
          : snapshot.isPlaying
            ? 'playing'
            : state.status === 'loading'
              ? 'loading'
              : 'paused';

      set({
        positionMs: snapshot.positionMs,
        durationMs: snapshot.durationMs > 0 ? snapshot.durationMs : state.durationMs,
        status: nextStatus,
      });

      if (snapshot.didJustFinish && desiredPlaying) {
        const mode = get().playMode;
        if (mode === 'loop') {
          void get().seekTo(0).then(() => audioService.play());
        } else {
          void get().next();
        }
      }
    });

    audioService.subscribeError((error) => {
      set({
        status: 'error',
        errorMessage: `音频播放异常: ${error.message}`,
      });
    });
  };

  return {
    queue: [],
    currentIndex: -1,
    currentTrack: null,
    status: 'idle',
    positionMs: 0,
    durationMs: 0,
    playMode: 'sequence',
    parsedLyric: EMPTY_LYRIC,
    lyricLoading: false,
    errorMessage: null,
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;

      await audioService.init();
      await trackPrefetchCache.hydrateL2();
      bindAudioEvents();

      const [savedQueue, savedSettings] = await Promise.all([
        appStorage.loadQueueState(),
        appStorage.loadSettings(),
      ]);

      const validIndex =
        savedQueue.currentIndex >= 0 &&
        savedQueue.currentIndex < savedQueue.queue.length
          ? savedQueue.currentIndex
          : savedQueue.queue.length > 0
            ? 0
            : -1;

      const restoredTrack =
        validIndex >= 0 ? savedQueue.queue[validIndex] : null;

      set({
        queue: savedQueue.queue,
        currentIndex: validIndex,
        currentTrack: restoredTrack,
        durationMs: restoredTrack?.duration ?? 0,
        playMode: savedSettings.playMode,
        hydrated: true,
      });

      // 若恢复了上次播放曲目，预解析其歌词以便用户打开播放页立即查看
      if (restoredTrack) {
        const lyricRes = await pluginManager.safeGetLyric(restoredTrack);
        if (lyricRes.ok && lyricRes.data && get().currentTrack?.id === restoredTrack.id) {
          set({ parsedLyric: parseLyricData(lyricRes.data) });
        }
      }
    },

    playQueue: async (tracks, startIndex = 0) => {
      if (tracks.length === 0) return;
      const safeIndex = Math.max(0, Math.min(startIndex, tracks.length - 1));
      await loadAndPlayIndex([...tracks], safeIndex, true);
    },

    playTrack: async (track, replaceQueue) => {
      if (replaceQueue && replaceQueue.length > 0) {
        const foundIndex = replaceQueue.findIndex((item) => isSameTrack(item, track));
        const targetQueue =
          foundIndex >= 0 ? [...replaceQueue] : [track, ...replaceQueue];
        await loadAndPlayIndex(targetQueue, foundIndex >= 0 ? foundIndex : 0, true);
        return;
      }

      const currentQueue = get().queue;
      const existingIndex = currentQueue.findIndex((item) => isSameTrack(item, track));
      if (existingIndex >= 0) {
        await loadAndPlayIndex(currentQueue, existingIndex, true);
      } else {
        const nextQueue = [...currentQueue, track];
        await loadAndPlayIndex(nextQueue, nextQueue.length - 1, true);
      }
    },

    togglePlayPause: async () => {
      const state = get();
      if (!state.currentTrack) return;

      // 正在播放、加载或缓冲中点击，一律立即暂停并锁定 desiredPlaying=false（防止加载完又自动起播）
      if (
        state.status === 'playing' ||
        state.status === 'loading' ||
        state.status === 'buffering'
      ) {
        desiredPlaying = false;
        await audioService.pause();
        set({ status: 'paused' });
      } else if (hasLoadedCurrentTrack) {
        desiredPlaying = true;
        await audioService.play();
        set({ status: 'playing' });
      } else {
        // 首次恢复队列或尚未加载过该曲目时，重新拉取音频源并起播
        await loadAndPlayIndex(state.queue, state.currentIndex, true);
      }
    },

    next: async () => {
      const { queue, currentIndex, playMode } = get();
      if (queue.length === 0) return;

      let nextIndex: number;
      if (playMode === 'shuffle' && queue.length > 1) {
        do {
          nextIndex = Math.floor(Math.random() * queue.length);
        } while (nextIndex === currentIndex);
      } else {
        nextIndex = (currentIndex + 1) % queue.length;
      }

      await loadAndPlayIndex(queue, nextIndex, true);
    },

    previous: async () => {
      const { queue, currentIndex, positionMs } = get();
      if (queue.length === 0) return;

      // 若已播放超过 5 秒，优先回到当前曲目开头
      if (positionMs > 5000) {
        await get().seekTo(0);
        return;
      }

      const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
      await loadAndPlayIndex(queue, prevIndex, true);
    },

    seekTo: async (positionMs) => {
      const { durationMs } = get();
      const clamped = Math.max(
        0,
        durationMs > 0 ? Math.min(positionMs, durationMs) : positionMs
      );
      set({ positionMs: clamped });
      await audioService.seekTo(clamped);
    },

    cyclePlayMode: async () => {
      const order: PlayMode[] = ['sequence', 'loop', 'shuffle'];
      const current = get().playMode;
      const nextMode = order[(order.indexOf(current) + 1) % order.length];
      set({ playMode: nextMode });
      await useSettingsStore.getState().setPlayMode(nextMode);
    },

    addToQueue: async (track) => {
      const { queue, currentIndex } = get();
      if (queue.some((item) => isSameTrack(item, track))) return;
      const nextQueue = [...queue, track];
      set({ queue: nextQueue });
      await appStorage.saveQueueState({ queue: nextQueue, currentIndex });
    },

    removeFromQueue: async (index) => {
      const { queue, currentIndex } = get();
      if (index < 0 || index >= queue.length) return;

      const nextQueue = queue.filter((_, idx) => idx !== index);
      if (nextQueue.length === 0) {
        await audioService.stop();
        set({
          queue: [],
          currentIndex: -1,
          currentTrack: null,
          status: 'idle',
          positionMs: 0,
          durationMs: 0,
          parsedLyric: EMPTY_LYRIC,
        });
        await appStorage.saveQueueState({ queue: [], currentIndex: -1 });
        return;
      }

      let nextIndex = currentIndex;
      if (index < currentIndex) {
        nextIndex = currentIndex - 1;
        set({ queue: nextQueue, currentIndex: nextIndex });
        await appStorage.saveQueueState({ queue: nextQueue, currentIndex: nextIndex });
      } else if (index === currentIndex) {
        nextIndex = Math.min(currentIndex, nextQueue.length - 1);
        await loadAndPlayIndex(nextQueue, nextIndex, get().status === 'playing');
      } else {
        set({ queue: nextQueue });
        await appStorage.saveQueueState({ queue: nextQueue, currentIndex });
      }
    },

    clearError: () => set({ errorMessage: null }),
  };
});

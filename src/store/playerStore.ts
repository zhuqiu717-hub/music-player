import { create } from 'zustand';
import { parseLyricData } from '@/core/lyricEngine';
import { pluginManager } from '@/core/plugin/PluginManager';
import { trackPrefetchCache } from '@/core/prefetchCache';
import { audioService } from '@/services/audio/AudioService';
import {
  clearAndroidMediaNotification,
  requestAndroidNotificationPermission,
  subscribeAndroidMediaNotificationActions,
  syncAndroidMediaNotification,
} from '@/services/audio/androidMediaNotification';
import { appStorage } from '@/services/storage/storage';
import { useAccountVaultStore } from '@/store/accountVaultStore';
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
  previous: (forcePrevious?: boolean) => Promise<void>;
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
let recoveredErrorToken = -1;
let playerHydratePromise: Promise<void> | null = null;
let queueSaveTimer: ReturnType<typeof setTimeout> | null = null;
let queueWriteChain: Promise<void> = Promise.resolve();

interface GlobalPlayerEventCleanup {
  __TABLET_MUSIC_UNSUB_PROGRESS__?: () => void;
  __TABLET_MUSIC_UNSUB_ERROR__?: () => void;
  __TABLET_MUSIC_UNSUB_NOTIF__?: () => void;
}
const globalPlayerEvents = globalThis as unknown as GlobalPlayerEventCleanup;

function scheduleSaveQueueState(queue: MusicItem[], currentIndex: number): void {
  if (queueSaveTimer) {
    clearTimeout(queueSaveTimer);
  }
  queueSaveTimer = setTimeout(() => {
    queueSaveTimer = null;
    queueWriteChain = queueWriteChain
      .then(() => appStorage.saveQueueState({ queue, currentIndex }))
      .catch(() => {
        // ignore
      });
  }, 220);
}

export const usePlayerStore = create<PlayerStoreState>((set, get) => {
  const resolveLyricAsync = (track: MusicItem, loadToken: number): void => {
    void pluginManager
      .safeGetLyric(track)
      .then((lyricRes) => {
        if (loadToken !== activeLoadToken) return;
        const current = get().currentTrack;
        if (!current || !isSameTrack(current, track)) return;

        const parsedLyric =
          lyricRes.ok && lyricRes.data
            ? parseLyricData(lyricRes.data, { adaptiveTolerance: true })
            : EMPTY_LYRIC;
        if (lyricRes.ok && lyricRes.data) {
          trackPrefetchCache.setCachedLyric(track, lyricRes.data, parsedLyric);
        }
        set({
          parsedLyric,
          lyricLoading: false,
        });
      })
      .catch(() => {
        if (loadToken !== activeLoadToken) return;
        set({ lyricLoading: false });
      });
  };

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
    recoveredErrorToken = -1;
    trackPrefetchCache.cancelScheduledPrefetch();

    const quality = useSettingsStore.getState().preferredQuality;
    const cachedLyric = trackPrefetchCache.getCachedLyric(track);

    // 同步推进 currentIndex 与曲目状态（先于异步 stop），防止快速连点下一首被吞掉
    set({
      queue: targetQueue,
      currentIndex: targetIndex,
      currentTrack: track,
      status: autoPlay ? 'loading' : 'paused',
      positionMs: 0,
      durationMs: track.duration ?? 0,
      parsedLyric: cachedLyric ?? EMPTY_LYRIC,
      lyricLoading: !cachedLyric,
      errorMessage: null,
    });

    scheduleSaveQueueState(targetQueue, targetIndex);

    // 一点击播放立刻弹出并更新系统通知栏播放卡片（无需等缓冲或暂停一次）
    if (autoPlay) {
      void requestAndroidNotificationPermission();
      syncAndroidMediaNotification({
        track,
        isPlaying: true,
        positionMs: 0,
        durationMs: track.duration ?? 0,
        force: true,
      });
    }

    // 切歌瞬间立即停掉旧曲目，避免在拉取新歌地址期间两首歌继续叠加
    await audioService.stop();
    if (loadToken !== activeLoadToken) return;

    // 歌词走完全独立的异步任务，绝不阻塞音频直链起播！
    if (!cachedLyric) {
      resolveLyricAsync(track, loadToken);
    }

    if (!autoPlay) return;

    const cachedMedia = trackPrefetchCache.getCachedMedia(track, quality);
    const mediaRes = cachedMedia
      ? {
          ok: true as const,
          data: cachedMedia,
          pluginId: track.pluginId,
          error: undefined as string | undefined,
        }
      : await pluginManager.safeGetMediaSource(track, quality);

    if (!cachedMedia) {
      usePluginStore.getState().syncFromManager();
    }

    // 若用户已快速切到下一首，忽略过期请求
    if (loadToken !== activeLoadToken) return;

    if (!mediaRes || !mediaRes.ok || !mediaRes.data) {
      desiredPlaying = false;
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
      audioService.setLooping(get().playMode === 'loop');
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
      syncAndroidMediaNotification({
        track,
        isPlaying: desiredPlaying,
        positionMs: 0,
        durationMs: get().durationMs || track.duration || 0,
        force: true,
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
      desiredPlaying = false;
      const message = err instanceof Error ? err.message : String(err);
      set({
        status: 'error',
        errorMessage: `音频播放失败: ${message}`,
      });
    }
  };

  /**
   * 单曲循环专用无缝重播：
   * - 保持当前曲目、队列索引与已解析歌词（零界面闪烁）；
   * - 干净重建音频流从 00:00 起播，彻底避免在线流 ExoPlayer REPEAT_MODE_ONE / EOF seek 触发 Source error；
   * - 若缓存直链过期失败，自动失效缓存并拉取最新签名直链重试 1 次。
   */
  const replayCurrentTrack = async () => {
    const state = get();
    const track = state.currentTrack;
    if (!track) return;

    const loadToken = ++activeLoadToken;
    desiredPlaying = true;
    hasLoadedCurrentTrack = false;
    recoveredErrorToken = -1;

    set({
      status: 'playing',
      positionMs: 0,
      errorMessage: null,
    });

    const quality = useSettingsStore.getState().preferredQuality;

    const tryStart = async (forceRefresh: boolean): Promise<boolean> => {
      if (forceRefresh) {
        trackPrefetchCache.invalidateMedia(track);
      }
      const cachedMedia = forceRefresh
        ? null
        : trackPrefetchCache.getCachedMedia(track, quality);
      const mediaRes = cachedMedia
        ? {
            ok: true as const,
            data: cachedMedia,
            pluginId: track.pluginId,
            error: undefined as string | undefined,
          }
        : await pluginManager.safeGetMediaSource(track, quality);

      if (loadToken !== activeLoadToken || !desiredPlaying) return true;
      if (!mediaRes || !mediaRes.ok || !mediaRes.data) return false;

      if (!cachedMedia) {
        trackPrefetchCache.setCachedMedia(track, quality, mediaRes.data);
      }

      audioService.setLooping(get().playMode === 'loop');
      await audioService.load({
        track,
        source: mediaRes.data,
        autoPlay: true,
      });
      if (loadToken !== activeLoadToken) return true;
      hasLoadedCurrentTrack = true;
      set({
        status: desiredPlaying ? 'playing' : 'paused',
        positionMs: 0,
        errorMessage: null,
      });
      syncAndroidMediaNotification({
        track,
        isPlaying: desiredPlaying,
        positionMs: 0,
        durationMs: get().durationMs || track.duration || 0,
        force: true,
      });
      return true;
    };

    try {
      const ok = await tryStart(false);
      if (ok || loadToken !== activeLoadToken || !desiredPlaying) return;
      const retried = await tryStart(true);
      if (!retried && loadToken === activeLoadToken) {
        desiredPlaying = false;
        set({ status: 'error', errorMessage: '单曲循环重播失败：无法获取音频地址' });
      }
    } catch {
      if (loadToken !== activeLoadToken || !desiredPlaying) return;
      try {
        const retried = await tryStart(true);
        if (!retried && loadToken === activeLoadToken) {
          desiredPlaying = false;
          set({ status: 'error', errorMessage: '单曲循环重播失败' });
        }
      } catch (retryErr) {
        if (loadToken !== activeLoadToken) return;
        desiredPlaying = false;
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        set({ status: 'error', errorMessage: `音频播放失败: ${msg}` });
      }
    }
  };

  const bindAudioEvents = () => {
    if (audioListenersBound) return;
    audioListenersBound = true;

    // 清理热更新前遗留的旧闭包监听器，彻底杜绝旧 playMode 幽灵切歌
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_PROGRESS__?.();
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_ERROR__?.();
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_NOTIF__?.();

    globalPlayerEvents.__TABLET_MUSIC_UNSUB_NOTIF__ =
      subscribeAndroidMediaNotificationActions((event) => {
        const currentState = get();
        switch (event.action) {
          case 'toggle':
            void currentState.togglePlayPause();
            break;
          case 'play':
            if (
              currentState.status !== 'playing' &&
              currentState.status !== 'loading' &&
              currentState.status !== 'buffering'
            ) {
              void currentState.togglePlayPause();
            }
            break;
          case 'pause':
            if (
              currentState.status === 'playing' ||
              currentState.status === 'loading' ||
              currentState.status === 'buffering'
            ) {
              void currentState.togglePlayPause();
            }
            break;
          case 'next':
            void currentState.next();
            break;
          case 'previous':
            void currentState.previous(true);
            break;
          case 'seek':
            void currentState.seekTo(event.positionMs);
            break;
        }
      });

    globalPlayerEvents.__TABLET_MUSIC_UNSUB_PROGRESS__ = audioService.subscribeProgress((snapshot) => {
      const state = get();
      if (!state.currentTrack) return;

      const nextDurationMs =
        snapshot.durationMs > 0 ? snapshot.durationMs : state.durationMs;

      // 出错态未重新起播前，不要被停滞的进度帧覆写为 paused
      if (
        state.status === 'error' &&
        !desiredPlaying &&
        !snapshot.isPlaying &&
        !snapshot.isBuffering
      ) {
        return;
      }

      const nextStatus: PlaybackStatus = !desiredPlaying
        ? 'paused'
        : snapshot.isBuffering
          ? 'buffering'
          : snapshot.isPlaying
            ? 'playing'
            : state.status === 'loading'
              ? 'loading'
              : 'paused';

      // 数值与状态均未变化时直接跳过 set()，避免静止/暂停期无效触发所有订阅者
      if (
        snapshot.positionMs !== state.positionMs ||
        nextDurationMs !== state.durationMs ||
        nextStatus !== state.status
      ) {
        set({
          positionMs: snapshot.positionMs,
          durationMs: nextDurationMs,
          status: nextStatus,
        });
      }

      syncAndroidMediaNotification({
        track: state.currentTrack,
        isPlaying:
          desiredPlaying &&
          (nextStatus === 'playing' ||
            nextStatus === 'loading' ||
            nextStatus === 'buffering'),
        positionMs: snapshot.positionMs,
        durationMs: nextDurationMs,
      });

      if (snapshot.didJustFinish && desiredPlaying) {
        const mode = get().playMode;
        if (mode === 'loop') {
          void replayCurrentTrack();
        } else {
          void get().next();
        }
      }
    });

    globalPlayerEvents.__TABLET_MUSIC_UNSUB_ERROR__ = audioService.subscribeError((error) => {
      hasLoadedCurrentTrack = false;
      const state = get();
      const track = state.currentTrack;
      const errToken = activeLoadToken;

      // 当 CDN 签名链接（如 QQ vkey / 网易云临时直链）暂停过久失效时，自动失效缓存并静默续签重连 1 次
      if (track && desiredPlaying && recoveredErrorToken !== errToken) {
        recoveredErrorToken = errToken;
        // 若报错发生在曲目临近结尾（如回绕瞬间），直接从 00:00 重播，避免 seek 回结尾再次崩溃
        const nearEnd =
          state.durationMs > 0 && state.positionMs >= state.durationMs - 3000;
        const resumePositionMs = nearEnd ? 0 : state.positionMs;
        const quality = useSettingsStore.getState().preferredQuality;
        set({ status: 'buffering', errorMessage: null });

        void (async () => {
          try {
            trackPrefetchCache.invalidateMedia(track);
            await useAccountVaultStore
              .getState()
              .ensureFreshCredential(track.pluginId)
              .catch(() => false);
            if (errToken !== activeLoadToken || !desiredPlaying) return;

            const retryRes = await pluginManager.safeGetMediaSource(track, quality);
            usePluginStore.getState().syncFromManager();
            if (errToken !== activeLoadToken || !desiredPlaying) return;

            if (retryRes.ok && retryRes.data) {
              trackPrefetchCache.setCachedMedia(track, quality, retryRes.data);
              await audioService.load({
                track,
                source: retryRes.data,
                autoPlay: true,
              });
              if (errToken !== activeLoadToken) return;
              if (resumePositionMs > 1000) {
                await audioService.seekTo(resumePositionMs).catch(() => {});
              }
              if (errToken !== activeLoadToken) return;
              hasLoadedCurrentTrack = true;
              set({
                status: desiredPlaying ? 'playing' : 'paused',
                errorMessage: null,
              });
              return;
            }
          } catch {
            // 重连失败则落回错误状态
          }
          if (errToken !== activeLoadToken) return;
          desiredPlaying = false;
          set({
            status: 'error',
            errorMessage: `音频播放异常: ${error.message}`,
          });
        })();
        return;
      }

      desiredPlaying = false;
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
      if (playerHydratePromise) return playerHydratePromise;

      playerHydratePromise = (async () => {
        await Promise.all([audioService.init(), trackPrefetchCache.hydrateL2()]);
        bindAudioEvents();

        const savedQueue = await appStorage.loadQueueState();
        const savedPlayMode = useSettingsStore.getState().playMode;
        audioService.setLooping(savedPlayMode === 'loop');

        // 过滤调试期残留的 builtin-mock 测试曲目，避免正式安装包启动后出现残留播放记录
        const cleanedQueue = savedQueue.queue.filter(
          (item) => item.pluginId !== 'builtin-mock'
        );
        const hadLegacyMockTracks = cleanedQueue.length !== savedQueue.queue.length;
        const previousCurrent =
          savedQueue.currentIndex >= 0 && savedQueue.currentIndex < savedQueue.queue.length
            ? savedQueue.queue[savedQueue.currentIndex]
            : null;
        const remappedIndex =
          previousCurrent && previousCurrent.pluginId !== 'builtin-mock'
            ? cleanedQueue.findIndex((item) => isSameTrack(item, previousCurrent))
            : -1;

        const validIndex =
          remappedIndex >= 0
            ? remappedIndex
            : cleanedQueue.length > 0
              ? Math.min(
                  Math.max(0, savedQueue.currentIndex),
                  cleanedQueue.length - 1
                )
              : -1;

        if (hadLegacyMockTracks) {
          void appStorage.saveQueueState({
            queue: cleanedQueue,
            currentIndex: validIndex,
          });
        }

        const restoredTrack =
          validIndex >= 0 ? cleanedQueue[validIndex] : null;
        const cachedLyric = restoredTrack
          ? trackPrefetchCache.getCachedLyric(restoredTrack)
          : null;

        set({
          queue: cleanedQueue,
          currentIndex: validIndex,
          currentTrack: restoredTrack,
          durationMs: restoredTrack?.duration ?? 0,
          playMode: savedPlayMode,
          parsedLyric: cachedLyric ?? EMPTY_LYRIC,
          lyricLoading: Boolean(restoredTrack && !cachedLyric),
          hydrated: true,
        });

        // 未命中本地 L2 缓存时在后台静默拉取歌词，绝不阻塞 App 首屏启动
        if (restoredTrack && !cachedLyric) {
          resolveLyricAsync(restoredTrack, activeLoadToken);
        }
      })().finally(() => {
        playerHydratePromise = null;
      });

      return playerHydratePromise;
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
        syncAndroidMediaNotification({
          track: state.currentTrack,
          isPlaying: false,
          positionMs: state.positionMs,
          durationMs: state.durationMs,
          force: true,
        });
      } else if (hasLoadedCurrentTrack) {
        desiredPlaying = true;
        await audioService.play();
        set({ status: 'playing' });
        syncAndroidMediaNotification({
          track: state.currentTrack,
          isPlaying: true,
          positionMs: state.positionMs,
          durationMs: state.durationMs,
          force: true,
        });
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

    previous: async (forcePrevious = false) => {
      const { queue, currentIndex, positionMs } = get();
      if (queue.length === 0) return;

      // 通知栏/蓝牙直接切上一首时立即切曲；播放页内若已播放超过 5 秒，优先回到当前曲目开头
      if (!forcePrevious && positionMs > 5000) {
        await get().seekTo(0);
        return;
      }

      const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
      await loadAndPlayIndex(queue, prevIndex, true);
    },

    seekTo: async (positionMs) => {
      const { durationMs, playMode, currentTrack, status } = get();
      const clamped = Math.max(
        0,
        durationMs > 0 ? Math.min(positionMs, durationMs) : positionMs
      );
      // 单曲循环下用户把进度条直接拖到最末尾（距结尾 <= 250ms）时，平滑重播当前曲目而非撞向 EOF 报错
      if (
        playMode === 'loop' &&
        desiredPlaying &&
        durationMs > 1000 &&
        clamped >= durationMs - 250
      ) {
        await replayCurrentTrack();
        return;
      }
      set({ positionMs: clamped });
      await audioService.seekTo(clamped);
      if (currentTrack) {
        syncAndroidMediaNotification({
          track: currentTrack,
          isPlaying: desiredPlaying && status !== 'paused',
          positionMs: clamped,
          durationMs,
          force: true,
        });
      }
    },

    cyclePlayMode: async () => {
      const order: PlayMode[] = ['sequence', 'loop', 'shuffle'];
      const current = get().playMode;
      const nextMode = order[(order.indexOf(current) + 1) % order.length];
      audioService.setLooping(nextMode === 'loop');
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
        // 递增 activeLoadToken 并复位播放意图，彻底阻断加载中残留任务起播幽灵音频
        activeLoadToken += 1;
        desiredPlaying = false;
        hasLoadedCurrentTrack = false;
        recoveredErrorToken = -1;
        trackPrefetchCache.cancelScheduledPrefetch();
        await audioService.stop();
        clearAndroidMediaNotification();
        set({
          queue: [],
          currentIndex: -1,
          currentTrack: null,
          status: 'idle',
          positionMs: 0,
          durationMs: 0,
          parsedLyric: EMPTY_LYRIC,
          lyricLoading: false,
          errorMessage: null,
        });
        scheduleSaveQueueState([], -1);
        return;
      }

      let nextIndex = currentIndex;
      if (index < currentIndex) {
        nextIndex = currentIndex - 1;
        set({ queue: nextQueue, currentIndex: nextIndex });
        scheduleSaveQueueState(nextQueue, nextIndex);
      } else if (index === currentIndex) {
        nextIndex = Math.min(currentIndex, nextQueue.length - 1);
        await loadAndPlayIndex(nextQueue, nextIndex, desiredPlaying);
      } else {
        set({ queue: nextQueue });
        scheduleSaveQueueState(nextQueue, currentIndex);
      }
    },

    clearError: () => set({ errorMessage: null }),
  };
});

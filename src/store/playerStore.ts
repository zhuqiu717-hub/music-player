import { AppState, type AppStateStatus } from 'react-native';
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
import {
  getPlaybackClock,
  publishPlaybackClock,
} from '@/services/audio/playbackClock';
import {
  computeNormalizedVolume,
  startVolumeRamp,
  type VolumeRampHandle,
} from '@/services/audio/audioDynamics';
import { appStorage } from '@/services/storage/storage';
import { useAccountVaultStore } from '@/store/accountVaultStore';

import { usePluginStore } from '@/store/pluginStore';
import { useRecentPlayedStore } from '@/store/recentPlayedStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  registerSleepTimerExpireHandler,
  useSleepTimerStore,
} from '@/store/sleepTimerStore';
import { unrefTimer } from '@/utils/timer';
import type { ParsedLyric } from '@/types/lyric';
import type { PlaybackStatus, PlayMode } from '@/types/player';
import type { MusicItem, TrackPlayReportPayload } from '@/types/plugin';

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
  addTracksToQueue: (tracks: MusicItem[]) => Promise<number>;
  insertNextInQueue: (tracks: MusicItem[]) => Promise<number>;
  removeFromQueue: (index: number) => Promise<void>;
  clearError: () => void;
}

let audioListenersBound = false;
let activeLoadToken = 0;
let lyricDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastTrackSwitchAtMs = 0;
const RAPID_SKIP_WINDOW_MS = 650;
const RAPID_SKIP_LYRIC_DEBOUNCE_MS = 220;
let desiredPlaying = false;
let hasLoadedCurrentTrack = false;
let currentStreamIsRemote = false;
let currentStreamNeedsRefresh = false;
let lastPausedAtMs = 0;
let lastBackgroundAtMs = 0;
let recoveryCountForToken = 0;
let recoveryTokenId = -1;
let lastRecoveryAtMs = 0;
let activeQualityTier: 'lossless' | 'high' | 'standard' = 'high';
let activeBackupUrls: string[] = [];
let activeBackupHeaders: Record<string, string> | undefined;
let triedBackupCursor = 0;
let triedCredentialRefresh = false;
let activeVolumeRamp: VolumeRampHandle | null = null;
let appInBackground = false;
let pauseFadeToken = 0;
let playCommandGraceUntilMs = 0;
let observedPlayingForToken = false;
let externalPauseStreakStartMs = 0;
let lastSleepCheckWallMs = 0;

const PLAY_COMMAND_GRACE_MS = 1800;
const EXTERNAL_PAUSE_CONFIRM_MS = 400;
const PAUSE_LOCK_WINDOW_MS = 1500;

function armPlayCommandGrace(): void {
  playCommandGraceUntilMs = Date.now() + PLAY_COMMAND_GRACE_MS;
  observedPlayingForToken = false;
  externalPauseStreakStartMs = 0;
}

function resetPlayCommandGrace(): void {
  playCommandGraceUntilMs = 0;
  observedPlayingForToken = false;
  externalPauseStreakStartMs = 0;
}

interface PendingFadeInState {
  loadToken: number;
  startVolume: number;
  targetVolume: number;
  durationMs: number;
  fallbackTimer: ReturnType<typeof setTimeout> | null;
}
let pendingFadeIn: PendingFadeInState | null = null;

function isAppInForeground(): boolean {
  if (appInBackground) return false;
  const curState = AppState?.currentState;
  if (curState === 'background' || curState === 'inactive') return false;
  return true;
}

function clearPendingFadeIn(): void {
  if (!pendingFadeIn) return;
  if (pendingFadeIn.fallbackTimer) {
    clearTimeout(pendingFadeIn.fallbackTimer);
  }
  pendingFadeIn = null;
}

function cancelAllVolumeFades(): void {
  clearPendingFadeIn();
  activeVolumeRamp?.cancel();
  activeVolumeRamp = null;
}

function triggerPendingFadeInNow(expectedToken?: number): void {
  const pending = pendingFadeIn;
  if (!pending) return;
  if (expectedToken !== undefined && pending.loadToken !== expectedToken) return;
  clearPendingFadeIn();
  if (!desiredPlaying || pending.loadToken !== activeLoadToken) return;

  // 若触发时已切到后台，直接恢复满音量，绝不依赖后台 JS 定时器爬坡
  if (!isAppInForeground()) {
    activeVolumeRamp?.cancel();
    activeVolumeRamp = null;
    void audioService.setVolume(pending.targetVolume);
    return;
  }

  activeVolumeRamp?.cancel();
  const ramp = startVolumeRamp(
    (v) => audioService.setVolume(v),
    pending.startVolume,
    pending.targetVolume,
    pending.durationMs,
    'fadeIn'
  );
  activeVolumeRamp = ramp;
  void ramp.promise.then(() => {
    if (activeVolumeRamp === ramp) {
      activeVolumeRamp = null;
    }
  });
}

function flushFadeInForBackground(): void {
  if (pendingFadeIn) {
    const targetVol = pendingFadeIn.targetVolume;
    clearPendingFadeIn();
    if (desiredPlaying) {
      void audioService.setVolume(targetVol);
    }
  }
  if (activeVolumeRamp && activeVolumeRamp.direction === 'in') {
    const ramp = activeVolumeRamp;
    activeVolumeRamp = null;
    ramp.finishNow();
  }
}
let scrobbleSessionToken = -1;
let scrobbleStartReported = false;
let scrobbleCompleteReported = false;
let scrobbleAccumulatedMs = 0;
let scrobbleLastPosMs = 0;
let scrobbleLastWallMs = 0;
let playerHydratePromise: Promise<void> | null = null;
let queueSaveTimer: ReturnType<typeof setTimeout> | null = null;
let queueWriteChain: Promise<void> = Promise.resolve();

const SCROBBLE_THRESHOLD_MS = 30_000; // 标准歌曲累计听满 30 秒即同步一次播放次数到账号端
const SCROBBLE_SHORT_TRACK_LIMIT_MS = 60_000;
const SCROBBLE_SHORT_TRACK_MIN_MS = 10_000;
const IDLE_STREAM_REFRESH_MS = 3 * 60 * 1000; // 暂停静置超过 3 分钟恢复播放时自动换新直链
const BACKGROUND_CACHE_FLUSH_MS = 90 * 1000; // 切后台超过 90 秒回前台时清空预取短效直链
const MAX_CONSECUTIVE_RESTRICTED_SKIPS = 5; // 自动切歌遇版权/VIP 受限曲目最多连续跳过 5 首防死循环
const MAX_RECOVERY_ATTEMPTS = 6; // 单曲播放异常时（备用节点轮询 + 音质阶梯降级 + 凭据续签）最大自愈次数

function getNextLowerQuality(
  quality: 'lossless' | 'high' | 'standard'
): 'high' | 'standard' | null {
  if (quality === 'lossless') return 'high';
  if (quality === 'high') return 'standard';
  return null;
}

function formatPlaybackFailureMessage(rawMessage: string, isRemote: boolean): string {
  if (isRemote && /source error/i.test(rawMessage)) {
    return '此歌曲暂时无法播放：已自动尝试切换备用节点并降至标准音质仍失败，可能是平台会员/数字专辑/版权加密限制或网络异常';
  }
  return `音频播放异常: ${rawMessage}`;
}

function isRestrictedTrackError(msg?: string): boolean {
  if (!msg) return false;
  return /版权限制|需要会员|无法完整播放/.test(msg);
}

function resetScrobbleSession(token: number): void {
  scrobbleSessionToken = token;
  scrobbleStartReported = false;
  scrobbleCompleteReported = false;
  scrobbleAccumulatedMs = 0;
  scrobbleLastPosMs = 0;
  scrobbleLastWallMs = 0;
}

function dispatchTrackPlayReport(
  track: MusicItem,
  payload: TrackPlayReportPayload
): void {
  if (!useSettingsStore.getState().syncPlayCount) return;
  if (typeof pluginManager.safeReportTrackPlay !== 'function') return;
  void pluginManager.safeReportTrackPlay(track, payload).catch(() => {
    // 账号端播放同步静默容错，绝不干扰本地播放
  });
}

function reportTrackStartIfNeeded(track: MusicItem, durationMs: number): void {
  if (scrobbleStartReported) return;
  scrobbleStartReported = true;
  dispatchTrackPlayReport(track, {
    stage: 'start',
    playedSec: 0,
    durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : undefined,
    reason: 'start',
  });
}

function reportTrackCompleteIfNeeded(
  track: MusicItem,
  durationMs: number,
  reason: 'threshold' | 'finish'
): void {
  if (scrobbleCompleteReported) return;
  scrobbleCompleteReported = true;
  const effectivePlayedMs =
    scrobbleAccumulatedMs > 0 ? scrobbleAccumulatedMs : durationMs || SCROBBLE_THRESHOLD_MS;
  dispatchTrackPlayReport(track, {
    stage: 'complete',
    playedSec: Math.max(1, Math.round(effectivePlayedMs / 1000)),
    durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : undefined,
    reason,
  });
}

interface GlobalPlayerEventCleanup {
  __TABLET_MUSIC_UNSUB_PROGRESS__?: () => void;
  __TABLET_MUSIC_UNSUB_ERROR__?: () => void;
  __TABLET_MUSIC_UNSUB_NOTIF__?: () => void;
  __TABLET_MUSIC_UNSUB_APPSTATE__?: () => void;
}
const globalPlayerEvents = globalThis as unknown as GlobalPlayerEventCleanup;

function scheduleSaveQueueState(queue: MusicItem[], currentIndex: number): void {
  if (queueSaveTimer) {
    clearTimeout(queueSaveTimer);
  }
  queueSaveTimer = unrefTimer(
    setTimeout(() => {
      queueSaveTimer = null;
      queueWriteChain = queueWriteChain
        .then(() => appStorage.saveQueueState({ queue, currentIndex }))
        .catch(() => {
          // ignore
        });
    }, 220)
  );
}

// Fisher-Yates 无重复洗牌袋：确保单轮随机中每首歌严格只播一次，跨轮首尾不连播同一首
let shuffleOrder: number[] = [];
let shuffleCursor = -1;
let shuffleQueueRef: MusicItem[] | null = null;

function resetShuffleDeck(): void {
  shuffleOrder = [];
  shuffleCursor = -1;
  shuffleQueueRef = null;
}

function buildShuffleOrder(length: number, startIndex?: number): number[] {
  const pool: number[] = [];
  for (let i = 0; i < length; i += 1) {
    if (i !== startIndex) {
      pool.push(i);
    }
  }
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  if (typeof startIndex === 'number' && startIndex >= 0 && startIndex < length) {
    return [startIndex, ...pool];
  }
  return pool;
}

function ensureShuffleDeck(queue: MusicItem[], currentIndex: number): void {
  const safeCurrent = Math.max(0, Math.min(currentIndex, queue.length - 1));
  if (
    shuffleQueueRef !== queue ||
    shuffleOrder.length !== queue.length ||
    shuffleCursor < 0 ||
    shuffleCursor >= shuffleOrder.length
  ) {
    shuffleOrder = buildShuffleOrder(queue.length, safeCurrent);
    shuffleCursor = 0;
    shuffleQueueRef = queue;
    return;
  }
  if (shuffleOrder[shuffleCursor] !== safeCurrent) {
    const foundAt = shuffleOrder.indexOf(safeCurrent);
    if (foundAt > shuffleCursor) {
      const nextPos = shuffleCursor + 1;
      const tmp = shuffleOrder[nextPos];
      shuffleOrder[nextPos] = shuffleOrder[foundAt];
      shuffleOrder[foundAt] = tmp;
      shuffleCursor = nextPos;
    } else if (foundAt >= 0) {
      shuffleCursor = foundAt;
    } else {
      shuffleOrder = buildShuffleOrder(queue.length, safeCurrent);
      shuffleCursor = 0;
    }
  }
}

function pickNextShuffleIndex(queue: MusicItem[], currentIndex: number): number {
  if (queue.length <= 1) return 0;
  ensureShuffleDeck(queue, currentIndex);
  if (shuffleCursor + 1 < shuffleOrder.length) {
    shuffleCursor += 1;
    return shuffleOrder[shuffleCursor];
  }
  const nextOrder = buildShuffleOrder(queue.length);
  if (nextOrder.length > 1 && nextOrder[0] === currentIndex) {
    const swapIdx = 1 + Math.floor(Math.random() * (nextOrder.length - 1));
    const tmp = nextOrder[0];
    nextOrder[0] = nextOrder[swapIdx];
    nextOrder[swapIdx] = tmp;
  }
  shuffleOrder = nextOrder;
  shuffleCursor = 0;
  shuffleQueueRef = queue;
  return shuffleOrder[0];
}

function pickPrevShuffleIndex(queue: MusicItem[], currentIndex: number): number {
  if (queue.length <= 1) return 0;
  ensureShuffleDeck(queue, currentIndex);
  if (shuffleCursor > 0) {
    shuffleCursor -= 1;
    return shuffleOrder[shuffleCursor];
  }
  shuffleCursor = shuffleOrder.length - 1;
  return shuffleOrder[shuffleCursor];
}

export const usePlayerStore = create<PlayerStoreState>((set, get) => {
  const clearPendingLyricTimer = (): void => {
    if (lyricDebounceTimer) {
      clearTimeout(lyricDebounceTimer);
      lyricDebounceTimer = null;
    }
  };

  const resolveLyricAsync = (
    track: MusicItem,
    loadToken: number,
    delayMs = 0
  ): void => {
    clearPendingLyricTimer();
    const run = () => {
      if (loadToken !== activeLoadToken) return;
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

    if (delayMs > 0) {
      lyricDebounceTimer = setTimeout(() => {
        lyricDebounceTimer = null;
        run();
      }, delayMs);
    } else {
      run();
    }
  };

  const loadAndPlayIndex = async (
    targetQueue: MusicItem[],
    targetIndex: number,
    autoPlay = true,
    restrictedSkipDepth = 0,
    isNaturalFinish = false
  ) => {
    const track = targetQueue[targetIndex];
    if (!track) return;

    // 必须在 set({ status: 'loading' }) 之前捕获切歌前真实播放状态，否则淡出条件永远为 false
    const prevState = get();
    const wasActivelyPlaying =
      !isNaturalFinish &&
      hasLoadedCurrentTrack &&
      prevState.status === 'playing' &&
      !prevState.errorMessage;
    const prevTrackForFade = prevState.currentTrack;

    const loadToken = ++activeLoadToken;
    pauseFadeToken += 1;
    cancelAllVolumeFades();
    resetScrobbleSession(loadToken);
    desiredPlaying = autoPlay;
    hasLoadedCurrentTrack = false;
    currentStreamNeedsRefresh = false;
    recoveryTokenId = loadToken;
    recoveryCountForToken = 0;
    lastRecoveryAtMs = 0;
    activeBackupUrls = [];
    activeBackupHeaders = undefined;
    triedBackupCursor = 0;
    triedCredentialRefresh = false;
    if (!autoPlay) {
      resetPlayCommandGrace();
      lastPausedAtMs = Date.now();
    } else {
      armPlayCommandGrace();
    }
    trackPrefetchCache.cancelScheduledPrefetch();

    const quality = useSettingsStore.getState().preferredQuality;
    activeQualityTier = quality;
    const cachedLyric = trackPrefetchCache.getCachedLyric(track);

    // 同步推进 currentIndex 与曲目状态（先于异步 stop），防止快速连点下一首被吞掉
    publishPlaybackClock(0, track.duration ?? 0);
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

    // 歌词走完全独立的异步任务，绝不阻塞音频直链起播！
    // 若 650ms 内连续快速切歌（如连按下一首/蓝牙连切），对中间被跳过的曲目延后 220ms 再拉歌词，零无效请求
    const nowSwitchMs = Date.now();
    const isRapidSkip =
      !isNaturalFinish &&
      lastTrackSwitchAtMs > 0 &&
      nowSwitchMs - lastTrackSwitchAtMs < RAPID_SKIP_WINDOW_MS;
    lastTrackSwitchAtMs = nowSwitchMs;

    if (!cachedLyric) {
      resolveLyricAsync(
        track,
        loadToken,
        isRapidSkip ? RAPID_SKIP_LYRIC_DEBOUNCE_MS : 0
      );
    } else {
      clearPendingLyricTimer();
    }

    // 切歌淡出与新歌直链拉取并行启动：旧歌丝滑渐弱的同时新歌直链已在路上，兼顾听感与秒切响应
    const cachedMedia = autoPlay ? trackPrefetchCache.getCachedMedia(track, quality) : null;
    const prefetchedMediaPromise = !autoPlay
      ? null
      : cachedMedia
        ? Promise.resolve({
            ok: true as const,
            data: cachedMedia,
            pluginId: track.pluginId,
            error: undefined as string | undefined,
          })
        : pluginManager.safeGetMediaSource(track, quality);

    const fadeSec = useSettingsStore.getState().crossfadeDurationSec ?? 0;
    if (isAppInForeground() && fadeSec > 0 && wasActivelyPlaying) {
      const fadeOutMs = Math.min(650, Math.max(200, Math.round(fadeSec * 500)));
      const curVol = computeNormalizedVolume(
        prevTrackForFade,
        useSettingsStore.getState().loudnessNormalization
      );
      const outRamp = startVolumeRamp(
        (v) => audioService.setVolume(v),
        curVol,
        0.005,
        fadeOutMs,
        'fadeOut'
      );
      activeVolumeRamp = outRamp;
      await outRamp.promise;
      if (activeVolumeRamp === outRamp) {
        activeVolumeRamp = null;
      }
      if (loadToken !== activeLoadToken) return;
    }
    if (isNaturalFinish) {
      // 自然播完切下一首时旧曲目已停在 EOF，不调用 stop() 销毁播放器，
      // 保持 ExoPlayer 实例与 Android AudioFocus 持续不断开，杜绝后台自动切歌音量被系统压低。
    } else if (!isAppInForeground() && autoPlay) {
      // 后台通知栏/蓝牙耳机主动切歌：仅暂停静音而不销毁实例，持续保活 AudioFocus
      await audioService.pause();
    } else {
      await audioService.stop();
    }
    if (loadToken !== activeLoadToken) return;

    if (!autoPlay) return;

    const fetchFreshSource = async (forceCredentialRefresh: boolean) => {
      trackPrefetchCache.invalidateMedia(track);
      await useAccountVaultStore
        .getState()
        .ensureFreshCredential(track.pluginId, forceCredentialRefresh)
        .catch(() => false);
      if (loadToken !== activeLoadToken) return null;
      const freshRes = await pluginManager.safeGetMediaSource(track, quality);
      usePluginStore.getState().syncFromManager();
      return freshRes;
    };

    let mediaRes = await prefetchedMediaPromise!;

    if (!cachedMedia) {
      usePluginStore.getState().syncFromManager();
    }

    // 若用户已快速切到下一首，忽略过期请求
    if (loadToken !== activeLoadToken) return;

    // 后台久置唤醒时首次取链可能因连接池断链或凭据临期失败，自动续签并重试 1 次
    if (!mediaRes || !mediaRes.ok || !mediaRes.data) {
      const hintExpired = /过期|登录|失效|401|403|1000|104400/.test(
        mediaRes?.error ?? ''
      );
      const retried = await fetchFreshSource(hintExpired);
      if (loadToken !== activeLoadToken) return;
      if (retried) {
        mediaRes = retried;
      }
    }

    if (!mediaRes || !mediaRes.ok || !mediaRes.data) {
      const errMsg = mediaRes?.error || '无法获取音频流地址';
      // 自动切下一首时若遇到 VIP / VPN 版权受限曲目，自动跳过到下一首可播曲目（最多连跳 5 首）
      if (
        autoPlay &&
        restrictedSkipDepth > 0 &&
        restrictedSkipDepth <= MAX_CONSECUTIVE_RESTRICTED_SKIPS &&
        targetQueue.length > 1 &&
        isRestrictedTrackError(errMsg)
      ) {
        const mode = get().playMode;
        const skipNextIndex =
          mode === 'shuffle'
            ? pickNextShuffleIndex(targetQueue, targetIndex)
            : (targetIndex + 1) % targetQueue.length;
        await loadAndPlayIndex(
          targetQueue,
          skipNextIndex,
          true,
          restrictedSkipDepth + 1
        );
        return;
      }

      desiredPlaying = false;
      set({
        status: 'error',
        errorMessage: isRestrictedTrackError(errMsg)
          ? `${errMsg}（若开启了 VPN 请尝试关闭或切回国内直连）`
          : errMsg,
      });
      return;
    }

    if (!cachedMedia) {
      trackPrefetchCache.setCachedMedia(track, quality, mediaRes.data);
    }

    const loadResolvedSource = async (source: typeof mediaRes.data) => {
      audioService.setLooping(get().playMode === 'loop');
      currentStreamIsRemote = /^https?:\/\//i.test(source.url.trim());
      activeBackupUrls = Array.isArray(source.backupUrls)
        ? source.backupUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        : [];
      activeBackupHeaders = source.headers;
      triedBackupCursor = 0;
      if (desiredPlaying) {
        armPlayCommandGrace();
      }
      await audioService.load({
        track,
        source,
        autoPlay: desiredPlaying,
      });
    };

    try {
      const settingsSnap = useSettingsStore.getState();
      const targetVolume = computeNormalizedVolume(track, settingsSnap.loudnessNormalization);
      const rawFadeMs = desiredPlaying
        ? Math.round((settingsSnap.crossfadeDurationSec ?? 0) * 1000)
        : 0;
      // 核心保护：仅在前台才启动渐入；后台切下一首永远直接设满目标音量，彻底杜绝后台 JS 定时器挂起导致音量卡死在低位
      const shouldFadeIn = rawFadeMs > 0 && isAppInForeground();
      const startVol = 0.015;
      if (shouldFadeIn) {
        await audioService.setVolume(startVol);
      } else {
        await audioService.setVolume(targetVolume);
      }
      await loadResolvedSource(mediaRes.data);
      if (loadToken !== activeLoadToken) return;
      hasLoadedCurrentTrack = true;
      currentStreamNeedsRefresh = false;
      if (shouldFadeIn && desiredPlaying) {
        // 延后到音频真正缓冲完毕并出声（playbackStatusUpdate 报告 isPlaying && positionMs > 0）那一刻才开跑淡入，
        // 避免远程流缓冲期间淡入计时提前跑完导致用户听不到渐入效果
        if (!isAppInForeground()) {
          await audioService.setVolume(targetVolume);
        } else {
          clearPendingFadeIn();
          pendingFadeIn = {
            loadToken,
            startVolume: startVol,
            targetVolume,
            durationMs: rawFadeMs,
            fallbackTimer: unrefTimer(
              setTimeout(() => {
                triggerPendingFadeInNow(loadToken);
              }, 1600)
            ),
          };
        }
      } else if (desiredPlaying) {
        await audioService.setVolume(targetVolume);
      }
      set({
        status: desiredPlaying ? 'playing' : 'paused',
        errorMessage: null,
      });
      if (desiredPlaying) {
        useRecentPlayedStore.getState().recordTrack(track);
        reportTrackStartIfNeeded(track, get().durationMs || track.duration || 0);
      }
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
      // 若命中过旧的缓存直链导致起播失败，立刻失效缓存拉取新直链重试 1 次
      if (cachedMedia && desiredPlaying) {
        try {
          const freshRes = await fetchFreshSource(false);
          if (loadToken !== activeLoadToken) return;
          if (freshRes?.ok && freshRes.data) {
            trackPrefetchCache.setCachedMedia(track, quality, freshRes.data);
            await loadResolvedSource(freshRes.data);
            if (loadToken !== activeLoadToken) return;
            hasLoadedCurrentTrack = true;
            currentStreamNeedsRefresh = false;
            set({
              status: desiredPlaying ? 'playing' : 'paused',
              errorMessage: null,
            });
            if (desiredPlaying) {
              useRecentPlayedStore.getState().recordTrack(track);
              reportTrackStartIfNeeded(track, get().durationMs || track.duration || 0);
            }
            syncAndroidMediaNotification({
              track,
              isPlaying: desiredPlaying,
              positionMs: 0,
              durationMs: get().durationMs || track.duration || 0,
              force: true,
            });
            return;
          }
        } catch {
          // 继续落入错误处理
        }
      }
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
    pauseFadeToken += 1;
    cancelAllVolumeFades();
    resetScrobbleSession(loadToken);
    desiredPlaying = true;
    hasLoadedCurrentTrack = false;
    currentStreamNeedsRefresh = false;
    recoveryTokenId = loadToken;
    recoveryCountForToken = 0;
    lastRecoveryAtMs = 0;

    const replayTargetVol = computeNormalizedVolume(
      track,
      useSettingsStore.getState().loudnessNormalization
    );
    await audioService.setVolume(replayTargetVol);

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
      currentStreamIsRemote = /^https?:\/\//i.test(mediaRes.data.url.trim());
      armPlayCommandGrace();
      await audioService.load({
        track,
        source: mediaRes.data,
        autoPlay: true,
      });
      if (loadToken !== activeLoadToken) return true;
      hasLoadedCurrentTrack = true;
      currentStreamNeedsRefresh = false;
      set({
        status: desiredPlaying ? 'playing' : 'paused',
        positionMs: 0,
        errorMessage: null,
      });
      if (desiredPlaying) {
        reportTrackStartIfNeeded(track, get().durationMs || track.duration || 0);
      }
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

    registerSleepTimerExpireHandler(async () => {
      const cur = get();
      if (!desiredPlaying && cur.status !== 'playing') return;
      desiredPlaying = false;
      resetPlayCommandGrace();
      lastPausedAtMs = Date.now();
      activeVolumeRamp?.cancel();
      const curVol = computeNormalizedVolume(
        cur.currentTrack,
        useSettingsStore.getState().loudnessNormalization
      );
      const ramp = startVolumeRamp(
        (v) => audioService.setVolume(v),
        curVol,
        0.005,
        isAppInForeground() ? 650 : 0,
        'fadeOut'
      );
      activeVolumeRamp = ramp;
      await ramp.promise;
      if (activeVolumeRamp !== ramp || desiredPlaying) return;
      activeVolumeRamp = null;
      await audioService.pause();
      await audioService.setVolume(curVol);
      set({ status: 'paused' });
      if (cur.currentTrack) {
        syncAndroidMediaNotification({
          track: cur.currentTrack,
          isPlaying: false,
          positionMs: getPlaybackClock().positionMs,
          durationMs: getPlaybackClock().durationMs || cur.durationMs,
          force: true,
        });
      }
    });

    // 清理热更新前遗留的旧闭包监听器，彻底杜绝旧 playMode 幽灵切歌
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_PROGRESS__?.();
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_ERROR__?.();
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_NOTIF__?.();
    globalPlayerEvents.__TABLET_MUSIC_UNSUB_APPSTATE__?.();

    // 监听前后台切换：后台静默超过 90 秒后回到前台，主动清空过期的预取直链并标记当前暂停流需换新直链
    if (AppState && typeof AppState.addEventListener === 'function') {
      const appStateSub = AppState.addEventListener(
        'change',
        (nextAppState: AppStateStatus) => {
          if (nextAppState === 'background' || nextAppState === 'inactive') {
            appInBackground = true;
            // 切到后台立刻完成所有进行中/待触发的淡入，杜绝 JS 定时器在后台被节流冻结导致音量长期偏小
            flushFadeInForBackground();
            if (lastBackgroundAtMs === 0) {
              lastBackgroundAtMs = Date.now();
            }
          } else if (nextAppState === 'active') {
            appInBackground = false;
            useSleepTimerStore.getState().checkExpiredNow();
            const awayMs =
              lastBackgroundAtMs > 0 ? Date.now() - lastBackgroundAtMs : 0;
            lastBackgroundAtMs = 0;
            // 回到前台顺手校准一次目标音量（若无活跃淡入淡出）
            const activeCur = get();
            if (
              desiredPlaying &&
              activeCur.currentTrack &&
              activeCur.status === 'playing' &&
              !activeVolumeRamp &&
              !pendingFadeIn
            ) {
              const normVol = computeNormalizedVolume(
                activeCur.currentTrack,
                useSettingsStore.getState().loudnessNormalization
              );
              void audioService.setVolume(normVol);
            }
            if (awayMs >= BACKGROUND_CACHE_FLUSH_MS) {
              trackPrefetchCache.clearMediaCache();
              const cur = get();
              if (cur.currentTrack && currentStreamIsRemote && cur.status !== 'playing') {
                currentStreamNeedsRefresh = true;
              }
              if (cur.currentTrack) {
                void useAccountVaultStore
                  .getState()
                  .ensureFreshCredential(cur.currentTrack.pluginId, false)
                  .catch(() => false);
              }
            }
          }
        }
      );
      globalPlayerEvents.__TABLET_MUSIC_UNSUB_APPSTATE__ = () => {
        try {
          appStateSub.remove();
        } catch {
          // ignore
        }
      };
    }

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
          case 'cycleMode':
            void currentState.cyclePlayMode();
            break;
          case 'dismiss':
            desiredPlaying = false;
            resetPlayCommandGrace();
            lastPausedAtMs = Date.now();
            void audioService.pause();
            set({ status: 'paused' });
            clearAndroidMediaNotification();
            break;
          case 'seek':
            void currentState.seekTo(event.positionMs);
            break;
        }
      });

    globalPlayerEvents.__TABLET_MUSIC_UNSUB_PROGRESS__ = audioService.subscribeProgress((snapshot) => {
      const state = get();
      if (!state.currentTrack) return;

      const nowMs = Date.now();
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

      if (snapshot.isPlaying) {
        observedPlayingForToken = true;
        externalPauseStreakStartMs = 0;
      }

      // 监听外部音频焦点打断（如微信语音/短视频/B站抢占焦点导致底层播放自动暂停）：
      // 1) 起播宽限期（1.8s）内尚未观察到真正出声前，绝不把底层初始空状态误判为外部失焦；
      // 2) 需连续维持 >= 400ms 非播放非缓冲态才确认为真正外部失焦，防止单帧抖动误杀播放；
      // 3) 排除曲目最后 1.2 秒自然结束过渡帧，避免误判导致 didJustFinish 无法自动切下一首。
      const nearTrackEnd =
        nextDurationMs > 1500 && snapshot.positionMs >= nextDurationMs - 1200;
      const inPlayGrace = nowMs < playCommandGraceUntilMs;
      const waitingInitialStart = !observedPlayingForToken && inPlayGrace;

      if (
        desiredPlaying &&
        !waitingInitialStart &&
        state.status === 'playing' &&
        !snapshot.isPlaying &&
        !snapshot.isBuffering &&
        !snapshot.didJustFinish &&
        !nearTrackEnd
      ) {
        if (externalPauseStreakStartMs === 0) {
          externalPauseStreakStartMs = nowMs;
        } else if (nowMs - externalPauseStreakStartMs >= EXTERNAL_PAUSE_CONFIRM_MS) {
          externalPauseStreakStartMs = 0;
          desiredPlaying = false;
          resetPlayCommandGrace();
          lastPausedAtMs = nowMs;
        }
      } else {
        externalPauseStreakStartMs = 0;
        if (
          !desiredPlaying &&
          snapshot.isPlaying &&
          nowMs - lastPausedAtMs >= PAUSE_LOCK_WINDOW_MS
        ) {
          // 仅在显式暂停锁窗外才允许外部系统恢复同步 desiredPlaying，杜绝暂停后迟到杂帧反弹复活
          desiredPlaying = true;
          observedPlayingForToken = true;
        }
      }

      const nextStatus: PlaybackStatus = !desiredPlaying
        ? 'paused'
        : snapshot.isBuffering
          ? 'buffering'
          : snapshot.isPlaying
            ? 'playing'
            : waitingInitialStart || externalPauseStreakStartMs > 0
              ? state.status === 'loading' || state.status === 'buffering'
                ? state.status
                : 'playing'
              : state.status === 'loading'
                ? 'loading'
                : 'paused';

      // 稳态播放期间仅通过独立 playbackClock 广播高频进度（主 Store 保持 0 次 set()）；
      // 仅当播放状态或总时长变化时才更新主 Store。
      publishPlaybackClock(snapshot.positionMs, nextDurationMs);

      // 音频真正开始缓冲完毕并出声时，才触发挂起的前台淡入；并用原生 80ms 帧顺手推进音量曲线防定时器抖动
      if (
        pendingFadeIn &&
        desiredPlaying &&
        snapshot.isPlaying &&
        !snapshot.isBuffering &&
        snapshot.positionMs > 0
      ) {
        triggerPendingFadeInNow(activeLoadToken);
      }
      if (activeVolumeRamp) {
        activeVolumeRamp.tick();
      }
      // 后台播放期间依赖原生 80ms 进度心跳（不会被省电策略冻结）每秒兜底检查一次睡眠定时器到期
      if (nowMs - lastSleepCheckWallMs >= 1000) {
        lastSleepCheckWallMs = nowMs;
        useSleepTimerStore.getState().checkExpiredNow();
      }

      if (
        nextDurationMs !== state.durationMs ||
        nextStatus !== state.status
      ) {
        set({
          positionMs: snapshot.positionMs,
          durationMs: nextDurationMs,
          status: nextStatus,
        });
      }

      // 从缓冲/加载真正进入播放态时强制刷新一次原生 MediaSession，
      // 确保自研 MediaSession 晚于 expo-audio 内置 Media3 会话更新 STATE_PLAYING，稳稳持有蓝牙按键焦点
      const enteredPlayingState =
        state.status !== 'playing' && nextStatus === 'playing' && desiredPlaying;

      syncAndroidMediaNotification({
        track: state.currentTrack,
        isPlaying:
          desiredPlaying &&
          (nextStatus === 'playing' ||
            nextStatus === 'loading' ||
            nextStatus === 'buffering'),
        positionMs: snapshot.positionMs,
        durationMs: nextDurationMs,
        force: enteredPlayingState,
      });

      const effectiveDurationMs = nextDurationMs || state.currentTrack.duration || 0;
      if (snapshot.isPlaying && !snapshot.isBuffering && desiredPlaying) {
        if (scrobbleSessionToken !== activeLoadToken) {
          resetScrobbleSession(activeLoadToken);
        }
        reportTrackStartIfNeeded(state.currentTrack, effectiveDurationMs);
        const now = Date.now();
        const posDelta = snapshot.positionMs - scrobbleLastPosMs;
        if (posDelta > 0 && posDelta <= 10_000) {
          scrobbleAccumulatedMs += posDelta;
        } else if (scrobbleLastWallMs > 0) {
          scrobbleAccumulatedMs += Math.min(3_000, Math.max(0, now - scrobbleLastWallMs));
        }
        scrobbleLastPosMs = snapshot.positionMs;
        scrobbleLastWallMs = now;

        const thresholdMs =
          effectiveDurationMs > 0 && effectiveDurationMs < SCROBBLE_SHORT_TRACK_LIMIT_MS
            ? Math.max(SCROBBLE_SHORT_TRACK_MIN_MS, Math.floor(effectiveDurationMs * 0.7))
            : SCROBBLE_THRESHOLD_MS;
        if (scrobbleAccumulatedMs >= thresholdMs) {
          reportTrackCompleteIfNeeded(state.currentTrack, effectiveDurationMs, 'threshold');
        }
      } else {
        scrobbleLastWallMs = 0;
        if (!snapshot.isPlaying && !snapshot.isBuffering) {
          scrobbleLastPosMs = snapshot.positionMs;
        }
      }

      if (snapshot.didJustFinish && desiredPlaying) {
        reportTrackCompleteIfNeeded(state.currentTrack, effectiveDurationMs, 'finish');
        if (useSleepTimerStore.getState().consumeEndOfTrack()) {
          desiredPlaying = false;
          lastPausedAtMs = Date.now();
          void audioService.pause();
          set({ status: 'paused' });
          syncAndroidMediaNotification({
            track: state.currentTrack,
            isPlaying: false,
            positionMs: effectiveDurationMs,
            durationMs: effectiveDurationMs,
            force: true,
          });
          return;
        }
        const mode = get().playMode;
        if (mode === 'loop') {
          void replayCurrentTrack();
        } else {
          const { queue, currentIndex } = get();
          if (queue.length > 0) {
            const nextIndex =
              mode === 'shuffle' && queue.length > 1
                ? pickNextShuffleIndex(queue, currentIndex)
                : (currentIndex + 1) % queue.length;
            // 自然播完自动切下一首：启用受限曲目自动跳过（restrictedSkipDepth = 1），跳过无意义的旧歌淡出
            void loadAndPlayIndex(queue, nextIndex, true, 1, true);
          }
        }
      }
    });

    globalPlayerEvents.__TABLET_MUSIC_UNSUB_ERROR__ = audioService.subscribeError((error) => {
      hasLoadedCurrentTrack = false;
      const state = get();
      const track = state.currentTrack;
      const errToken = activeLoadToken;
      const now = Date.now();

      if (recoveryTokenId !== errToken) {
        recoveryTokenId = errToken;
        recoveryCountForToken = 0;
        lastRecoveryAtMs = 0;
        triedBackupCursor = 0;
        triedCredentialRefresh = false;
      }

      const hasBackupNode = triedBackupCursor < activeBackupUrls.length;
      const nextLowerQuality = getNextLowerQuality(activeQualityTier);
      const canCredentialRetry =
        !triedCredentialRefresh || now - lastRecoveryAtMs >= 3000;

      // 自愈阶梯（最多 6 次）：
      // 1) 优先立即切换同一音质下的备用 CDN 节点（无 3s 冷却）
      // 2) 备用节点耗尽后立即降级音质（lossless -> high -> standard，无 3s 冷却）
      // 3) 降至 standard 后再尝试续签凭据并重取直链（兼顾后台久置断流恢复）
      const canRecover =
        Boolean(track) &&
        desiredPlaying &&
        recoveryCountForToken < MAX_RECOVERY_ATTEMPTS &&
        (hasBackupNode || Boolean(nextLowerQuality) || canCredentialRetry);

      if (track && canRecover) {
        recoveryCountForToken += 1;
        const clockNow = getPlaybackClock();
        const curDur = clockNow.durationMs > 0 ? clockNow.durationMs : state.durationMs;
        const curPos = clockNow.positionMs > 0 ? clockNow.positionMs : state.positionMs;
        // 若报错发生在曲目临近结尾（如回绕瞬间），直接从 00:00 重播，避免 seek 回结尾再次崩溃
        const nearEnd = curDur > 0 && curPos >= curDur - 3000;
        const resumePositionMs = nearEnd ? 0 : curPos;
        set({ status: 'buffering', errorMessage: null });

        void (async () => {
          try {
            // 阶梯 1：切换备用 CDN 节点
            if (hasBackupNode) {
              const nextUrl = activeBackupUrls[triedBackupCursor];
              triedBackupCursor += 1;
              if (nextUrl && errToken === activeLoadToken && desiredPlaying) {
                currentStreamIsRemote = /^https?:\/\//i.test(nextUrl.trim());
                currentStreamNeedsRefresh = false;
                armPlayCommandGrace();
                await audioService.load({
                  track,
                  source: { url: nextUrl, headers: activeBackupHeaders },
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
            }

            // 阶梯 2：自动降低音质重取直链（lossless -> high -> standard）
            let targetQuality: 'lossless' | 'high' | 'standard' = activeQualityTier;
            let forceRefreshCred = false;
            if (nextLowerQuality) {
              targetQuality = nextLowerQuality;
              activeQualityTier = nextLowerQuality;
              activeBackupUrls = [];
              triedBackupCursor = 0;
            } else {
              // 阶梯 3：刷新登录凭据后重取当前（standard）直链
              triedCredentialRefresh = true;
              lastRecoveryAtMs = now;
              forceRefreshCred = true;
            }

            trackPrefetchCache.invalidateMedia(track);
            await useAccountVaultStore
              .getState()
              .ensureFreshCredential(track.pluginId, forceRefreshCred)
              .catch(() => false);
            if (errToken !== activeLoadToken || !desiredPlaying) return;

            const retryRes = await pluginManager.safeGetMediaSource(track, targetQuality);
            usePluginStore.getState().syncFromManager();
            if (errToken !== activeLoadToken || !desiredPlaying) return;

            if (retryRes.ok && retryRes.data) {
              trackPrefetchCache.setCachedMedia(track, targetQuality, retryRes.data);
              currentStreamIsRemote = /^https?:\/\//i.test(retryRes.data.url.trim());
              currentStreamNeedsRefresh = false;
              activeBackupUrls = Array.isArray(retryRes.data.backupUrls)
                ? retryRes.data.backupUrls.filter(
                    (u): u is string => typeof u === 'string' && u.trim().length > 0
                  )
                : [];
              activeBackupHeaders = retryRes.data.headers;
              triedBackupCursor = 0;
              armPlayCommandGrace();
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
            errorMessage: formatPlaybackFailureMessage(
              error.message,
              currentStreamIsRemote
            ),
          });
        })();
        return;
      }

      desiredPlaying = false;
      set({
        status: 'error',
        errorMessage: formatPlaybackFailureMessage(
          error.message,
          currentStreamIsRemote
        ),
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
        await Promise.all([
          audioService.init(),
          trackPrefetchCache.hydrateL2(),
        ]);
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
      const nextQueue = tracks === get().queue ? tracks : [...tracks];
      await loadAndPlayIndex(nextQueue, safeIndex, true);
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
      const clockSnap = getPlaybackClock();
      const latestPos = clockSnap.positionMs > 0 ? clockSnap.positionMs : state.positionMs;
      const latestDur = clockSnap.durationMs > 0 ? clockSnap.durationMs : state.durationMs;

      if (
        state.status === 'playing' ||
        state.status === 'loading' ||
        state.status === 'buffering'
      ) {
        const wasPlayingAudio = state.status === 'playing' && hasLoadedCurrentTrack;
        desiredPlaying = false;
        resetPlayCommandGrace();
        lastPausedAtMs = Date.now();
        const myPauseToken = ++pauseFadeToken;
        cancelAllVolumeFades();

        const settingsSnap = useSettingsStore.getState();
        const fadeSec = settingsSnap.crossfadeDurationSec ?? 0;
        const targetVol = computeNormalizedVolume(
          state.currentTrack,
          settingsSnap.loudnessNormalization
        );

        // 先立即响应暂停 UI 与通知栏，点击手感零延迟
        set({ status: 'paused', positionMs: latestPos, durationMs: latestDur });
        syncAndroidMediaNotification({
          track: state.currentTrack,
          isPlaying: false,
          positionMs: latestPos,
          durationMs: latestDur,
          force: true,
        });

        if (wasPlayingAudio && fadeSec > 0 && isAppInForeground()) {
          const pauseFadeMs = Math.min(450, Math.max(200, Math.round(fadeSec * 500)));
          const outRamp = startVolumeRamp(
            (v) => audioService.setVolume(v),
            targetVol,
            0.005,
            pauseFadeMs,
            'fadeOut'
          );
          activeVolumeRamp = outRamp;
          await outRamp.promise;
          if (activeVolumeRamp === outRamp) {
            activeVolumeRamp = null;
          }
          // 淡出期间若用户又点了继续播放或切歌，立刻放弃暂停
          if (desiredPlaying || myPauseToken !== pauseFadeToken) {
            return;
          }
          await audioService.pause();
          await audioService.setVolume(targetVol);
        } else {
          await audioService.pause();
          await audioService.setVolume(targetVol);
        }
      } else if (hasLoadedCurrentTrack) {
        const pausedTooLong =
          currentStreamIsRemote &&
          (currentStreamNeedsRefresh ||
            (lastPausedAtMs > 0 && Date.now() - lastPausedAtMs >= IDLE_STREAM_REFRESH_MS));

        if (pausedTooLong) {
          // 后台/暂停静置过久：直接原位换新签名直链并续播到原进度，避开已断流的老 TCP/过期 vkey
          const resumePos = latestPos;
          trackPrefetchCache.invalidateMedia(state.currentTrack);
          await loadAndPlayIndex(state.queue, state.currentIndex, true);
          if (resumePos > 1000 && get().status === 'playing') {
            await audioService.seekTo(resumePos).catch(() => {});
            publishPlaybackClock(resumePos, get().durationMs || latestDur);
            set({ positionMs: resumePos });
          }
          return;
        }

        desiredPlaying = true;
        armPlayCommandGrace();
        pauseFadeToken += 1;
        cancelAllVolumeFades();

        const settingsSnap = useSettingsStore.getState();
        const fadeSec = settingsSnap.crossfadeDurationSec ?? 0;
        const targetVol = computeNormalizedVolume(
          state.currentTrack,
          settingsSnap.loudnessNormalization
        );

        set({ status: 'playing', positionMs: latestPos, durationMs: latestDur });
        syncAndroidMediaNotification({
          track: state.currentTrack,
          isPlaying: true,
          positionMs: latestPos,
          durationMs: latestDur,
          force: true,
        });

        if (fadeSec > 0 && isAppInForeground()) {
          const resumeFadeMs = Math.min(900, Math.max(250, Math.round(fadeSec * 1000)));
          await audioService.setVolume(0.02);
          await audioService.play();
          const inRamp = startVolumeRamp(
            (v) => audioService.setVolume(v),
            0.02,
            targetVol,
            resumeFadeMs,
            'fadeIn'
          );
          activeVolumeRamp = inRamp;
          void inRamp.promise.then(() => {
            if (activeVolumeRamp === inRamp) {
              activeVolumeRamp = null;
            }
          });
        } else {
          await audioService.setVolume(targetVol);
          await audioService.play();
        }
      } else {
        // 首次恢复队列、出错态重试或尚未加载过该曲目时，清掉可能过期的缓存直链并重新拉取起播
        const resumePos = state.status === 'error' ? latestPos : 0;
        trackPrefetchCache.invalidateMedia(state.currentTrack);
        await loadAndPlayIndex(state.queue, state.currentIndex, true);
        if (resumePos > 1000 && get().status === 'playing') {
          await audioService.seekTo(resumePos).catch(() => {});
          publishPlaybackClock(resumePos, get().durationMs || latestDur);
          set({ positionMs: resumePos });
        }
      }
    },

    next: async () => {
      const { queue, currentIndex, playMode } = get();
      if (queue.length === 0) return;

      const nextIndex =
        playMode === 'shuffle' && queue.length > 1
          ? pickNextShuffleIndex(queue, currentIndex)
          : (currentIndex + 1) % queue.length;

      await loadAndPlayIndex(queue, nextIndex, true);
    },

    previous: async (forcePrevious = false) => {
      const { queue, currentIndex, positionMs, playMode } = get();
      if (queue.length === 0) return;

      const latestPos = Math.max(positionMs, getPlaybackClock().positionMs);
      // 通知栏/蓝牙直接切上一首时立即切曲；播放页内若已播放超过 5 秒，优先回到当前曲目开头
      if (!forcePrevious && latestPos > 5000) {
        await get().seekTo(0);
        return;
      }

      const prevIndex =
        playMode === 'shuffle' && queue.length > 1
          ? pickPrevShuffleIndex(queue, currentIndex)
          : (currentIndex - 1 + queue.length) % queue.length;
      await loadAndPlayIndex(queue, prevIndex, true);
    },

    seekTo: async (positionMs) => {
      const { durationMs, playMode, currentTrack, status } = get();
      const effectiveDur =
        getPlaybackClock().durationMs > 0 ? getPlaybackClock().durationMs : durationMs;
      const clamped = Math.max(
        0,
        effectiveDur > 0 ? Math.min(positionMs, effectiveDur) : positionMs
      );
      // 单曲循环下用户把进度条直接拖到最末尾（距结尾 <= 250ms）时，平滑重播当前曲目而非撞向 EOF 报错
      if (
        playMode === 'loop' &&
        desiredPlaying &&
        effectiveDur > 1000 &&
        clamped >= effectiveDur - 250
      ) {
        await replayCurrentTrack();
        return;
      }
      publishPlaybackClock(clamped, effectiveDur);
      set({ positionMs: clamped, durationMs: effectiveDur });
      await audioService.seekTo(clamped);
      if (currentTrack) {
        syncAndroidMediaNotification({
          track: currentTrack,
          isPlaying: desiredPlaying && status !== 'paused',
          positionMs: clamped,
          durationMs: effectiveDur,
          force: true,
        });
      }
    },

    cyclePlayMode: async () => {
      const order: PlayMode[] = ['sequence', 'loop', 'shuffle'];
      const current = get().playMode;
      const nextMode = order[(order.indexOf(current) + 1) % order.length];
      audioService.setLooping(nextMode === 'loop');
      if (nextMode === 'shuffle') {
        resetShuffleDeck();
      }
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

    addTracksToQueue: async (tracks) => {
      const { queue, currentIndex } = get();
      const existingKeys = new Set(queue.map((item) => `${item.pluginId}::${item.id}`));
      const toAdd = tracks.filter((t) => !existingKeys.has(`${t.pluginId}::${t.id}`));
      if (toAdd.length === 0) return 0;
      const nextQueue = [...queue, ...toAdd];
      set({ queue: nextQueue });
      await appStorage.saveQueueState({ queue: nextQueue, currentIndex });
      return toAdd.length;
    },

    insertNextInQueue: async (tracks) => {
      if (tracks.length === 0) return 0;
      const { queue, currentIndex } = get();
      if (queue.length === 0 || currentIndex < 0) {
        await get().playQueue(tracks, 0);
        return tracks.length;
      }
      const incomingKeys = new Set(tracks.map((t) => `${t.pluginId}::${t.id}`));
      const head = queue.slice(0, currentIndex + 1);
      const tail = queue
        .slice(currentIndex + 1)
        .filter((item) => !incomingKeys.has(`${item.pluginId}::${item.id}`));
      const headKeys = new Set(head.map((item) => `${item.pluginId}::${item.id}`));
      const filteredIncoming = tracks.filter((t) => !headKeys.has(`${t.pluginId}::${t.id}`));
      const nextQueue = [...head, ...filteredIncoming, ...tail];
      set({ queue: nextQueue });
      await appStorage.saveQueueState({ queue: nextQueue, currentIndex });
      return filteredIncoming.length;
    },

    removeFromQueue: async (index) => {
      const { queue, currentIndex } = get();
      if (index < 0 || index >= queue.length) return;

      const nextQueue = queue.filter((_, idx) => idx !== index);
      if (nextQueue.length === 0) {
        // 递增 activeLoadToken 并复位播放意图，彻底阻断加载中残留任务起播幽灵音频
        activeLoadToken += 1;
        pauseFadeToken += 1;
        cancelAllVolumeFades();
        desiredPlaying = false;
        hasLoadedCurrentTrack = false;
        resetShuffleDeck();
        currentStreamNeedsRefresh = false;
        recoveryTokenId = -1;
        recoveryCountForToken = 0;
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

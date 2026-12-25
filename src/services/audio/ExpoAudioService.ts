import { isRunningInExpoGo } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus,
} from 'expo-audio';
import type {
  AudioErrorListener,
  AudioLoadInput,
  AudioProgressListener,
  IAudioService,
} from '@/types/player';

interface GlobalAudioTracker {
  __TABLET_MUSIC_ACTIVE_PLAYER__?: AudioPlayer | null;
}

const globalAudio = globalThis as unknown as GlobalAudioTracker;

/**
 * 可靠判定当前是否运行在 Expo Go 客户端中：
 * Android 上 expo-constants 原生模块默认可能返回 executionEnvironment='bare'，
 * 因此优先使用 expo 官方的 isRunningInExpoGo()，并用 appOwnership / expoVersion 兜底。
 */
function isRunningInExpoGoClient(): boolean {
  try {
    if (isRunningInExpoGo()) return true;
  } catch {
    // ignore
  }
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo' ||
    Boolean(Constants.expoVersion)
  );
}

/**
 * 第一阶段音频服务实现（基于 Expo Go SDK 58 原生内置的 expo-audio）：
 * - 切歌时严格暂停并释放旧原生 AudioPlayer 实例（同时清理热更新遗留句柄），彻底杜绝多音轨重合
 * - 使用单调递增 loadSeq + 暂停意图锁，确保快速切歌或在加载中途点暂停时行为 100% 确定
 */
export class ExpoAudioService implements IAudioService {
  readonly engineName = 'expo-audio';

  private player: AudioPlayer | null = null;
  private statusSubscription: { remove: () => void } | null = null;
  private progressListeners = new Set<AudioProgressListener>();
  private errorListeners = new Set<AudioErrorListener>();
  private initialized = false;
  private loadSeq = 0;
  private lastPositionMs = 0;
  private lastDurationMs = 0;
  private fallbackDurationMs = 0;
  private finishEmitted = false;
  private lastErrorText: string | null = null;
  private pausedByUser = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    const isExpoGo = isRunningInExpoGoClient();
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        // Expo Go 未注入自定义前台媒体服务，仅在独立 APK / Development Build 下开启后台服务绑定
        shouldPlayInBackground: !isExpoGo,
        interruptionMode: 'doNotMix',
        allowsRecording: false,
        shouldRouteThroughEarpiece: false,
      });
    } catch {
      // 在 Web 预览或受限环境中允许降级忽略 AudioMode 配置异常
    }
    this.initialized = true;
  }

  private releaseCurrentPlayer(): void {
    this.statusSubscription?.remove();
    this.statusSubscription = null;

    const toRelease = this.player ?? globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__;
    this.player = null;
    globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__ = null;

    if (toRelease) {
      try {
        toRelease.pause();
      } catch {
        // ignore
      }
      if (!isRunningInExpoGoClient()) {
        try {
          toRelease.clearLockScreenControls();
        } catch {
          // ignore
        }
      }
      try {
        toRelease.remove();
      } catch {
        // ignore
      }
    }
  }

  private handleStatusUpdate(seq: number, player: AudioPlayer, status: AudioStatus): void {
    // 严格忽略已销毁/过期的旧播放器事件
    if (seq !== this.loadSeq || this.player !== player) return;

    const positionMs = Math.max(0, Math.round((status.currentTime || 0) * 1000));
    const reportedDurationMs = Math.max(0, Math.round((status.duration || 0) * 1000));
    const durationMs = reportedDurationMs > 0 ? reportedDurationMs : this.fallbackDurationMs;

    this.lastPositionMs = positionMs;
    this.lastDurationMs = durationMs;

    if (status.error && status.error !== this.lastErrorText) {
      this.lastErrorText = status.error;
      const err = new Error(status.error);
      this.errorListeners.forEach((listener) => listener(err));
    } else if (!status.error) {
      this.lastErrorText = null;
    }

    // 若用户已明确暂停但原生底层在缓冲完后意外开始播放，强制再次暂停
    if (this.pausedByUser && status.playing) {
      try {
        player.pause();
      } catch {
        // ignore
      }
    }

    let didJustFinish = false;
    if (status.didJustFinish && !this.finishEmitted) {
      this.finishEmitted = true;
      didJustFinish = true;
    }

    this.progressListeners.forEach((listener) =>
      listener({
        positionMs,
        durationMs,
        isPlaying: !this.pausedByUser && Boolean(status.playing),
        isBuffering: !this.pausedByUser && Boolean(status.isBuffering),
        didJustFinish,
      })
    );
  }

  async load(input: AudioLoadInput): Promise<void> {
    const seq = ++this.loadSeq;
    const shouldAutoPlay = input.autoPlay !== false;
    this.pausedByUser = !shouldAutoPlay;

    // 1. 立即同步销毁旧播放器，确保上一首歌瞬间静音且不会与新歌重叠
    this.releaseCurrentPlayer();

    await this.init();
    if (seq !== this.loadSeq) return;

    this.finishEmitted = false;
    this.lastErrorText = null;
    this.lastPositionMs = 0;
    this.fallbackDurationMs = input.track.duration ?? 0;
    this.lastDurationMs = this.fallbackDurationMs;

    const audioSource: AudioSource = {
      uri: input.source.url,
      ...(input.source.headers ? { headers: input.source.headers } : {}),
      name: input.track.title,
    };

    const player = createAudioPlayer(audioSource, {
      updateInterval: 250,
      keepAudioSessionActive: true,
    });

    if (seq !== this.loadSeq) {
      try {
        player.pause();
        player.remove();
      } catch {
        // ignore
      }
      return;
    }

    this.player = player;
    globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__ = player;

    this.statusSubscription = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        this.handleStatusUpdate(seq, player, status);
      }
    );

    const isExpoGo = isRunningInExpoGoClient();

    if (!isExpoGo) {
      try {
        player.setActiveForLockScreen(true, {
          title: input.track.title,
          artist: input.track.artist,
          albumTitle: input.track.album,
          artworkUrl: input.track.coverUrl,
        });
      } catch {
        // 部分系统环境下忽略锁屏元数据异常
      }
    }

    if (shouldAutoPlay && !this.pausedByUser) {
      player.play();
    }
  }

  async play(): Promise<void> {
    this.pausedByUser = false;
    if (!this.player) return;
    if (this.finishEmitted) {
      this.finishEmitted = false;
      await this.player.seekTo(0);
    }
    this.player.play();
  }

  async pause(): Promise<void> {
    this.pausedByUser = true;
    const target = this.player ?? globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__;
    if (!target) return;
    try {
      target.pause();
    } catch {
      // ignore
    }
  }

  async stop(): Promise<void> {
    this.pausedByUser = true;
    this.loadSeq += 1;
    this.releaseCurrentPlayer();
    this.lastPositionMs = 0;
  }

  async seekTo(positionMs: number): Promise<void> {
    if (!this.player) return;
    const clampedMs = Math.max(0, positionMs);
    this.finishEmitted = false;
    await this.player.seekTo(clampedMs / 1000);
    this.lastPositionMs = clampedMs;
  }

  async setVolume(volume: number): Promise<void> {
    if (!this.player) return;
    this.player.volume = Math.max(0, Math.min(1, volume));
  }

  getPositionMs(): number {
    return this.lastPositionMs;
  }

  getDurationMs(): number {
    return this.lastDurationMs;
  }

  subscribeProgress(listener: AudioProgressListener): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  subscribeError(listener: AudioErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  async dispose(): Promise<void> {
    this.loadSeq += 1;
    this.releaseCurrentPlayer();
    this.progressListeners.clear();
    this.errorListeners.clear();
  }
}

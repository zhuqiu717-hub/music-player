import { isRunningInExpoGo } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus,
} from 'expo-audio';
import { PermissionsAndroid, Platform } from 'react-native';
import { hasNativeAndroidMediaNotification } from '@/services/audio/androidMediaNotification';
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
 * 准确判定当前是否运行在 Expo Go 客户端中：
 * - 切勿用 `Constants.expoVersion` 判定，因为独立打包 APK 中该字段也可能有值，会误杀后台播放与状态栏媒体卡片！
 */
function isRunningInExpoGoClient(): boolean {
  try {
    if (isRunningInExpoGo()) return true;
  } catch {
    // ignore
  }
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo'
  );
}

let notificationPermissionRequested = false;

async function ensureAndroidMediaNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (notificationPermissionRequested) return;
  const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  if (!Number.isFinite(apiLevel) || apiLevel < 33) return;
  notificationPermissionRequested = true;
  try {
    const granted = await PermissionsAndroid.check(
      'android.permission.POST_NOTIFICATIONS' as never
    );
    if (!granted) {
      await PermissionsAndroid.request(
        'android.permission.POST_NOTIFICATIONS' as never
      );
    }
  } catch {
    // 权限申请异常不阻塞音频播放
  }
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
  private suppressAutoPlayOnce = false;
  private userPausedAtMs = 0;
  private pendingSeekMs: number | null = null;
  private hasNativeReadyStatus = false;
  private volumeSelfHealUntilMs = 0;
  private looping = false;
  private currentUrlIsRemote = false;
  private volume = 1;

  private shouldUseNativeLoop(): boolean {
    // 仅对本地离线音频启用 ExoPlayer 原生 REPEAT_MODE_ONE；
    // 在线 QQ/网易云 HTTPS CDN 流若由 ExoPlayer 内部回绕会触发 HTTP Range/EOF Source error，
    // 统一交由 playerStore 的 didJustFinish -> replayCurrentTrack 干净重建流并支持签名续签。
    return this.looping && !this.currentUrlIsRemote;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const isExpoGo = isRunningInExpoGoClient();
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        // Expo Go 未注入自定义前台媒体服务，仅在独立 APK / Development Build 下开启后台服务绑定
        shouldPlayInBackground: !isExpoGo,
        // 使用持久音乐焦点（Android AUDIOFOCUS_GAIN），避免被其他应用打断后后台切歌丢失焦点
        interruptionMode: 'doNotMixPersistent',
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
      if (!isRunningInExpoGoClient() && !hasNativeAndroidMediaNotification()) {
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

    if (status.error) {
      if (status.error !== this.lastErrorText) {
        this.lastErrorText = status.error;
        const err = new Error(status.error);
        this.errorListeners.forEach((listener) => listener(err));
      }
      // 发生底层播放错误时提前返回，防止后续 progressListeners 立即用 paused 覆盖 error 状态
      return;
    }
    this.lastErrorText = null;

    if (reportedDurationMs > 0 || status.playing) {
      this.hasNativeReadyStatus = true;
    }

    if (
      this.pendingSeekMs !== null &&
      this.hasNativeReadyStatus &&
      !this.pausedByUser
    ) {
      const targetSeek = this.pendingSeekMs;
      this.pendingSeekMs = null;
      if (Math.abs(positionMs - targetSeek) > 1200) {
        this.lastPositionMs = targetSeek;
        void Promise.resolve(player.seekTo(targetSeek / 1000)).catch(() => {
          // ignore
        });
      }
    }

    // 用户显式暂停后，绝不允许底层迟到的 playing=true 杂帧反向解锁恢复播放；
    // 合法的外部恢复播放（蓝牙耳机/锁屏/通知栏）统一经由 MediaNotificationBridge -> playerStore -> audioService.play() 进入。
    if (this.pausedByUser) {
      if (
        status.playing &&
        (this.suppressAutoPlayOnce || Date.now() - this.userPausedAtMs < 1500)
      ) {
        try {
          player.pause();
        } catch {
          // ignore
        }
      } else if (!status.playing && !status.isBuffering) {
        this.suppressAutoPlayOnce = false;
      }
    }

    // 回到曲目开头（如原生 loop 无缝回绕）时复位 finishEmitted，确保连续多次循环均可正常响应
    if (this.finishEmitted && positionMs < 1500 && status.playing) {
      this.finishEmitted = false;
    }

    // 自愈同步：仅对允许原生循环的本地流同步 player.loop
    const wantNativeLoop = this.shouldUseNativeLoop();
    if (typeof status.loop === 'boolean' && status.loop !== wantNativeLoop) {
      try {
        player.loop = wantNativeLoop;
      } catch {
        // ignore
      }
    }

    // 切歌起播初期（4 秒校验窗）音量自愈：修复部分 ROM 切歌后底层音量残留偏低，同时避免长期覆盖导航语音 ducking
    if (
      !this.pausedByUser &&
      status.playing &&
      !status.isBuffering &&
      Date.now() <= this.volumeSelfHealUntilMs
    ) {
      try {
        const nativeVol = player.volume;
        if (
          typeof nativeVol === 'number' &&
          Number.isFinite(nativeVol) &&
          Math.abs(nativeVol - this.volume) > 0.015
        ) {
          player.volume = this.volume;
        }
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
    this.suppressAutoPlayOnce = !shouldAutoPlay;
    this.userPausedAtMs = shouldAutoPlay ? 0 : Date.now();
    this.pendingSeekMs = null;
    this.hasNativeReadyStatus = false;
    this.volumeSelfHealUntilMs = shouldAutoPlay ? Date.now() + 4000 : 0;

    await this.init();
    if (seq !== this.loadSeq) return;

    this.finishEmitted = false;
    this.lastErrorText = null;
    this.lastPositionMs = 0;
    this.fallbackDurationMs = input.track.duration ?? 0;
    this.lastDurationMs = this.fallbackDurationMs;
    this.currentUrlIsRemote = /^https?:\/\//i.test(input.source.url.trim());

    const audioSource: AudioSource = {
      uri: input.source.url,
      ...(input.source.headers ? { headers: input.source.headers } : {}),
      name: input.track.title,
    };

    // 优先复用现有 AudioPlayer（player.replace）而不是销毁重建：
    // 彻底避免后台切下一首时调用 remove() 清空 audioSessionActivityKeepers 导致释放 Android AudioFocus、
    // 被厂商音频策略重新压低音量的问题。
    let player: AudioPlayer | null = null;
    const existing = this.player ?? globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__;
    if (existing && typeof existing.replace === 'function') {
      this.statusSubscription?.remove();
      this.statusSubscription = null;
      try {
        // 在 replace() 前无条件先暂停旧流，防止 expo-audio 底层检测到 wasPlaying=true 后
        // 在 replace() 内部偷跑 player.ref.play() 绕过音量与焦点守卫。
        try {
          existing.pause();
        } catch {
          // ignore
        }
        existing.replace(audioSource);
        player = existing;
      } catch {
        player = null;
      }
    }

    if (!player) {
      // 无可复用实例或 replace 失败时，安全销毁旧句柄并重建新播放器
      this.releaseCurrentPlayer();
      player = createAudioPlayer(audioSource, {
        updateInterval: 80,
        keepAudioSessionActive: true,
      });
    }

    if (seq !== this.loadSeq) {
      if (player !== existing) {
        try {
          player.pause();
          player.remove();
        } catch {
          // ignore
        }
      }
      return;
    }

    this.player = player;
    globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__ = player;
    try {
      player.volume = this.volume;
      player.loop = this.shouldUseNativeLoop();
    } catch {
      // ignore
    }

    this.statusSubscription = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        this.handleStatusUpdate(seq, player, status);
      }
    );

    const isExpoGo = isRunningInExpoGoClient();

    // Android 独立包使用原生 MediaNotificationService（支持一播放立刻弹出 + 暂停/上下切歌/锁屏）；
    // 仅在 iOS 或无自研通知模块时使用 expo-audio 内置锁屏控制，避免出现双通知栏卡片。
    if (!isExpoGo && !hasNativeAndroidMediaNotification()) {
      void ensureAndroidMediaNotificationPermission();
      try {
        player.setActiveForLockScreen(
          true,
          {
            title: input.track.title,
            artist: input.track.artist,
            albumTitle: input.track.album,
            artworkUrl: input.track.coverUrl,
          },
          {
            showSeekBackward: true,
            showSeekForward: true,
            showPreviousTrack: true,
            showNextTrack: true,
          }
        );
      } catch {
        // 部分系统环境下忽略锁屏/通知栏元数据异常
      }
    }

    if (shouldAutoPlay && !this.pausedByUser) {
      player.play();
      try {
        player.loop = this.shouldUseNativeLoop();
      } catch {
        // ignore
      }
    }
  }

  async play(): Promise<void> {
    this.pausedByUser = false;
    this.suppressAutoPlayOnce = false;
    this.userPausedAtMs = 0;
    this.volumeSelfHealUntilMs = Date.now() + 4000;
    const target = this.player ?? globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__;
    if (!target) return;
    if (this.finishEmitted) {
      this.finishEmitted = false;
      await target.seekTo(0);
    }
    try {
      target.loop = this.shouldUseNativeLoop();
    } catch {
      // ignore
    }
    target.play();
  }

  async pause(): Promise<void> {
    this.pausedByUser = true;
    this.suppressAutoPlayOnce = true;
    this.userPausedAtMs = Date.now();
    this.pendingSeekMs = null;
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
    this.suppressAutoPlayOnce = true;
    this.userPausedAtMs = Date.now();
    this.pendingSeekMs = null;
    this.hasNativeReadyStatus = false;
    this.volumeSelfHealUntilMs = 0;
    this.loadSeq += 1;
    this.releaseCurrentPlayer();
    this.lastPositionMs = 0;
  }

  async seekTo(positionMs: number): Promise<void> {
    const target = this.player;
    if (!target) return;
    const seq = this.loadSeq;
    const clampedMs = Math.max(0, positionMs);
    // 远程流刚 load() 尚未收到原生就绪帧前，暂存 pendingSeekMs，待首帧就绪后自动校对补发 seek
    if (this.currentUrlIsRemote && !this.hasNativeReadyStatus) {
      this.pendingSeekMs = clampedMs;
    } else {
      this.pendingSeekMs = null;
    }
    await target.seekTo(clampedMs / 1000);
    // 仅在 seek 期间未被切歌/停止替换时才重置结束标记与进度，避免 didJustFinish 二次触发
    if (seq === this.loadSeq && this.player === target) {
      this.finishEmitted = false;
      this.lastPositionMs = clampedMs;
    }
  }

  setLooping(loop: boolean): void {
    this.looping = Boolean(loop);
    const target = this.player ?? globalAudio.__TABLET_MUSIC_ACTIVE_PLAYER__;
    if (!target) return;
    try {
      target.loop = this.shouldUseNativeLoop();
    } catch {
      // ignore
    }
  }

  async setVolume(volume: number): Promise<void> {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.player) return;
    this.player.volume = this.volume;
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

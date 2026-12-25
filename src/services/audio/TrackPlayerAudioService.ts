import type {
  AudioErrorListener,
  AudioLoadInput,
  AudioProgressListener,
  IAudioService,
} from '@/types/player';

/**
 * 第二阶段音频服务预留适配器（react-native-track-player）：
 * 后续通过 EAS Build 打自定义 Development Client / APK 时：
 * 1. 安装 `react-native-track-player` 并注册 PlaybackService；
 * 2. 在此类中对接 TrackPlayer.setupPlayer / add / play / pause / seekTo 及通知栏控制事件；
 * 3. 在 `AudioService.ts` 中将默认引擎切换为 `'track-player'`，上层 Store 与 UI 零改动。
 */
export class TrackPlayerAudioService implements IAudioService {
  readonly engineName = 'react-native-track-player';

  private progressListeners = new Set<AudioProgressListener>();
  private errorListeners = new Set<AudioErrorListener>();

  async init(): Promise<void> {
    throw new Error(
      'TrackPlayerAudioService 尚未启用：请先安装 react-native-track-player 并使用 EAS 自定义构建（APK）运行。'
    );
  }

  async load(_input: AudioLoadInput): Promise<void> {
    await this.init();
  }

  async play(): Promise<void> {
    await this.init();
  }

  async pause(): Promise<void> {
    await this.init();
  }

  async stop(): Promise<void> {
    await this.init();
  }

  async seekTo(_positionMs: number): Promise<void> {
    await this.init();
  }

  setLooping(_loop: boolean): void {
    // 预留：TrackPlayer.setRepeatMode(loop ? RepeatMode.Track : RepeatMode.Off)
  }

  async setVolume(_volume: number): Promise<void> {
    await this.init();
  }

  getPositionMs(): number {
    return 0;
  }

  getDurationMs(): number {
    return 0;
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
    this.progressListeners.clear();
    this.errorListeners.clear();
  }
}

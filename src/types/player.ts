import type { MediaSourceResult, MusicItem } from './plugin';

export type PlayMode = 'sequence' | 'loop' | 'shuffle';

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'error';

export interface AudioProgressSnapshot {
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
  isBuffering: boolean;
  didJustFinish: boolean;
}

export interface AudioLoadInput {
  track: MusicItem;
  source: MediaSourceResult;
  autoPlay?: boolean;
}

export type AudioProgressListener = (snapshot: AudioProgressSnapshot) => void;
export type AudioErrorListener = (error: Error) => void;

/**
 * 音频播放层抽象接口。
 * 第一阶段：由 ExpoAudioService 实现（原生兼容 Expo Go）；
 * 第二阶段：打自定义 APK 时直接切换为 TrackPlayerAudioService，接入系统通知栏与锁屏控制。
 */
export interface IAudioService {
  readonly engineName: string;
  init(): Promise<void>;
  load(input: AudioLoadInput): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  seekTo(positionMs: number): Promise<void>;
  setLooping(loop: boolean): void;
  setVolume(volume: number): Promise<void>;
  getPositionMs(): number;
  getDurationMs(): number;
  subscribeProgress(listener: AudioProgressListener): () => void;
  subscribeError(listener: AudioErrorListener): () => void;
  dispose(): Promise<void>;
}

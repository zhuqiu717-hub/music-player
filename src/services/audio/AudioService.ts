import type { IAudioService } from '@/types/player';
import { ExpoAudioService } from './ExpoAudioService';
import { TrackPlayerAudioService } from './TrackPlayerAudioService';

export type AudioEngineType = 'expo-audio' | 'track-player';

export function createAudioService(engine: AudioEngineType = 'expo-audio'): IAudioService {
  if (engine === 'track-player') {
    return new TrackPlayerAudioService();
  }
  return new ExpoAudioService();
}

/**
 * 全局音频服务单例。
 * 第一阶段默认使用 ExpoAudioService（Expo Go 直接可播）；
 * 第二阶段打包原生 APK 接入通知栏与锁屏时，只需改为 createAudioService('track-player')。
 */
export const audioService: IAudioService = createAudioService('expo-audio');

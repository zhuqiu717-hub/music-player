import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import type { MusicItem } from '@/types/plugin';

export type AndroidMediaNotificationAction =
  | { action: 'play' }
  | { action: 'pause' }
  | { action: 'toggle' }
  | { action: 'next' }
  | { action: 'previous' }
  | { action: 'cycleMode' }
  | { action: 'dismiss' }
  | { action: 'seek'; positionMs: number };

interface NativeAndroidMediaNotificationModule {
  updatePlayback: (
    title: string,
    artist: string,
    album: string,
    coverUrl: string,
    isPlaying: boolean,
    positionMs: number,
    durationMs: number
  ) => void;
  clearNotification: () => void;
  setKeepScreenOn?: (enabled: boolean) => void;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
}

const EVENT_ACTION = 'AndroidMediaNotificationAction';

function getNativeModule(): NativeAndroidMediaNotificationModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.AndroidMediaNotification as
    | NativeAndroidMediaNotificationModule
    | undefined;
  if (!mod || typeof mod.updatePlayback !== 'function') {
    return null;
  }
  return mod;
}

export function hasNativeAndroidMediaNotification(): boolean {
  return getNativeModule() !== null;
}

let permissionRequested = false;

export async function requestAndroidNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (permissionRequested) return;
  if (!PermissionsAndroid || typeof PermissionsAndroid.check !== 'function') return;

  const apiLevel =
    typeof Platform.Version === 'number'
      ? Platform.Version
      : parseInt(String(Platform.Version ?? '0'), 10);
  if (!Number.isFinite(apiLevel) || apiLevel < 33) return;

  permissionRequested = true;
  try {
    const perm = 'android.permission.POST_NOTIFICATIONS' as never;
    const granted = await PermissionsAndroid.check(perm);
    if (!granted) {
      await PermissionsAndroid.request(perm);
    }
  } catch {
    // 忽略权限请求异常，不阻塞正常启动或播放
  }
}

let lastSyncTrackKey = '';
let lastSyncPlaying: boolean | null = null;
let lastSyncDurationMs = -1;
let lastSyncPositionMs = -1;
let lastSyncWallMs = 0;

export function syncAndroidMediaNotification(params: {
  track: MusicItem | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  force?: boolean;
}): void {
  const mod = getNativeModule();
  if (!mod) return;

  const { track, isPlaying, force = false } = params;
  if (!track) {
    clearAndroidMediaNotification();
    return;
  }

  const posMs = Math.max(0, Math.round(params.positionMs || 0));
  const durMs = Math.max(0, Math.round(params.durationMs || track.duration || 0));
  const trackKey = `${track.pluginId}::${track.id}::${track.title}::${track.coverUrl ?? ''}`;
  const now = Date.now();

  const importantChanged =
    force ||
    trackKey !== lastSyncTrackKey ||
    isPlaying !== lastSyncPlaying ||
    Math.abs(durMs - lastSyncDurationMs) >= 1000;

  // 稳态播放中每隔 2.5s 或进度大幅跳变（>2.5s）时同步一次进度，避免 80ms 高频跨桥 IPC
  const positionDrifted =
    Math.abs(posMs - lastSyncPositionMs) >= 2500 && now - lastSyncWallMs >= 1000;

  if (!importantChanged && !positionDrifted) {
    return;
  }

  lastSyncTrackKey = trackKey;
  lastSyncPlaying = isPlaying;
  lastSyncDurationMs = durMs;
  lastSyncPositionMs = posMs;
  lastSyncWallMs = now;

  try {
    mod.updatePlayback(
      track.title || '正在播放',
      track.artist || '未知歌手',
      track.album || '',
      track.coverUrl || '',
      isPlaying,
      posMs,
      durMs
    );
  } catch {
    // 忽略原生通知栏调用异常
  }
}

export function clearAndroidMediaNotification(): void {
  lastSyncTrackKey = '';
  lastSyncPlaying = null;
  lastSyncDurationMs = -1;
  lastSyncPositionMs = -1;
  lastSyncWallMs = 0;

  const mod = getNativeModule();
  if (!mod) return;
  try {
    mod.clearNotification();
  } catch {
    // ignore
  }
}

let lastKeepScreenOn: boolean | null = null;

/**
 * 控制 Android / Web 屏幕常亮（播放页正在播放音乐时保持常亮，暂停或离开播放页恢复自动熄屏）
 */
export function setKeepScreenOn(enabled: boolean): void {
  if (lastKeepScreenOn === enabled) return;
  lastKeepScreenOn = enabled;

  const mod = getNativeModule();
  if (mod && typeof mod.setKeepScreenOn === 'function') {
    try {
      mod.setKeepScreenOn(enabled);
    } catch {
      // ignore
    }
  }
}

export function subscribeAndroidMediaNotificationActions(
  handler: (event: AndroidMediaNotificationAction) => void
): () => void {
  const mod = getNativeModule();
  if (!mod || typeof NativeEventEmitter !== 'function') {
    return () => {};
  }

  try {
    const emitter = new NativeEventEmitter(mod as never);
    const sub = emitter.addListener(
      EVENT_ACTION,
      (payload: { action?: string; positionMs?: number } | null | undefined) => {
        const action = payload?.action;
        if (
          action === 'play' ||
          action === 'pause' ||
          action === 'toggle' ||
          action === 'next' ||
          action === 'previous' ||
          action === 'cycleMode' ||
          action === 'dismiss'
        ) {
          handler({ action });
        } else if (action === 'seek' && typeof payload?.positionMs === 'number') {
          handler({ action: 'seek', positionMs: Math.max(0, payload.positionMs) });
        }
      }
    );
    return () => {
      try {
        sub.remove();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

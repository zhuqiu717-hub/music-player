import type { MusicItem } from '@/types/plugin';
import { unrefTimer } from '@/utils/timer';

/**
 * 响度均衡增益估算（0.76 ~ 1.0）：
 * - 若曲目元数据自带 ReplayGain（extra.replayGainDb），按 dB 换算线性增益并限幅；
 * - 否则基于不同平台的母带响度倾向（QQ/网易云/酷狗/本地音频）做轻量归一化，降低跨平台切歌时的音量落差。
 */
export function computeNormalizedVolume(
  track: MusicItem | null | undefined,
  enabled: boolean
): number {
  if (!enabled || !track) return 1;

  const rawGainDb = Number(track.extra?.replayGainDb);
  if (Number.isFinite(rawGainDb) && rawGainDb !== 0) {
    const linear = Math.pow(10, rawGainDb / 20);
    return Math.max(0.55, Math.min(1, Math.round(linear * 100) / 100));
  }

  switch (track.pluginId) {
    case 'qq-music-direct':
      return 0.88;
    case 'netease-music-direct':
      return 0.92;
    case 'kugou-music-direct':
      return 0.86;
    case 'local-device':
      return 0.9;
    default:
      return 0.9;
  }
}

export interface VolumeRampHandle {
  cancel: () => void;
  promise: Promise<void>;
}

/**
 * 平滑音量淡入/淡出控制器：
 * - 采用等功率感知曲线（easeInOutQuad），避免线性音量前半段变化过慢、后半段突兀；
 * - 支持中途 cancel，快速连点切歌时绝不发生多条淡入淡出曲线互抢音量。
 */
export function startVolumeRamp(
  setVolume: (vol: number) => Promise<void> | void,
  from: number,
  to: number,
  durationMs: number
): VolumeRampHandle {
  const safeFrom = Math.max(0, Math.min(1, from));
  const safeTo = Math.max(0, Math.min(1, to));
  const clampedDuration = Math.max(0, Math.min(6000, Math.round(durationMs)));

  let cancelled = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let resolvePromise: (() => void) | null = null;

  const stopTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  if (clampedDuration < 80 || Math.abs(safeTo - safeFrom) < 0.01) {
    void Promise.resolve(setVolume(safeTo)).catch(() => {});
    return {
      cancel: () => {
        cancelled = true;
      },
      promise: Promise.resolve(),
    };
  }

  const STEP_MS = 45;
  const totalSteps = Math.max(2, Math.round(clampedDuration / STEP_MS));
  let step = 0;

  void Promise.resolve(setVolume(safeFrom)).catch(() => {});

  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
    timer = unrefTimer(
      setInterval(() => {
        if (cancelled) {
          stopTimer();
          resolve();
          return;
        }
        step += 1;
        const t = Math.min(1, step / totalSteps);
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const nextVol = safeFrom + (safeTo - safeFrom) * eased;
        void Promise.resolve(setVolume(nextVol)).catch(() => {});
        if (step >= totalSteps) {
          stopTimer();
          resolve();
        }
      }, STEP_MS)
    );
  });

  return {
    cancel: () => {
      cancelled = true;
      stopTimer();
      resolvePromise?.();
    },
    promise,
  };
}

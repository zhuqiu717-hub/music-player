import type { MusicItem } from '@/types/plugin';
import { unrefTimer } from '@/utils/timer';

/**
 * 响度均衡增益估算（0.55 ~ 1.0）：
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

export type VolumeRampCurve = 'fadeIn' | 'fadeOut' | 'linear';

export interface VolumeRampHandle {
  /** 中止过渡并停在当前音量（用于被新操作抢占时） */
  cancel: () => void;
  /** 立即跳至目标音量并结束过渡（用于 App 切后台时防止音量卡在低位） */
  finishNow: () => void;
  /** 手动推进一帧（可由原生 playbackStatusUpdate 回调辅助驱动） */
  tick: () => void;
  readonly direction: 'in' | 'out';
  readonly targetVolume: number;
  promise: Promise<void>;
}

/**
 * 人耳对数听觉感知曲线：
 * - fadeIn：t^2.2，前段从静谧柔缓抬升、中后段顺滑饱满到达满音量，听感清晰可辨；
 * - fadeOut：1 - (1 - t)^2.2，迅速离开满音量进入明显渐弱并柔和消散，无突兀截断感。
 */
export function applyPerceptualCurve(t: number, curve: VolumeRampCurve): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (curve === 'linear') return clamped;
  if (curve === 'fadeIn') return Math.pow(clamped, 2.2);
  return 1 - Math.pow(1 - clamped, 2.2);
}

/**
 * 真实墙钟驱动的平滑音量淡入/淡出控制器：
 * - 基于 Date.now() 真实经过时间计算进度，不受定时器抖动影响；
 * - 支持原生音频进度回调通过 tick() 协同推进，也支持切后台调用 finishNow() 瞬间回满音量；
 * - 支持中途 cancel，快速连点切歌/播控时绝不发生多条淡入淡出曲线互抢音量。
 */
export function startVolumeRamp(
  setVolume: (vol: number) => Promise<void> | void,
  from: number,
  to: number,
  durationMs: number,
  curve?: VolumeRampCurve
): VolumeRampHandle {
  const safeFrom = Math.max(0, Math.min(1, from));
  const safeTo = Math.max(0, Math.min(1, to));
  const clampedDuration = Math.max(0, Math.min(6000, Math.round(durationMs)));
  const direction: 'in' | 'out' = safeTo >= safeFrom ? 'in' : 'out';
  const resolvedCurve: VolumeRampCurve =
    curve ?? (direction === 'in' ? 'fadeIn' : 'fadeOut');

  let settled = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let resolvePromise: (() => void) | null = null;

  const stopTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  const settle = () => {
    if (settled) return;
    settled = true;
    stopTimer();
    resolvePromise?.();
  };

  if (clampedDuration < 80 || Math.abs(safeTo - safeFrom) < 0.01) {
    void Promise.resolve(setVolume(safeTo)).catch(() => {});
    return {
      cancel: () => {
        settled = true;
      },
      finishNow: () => {
        if (!settled) {
          settled = true;
          void Promise.resolve(setVolume(safeTo)).catch(() => {});
        }
      },
      tick: () => {},
      direction,
      targetVolume: safeTo,
      promise: Promise.resolve(),
    };
  }

  const STEP_MS = 30;
  const startedAt = Date.now();
  let lastApplied = safeFrom;

  void Promise.resolve(setVolume(safeFrom)).catch(() => {});

  const tick = () => {
    if (settled) return;
    const elapsed = Math.max(0, Date.now() - startedAt);
    const t = Math.min(1, elapsed / clampedDuration);
    const eased = applyPerceptualCurve(t, resolvedCurve);
    const nextVol =
      t >= 1 ? safeTo : Math.max(0, Math.min(1, safeFrom + (safeTo - safeFrom) * eased));
    if (Math.abs(nextVol - lastApplied) >= 0.002 || t >= 1) {
      lastApplied = nextVol;
      void Promise.resolve(setVolume(nextVol)).catch(() => {});
    }
    if (t >= 1) {
      settle();
    }
  };

  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
    timer = unrefTimer(setInterval(tick, STEP_MS));
  });

  return {
    cancel: () => {
      settle();
    },
    finishNow: () => {
      if (settled) return;
      lastApplied = safeTo;
      void Promise.resolve(setVolume(safeTo)).catch(() => {});
      settle();
    },
    tick,
    direction,
    targetVolume: safeTo,
    promise,
  };
}

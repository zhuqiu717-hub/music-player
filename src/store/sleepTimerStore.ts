import { create } from 'zustand';
import { unrefTimer } from '@/utils/timer';

export type SleepTimerMode = 'off' | 'countdown' | 'end_of_track';

type SleepExpireHandler = () => Promise<void> | void;

let expireHandler: SleepExpireHandler | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;

export function registerSleepTimerExpireHandler(handler: SleepExpireHandler): void {
  expireHandler = handler;
}

function stopTickTimer(): void {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

interface SleepTimerState {
  mode: SleepTimerMode;
  remainingSec: number;
  endAtMs: number | null;
  presetMinutes: number | null;

  startCountdown: (minutes: number) => void;
  startEndOfTrack: () => void;
  addMinutes: (deltaMinutes: number) => void;
  cancel: () => void;
  consumeEndOfTrack: () => boolean;
  /** 由后台播放原生进度心跳或回到前台时调用：检查倒计时是否已到期（幂等防重入） */
  checkExpiredNow: () => boolean;
}

export const useSleepTimerStore = create<SleepTimerState>((set, get) => {
  const checkExpiredInternal = (): boolean => {
    const state = get();
    if (state.mode !== 'countdown' || !state.endAtMs) {
      stopTickTimer();
      return false;
    }
    const leftSec = Math.max(0, Math.ceil((state.endAtMs - Date.now()) / 1000));
    if (leftSec <= 0) {
      stopTickTimer();
      set({
        mode: 'off',
        remainingSec: 0,
        endAtMs: null,
        presetMinutes: null,
      });
      void Promise.resolve(expireHandler?.()).catch(() => {});
      return true;
    }
    if (leftSec !== state.remainingSec) {
      set({ remainingSec: leftSec });
    }
    return false;
  };

  const ensureTicker = () => {
    stopTickTimer();
    tickTimer = unrefTimer(
      setInterval(() => {
        checkExpiredInternal();
      }, 1000)
    );
  };

  return {
    mode: 'off',
    remainingSec: 0,
    endAtMs: null,
    presetMinutes: null,

    startCountdown: (minutes) => {
      const clampedMin = Math.max(1, Math.min(240, Math.round(minutes)));
      const remainingSec = clampedMin * 60;
      const endAtMs = Date.now() + remainingSec * 1000;
      set({
        mode: 'countdown',
        remainingSec,
        endAtMs,
        presetMinutes: clampedMin,
      });
      ensureTicker();
    },

    startEndOfTrack: () => {
      stopTickTimer();
      set({
        mode: 'end_of_track',
        remainingSec: 0,
        endAtMs: null,
        presetMinutes: null,
      });
    },

    addMinutes: (deltaMinutes) => {
      const state = get();
      if (state.mode !== 'countdown' || !state.endAtMs) {
        if (deltaMinutes > 0) {
          get().startCountdown(deltaMinutes);
        }
        return;
      }
      const nextEndAt = state.endAtMs + Math.round(deltaMinutes) * 60 * 1000;
      const leftSec = Math.max(60, Math.ceil((nextEndAt - Date.now()) / 1000));
      set({
        endAtMs: Date.now() + leftSec * 1000,
        remainingSec: leftSec,
      });
      ensureTicker();
    },

    cancel: () => {
      stopTickTimer();
      set({
        mode: 'off',
        remainingSec: 0,
        endAtMs: null,
        presetMinutes: null,
      });
    },

    consumeEndOfTrack: () => {
      if (get().mode !== 'end_of_track') return false;
      stopTickTimer();
      set({
        mode: 'off',
        remainingSec: 0,
        endAtMs: null,
        presetMinutes: null,
      });
      return true;
    },

    checkExpiredNow: () => checkExpiredInternal(),
  };
});

export function formatSleepCountdown(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

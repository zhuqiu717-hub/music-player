export interface PlaybackClockSnapshot {
  positionMs: number;
  durationMs: number;
}

type PlaybackClockListener = (snapshot: PlaybackClockSnapshot) => void;

const state: PlaybackClockSnapshot = {
  positionMs: 0,
  durationMs: 0,
};

const listeners = new Set<PlaybackClockListener>();

/**
 * 独立轻量播放进度时钟（脱离 Zustand 主状态树）：
 * - 音频内核 80ms（12.5Hz）进度回调仅通过此通道广播给 ProgressSlider / MiniPlayerBar / LyricView；
 * - 稳态播放期间主 playerStore 保持 0 次 set()，彻底消除手机/平板刷千首歌单时的后台微卡顿。
 */
export function getPlaybackClock(): PlaybackClockSnapshot {
  return state;
}

export function publishPlaybackClock(positionMs: number, durationMs: number): void {
  const nextPos = Math.max(0, Number.isFinite(positionMs) ? positionMs : 0);
  const nextDur = Math.max(0, Number.isFinite(durationMs) ? durationMs : 0);
  if (state.positionMs === nextPos && state.durationMs === nextDur) {
    return;
  }
  state.positionMs = nextPos;
  state.durationMs = nextDur;
  listeners.forEach((listener) => {
    listener(state);
  });
}

export function subscribePlaybackClock(listener: PlaybackClockListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

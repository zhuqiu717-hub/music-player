import {
  getPlaybackClock,
  publishPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';

describe('playbackClock', () => {
  it('应准确发布、去重并支持退订高频播放进度', () => {
    const received: Array<{ pos: number; dur: number }> = [];
    const unsub = subscribePlaybackClock((snap) => {
      received.push({ pos: snap.positionMs, dur: snap.durationMs });
    });

    publishPlaybackClock(1200, 180_000);
    // 相同快照应自动去重，不重复触发订阅回调
    publishPlaybackClock(1200, 180_000);
    publishPlaybackClock(1280, 180_000);

    expect(getPlaybackClock()).toEqual({ positionMs: 1280, durationMs: 180_000 });
    expect(received).toEqual([
      { pos: 1200, dur: 180_000 },
      { pos: 1280, dur: 180_000 },
    ]);

    unsub();
    publishPlaybackClock(5000, 180_000);
    expect(received).toHaveLength(2);
    expect(getPlaybackClock().positionMs).toBe(5000);
  });

  it('应对负数与非法数字做安全钳制', () => {
    publishPlaybackClock(-250, Number.NaN);
    expect(getPlaybackClock()).toEqual({ positionMs: 0, durationMs: 0 });
  });
});

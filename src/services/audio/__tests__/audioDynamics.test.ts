import {
  applyPerceptualCurve,
  computeNormalizedVolume,
  startVolumeRamp,
} from '@/services/audio/audioDynamics';
import type { MusicItem } from '@/types/plugin';

const BASE_TRACK: MusicItem = {
  id: '101',
  pluginId: 'qq-music-direct',
  title: 'Test Track',
  artist: 'Tester',
};

describe('audioDynamics', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('关闭响度均衡或曲目为空时返回 1', () => {
    expect(computeNormalizedVolume(BASE_TRACK, false)).toBe(1);
    expect(computeNormalizedVolume(null, true)).toBe(1);
  });

  it('优先使用 ReplayGain dB 并限幅在 [0.55, 1.0]，否则按平台默认母带响度归一化', () => {
    const withReplayGain: MusicItem = {
      ...BASE_TRACK,
      extra: { replayGainDb: -3 },
    };
    expect(computeNormalizedVolume(withReplayGain, true)).toBe(0.71);

    const extremeLow: MusicItem = {
      ...BASE_TRACK,
      extra: { replayGainDb: -20 },
    };
    expect(computeNormalizedVolume(extremeLow, true)).toBe(0.55);

    expect(computeNormalizedVolume(BASE_TRACK, true)).toBe(0.88);
    expect(
      computeNormalizedVolume({ ...BASE_TRACK, pluginId: 'netease-music-direct' }, true)
    ).toBe(0.92);
    expect(
      computeNormalizedVolume({ ...BASE_TRACK, pluginId: 'kugou-music-direct' }, true)
    ).toBe(0.86);
  });

  it('startVolumeRamp 在短时长下直接落到目标音量，在长时长下平滑过渡并支持中途取消', async () => {
    const calls: number[] = [];
    const instant = startVolumeRamp((v) => {
      calls.push(v);
    }, 0.2, 0.9, 40);
    await instant.promise;
    expect(calls).toEqual([0.9]);

    jest.useFakeTimers();
    const rampCalls: number[] = [];
    const handle = startVolumeRamp((v) => {
      rampCalls.push(v);
    }, 0, 1, 300);

    jest.advanceTimersByTime(100);
    handle.cancel();
    await handle.promise;
    const countAfterCancel = rampCalls.length;
    jest.advanceTimersByTime(500);
    expect(rampCalls.length).toBe(countAfterCancel);
    expect(rampCalls[0]).toBe(0);
    expect(rampCalls[rampCalls.length - 1]).toBeLessThan(1);
  });

  it('人耳感知曲线应满足 fadeIn 前段柔和抬升、fadeOut 前段明显衰减，且 finishNow 立即落至目标音量', async () => {
    expect(applyPerceptualCurve(0.5, 'fadeIn')).toBeLessThan(0.3);
    expect(applyPerceptualCurve(0.5, 'fadeOut')).toBeGreaterThan(0.7);

    jest.useFakeTimers();
    const calls: number[] = [];
    const handle = startVolumeRamp((v) => {
      calls.push(v);
    }, 0.02, 0.92, 1000, 'fadeIn');

    expect(handle.direction).toBe('in');
    expect(handle.targetVolume).toBe(0.92);

    jest.advanceTimersByTime(120);
    expect(calls[calls.length - 1]).toBeLessThan(0.4);

    // 模拟切后台触发 finishNow，应立即一步落至 0.92 且不再触发后续步进
    handle.finishNow();
    await handle.promise;
    expect(calls[calls.length - 1]).toBe(0.92);

    const settledLen = calls.length;
    jest.advanceTimersByTime(1500);
    expect(calls.length).toBe(settledLen);
  });
});

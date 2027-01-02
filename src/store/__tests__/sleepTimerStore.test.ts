import {
  registerSleepTimerExpireHandler,
  useSleepTimerStore,
} from '@/store/sleepTimerStore';

describe('sleepTimerStore', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useSleepTimerStore.getState().cancel();
  });

  afterEach(() => {
    useSleepTimerStore.getState().cancel();
    jest.useRealTimers();
  });

  it('倒计时到期后自动重置为 off 并触发到期回调', () => {
    const onExpire = jest.fn();
    registerSleepTimerExpireHandler(onExpire);

    useSleepTimerStore.getState().startCountdown(1);
    expect(useSleepTimerStore.getState().mode).toBe('countdown');
    expect(useSleepTimerStore.getState().remainingSec).toBe(60);

    jest.advanceTimersByTime(61_000);

    expect(useSleepTimerStore.getState().mode).toBe('off');
    expect(useSleepTimerStore.getState().remainingSec).toBe(0);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('支持在倒计时运行中加时 (+10 分钟)', () => {
    useSleepTimerStore.getState().startCountdown(15);
    const before = useSleepTimerStore.getState().remainingSec;
    useSleepTimerStore.getState().addMinutes(10);
    const after = useSleepTimerStore.getState().remainingSec;
    expect(after).toBeGreaterThanOrEqual(before + 595);
  });

  it('播完当前曲停止模式仅在首次 consumeEndOfTrack 返回 true 并自动关闭', () => {
    useSleepTimerStore.getState().startEndOfTrack();
    expect(useSleepTimerStore.getState().mode).toBe('end_of_track');
    expect(useSleepTimerStore.getState().consumeEndOfTrack()).toBe(true);
    expect(useSleepTimerStore.getState().mode).toBe('off');
    expect(useSleepTimerStore.getState().consumeEndOfTrack()).toBe(false);
  });

  it('后台 setInterval 被系统延迟时，checkExpiredNow 应立即触发到期停播且二次调用幂等', () => {
    const onExpire = jest.fn();
    registerSleepTimerExpireHandler(onExpire);

    useSleepTimerStore.getState().startCountdown(5);
    // 模拟系统深度休眠导致 endAtMs 已过期但 setInterval 尚未触发
    useSleepTimerStore.setState({ endAtMs: Date.now() - 2000 });

    expect(useSleepTimerStore.getState().checkExpiredNow()).toBe(true);
    expect(useSleepTimerStore.getState().mode).toBe('off');
    expect(onExpire).toHaveBeenCalledTimes(1);

    // 二次调用幂等，不重复触发停播回调
    expect(useSleepTimerStore.getState().checkExpiredNow()).toBe(false);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});

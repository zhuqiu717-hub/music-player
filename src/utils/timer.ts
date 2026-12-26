/**
 * 安全的防抖定时器工具：在 Node/Jest 环境下自动调用 `.unref()`，
 * 避免未清理的持久化防抖定时器导致测试进程挂起或强退警告。
 */
export function unrefTimer<T extends ReturnType<typeof setTimeout>>(timer: T): T {
  const maybeUnref = (timer as unknown as { unref?: () => void })?.unref;
  if (typeof maybeUnref === 'function') {
    maybeUnref.call(timer);
  }
  return timer;
}

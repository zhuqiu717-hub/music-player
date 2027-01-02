import { useCallback, useEffect, useRef } from 'react';
import { useUiStore } from '@/store/uiStore';

/**
 * 为长列表（FlatList / ScrollView）提供无泄漏的滚动期运动冻结句柄：
 * 手指开始拖拽或惯性滑行期间冻结底层超大流体背景漂移，停稳或卸载时自动释放。
 */
export function useScrollMotionFreeze() {
  const heldRef = useRef(false);
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (releaseTimerRef.current) {
      clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
  }, []);

  const acquire = useCallback(() => {
    clearTimer();
    if (!heldRef.current) {
      heldRef.current = true;
      useUiStore.getState().beginMotionFreeze();
    }
  }, [clearTimer]);

  const release = useCallback(() => {
    clearTimer();
    if (heldRef.current) {
      heldRef.current = false;
      useUiStore.getState().endMotionFreeze();
    }
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (heldRef.current) {
        heldRef.current = false;
        useUiStore.getState().endMotionFreeze();
      }
    };
  }, [clearTimer]);

  const onScrollBeginDrag = useCallback(() => {
    acquire();
  }, [acquire]);

  const onMomentumScrollBegin = useCallback(() => {
    acquire();
  }, [acquire]);

  const onScrollEndDrag = useCallback(() => {
    clearTimer();
    // 若紧接着进入惯性滚动，onMomentumScrollBegin 会在 1-2 帧内取消此定时器
    releaseTimerRef.current = setTimeout(() => {
      releaseTimerRef.current = null;
      release();
    }, 90);
  }, [clearTimer, release]);

  const onMomentumScrollEnd = useCallback(() => {
    release();
  }, [release]);

  return {
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollBegin,
    onMomentumScrollEnd,
  };
}

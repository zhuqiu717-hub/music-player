import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * 监听应用前后台状态：当 App 退至后台或平板息屏时返回 false，
 * 供动画循环与轮询定时器自动暂停，显著降低后台听歌功耗。
 */
export function useIsAppActive(): boolean {
  const [isActive, setIsActive] = useState<boolean>(
    () => AppState.currentState === 'active' || AppState.currentState === 'unknown'
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      setIsActive(next === 'active');
    });
    return () => {
      subscription.remove();
    };
  }, []);

  return isActive;
}

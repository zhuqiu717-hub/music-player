import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { theme } from '@/theme/tokens';

export interface ResponsiveInfo {
  width: number;
  height: number;
  /** >= 600dp 使用平板左侧导航栏双栏布局；< 600dp 退化为底部导航栏 */
  isTablet: boolean;
  /** 横屏宽屏态 */
  isLandscape: boolean;
  /** 全屏播放页是否适合启用左右分栏（有词态） */
  isPlayerSplitLayout: boolean;
}

export function useResponsive(): ResponsiveInfo {
  const { width, height } = useWindowDimensions();
  return useMemo(() => {
    const isTablet = width >= theme.breakpoints.tablet;
    const isLandscape = width > height;
    const isPlayerSplitLayout =
      width >= theme.breakpoints.playerSplit || (isTablet && isLandscape);

    return {
      width,
      height,
      isTablet,
      isLandscape,
      isPlayerSplitLayout,
    };
  }, [width, height]);
}

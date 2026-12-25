import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { theme } from '@/theme/tokens';

export type DeviceFormFactor = 'phone' | 'tablet';

export interface ResponsiveInfo {
  width: number;
  height: number;
  /** 自动识别物理设备形态：按短边 >= 600dp 判定为平板，否则为手机（横竖屏旋转保持稳定） */
  deviceType: DeviceFormFactor;
  isPhone: boolean;
  isTabletDevice: boolean;
  /** 当前视口宽度 >= 600dp 使用左侧导轨布局；< 600dp 退化为底部液态导轨 */
  isTablet: boolean;
  /** 横屏宽屏态 */
  isLandscape: boolean;
  /** 全屏播放页是否适合启用左右分栏（有词态） */
  isPlayerSplitLayout: boolean;
}

export function useResponsive(): ResponsiveInfo {
  const { width, height } = useWindowDimensions();
  return useMemo(() => {
    const shortestSide = Math.min(width, height);
    const isTabletDevice = shortestSide >= theme.breakpoints.tablet;
    const isPhone = !isTabletDevice;
    const deviceType: DeviceFormFactor = isTabletDevice ? 'tablet' : 'phone';
    const isTablet = width >= theme.breakpoints.tablet;
    const isLandscape = width > height;
    const isPlayerSplitLayout =
      width >= theme.breakpoints.playerSplit || (isTablet && isLandscape);

    return {
      width,
      height,
      deviceType,
      isPhone,
      isTabletDevice,
      isTablet,
      isLandscape,
      isPlayerSplitLayout,
    };
  }, [width, height]);
}

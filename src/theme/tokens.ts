import { Platform, type ViewStyle } from 'react-native';

/**
 * 无边框层次感设计令牌：
 * - 主界面：柔和暖灰白氛围画布，靠明度落差、轻透明浮层与柔和阴影建立层级，摒弃生硬 1px 线框
 * - 选歌/播放页：统一封面氛围深色画布，封面与歌词无边界共处同一空间
 */
export const theme = {
  breakpoints: {
    /** 平板双栏布局断点：屏幕宽度 >= 600dp 切换左侧栏，否则退化为底部导航栏 */
    tablet: 600,
    /** 播放页横屏左右分栏断点 */
    playerSplit: 720,
  },
  layout: {
    sidebarWidth: 82,
    bottomTabHeight: 62,
    miniPlayerHeight: 56,
    contentMaxWidth: 1280,
  },
  colors: {
    // 暖灰白无边框主界面层级
    canvas: '#EAEAE6',
    canvasWarmTop: '#ECE9DF',
    canvasCoolBottom: '#E6E8EC',
    background: '#EFEFED',
    surface: 'rgba(255, 255, 255, 0.76)',
    surfaceSolid: '#F8F8F6',
    surfaceElevated: 'rgba(255, 255, 255, 0.90)',
    surfaceMuted: 'rgba(24, 25, 28, 0.055)',
    surfaceSubtle: 'rgba(24, 25, 28, 0.032)',
    darkCard: '#17181C',
    darkCardElevated: '#23252C',
    border: 'rgba(24, 25, 28, 0.06)',
    textPrimary: '#18191C',
    textSecondary: '#585C65',
    textMuted: '#8E929B',
    accent: '#1F2024',
    accentSoft: 'rgba(24, 25, 28, 0.07)',
    accentText: '#18191C',
    highlightWarm: '#D97736',
    highlightBlue: '#3B82F6',
    danger: '#DC2626',
    dangerSoft: 'rgba(220, 38, 38, 0.10)',
    success: '#059669',
    successSoft: 'rgba(5, 150, 105, 0.12)',

    // 沉浸播放页 & 专辑滚动页统一氛围色
    playerBg: '#0B1724',
    playerSurface: 'rgba(255, 255, 255, 0.09)',
    playerSurfaceStrong: 'rgba(255, 255, 255, 0.16)',
    playerBorder: 'rgba(255, 255, 255, 0.10)',
    playerTextPrimary: '#FFFFFF',
    playerTextSecondary: 'rgba(255, 255, 255, 0.68)',
    playerTextMuted: 'rgba(255, 255, 255, 0.36)',
    playerAccent: '#FFFFFF',
    playerAccentSoft: 'rgba(255, 255, 255, 0.18)',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 18,
    xl: 26,
    xxl: 36,
  },
  radius: {
    sm: 10,
    md: 16,
    lg: 22,
    xl: 28,
    pill: 999,
  },
  typography: {
    display: {
      fontSize: 32,
      fontWeight: '300' as const,
      lineHeight: 38,
      letterSpacing: -0.6,
    },
    titleLg: {
      fontSize: 24,
      fontWeight: '600' as const,
      lineHeight: 31,
      letterSpacing: -0.4,
    },
    titleMd: {
      fontSize: 18,
      fontWeight: '600' as const,
      lineHeight: 24,
      letterSpacing: -0.2,
    },
    titleSm: {
      fontSize: 15,
      fontWeight: '600' as const,
      lineHeight: 21,
      letterSpacing: -0.1,
    },
    body: {
      fontSize: 14,
      fontWeight: '400' as const,
      lineHeight: 20,
    },
    caption: {
      fontSize: 12,
      fontWeight: '500' as const,
      lineHeight: 16,
    },
    micro: {
      fontSize: 11,
      fontWeight: '500' as const,
      lineHeight: 14,
      letterSpacing: 0.2,
    },
  },
  shadows: {
    soft: (Platform.OS === 'web'
      ? { boxShadow: '0px 10px 30px rgba(17, 20, 28, 0.055)' }
      : Platform.OS === 'android'
        ? { boxShadow: '0px 6px 18px rgba(17, 20, 28, 0.08)' }
        : {
            shadowColor: '#11141C',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.06,
            shadowRadius: 18,
          }) as ViewStyle,
    float: (Platform.OS === 'web'
      ? { boxShadow: '0px 16px 42px rgba(12, 16, 26, 0.16)' }
      : Platform.OS === 'android'
        ? { boxShadow: '0px 10px 26px rgba(10, 13, 20, 0.18)' }
        : {
            shadowColor: '#0A0D14',
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.18,
            shadowRadius: 24,
          }) as ViewStyle,
    artwork: (Platform.OS === 'web'
      ? { boxShadow: '0px 24px 56px rgba(0, 0, 0, 0.42)' }
      : Platform.OS === 'android'
        ? { boxShadow: '0px 14px 28px rgba(0, 0, 0, 0.34)' }
        : {
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 18 },
            shadowOpacity: 0.36,
            shadowRadius: 30,
          }) as ViewStyle,
  },
} as const;

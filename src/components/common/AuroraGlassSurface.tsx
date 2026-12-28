import React from 'react';
import { Platform, StyleSheet, View, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export type AuroraGlassVariant = 'frost' | 'halo' | 'sunset' | 'heart';

export interface GlowTextOptions {
  /** 光晕颜色，默认纯白柔和辉光 */
  color?: string;
  /** 强度档位：subtle（轻微通透）/ medium（焦点标题）/ strong（歌词高亮与倒计时数字） */
  intensity?: 'subtle' | 'medium' | 'strong';
}

/**
 * 极光发光字效工具：
 * - 当 enabled 为 false（用户选择“不发光”）时严格返回空对象，不附加任何文字阴影；
 * - 当 enabled 为 true 时叠加克制的光学柔光晕，兼顾暗底通透感与文字锐度。
 */
export function getGlowTextStyle(
  enabled: boolean,
  options?: GlowTextOptions
): TextStyle {
  if (!enabled) return {};
  const intensity = options?.intensity ?? 'medium';
  const radius =
    intensity === 'strong' ? 14 : intensity === 'subtle' ? 6 : 10;
  const fallbackColor =
    intensity === 'strong'
      ? 'rgba(255, 255, 255, 0.72)'
      : intensity === 'subtle'
        ? 'rgba(255, 255, 255, 0.42)'
        : 'rgba(255, 255, 255, 0.56)';

  return {
    textShadowColor: options?.color ?? fallbackColor,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: Platform.OS === 'android' ? Math.min(radius, 12) : radius,
  };
}

interface AuroraGlassOverlayProps {
  /** 是否开启发光质感（false 时完全不渲染，零额外图层） */
  enabled: boolean;
  /** 源自极光玻璃教程的 4 种材质模式 */
  variant?: AuroraGlassVariant;
  /** 容器圆角 */
  borderRadius?: number;
  /** 可选动态光核色（如专辑封面取色 rgba/hex） */
  accentGlowColor?: string;
  /** 仅用于封面等图像层上的轻量化高光（不压暗原图） */
  subtle?: boolean;
}

/**
 * 极光玻璃质感覆盖层（纯 expo-linear-gradient 柔光折射，无生硬白色边框线，零原生依赖、120Hz 友好）：
 * - frost：底层彩色光核 + 顶部冰白柔光 + 底部柔冷折射（步行卡技法）
 * - halo：深心通透 + 四边薄荷青/天蓝/浅绿/暖黄极光边缘折射（日历卡技法）
 * - sunset：顶部与底部柔和内边缘微光（运动卡技法）
 * - heart：洋红粉到冰青白方向性上下内反光（心率卡技法）
 */
export const AuroraGlassOverlay = React.memo(function AuroraGlassOverlay({
  enabled,
  variant = 'frost',
  borderRadius = 18,
  accentGlowColor,
  subtle = false,
}: AuroraGlassOverlayProps) {
  if (!enabled) return null;

  if (variant === 'heart') {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
        <LinearGradient
          colors={['#FF2D94', '#FF7EC4', '#FFD7F2']}
          locations={[0, 0.56, 1]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(255,255,255,0.72)', 'rgba(148,221,255,0.28)', 'rgba(255,255,255,0)']}
          locations={[0, 0.42, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.55 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(204,244,255,0)', 'rgba(191,238,255,0.45)', 'rgba(204,244,255,0.88)']}
          locations={[0, 0.68, 1]}
          start={{ x: 0.5, y: 0.45 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }

  if (variant === 'halo') {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
        {/* 顶右薄荷青极光边 */}
        <LinearGradient
          colors={[
            accentGlowColor ?? 'rgba(119, 255, 217, 0.34)',
            'rgba(128, 211, 255, 0.14)',
            'rgba(255, 255, 255, 0)',
          ]}
          locations={[0, 0.35, 1]}
          start={{ x: 0.85, y: 0 }}
          end={{ x: 0.35, y: 0.62 }}
          style={StyleSheet.absoluteFill}
        />
        {/* 底左薄荷绿/暖白极光边 */}
        <LinearGradient
          colors={[
            'rgba(172, 228, 146, 0.24)',
            'rgba(255, 252, 177, 0.12)',
            'rgba(255, 255, 255, 0)',
          ]}
          locations={[0, 0.32, 1]}
          start={{ x: 0.1, y: 1 }}
          end={{ x: 0.65, y: 0.45 }}
          style={StyleSheet.absoluteFill}
        />
        {/* 顶部柔白玻璃折射边 */}
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.30)', 'rgba(255, 255, 255, 0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.28 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }

  if (variant === 'sunset') {
    const edgeOpacity = subtle ? 0.26 : 0.42;
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
        {/* 顶部柔白内高光 */}
        <LinearGradient
          colors={[`rgba(255, 255, 255, ${edgeOpacity})`, 'rgba(255, 255, 255, 0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: subtle ? 0.2 : 0.34 }}
          style={StyleSheet.absoluteFill}
        />
        {/* 底部极淡暖白反光 */}
        <LinearGradient
          colors={[
            'rgba(255, 255, 255, 0)',
            accentGlowColor ?? `rgba(255, 250, 161, ${subtle ? 0.14 : 0.24})`,
          ]}
          start={{ x: 0.5, y: subtle ? 0.8 : 0.65 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }

  // 默认 frost：底层柔光光核 + 顶部冰白柔光 + 底部柔冷折射
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
      <LinearGradient
        colors={[
          accentGlowColor ?? 'rgba(106, 230, 255, 0.26)',
          'rgba(97, 152, 255, 0.14)',
          'rgba(255, 255, 255, 0.02)',
        ]}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0.2 }}
        end={{ x: 1, y: 0.9 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.24)', 'rgba(255, 255, 255, 0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.42 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(122, 186, 255, 0)', 'rgba(122, 186, 255, 0.22)']}
        start={{ x: 0.5, y: 0.62 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});

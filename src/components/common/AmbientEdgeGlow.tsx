import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useThemeColors } from '@/theme/useAppTheme';
import { useArtworkPalette } from '@/utils/artworkColor';

function deriveTrackRhythmProfile(trackId?: string) {
  let hash = 2166136261;
  const seed = trackId || 'default-track';
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const norm = (Math.abs(hash) % 1000) / 1000;
  // 极柔和慢呼吸节拍（1.8s~2.6s），纯原生 UI 线程驱动零 JS 轮询开销
  const primaryHalfMs = 1800 + Math.round(norm * 800);
  const secondaryHalfMs = 2150 + Math.round((1 - norm) * 850);
  return { primaryHalfMs, secondaryHalfMs };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(147, 197, 253, ${alpha})`;
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 极简四边微光氛围灯效（置于背景之上、所有交互 UI 之下）：
 * - 全程使用纯原生驱动 `Animated.loop` 双波段异步呼吸（0 JS 定时器唤醒，丝滑省电）；
 * - 摒弃厚重色带与底部色块，采用贴边丝绸羽化光晕（5 阶指数衰减至完全透明）；
 * - 浅色/深色主题自动适配透明度，白昼浅色主题下清透克制不糊屏。
 */
export const AmbientEdgeGlow = React.memo(function AmbientEdgeGlow() {
  const isAppActive = useIsAppActive();
  const { colors } = useThemeColors();
  const enabled = useSettingsStore((s) => s.ambientEdgeGlow);
  const intensity = useSettingsStore((s) => s.ambientEdgeIntensity);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);

  const isPlaying = status === 'playing';
  const shouldRenderTarget = enabled && Boolean(currentTrack);
  const [rendered, setRendered] = useState(shouldRenderTarget);

  const fallbackTint =
    typeof currentTrack?.extra?.accentTint === 'string'
      ? currentTrack.extra.accentTint
      : undefined;
  const palette = useArtworkPalette(currentTrack?.coverUrl, fallbackTint);

  const rhythm = useMemo(
    () => deriveTrackRhythmProfile(currentTrack?.id),
    [currentTrack?.id]
  );

  const masterOpacity = useRef(new Animated.Value(0)).current;
  const primaryGlow = useRef(new Animated.Value(0.42)).current;
  const secondaryGlow = useRef(new Animated.Value(0.36)).current;

  const edgeOpacities = useMemo(
    () => ({
      top: primaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.58, 1] }),
      bottom: secondaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.48, 0.92] }),
      left: primaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.54, 0.98] }),
      right: secondaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.54, 0.98] }),
    }),
    [primaryGlow, secondaryGlow]
  );

  useEffect(() => {
    if (shouldRenderTarget) setRendered(true);
    const level = Math.max(0.1, Math.min(1, intensity));
    Animated.timing(masterOpacity, {
      toValue: shouldRenderTarget ? (isPlaying ? level : level * 0.34) : 0,
      duration: isPlaying ? 380 : 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !shouldRenderTarget) {
        setRendered(false);
      }
    });
  }, [shouldRenderTarget, isPlaying, intensity, masterOpacity]);

  useEffect(() => {
    if (!enabled || !isPlaying || !currentTrack || !isAppActive) {
      primaryGlow.stopAnimation();
      secondaryGlow.stopAnimation();
      return;
    }

    const primaryLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(primaryGlow, {
          toValue: 0.94,
          duration: rhythm.primaryHalfMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(primaryGlow, {
          toValue: 0.34,
          duration: rhythm.primaryHalfMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const secondaryLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(secondaryGlow, {
          toValue: 0.3,
          duration: rhythm.secondaryHalfMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(secondaryGlow, {
          toValue: 0.92,
          duration: rhythm.secondaryHalfMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    primaryLoop.start();
    secondaryLoop.start();

    return () => {
      primaryLoop.stop();
      secondaryLoop.stop();
    };
  }, [enabled, isPlaying, currentTrack, isAppActive, rhythm, primaryGlow, secondaryGlow]);

  if (!rendered) return null;

  const peak = colors.isDark ? 0.68 : 0.42;
  const primaryStops: [string, string, string, string, string] = [
    hexToRgba(palette.glowColor, peak),
    hexToRgba(palette.glowColor, peak * 0.56),
    hexToRgba(palette.glowColor, peak * 0.24),
    hexToRgba(palette.glowColor, peak * 0.06),
    'rgba(0,0,0,0)',
  ];
  const reverseSecondaryStops: [string, string, string, string, string] = [
    'rgba(0,0,0,0)',
    hexToRgba(palette.secondaryColor, peak * 0.055),
    hexToRgba(palette.secondaryColor, peak * 0.22),
    hexToRgba(palette.secondaryColor, peak * 0.52),
    hexToRgba(palette.secondaryColor, peak * 0.96),
  ];

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.container, { opacity: masterOpacity }]}
    >
      <Animated.View style={[styles.edgeTop, { opacity: edgeOpacities.top }]}>
        <LinearGradient
          colors={primaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.edgeBottom, { opacity: edgeOpacities.bottom }]}>
        <LinearGradient
          colors={reverseSecondaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.edgeLeft, { opacity: edgeOpacities.left }]}>
        <LinearGradient
          colors={primaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.edgeRight, { opacity: edgeOpacities.right }]}>
        <LinearGradient
          colors={reverseSecondaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  container: {
    zIndex: 0,
    overflow: 'hidden',
  },
  edgeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 84,
  },
  edgeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 92,
  },
  edgeLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 68,
  },
  edgeRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 68,
  },
});

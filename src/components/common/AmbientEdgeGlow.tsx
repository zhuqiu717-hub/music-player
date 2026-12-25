import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useArtworkPalette } from '@/utils/artworkColor';

function deriveTrackRhythmProfile(trackId?: string) {
  let hash = 2166136261;
  const seed = trackId || 'default-track';
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const norm = (Math.abs(hash) % 1000) / 1000;
  // 按慢拍半拍周期（每 1.1s~1.6s 一轮柔和律动）避免高频频闪
  const barPulseMs = 1100 + Math.round(norm * 500);
  return { barPulseMs, phaseOffset: norm * Math.PI * 2 };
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
 * 屏幕四边柔光氛围灯效（无生硬圆形块，克制低频呼吸律动）：
 * - 颜色实时取自当前专辑封面的真实主色与辅色；
 * - 仅沿屏幕四条边缘由亮至全透明自然晕染；
 * - 放缓至柔和慢节拍律动，在重音与高潮处缓缓舒展，绝不频闪刺眼。
 */
export const AmbientEdgeGlow = React.memo(function AmbientEdgeGlow() {
  const isAppActive = useIsAppActive();
  const enabled = useSettingsStore((s) => s.ambientEdgeGlow);
  const intensity = useSettingsStore((s) => s.ambientEdgeIntensity);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  // 不再订阅 80ms positionMs / durationMs，彻底消除 12.5fps 重渲染风暴；改在 interval 内按需读取 getState()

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
  const primaryGlow = useRef(new Animated.Value(0.3)).current;
  const secondaryGlow = useRef(new Animated.Value(0.25)).current;

  const edgeOpacities = useMemo(
    () => ({
      top: primaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.38, 0.86] }),
      bottom: primaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.48, 0.98] }),
      left: primaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.36, 0.84] }),
      right: secondaryGlow.interpolate({ inputRange: [0, 1], outputRange: [0.36, 0.84] }),
    }),
    [primaryGlow, secondaryGlow]
  );

  useEffect(() => {
    if (shouldRenderTarget) setRendered(true);
    const level = Math.max(0.1, Math.min(1, intensity));
    Animated.timing(masterOpacity, {
      toValue: shouldRenderTarget ? (isPlaying ? level : level * 0.35) : 0,
      duration: isPlaying ? 320 : 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !shouldRenderTarget) {
        setRendered(false);
      }
    });
  }, [shouldRenderTarget, isPlaying, intensity, masterOpacity]);

  useEffect(() => {
    if (!enabled || !isPlaying || !currentTrack || !isAppActive) return;

    const tick = () => {
      const { positionMs: nowMs, durationMs: durMs } = usePlayerStore.getState();
      const ratio = durMs > 0 ? (nowMs % durMs) / durMs : (nowMs % 180_000) / 180_000;
      const chorus1 = Math.exp(-Math.pow((ratio - 0.35) / 0.16, 2));
      const chorus2 = Math.exp(-Math.pow((ratio - 0.76) / 0.18, 2));
      const climax = 0.45 + Math.max(chorus1, chorus2) * 0.55;

      const tSec = nowMs / 1000;
      const slowWave = 0.5 + 0.5 * Math.sin((nowMs / rhythm.barPulseMs) * Math.PI * 2);
      const harmonicWave = 0.5 + 0.5 * Math.sin(tSec * 1.65 + rhythm.phaseOffset);

      const nextPrimary = Math.min(1, (0.28 + slowWave * 0.42) * climax);
      const nextSecondary = Math.min(1, (0.24 + harmonicWave * 0.40) * climax);

      Animated.parallel([
        Animated.timing(primaryGlow, {
          toValue: nextPrimary,
          duration: 460,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(secondaryGlow, {
          toValue: nextSecondary,
          duration: 460,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]).start();
    };

    tick();
    const timer = setInterval(tick, 480);
    return () => clearInterval(timer);
  }, [enabled, isPlaying, currentTrack, isAppActive, rhythm, primaryGlow, secondaryGlow]);

  if (!rendered) return null;

  const primaryEdge = hexToRgba(palette.glowColor, 0.88);
  const primaryMid = hexToRgba(palette.glowColor, 0.38);
  const secondaryEdge = hexToRgba(palette.secondaryColor, 0.84);
  const secondaryMid = hexToRgba(palette.secondaryColor, 0.34);

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.container, { opacity: masterOpacity }]}
    >
      {/* 顶部柔和氛围边 */}
      <Animated.View style={[styles.edgeTop, { opacity: edgeOpacities.top }]}>
        <LinearGradient
          colors={[primaryEdge, primaryMid, 'rgba(0,0,0,0)']}
          locations={[0, 0.42, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 底部浓郁氛围边（左右斜向融合专辑主色与辅色，减少重绘叠层） */}
      <Animated.View style={[styles.edgeBottom, { opacity: edgeOpacities.bottom }]}>
        <LinearGradient
          colors={['rgba(0,0,0,0)', primaryMid, primaryEdge]}
          locations={[0, 0.48, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.15, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0)', secondaryMid, secondaryEdge]}
          locations={[0, 0.52, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 左侧浓郁氛围边 */}
      <Animated.View style={[styles.edgeLeft, { opacity: edgeOpacities.left }]}>
        <LinearGradient
          colors={[primaryEdge, primaryMid, 'rgba(0,0,0,0)']}
          locations={[0, 0.42, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 右侧浓郁氛围边 */}
      <Animated.View style={[styles.edgeRight, { opacity: edgeOpacities.right }]}>
        <LinearGradient
          colors={['rgba(0,0,0,0)', secondaryMid, secondaryEdge]}
          locations={[0, 0.58, 1]}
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
    zIndex: 45,
    overflow: 'hidden',
  },
  edgeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 64,
  },
  edgeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  edgeLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 58,
  },
  edgeRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 58,
  },
});

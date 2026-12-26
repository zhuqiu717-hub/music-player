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
  // 极柔和慢呼吸节拍（1.6s~2.3s），模拟玻璃折射的环境微光，绝不频闪
  const barPulseMs = 1600 + Math.round(norm * 700);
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
 * 重构后的极简四边微光氛围灯效（置于背景之上、所有交互 UI 之下）：
 * - 摒弃厚重色带与底部色块，采用贴边极窄丝绸羽化光晕（5 阶指数衰减至完全透明）；
 * - 浅色/深色主题自动适配透明度，白昼浅色主题下清透克制不糊屏；
 * - 严格沿四边自然弥散（无四角圆环、无硬切边），随曲目双色慢拍柔和呼吸。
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
  const primaryGlow = useRef(new Animated.Value(0.35)).current;
  const secondaryGlow = useRef(new Animated.Value(0.3)).current;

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
    // 暂停态收敛为柔和余晖，播放态完整呈现饱满四边氛围光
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
    if (!enabled || !isPlaying || !currentTrack || !isAppActive) return;

    const tick = () => {
      const { positionMs: nowMs, durationMs: durMs } = usePlayerStore.getState();
      const ratio = durMs > 0 ? (nowMs % durMs) / durMs : (nowMs % 180_000) / 180_000;
      const chorus1 = Math.exp(-Math.pow((ratio - 0.35) / 0.18, 2));
      const chorus2 = Math.exp(-Math.pow((ratio - 0.76) / 0.2, 2));
      const climax = 0.52 + Math.max(chorus1, chorus2) * 0.48;

      const tSec = nowMs / 1000;
      const slowWave = 0.5 + 0.5 * Math.sin((nowMs / rhythm.barPulseMs) * Math.PI * 2);
      const harmonicWave = 0.5 + 0.5 * Math.sin(tSec * 1.15 + rhythm.phaseOffset);

      const nextPrimary = Math.min(1, (0.34 + slowWave * 0.46) * climax);
      const nextSecondary = Math.min(1, (0.3 + harmonicWave * 0.44) * climax);

      Animated.parallel([
        Animated.timing(primaryGlow, {
          toValue: nextPrimary,
          duration: 620,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(secondaryGlow, {
          toValue: nextSecondary,
          duration: 620,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]).start();
    };

    tick();
    const timer = setInterval(tick, 640);
    return () => clearInterval(timer);
  }, [enabled, isPlaying, currentTrack, isAppActive, rhythm, primaryGlow, secondaryGlow]);

  if (!rendered) return null;

  // 增强四边丝绸羽化氛围光强度：深色更饱满通透、浅色柔和鲜明，同时保持 5 阶指数衰减至完全透明无硬切边
  const peak = colors.isDark ? 0.68 : 0.42;
  const primaryStops: [string, string, string, string, string] = [
    hexToRgba(palette.glowColor, peak),
    hexToRgba(palette.glowColor, peak * 0.56),
    hexToRgba(palette.glowColor, peak * 0.24),
    hexToRgba(palette.glowColor, peak * 0.06),
    'rgba(0,0,0,0)',
  ];
  const secondaryStops: [string, string, string, string, string] = [
    hexToRgba(palette.secondaryColor, peak * 0.96),
    hexToRgba(palette.secondaryColor, peak * 0.52),
    hexToRgba(palette.secondaryColor, peak * 0.22),
    hexToRgba(palette.secondaryColor, peak * 0.055),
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
      {/* 顶部氛围光带：紧贴顶边自然向内丝绸羽化 */}
      <Animated.View style={[styles.edgeTop, { opacity: edgeOpacities.top }]}>
        <LinearGradient
          colors={primaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 底部氛围余光：位于所有 UI 底层，柔和向上弥散无方块切边 */}
      <Animated.View style={[styles.edgeBottom, { opacity: edgeOpacities.bottom }]}>
        <LinearGradient
          colors={reverseSecondaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 左侧贴边氛围光 */}
      <Animated.View style={[styles.edgeLeft, { opacity: edgeOpacities.left }]}>
        <LinearGradient
          colors={primaryStops}
          locations={[0, 0.22, 0.5, 0.78, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 右侧贴边氛围光 */}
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

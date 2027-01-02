import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

interface AnimatedAlbumDeckProps {
  track: MusicItem;
  size: number;
  isPlaying?: boolean;
  borderRadius?: number;
}

const PAUSED_COVER_SCALE = 0.86;

/**
 * 切歌专辑封面物理动效栈（慢节奏非线性编排 + 播放/暂停呼吸缩放）：
 * - 统一播放/暂停阻尼手感：暂停时柔缓微缩至 0.86，播放时非线性弹簧舒展至 1.0
 */
export const AnimatedAlbumDeck = React.memo(function AnimatedAlbumDeck({
  track,
  size,
  isPlaying = true,
  borderRadius = 16,
}: AnimatedAlbumDeckProps) {
  const trackKey = `${track.pluginId}::${track.id}`;
  const [displayedTrack, setDisplayedTrack] = useState<MusicItem>(track);
  const [outgoingTrack, setOutgoingTrack] = useState<MusicItem | null>(null);

  const incomingProgress = useRef(new Animated.Value(1)).current;
  const outgoingProgress = useRef(new Animated.Value(0)).current;
  const breathScale = useRef(new Animated.Value(isPlaying ? 1 : PAUSED_COVER_SCALE)).current;
  const prevKeyRef = useRef(trackKey);

  useEffect(() => {
    breathScale.stopAnimation();
    Animated.spring(breathScale, {
      toValue: isPlaying ? 1 : PAUSED_COVER_SCALE,
      stiffness: 240,
      damping: 20,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
  }, [isPlaying, breathScale]);

  useEffect(() => {
    if (trackKey === prevKeyRef.current) return;

    const prevTrack = displayedTrack;
    prevKeyRef.current = trackKey;
    setOutgoingTrack(prevTrack);
    setDisplayedTrack(track);

    incomingProgress.stopAnimation();
    outgoingProgress.stopAnimation();
    incomingProgress.setValue(0);
    outgoingProgress.setValue(0);

    Animated.parallel([
      // 旧封面：720ms 非线性左移渐隐
      Animated.timing(outgoingProgress, {
        toValue: 1,
        ...originMotion.albumExitTiming,
      }),
      // 新封面：错峰 115ms 从原封面正下方缓缓浮现
      Animated.sequence([
        Animated.delay(originMotion.albumLiftDelayMs),
        Animated.spring(incomingProgress, {
          toValue: 1,
          ...originMotion.albumLiftSpring,
        }),
      ]),
    ]).start(({ finished }) => {
      if (finished) {
        setOutgoingTrack(null);
      }
    });
  }, [trackKey, track, displayedTrack, incomingProgress, outgoingProgress]);

  const anims = useMemo(
    () => ({
      incomingTranslateY: incomingProgress.interpolate({
        inputRange: [0, 0.35, 0.75, 1],
        outputRange: [82, 36, 8, 0],
      }),
      incomingScale: incomingProgress.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: [0.83, 0.94, 1],
      }),
      incomingOpacity: incomingProgress.interpolate({
        inputRange: [0, 0.25, 0.65, 1],
        outputRange: [0, 0.48, 0.92, 1],
      }),
      // 新封面从模糊柔焦逐渐清晰对焦，旧封面左移退场时同步渐进虚化溶解
      incomingBlurOpacity: incomingProgress.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: [0.82, 0.34, 0],
      }),
      outgoingTranslateX: outgoingProgress.interpolate({
        inputRange: [0, 0.22, 0.62, 1],
        outputRange: [
          0,
          -Math.round(size * 0.06),
          -Math.round(size * 0.30),
          -Math.round(size * 0.46),
        ],
      }),
      outgoingScale: outgoingProgress.interpolate({
        inputRange: [0, 0.4, 1],
        outputRange: [1, 0.96, 0.89],
      }),
      outgoingRotate: outgoingProgress.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: ['0deg', '-1.2deg', '-3.4deg'],
      }),
      outgoingOpacity: outgoingProgress.interpolate({
        inputRange: [0, 0.2, 0.62, 1],
        outputRange: [1, 0.94, 0.40, 0],
      }),
      outgoingBlurOpacity: outgoingProgress.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.48, 0.88],
      }),
    }),
    [incomingProgress, outgoingProgress, size]
  );

  const incomingBlurUri = useMemo(
    () => (displayedTrack.coverUrl ? getOptimizedCoverUrl(displayedTrack.coverUrl, 56) : undefined),
    [displayedTrack.coverUrl]
  );
  const outgoingBlurUri = useMemo(
    () => (outgoingTrack?.coverUrl ? getOptimizedCoverUrl(outgoingTrack.coverUrl, 56) : undefined),
    [outgoingTrack?.coverUrl]
  );

  return (
    <Animated.View
      style={[
        styles.stage,
        {
          width: size,
          height: size,
          transform: [{ scale: breathScale }],
        },
      ]}
    >
      {/* 新封面：位于下方，从柔焦朦胧逐渐清晰浮现 */}
      <Animated.View
        style={[
          styles.layer,
          {
            zIndex: 1,
            opacity: anims.incomingOpacity,
            transform: [
              { translateY: anims.incomingTranslateY },
              { scale: anims.incomingScale },
            ],
          },
        ]}
      >
        <View style={[{ width: size, height: size, borderRadius, overflow: 'hidden' }, theme.shadows.artwork]}>
          <CoverArtwork
            uri={displayedTrack.coverUrl}
            size={size}
            borderRadius={borderRadius}
            dark
          />
          {incomingBlurUri ? (
            <Animated.Image
              pointerEvents="none"
              source={{ uri: incomingBlurUri }}
              blurRadius={Platform.OS === 'web' ? 16 : 10}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              fadeDuration={Platform.OS === 'android' ? 0 : undefined}
              style={[
                StyleSheet.absoluteFill,
                { borderRadius, opacity: anims.incomingBlurOpacity },
              ]}
            />
          ) : null}
        </View>
      </Animated.View>

      {/* 旧封面：位于顶层，非线性左移伴随渐进模糊缓缓溶解 */}
      {outgoingTrack ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              zIndex: 2,
              opacity: anims.outgoingOpacity,
              transform: [
                { translateX: anims.outgoingTranslateX },
                { scale: anims.outgoingScale },
                { rotate: anims.outgoingRotate },
              ],
            },
          ]}
        >
          <View style={[{ width: size, height: size, borderRadius, overflow: 'hidden' }, theme.shadows.artwork]}>
            <CoverArtwork
              uri={outgoingTrack.coverUrl}
              size={size}
              borderRadius={borderRadius}
              dark
            />
            {outgoingBlurUri ? (
              <Animated.Image
                pointerEvents="none"
                source={{ uri: outgoingBlurUri }}
                blurRadius={Platform.OS === 'web' ? 16 : 10}
                resizeMode="cover"
                resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
                fadeDuration={Platform.OS === 'android' ? 0 : undefined}
                style={[
                  StyleSheet.absoluteFill,
                  { borderRadius, opacity: anims.outgoingBlurOpacity },
                ]}
              />
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  stage: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

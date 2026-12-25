import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';

interface AnimatedAlbumDeckProps {
  track: MusicItem;
  size: number;
  isPlaying?: boolean;
  borderRadius?: number;
}

/**
 * 切歌专辑封面物理动效栈（慢节奏非线性编排 + 播放/暂停呼吸缩放）：
 * - 当前歌曲专辑封面（顶层）：720ms 非线性惯性左移、柔和微倾与渐进消散
 * - 下一首歌曲专辑封面（底层）：错峰 115ms 后从下方带着重量感物理弹簧缓缓浮升放大至前景
 * - 暂停时封面柔缓微缩至 0.925，播放时非线性弹簧舒展回弹至 1.0
 */
export function AnimatedAlbumDeck({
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
  const breathScale = useRef(new Animated.Value(isPlaying ? 1 : 0.925)).current;
  const prevKeyRef = useRef(trackKey);

  useEffect(() => {
    breathScale.stopAnimation();
    Animated.spring(breathScale, {
      toValue: isPlaying ? 1 : 0.925,
      ...originMotion.playBreathSpring,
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

  // 多段非线性插值：起始柔和蓄力，中段舒展浮升，末段丝滑落位
  const incomingTranslateY = incomingProgress.interpolate({
    inputRange: [0, 0.35, 0.75, 1],
    outputRange: [82, 36, 8, 0],
  });
  const incomingScale = incomingProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.83, 0.94, 1],
  });
  const incomingOpacity = incomingProgress.interpolate({
    inputRange: [0, 0.25, 0.65, 1],
    outputRange: [0, 0.48, 0.92, 1],
  });

  // 旧封面多段非线性位移与淡出：先轻离位，再顺滑左移消散
  const outgoingTranslateX = outgoingProgress.interpolate({
    inputRange: [0, 0.22, 0.62, 1],
    outputRange: [
      0,
      -Math.round(size * 0.06),
      -Math.round(size * 0.30),
      -Math.round(size * 0.46),
    ],
  });
  const outgoingScale = outgoingProgress.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [1, 0.96, 0.89],
  });
  const outgoingRotate = outgoingProgress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: ['0deg', '-1.2deg', '-3.4deg'],
  });
  const outgoingOpacity = outgoingProgress.interpolate({
    inputRange: [0, 0.2, 0.62, 1],
    outputRange: [1, 0.94, 0.40, 0],
  });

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
      {/* 新封面：位于下方，错峰后缓缓浮现 */}
      <Animated.View
        style={[
          styles.layer,
          {
            zIndex: 1,
            opacity: incomingOpacity,
            transform: [
              { translateY: incomingTranslateY },
              { scale: incomingScale },
            ],
          },
        ]}
      >
        <CoverArtwork
          uri={displayedTrack.coverUrl}
          size={size}
          borderRadius={borderRadius}
          dark
          style={theme.shadows.artwork}
        />
      </Animated.View>

      {/* 旧封面：位于顶层，非线性左移渐渐消失 */}
      {outgoingTrack ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              zIndex: 2,
              opacity: outgoingOpacity,
              transform: [
                { translateX: outgoingTranslateX },
                { scale: outgoingScale },
                { rotate: outgoingRotate },
              ],
            },
          ]}
        >
          <CoverArtwork
            uri={outgoingTrack.coverUrl}
            size={size}
            borderRadius={borderRadius}
            dark
            style={theme.shadows.artwork}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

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

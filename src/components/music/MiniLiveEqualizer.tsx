import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useIsAppActive } from '@/hooks/useIsAppActive';

interface MiniLiveEqualizerProps {
  isPlaying: boolean;
  color: string;
  paused?: boolean;
}

/**
 * 顶部「正在播放 / 已暂停」旁的 3 颗细粒律动指示点：
 * - 播放时波浪起伏，暂停 / 后台 / 被全屏播放页遮挡时自动静止省电。
 */
export const MiniLiveEqualizer = React.memo(function MiniLiveEqualizer({
  isPlaying,
  color,
  paused = false,
}: MiniLiveEqualizerProps) {
  const isAppActive = useIsAppActive();
  const shouldAnimate = isPlaying && isAppActive && !paused;
  const dots = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  const dotStyles = useMemo(
    () =>
      dots.map((val) => ({
        opacity: val.interpolate({
          inputRange: [0, 1],
          outputRange: [0.42, 1],
        }),
        transform: [
          {
            translateY: val.interpolate({
              inputRange: [0, 1],
              outputRange: [1.2, -2.2],
            }),
          },
        ],
      })),
    [dots]
  );

  useEffect(() => {
    if (!shouldAnimate) {
      dots.forEach((d) => d.stopAnimation());
      Animated.parallel(
        dots.map((d) =>
          Animated.timing(d, {
            toValue: 0,
            duration: 240,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          })
        )
      ).start();
      return;
    }

    const loops = dots.map((d, i) =>
      Animated.sequence([
        Animated.delay(i * 140),
        Animated.loop(
          Animated.sequence([
            Animated.timing(d, {
              toValue: 1,
              duration: 520,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(d, {
              toValue: 0,
              duration: 520,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        ),
      ])
    );

    loops.forEach((l) => l.start());
    return () => {
      loops.forEach((l) => l.stop());
    };
  }, [shouldAnimate, dots]);

  return (
    <View style={styles.miniDotWave}>
      {dotStyles.map((animStyle, idx) => (
        <Animated.View
          key={idx}
          style={[styles.miniDot, { backgroundColor: color }, animStyle]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  miniDotWave: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 12,
  },
  miniDot: {
    width: 2.6,
    height: 2.6,
    borderRadius: 1.3,
  },
});

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export type MotionPreset =
  | 'none'
  | 'blurFocus'
  | 'slideLeft'
  | 'slideRight'
  | 'zoomRise'
  | 'fadeRise';

interface OriginMotionViewProps {
  motionKey: string;
  preset?: MotionPreset;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * 柔和空间转场容器：
 * 仅驱动原生 opacity + 微幅位移/纵深缩放，不叠加局部暗色遮罩，避免在通透背景与安全区边缘露出矩形压暗框。
 */
export function OriginMotionView({
  motionKey,
  preset = 'blurFocus',
  style,
  children,
}: OriginMotionViewProps) {
  const progress = useRef(new Animated.Value(1)).current;
  const lastMotionKeyRef = useRef(motionKey);

  useEffect(() => {
    if (preset === 'none' || lastMotionKeyRef.current === motionKey) {
      lastMotionKeyRef.current = motionKey;
      progress.setValue(1);
      return;
    }
    lastMotionKeyRef.current = motionKey;

    progress.stopAnimation();
    progress.setValue(0);

    const duration =
      preset === 'blurFocus'
        ? 480
        : preset === 'zoomRise'
          ? 440
          : 400;

    Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: true,
    }).start();
  }, [motionKey, preset, progress]);

  const translateX =
    preset === 'slideLeft'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] })
      : preset === 'slideRight'
        ? progress.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] })
        : 0;

  const translateY =
    preset === 'zoomRise'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] })
      : preset === 'fadeRise'
        ? progress.interpolate({ inputRange: [0, 1], outputRange: [4, 0] })
        : preset === 'blurFocus'
          ? progress.interpolate({ inputRange: [0, 1], outputRange: [2, 0] })
          : 0;

  const scale =
    preset === 'blurFocus'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [0.997, 1] })
      : 1;

  const opacity =
    preset === 'blurFocus'
      ? progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0.08, 1],
        })
      : progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, 1],
        });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
});

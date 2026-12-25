import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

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
 * 柔和慢聚焦空间转场容器：
 * - blurFocus：下一页从轻柔朦胧中缓慢清晰聚焦（Web 端叠加真实 backdropFilter 高斯雾面渐散，
 *   安卓端使用 GPU 硬件纹理 + 轻雾纱缓慢褪去 + 微幅纵深舒展，兼顾高级感与 60fps 流畅度）
 */
export function OriginMotionView({
  motionKey,
  preset = 'blurFocus',
  style,
  children,
}: OriginMotionViewProps) {
  const { colors } = useAppTheme();
  const progress = useRef(new Animated.Value(1)).current;
  const lastMotionKeyRef = useRef(motionKey);
  const [veilActive, setVeilActive] = useState(false);

  useEffect(() => {
    if (preset === 'none' || lastMotionKeyRef.current === motionKey) {
      lastMotionKeyRef.current = motionKey;
      progress.setValue(1);
      setVeilActive(false);
      return;
    }
    lastMotionKeyRef.current = motionKey;

    progress.stopAnimation();
    progress.setValue(0);
    const isBlurPreset = preset === 'blurFocus';
    if (isBlurPreset) {
      setVeilActive(true);
    }

    const duration = isBlurPreset
      ? 560
      : preset === 'zoomRise'
        ? 420
        : 380;

    Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && isBlurPreset) {
        setVeilActive(false);
      }
    });
  }, [motionKey, preset, progress]);

  const translateX =
    preset === 'slideLeft'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] })
      : preset === 'slideRight'
        ? progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] })
        : 0;

  const translateY =
    preset === 'zoomRise'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [22, 0] })
      : preset === 'fadeRise'
        ? progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] })
        : preset === 'blurFocus'
          ? progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] })
          : 0;

  const scale =
    preset === 'blurFocus'
      ? progress.interpolate({ inputRange: [0, 1], outputRange: [0.986, 1] })
      : 1;

  const opacity =
    preset === 'blurFocus'
      ? progress.interpolate({
          inputRange: [0, 0.35, 1],
          outputRange: [0.18, 0.72, 1],
        })
      : progress.interpolate({
          inputRange: [0, 0.55, 1],
          outputRange: [0, 0.88, 1],
        });

  // 慢聚焦雾面遮罩：由朦胧缓缓散开至完全通透
  const veilOpacity = progress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1, 0.42, 0],
  });

  const webBlurStyle =
    Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <Animated.View
      renderToHardwareTextureAndroid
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

      {veilActive ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            webBlurStyle,
            {
              opacity: veilOpacity,
              backgroundColor: colors.isDark
                ? 'rgba(10, 12, 18, 0.36)'
                : 'rgba(244, 246, 250, 0.42)',
            },
          ]}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
});

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

interface AmbientBackdropProps {
  /** 当前专辑封面地址，用于渲染整屏虚化氛围底色 */
  artworkUri?: string;
  /** 自动取色或兜底深色底垫 */
  tintColor?: string;
  /** 自动提取的封面高饱和主色光晕（rgba） */
  auraColor?: string;
  /** 邻近撞色光晕（rgba），增强双色流动层次 */
  secondaryColor?: string;
  /** 暗度等级：player 浓烈沉浸；carousel 更通透突出专辑层次 */
  intensity?: 'player' | 'carousel';
  /** 转场动画期间为 true：首帧仅渲染纯底色与单层静态光洗，转场落定后再挂载模糊图与离屏流体光幕并平滑淡入 */
  deferHeavyEffects?: boolean;
}

/**
 * 无边界高饱和流体氛围画布：
 * - 底层虚化专辑封面 + 两层超大外扩（184% 尺寸）异步旋转漂移双色流体光幕；
 * - 所有动态图层四边均远超屏幕边界，彻底杜绝平移/缩放露出矩形色块边线的问题。
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  artworkUri,
  tintColor = theme.colors.playerBg,
  auraColor = 'rgba(79, 155, 255, 0.56)',
  secondaryColor = 'rgba(168, 85, 247, 0.42)',
  intensity = 'player',
  deferHeavyEffects = false,
}: AmbientBackdropProps) {
  const isAppActive = useIsAppActive();
  const isFocused = useIsFocused();
  const fluidEnabled = useSettingsStore((s) => s.fluidGradientBackground);
  const isMotionFrozen = useUiStore((s) => s.motionFreezeCount > 0);
  const enableThirdWave = Platform.OS === 'web' && fluidEnabled;
  const shouldAnimate =
    !deferHeavyEffects && !isMotionFrozen && isAppActive && isFocused && fluidEnabled;
  const isPlayer = intensity === 'player';
  // 模糊底图强制拉取 150–180px 极小缩略图（解码像素量降 16 倍），观感柔焦不变且 GPU 采样开销降 80%+
  const lowResArtworkUri = useMemo(
    () => getOptimizedCoverUrl(artworkUri, 40),
    [artworkUri]
  );
  const [prevArtwork, setPrevArtwork] = useState<string | undefined>(undefined);
  const [activeArtwork, setActiveArtwork] = useState<string | undefined>(lowResArtworkUri);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const heavyRevealAnim = useRef(new Animated.Value(deferHeavyEffects ? 0 : 1)).current;
  const wasDeferredRef = useRef(deferHeavyEffects);
  // 素数周期异步流体渐变（纯原生驱动，转场期间、后台或关闭时自动暂停）
  const driftA = useRef(new Animated.Value(0)).current;
  const driftB = useRef(new Animated.Value(0)).current;
  const driftC = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (deferHeavyEffects) {
      wasDeferredRef.current = true;
      heavyRevealAnim.stopAnimation();
      heavyRevealAnim.setValue(0);
      return;
    }
    if (wasDeferredRef.current) {
      wasDeferredRef.current = false;
      heavyRevealAnim.stopAnimation();
      heavyRevealAnim.setValue(0);
      Animated.timing(heavyRevealAnim, {
        toValue: 1,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start();
    }
  }, [deferHeavyEffects, heavyRevealAnim]);

  useEffect(() => {
    if (!shouldAnimate) {
      driftA.stopAnimation();
      driftB.stopAnimation();
      driftC.stopAnimation();
      return;
    }
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(driftA, {
          toValue: 1,
          duration: 10500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftA, {
          toValue: 0,
          duration: 10500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(driftB, {
          toValue: 1,
          duration: 14500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftB, {
          toValue: 0,
          duration: 14500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopC = enableThirdWave
      ? Animated.loop(
          Animated.sequence([
            Animated.timing(driftC, {
              toValue: 1,
              duration: 18700,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(driftC, {
              toValue: 0,
              duration: 18700,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        )
      : null;
    loopA.start();
    loopB.start();
    loopC?.start();
    return () => {
      loopA.stop();
      loopB.stop();
      loopC?.stop();
    };
  }, [driftA, driftB, driftC, enableThirdWave, shouldAnimate]);

  const targetOpacity = isPlayer ? 0.86 : 0.88;

  const animStyles = useMemo(
    () => ({
      activeImgOpacity: fadeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, targetOpacity],
      }),
      imgScale: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: [1.38, 1.54],
      }),
      imgTx: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: [-14, 16],
      }),
      imgTy: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: [12, -14],
      }),
      imgRotate: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: ['-2.5deg', '2.5deg'],
      }),
      wave1Tx: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: [-28, 32],
      }),
      wave1Ty: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: [22, -26],
      }),
      wave1Scale: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: [1.08, 1.26],
      }),
      wave1Rotate: driftA.interpolate({
        inputRange: [0, 1],
        outputRange: ['-11deg', '11deg'],
      }),
      wave2Tx: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: [26, -30],
      }),
      wave2Ty: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: [-20, 24],
      }),
      wave2Scale: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: [1.22, 1.06],
      }),
      wave2Rotate: driftB.interpolate({
        inputRange: [0, 1],
        outputRange: ['12deg', '-10deg'],
      }),
      wave2Opacity: driftB.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.42, 0.7, 0.42],
      }),
      wave3Tx: driftC.interpolate({
        inputRange: [0, 1],
        outputRange: [-36, 36],
      }),
      wave3Ty: driftC.interpolate({
        inputRange: [0, 1],
        outputRange: [-28, 28],
      }),
      wave3Scale: driftC.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1.04, 1.32, 1.04],
      }),
      wave3Rotate: driftC.interpolate({
        inputRange: [0, 1],
        outputRange: ['-18deg', '16deg'],
      }),
      wave3Opacity: driftC.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.28, 0.62, 0.28],
      }),
    }),
    [fadeAnim, driftA, driftB, driftC, targetOpacity]
  );

  useEffect(() => {
    if (lowResArtworkUri === activeArtwork) return;

    setPrevArtwork(activeArtwork);
    setActiveArtwork(lowResArtworkUri);
    fadeAnim.stopAnimation();
    fadeAnim.setValue(0);

    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: originMotion.backdropFadeMs,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setPrevArtwork(undefined);
      }
    });
  }, [lowResArtworkUri, activeArtwork, fadeAnim]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: tintColor, overflow: 'hidden' }]}
    >
      {!deferHeavyEffects ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: heavyRevealAnim }]}
        >
          {prevArtwork ? (
            <Image
              source={{ uri: prevArtwork }}
              blurRadius={Platform.OS === 'web' ? 48 : 20}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              style={[
                StyleSheet.absoluteFill,
                styles.blurredImage,
                { opacity: targetOpacity },
              ]}
            />
          ) : null}

          {activeArtwork ? (
            <Animated.Image
              source={{ uri: activeArtwork }}
              blurRadius={Platform.OS === 'web' ? 58 : 26}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              renderToHardwareTextureAndroid
              style={[
                StyleSheet.absoluteFill,
                styles.blurredImage,
                {
                  opacity: animStyles.activeImgOpacity,
                  transform: [
                    { scale: animStyles.imgScale },
                    { translateX: animStyles.imgTx },
                    { translateY: animStyles.imgTy },
                    { rotate: animStyles.imgRotate },
                  ],
                },
              ]}
            />
          ) : null}

          {/* 外扩（136% 边长 / 1.85x 面积）异步旋转流体光幕 1：离屏硬件纹理缓存，兼顾无露边与低显存 */}
          <Animated.View
            pointerEvents="none"
            renderToHardwareTextureAndroid
            style={[
              styles.oversizedFluidLayer,
              {
                opacity: 0.74,
                transform: [
                  { translateX: animStyles.wave1Tx },
                  { translateY: animStyles.wave1Ty },
                  { rotate: animStyles.wave1Rotate },
                  { scale: animStyles.wave1Scale },
                ],
              },
            ]}
          >
            <LinearGradient
              colors={[
                'rgba(0, 0, 0, 0)',
                auraColor,
                'rgba(0, 0, 0, 0)',
                secondaryColor,
                'rgba(0, 0, 0, 0)',
              ]}
              locations={[0.04, 0.28, 0.52, 0.76, 0.96]}
              start={{ x: 0.08, y: 0.06 }}
              end={{ x: 0.92, y: 0.94 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>

          {/* 外扩异步反向流体光幕 2：呼吸明暗交错 */}
          <Animated.View
            pointerEvents="none"
            renderToHardwareTextureAndroid
            style={[
              styles.oversizedFluidLayer,
              {
                opacity: animStyles.wave2Opacity,
                transform: [
                  { translateX: animStyles.wave2Tx },
                  { translateY: animStyles.wave2Ty },
                  { rotate: animStyles.wave2Rotate },
                  { scale: animStyles.wave2Scale },
                ],
              },
            ]}
          >
            <LinearGradient
              colors={[
                'rgba(0, 0, 0, 0)',
                secondaryColor,
                'rgba(0, 0, 0, 0)',
                auraColor,
                'rgba(0, 0, 0, 0)',
              ]}
              locations={[0.05, 0.3, 0.54, 0.78, 0.95]}
              start={{ x: 0.9, y: 0.08 }}
              end={{ x: 0.1, y: 0.92 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>

          {/* 第三层流体光幕仅在 Web 端开启，移动端双层对流即可保持满帧与低填充率 */}
          {enableThirdWave ? (
            <Animated.View
              pointerEvents="none"
              renderToHardwareTextureAndroid
              style={[
                styles.oversizedFluidLayer,
                {
                  opacity: animStyles.wave3Opacity,
                  transform: [
                    { translateX: animStyles.wave3Tx },
                    { translateY: animStyles.wave3Ty },
                    { rotate: animStyles.wave3Rotate },
                    { scale: animStyles.wave3Scale },
                  ],
                },
              ]}
            >
              <LinearGradient
                colors={[
                  'rgba(0, 0, 0, 0)',
                  auraColor,
                  secondaryColor,
                  'rgba(0, 0, 0, 0)',
                ]}
                locations={[0.08, 0.36, 0.66, 0.94]}
                start={{ x: 0.15, y: 0.9 }}
                end={{ x: 0.85, y: 0.1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* 极轻暗角保护白色歌词可读性 */}
      <LinearGradient
        colors={
          isPlayer
            ? [
                'rgba(6, 10, 18, 0.12)',
                'rgba(6, 10, 18, 0.22)',
                'rgba(4, 8, 15, 0.58)',
              ]
            : [
                'rgba(8, 12, 20, 0.10)',
                'rgba(8, 12, 20, 0.20)',
                'rgba(5, 8, 14, 0.52)',
              ]
        }
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* 全屏静态斜向柔和光洗，统一整体氛围色调 */}
      <LinearGradient
        colors={[auraColor, 'rgba(255, 255, 255, 0)', secondaryColor]}
        start={{ x: 0.04, y: 0.02 }}
        end={{ x: 0.96, y: 0.98 }}
        style={[StyleSheet.absoluteFill, { opacity: 0.46 }]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  blurredImage: {
    transform: [{ scale: 1.4 }],
  },
  oversizedFluidLayer: {
    position: 'absolute',
    top: '-18%',
    left: '-18%',
    right: '-18%',
    bottom: '-18%',
  },
});

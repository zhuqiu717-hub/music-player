import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';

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
}

/**
 * 统一无边界高饱和流体氛围画布：
 * 切歌时新旧封面氛围与极端提取的主色/撞色柔和交融，彻底去灰、视觉冲击力更强。
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  artworkUri,
  tintColor = theme.colors.playerBg,
  auraColor = 'rgba(79, 155, 255, 0.56)',
  secondaryColor = 'rgba(168, 85, 247, 0.42)',
  intensity = 'player',
}: AmbientBackdropProps) {
  const isAppActive = useIsAppActive();
  const isPlayer = intensity === 'player';
  const [prevArtwork, setPrevArtwork] = useState<string | undefined>(undefined);
  const [activeArtwork, setActiveArtwork] = useState<string | undefined>(artworkUri);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  // Apple Music 流体呼吸漂移（纯原生驱动，后台自动暂停）
  const meshDrift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isAppActive) {
      meshDrift.stopAnimation();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(meshDrift, {
          toValue: 1,
          duration: 9500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(meshDrift, {
          toValue: 0,
          duration: 9500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [meshDrift, isAppActive]);

  const targetOpacity = isPlayer ? 0.84 : 0.88;

  const animStyles = useMemo(
    () => ({
      activeImgOpacity: fadeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, targetOpacity],
      }),
      imgScale: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [1.26, 1.38],
      }),
      imgTx: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [-16, 18],
      }),
      imgTy: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [12, -16],
      }),
      orb1Tx: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [-46, 56],
      }),
      orb1Ty: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [34, -40],
      }),
      orb1Scale: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [1.02, 1.24],
      }),
      orb2Tx: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [44, -48],
      }),
      orb2Ty: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [-28, 36],
      }),
      orb2Scale: meshDrift.interpolate({
        inputRange: [0, 1],
        outputRange: [1.14, 0.96],
      }),
    }),
    [fadeAnim, meshDrift, targetOpacity]
  );

  useEffect(() => {
    if (artworkUri === activeArtwork) return;

    setPrevArtwork(activeArtwork);
    setActiveArtwork(artworkUri);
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
  }, [artworkUri, activeArtwork, fadeAnim]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: tintColor, overflow: 'hidden' }]}
    >
      {prevArtwork ? (
        <Image
          source={{ uri: prevArtwork }}
          blurRadius={Platform.OS === 'web' ? 54 : 38}
          resizeMode="cover"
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
          blurRadius={Platform.OS === 'web' ? 68 : 48}
          resizeMode="cover"
          style={[
            StyleSheet.absoluteFill,
            styles.blurredImage,
            {
              opacity: animStyles.activeImgOpacity,
              transform: [
                { scale: animStyles.imgScale },
                { translateX: animStyles.imgTx },
                { translateY: animStyles.imgTy },
              ],
            },
          ]}
        />
      ) : null}

      {/* 全屏柔和双色斜向光洗（避免 Android 无模糊实心圆形产生生硬圆弧边界） */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: 0.55,
            transform: [
              { scale: animStyles.orb1Scale },
              { translateX: animStyles.orb1Tx },
              { translateY: animStyles.orb1Ty },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={[auraColor, 'rgba(0, 0, 0, 0)', secondaryColor]}
          locations={[0, 0.52, 1]}
          start={{ x: 0.05, y: 0.05 }}
          end={{ x: 0.95, y: 0.95 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: 0.36,
            transform: [
              { scale: animStyles.orb2Scale },
              { translateX: animStyles.orb2Tx },
              { translateY: animStyles.orb2Ty },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={[secondaryColor, 'rgba(0, 0, 0, 0)', auraColor]}
          locations={[0, 0.5, 1]}
          start={{ x: 0.92, y: 0.08 }}
          end={{ x: 0.08, y: 0.92 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* 极轻暗角保护白色歌词可读性，不再用厚重灰黑压死专辑色彩 */}
      <LinearGradient
        colors={
          isPlayer
            ? [
                'rgba(6, 10, 18, 0.14)',
                'rgba(6, 10, 18, 0.26)',
                'rgba(4, 8, 15, 0.62)',
              ]
            : [
                'rgba(8, 12, 20, 0.12)',
                'rgba(8, 12, 20, 0.24)',
                'rgba(5, 8, 14, 0.56)',
              ]
        }
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* 来自封面极端取色的斜向浓郁主色光洗 */}
      <LinearGradient
        colors={[auraColor, 'rgba(255, 255, 255, 0)', secondaryColor]}
        start={{ x: 0.04, y: 0.02 }}
        end={{ x: 0.96, y: 0.98 }}
        style={[StyleSheet.absoluteFill, { opacity: 0.42 }]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  blurredImage: {
    transform: [{ scale: 1.28 }],
  },
});

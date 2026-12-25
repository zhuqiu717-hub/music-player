import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';

interface AmbientBackdropProps {
  /** 当前专辑封面地址，用于渲染整屏虚化氛围底色 */
  artworkUri?: string;
  /** 自动取色或兜底深色底垫 */
  tintColor?: string;
  /** 自动提取的封面氛围光晕色（rgba） */
  auraColor?: string;
  /** 暗度等级：player 更深沉突出大字歌词；carousel 更通透突出专辑层次 */
  intensity?: 'player' | 'carousel';
}

/**
 * 统一无边界氛围画布（支持非线性 880ms 交叉淡变 + 封面自动取色光晕）：
 * 切歌时新旧封面氛围与提取主色柔和交融，如水彩晕染般过渡。
 */
export function AmbientBackdrop({
  artworkUri,
  tintColor = theme.colors.playerBg,
  auraColor = 'rgba(147, 197, 253, 0.16)',
  intensity = 'player',
}: AmbientBackdropProps) {
  const isPlayer = intensity === 'player';
  const [prevArtwork, setPrevArtwork] = useState<string | undefined>(undefined);
  const [activeArtwork, setActiveArtwork] = useState<string | undefined>(artworkUri);
  const fadeAnim = useRef(new Animated.Value(1)).current;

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

  const targetOpacity = isPlayer ? 0.60 : 0.70;

  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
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
          blurRadius={Platform.OS === 'web' ? 54 : 38}
          resizeMode="cover"
          style={[
            StyleSheet.absoluteFill,
            styles.blurredImage,
            {
              opacity: fadeAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, targetOpacity],
              }),
            },
          ]}
        />
      ) : null}

      {/* 顶部斜向氛围光影 + 底部沉稳暗角 */}
      <LinearGradient
        colors={
          isPlayer
            ? [
                'rgba(8, 14, 24, 0.42)',
                'rgba(8, 16, 28, 0.56)',
                'rgba(5, 10, 18, 0.84)',
              ]
            : [
                'rgba(12, 20, 32, 0.34)',
                'rgba(10, 16, 26, 0.46)',
                'rgba(7, 12, 20, 0.78)',
              ]
        }
        locations={[0, 0.52, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* 来自封面自动取色的柔和主色环境光洗 */}
      <LinearGradient
        colors={[auraColor, 'rgba(255, 255, 255, 0)', 'rgba(0, 0, 0, 0.24)']}
        start={{ x: 0.08, y: 0.04 }}
        end={{ x: 0.92, y: 0.96 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  blurredImage: {
    transform: [{ scale: 1.24 }],
  },
});

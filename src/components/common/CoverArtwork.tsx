import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { useThemeColors } from '@/theme/useAppTheme';
import { getOptimizedCoverUrl, isCdnResizedCoverUrl } from '@/utils/mediaHelpers';

interface CoverArtworkProps {
  uri?: string;
  size: number;
  borderRadius?: number;
  dark?: boolean;
  fadeDuration?: number;
  /** 可选最大解码像素上限（用于缩略图/斜插卡片减少显存占用） */
  maxPixelSize?: number;
  style?: StyleProp<ViewStyle>;
}

export const CoverArtwork = React.memo(function CoverArtwork({
  uri,
  size,
  borderRadius = theme.radius.md,
  dark = false,
  fadeDuration,
  maxPixelSize,
  style,
}: CoverArtworkProps) {
  const { colors } = useThemeColors();
  const [failed, setFailed] = useState(false);

  const optimizedUri = useMemo(
    () => getOptimizedCoverUrl(uri, size, maxPixelSize),
    [uri, size, maxPixelSize]
  );

  useEffect(() => {
    setFailed(false);
  }, [optimizedUri]);

  const showImage = Boolean(optimizedUri && !failed);
  const resolvedFadeDuration =
    Platform.OS === 'android' ? (fadeDuration ?? 120) : undefined;
  // 已由 CDN 输出精确缩略尺寸的图片跳过 Fresco 软件 resize，直接命中 Image.prefetch 内存缓存
  const androidResizeMethod =
    Platform.OS === 'android'
      ? isCdnResizedCoverUrl(optimizedUri)
        ? 'scale'
        : 'resize'
      : undefined;

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: dark ? theme.colors.playerSurface : colors.surfaceMuted,
        },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: optimizedUri }}
          style={{ width: size, height: size, borderRadius }}
          resizeMode="cover"
          resizeMethod={androidResizeMethod}
          fadeDuration={resolvedFadeDuration}
          onError={() => setFailed(true)}
        />
      ) : (
        <Ionicons
          name="musical-notes-outline"
          size={Math.max(18, Math.round(size * 0.36))}
          color={dark ? theme.colors.playerTextMuted : colors.textMuted}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

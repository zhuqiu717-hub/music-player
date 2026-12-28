import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { useThemeColors } from '@/theme/useAppTheme';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

interface CoverArtworkProps {
  uri?: string;
  size: number;
  borderRadius?: number;
  dark?: boolean;
  fadeDuration?: number;
  style?: StyleProp<ViewStyle>;
}

export const CoverArtwork = React.memo(function CoverArtwork({
  uri,
  size,
  borderRadius = theme.radius.md,
  dark = false,
  fadeDuration,
  style,
}: CoverArtworkProps) {
  const { colors } = useThemeColors();
  const [failed, setFailed] = useState(false);

  const optimizedUri = useMemo(
    () => getOptimizedCoverUrl(uri, size),
    [uri, size]
  );

  useEffect(() => {
    setFailed(false);
  }, [optimizedUri]);

  const showImage = Boolean(optimizedUri && !failed);
  const resolvedFadeDuration =
    Platform.OS === 'android' ? (fadeDuration ?? 140) : undefined;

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
          resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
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

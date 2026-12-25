import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { useThemeColors } from '@/theme/useAppTheme';

interface CoverArtworkProps {
  uri?: string;
  size: number;
  borderRadius?: number;
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const CoverArtwork = React.memo(function CoverArtwork({
  uri,
  size,
  borderRadius = theme.radius.md,
  dark = false,
  style,
}: CoverArtworkProps) {
  const { colors } = useThemeColors();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = Boolean(uri && !failed);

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
          source={{ uri }}
          style={{ width: size, height: size, borderRadius }}
          resizeMode="cover"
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

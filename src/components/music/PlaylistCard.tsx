import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { theme } from '@/theme/tokens';
import { useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { PlaylistItem } from '@/types/plugin';

interface PlaylistCardProps {
  playlist: PlaylistItem;
  pluginName?: string;
  compact?: boolean;
  onPress: () => void;
}

/**
 * 透明无卡片歌单行：
 * 彻底移除不透明底色、阴影与外框，直接融入画布背景；仅在悬停/按压时泛出轻柔底彩。
 */
export const PlaylistCard = React.memo(function PlaylistCard({
  playlist,
  pluginName,
  compact = false,
  onPress,
}: PlaylistCardProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const [hovered, setHovered] = useState(false);
  const artSize = compact ? 74 : 96;

  const trackCountLabel =
    playlist.trackCount !== undefined ? `${playlist.trackCount} 首曲目` : null;

  return (
    <Pressable
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.row,
        compact && styles.rowCompact,
        {
          backgroundColor:
            hovered || pressed ? colors.surfaceSubtle : 'transparent',
        },
        pressed && styles.pressed,
      ]}
      onPress={onPress}
    >
      <View style={[styles.stackWrap, { width: artSize + 10, height: artSize + 6 }]}>
        <View
          style={[
            styles.backPlateTwo,
            {
              width: artSize - 10,
              height: artSize - 10,
              borderRadius: theme.radius.md,
              backgroundColor: colors.backplateTwo,
            },
          ]}
        />
        <View
          style={[
            styles.backPlateOne,
            {
              width: artSize - 4,
              height: artSize - 4,
              borderRadius: theme.radius.md,
              backgroundColor: colors.backplateOne,
            },
          ]}
        />
        <View style={styles.frontCover}>
          <CoverArtwork
            uri={playlist.coverUrl}
            size={artSize}
            borderRadius={theme.radius.md}
            dark={colors.isDark}
          />
        </View>
      </View>

      <View style={styles.body}>
        <Text
          style={[
            styles.name,
            {
              color: hovered ? colors.accent : colors.textPrimary,
              fontSize: Math.round(17 * fontScale),
            },
          ]}
          numberOfLines={1}
        >
          {playlist.name}
        </Text>
        {playlist.description ? (
          <Text
            style={[
              styles.description,
              { color: colors.textSecondary, fontSize: Math.round(13 * fontScale) },
            ]}
            numberOfLines={2}
          >
            {playlist.description}
          </Text>
        ) : null}

        {pluginName || trackCountLabel ? (
          <View style={styles.metaRow}>
            {pluginName ? (
              <View
                style={[
                  styles.platformBadge,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Text
                  style={[styles.platformBadgeText, { color: colors.accent }]}
                  numberOfLines={1}
                >
                  {pluginName}
                </Text>
              </View>
            ) : null}
            {trackCountLabel ? (
              <Text
                style={[
                  styles.metaText,
                  { color: colors.textMuted, fontSize: Math.round(12 * fontScale) },
                ]}
                numberOfLines={1}
              >
                {trackCountLabel}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      <Ionicons
        name="chevron-forward"
        size={18}
        color={hovered ? colors.accent : colors.textMuted}
      />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.lg,
  },
  rowCompact: {
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  pressed: {
    transform: [{ scale: 0.992 }],
  },
  stackWrap: {
    position: 'relative',
    justifyContent: 'flex-end',
  },
  backPlateTwo: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  backPlateOne: {
    position: 'absolute',
    top: 3,
    right: 4,
  },
  frontCover: {
    ...theme.shadows.soft,
  },
  body: {
    flex: 1,
    gap: 5,
  },
  name: {
    ...theme.typography.titleMd,
  },
  description: {
    ...theme.typography.caption,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  platformBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  platformBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  metaText: {
    ...theme.typography.micro,
  },
});

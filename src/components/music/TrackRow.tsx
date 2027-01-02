import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useResponsive } from '@/hooks/useResponsive';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { formatTimeMs } from '@/utils/time';

export const TRACK_ROW_HEIGHT = 66;
export const TRACK_ROW_COMPACT_HEIGHT = 60;

interface TrackRowProps {
  track: MusicItem;
  index?: number;
  isActive?: boolean;
  isPlaying?: boolean;
  highlighted?: boolean;
  dark?: boolean;
  pluginLabel?: string;
  isFavorite?: boolean;
  favoriteBusy?: boolean;
  onPress: () => void;
  onToggleFavorite?: () => void;
  onAddToQueue?: () => void;
}

/**
 * 无边框纯净单曲行：
 * 静息全透明无框，仅在悬停或当前播放时浮现柔和主题底色与强调色文字；去掉标签药丸与按钮圆框。
 */
export const TrackRow = React.memo(function TrackRow({
  track,
  index,
  isActive = false,
  isPlaying = false,
  highlighted = false,
  dark = false,
  pluginLabel,
  isFavorite = false,
  favoriteBusy = false,
  onPress,
  onToggleFavorite,
  onAddToQueue,
}: TrackRowProps) {
  const { colors } = useThemeColors();
  const { isTablet } = useResponsive();
  const fontScale = useFontScale();
  const isCompact = !isTablet;
  const [hovered, setHovered] = useState(false);
  const tagText = typeof track.extra?.tag === 'string' ? track.extra.tag : undefined;

  const rowBg = highlighted
    ? dark
      ? 'rgba(244, 114, 182, 0.24)'
      : colors.accentSoft
    : dark
      ? isActive
        ? 'rgba(255, 255, 255, 0.14)'
        : hovered
          ? 'rgba(255, 255, 255, 0.06)'
          : 'transparent'
      : isActive
        ? colors.accentSoft
        : hovered
          ? colors.surfaceSubtle
          : 'transparent';

  const titleColor = dark
    ? '#FFFFFF'
    : isActive
      ? colors.accent
      : colors.textPrimary;
  const subColor = dark ? 'rgba(255, 255, 255, 0.62)' : colors.textMuted;
  const mutedColor = dark ? 'rgba(255, 255, 255, 0.44)' : colors.textMuted;

  const subtitleParts = [track.artist];
  if (track.album) subtitleParts.push(track.album);
  if (tagText) subtitleParts.push(tagText);
  if (pluginLabel) subtitleParts.push(pluginLabel);
  if (isCompact && track.duration) subtitleParts.push(formatTimeMs(track.duration));

  return (
    <Pressable
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.row,
        isCompact && styles.rowCompact,
        { backgroundColor: pressed ? (dark ? 'rgba(255,255,255,0.12)' : colors.accentSoft) : rowBg },
      ]}
      onPress={onPress}
    >
      {index !== undefined ? (
        <View style={[styles.indexSlot, isCompact && styles.indexSlotCompact]}>
          {isActive ? (
            <Ionicons
              name={isPlaying ? 'volume-high' : 'musical-note'}
              size={isCompact ? 14 : 16}
              color={dark ? '#FFFFFF' : colors.accent}
            />
          ) : (
            <Text
              style={[
                styles.indexText,
                { color: mutedColor, fontSize: scaledFont(isCompact ? 11 : 12, fontScale) },
              ]}
            >
              {String(index + 1).padStart(2, '0')}
            </Text>
          )}
        </View>
      ) : null}

      <CoverArtwork
        uri={track.coverUrl}
        size={isCompact ? 42 : 46}
        borderRadius={theme.radius.sm}
        dark={dark || colors.isDark}
        maxPixelSize={160}
      />

      <View style={styles.info}>
        <Text
          style={[
            styles.title,
            { color: titleColor, fontSize: Math.round((isCompact ? 14.5 : 15) * fontScale) },
            isActive && styles.titleActive,
          ]}
          numberOfLines={1}
        >
          {track.title}
        </Text>
        <Text
          style={[
            styles.subtitle,
            { color: subColor, fontSize: Math.round((isCompact ? 11.5 : 12) * fontScale) },
          ]}
          numberOfLines={1}
        >
          {subtitleParts.join(' · ')}
        </Text>
      </View>

      {!isCompact && track.duration ? (
        <Text
          style={[
            styles.duration,
            { color: mutedColor, fontSize: scaledFont(12, fontScale) },
          ]}
        >
          {formatTimeMs(track.duration)}
        </Text>
      ) : null}

      {onToggleFavorite ? (
        <Pressable
          disabled={favoriteBusy}
          style={({ pressed }) => [
            styles.addBtn,
            isCompact && styles.addBtnCompact,
            pressed && {
              backgroundColor: dark ? 'rgba(255,255,255,0.14)' : colors.accentSoft,
            },
            favoriteBusy && { opacity: 0.45 },
          ]}
          onPress={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          hitSlop={8}
          accessibilityLabel={isFavorite ? '取消收藏' : '收藏到我喜欢'}
        >
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={isCompact ? 16 : 17}
            color={
              isFavorite
                ? '#F472B6'
                : dark
                  ? 'rgba(255,255,255,0.72)'
                  : colors.textMuted
            }
          />
        </Pressable>
      ) : null}

      {onAddToQueue ? (
        <Pressable
          style={({ pressed }) => [
            styles.addBtn,
            isCompact && styles.addBtnCompact,
            pressed && {
              backgroundColor: dark ? 'rgba(255,255,255,0.14)' : colors.accentSoft,
            },
          ]}
          onPress={(e) => {
            e.stopPropagation();
            onAddToQueue();
          }}
          hitSlop={8}
          accessibilityLabel="加入播放队列"
        >
          <Ionicons
            name="add"
            size={isCompact ? 17 : 18}
            color={dark ? 'rgba(255,255,255,0.72)' : colors.textMuted}
          />
        </Pressable>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    height: TRACK_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  rowCompact: {
    height: TRACK_ROW_COMPACT_HEIGHT,
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  indexSlot: {
    width: 26,
    alignItems: 'center',
  },
  indexSlotCompact: {
    width: 20,
  },
  indexText: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    ...theme.typography.titleSm,
  },
  titleActive: {
    fontWeight: '700',
  },
  subtitle: {
    ...theme.typography.caption,
  },
  duration: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
  },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnCompact: {
    width: 28,
    height: 28,
  },
});

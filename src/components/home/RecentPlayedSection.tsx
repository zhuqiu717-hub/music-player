import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useResponsive } from '@/hooks/useResponsive';
import { MAX_RECENT_PLAYED } from '@/store/recentPlayedStore';
import { commonStyles } from '@/theme/commonStyles';
import { theme } from '@/theme/tokens';
import { scaledFont, useAppTheme } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';

export interface RecentPlayedSectionProps {
  tracks: MusicItem[];
  onOpenList: () => void;
  onQuickPlay: () => void;
}

/**
 * 首页「最近播放（50 首）」无边框直浮入口卡片。
 */
export const RecentPlayedSection = React.memo(function RecentPlayedSection({
  tracks,
  onOpenList,
  onQuickPlay,
}: RecentPlayedSectionProps) {
  const { isTablet } = useResponsive();
  const { colors, fontScale } = useAppTheme();
  const mosaicBoxSize = isTablet ? 78 : 66;
  const mosaicTileSize = isTablet ? 36 : 30;

  const previewCovers = useMemo(
    () =>
      tracks
        .map((t) => t.coverUrl)
        .filter((u): u is string => Boolean(u))
        .slice(0, 4),
    [tracks]
  );

  const previewTitles = useMemo(
    () =>
      tracks
        .slice(0, 3)
        .map((t) => `${t.title} - ${t.artist}`)
        .join(' · '),
    [tracks]
  );

  return (
    <View style={styles.sectionBlock}>
      <View style={commonStyles.sectionHeader}>
        <View style={styles.sectionTitleGroup}>
          <Text
            style={[
              commonStyles.sectionTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
              },
            ]}
          >
            最近播放
          </Text>
          <Text
            style={[
              styles.sectionSubtitle,
              {
                color: colors.textMuted,
                fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
              },
            ]}
          >
            自动记录最近播放的 {MAX_RECENT_PLAYED} 首歌曲
          </Text>
        </View>
        <Text style={[styles.countText, { color: colors.textMuted }]}>
          {tracks.length} / {MAX_RECENT_PLAYED}
        </Text>
      </View>

      <Pressable
        onPress={onOpenList}
        style={({ pressed }) => [
          styles.framelessFolderRow,
          !isTablet && styles.framelessFolderRowCompact,
          pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View
          style={[
            styles.folderMosaic,
            { width: mosaicBoxSize, height: mosaicBoxSize },
          ]}
        >
          {previewCovers.length > 0 ? (
            <View
              style={[
                styles.mosaicGrid,
                { width: mosaicBoxSize, height: mosaicBoxSize },
              ]}
            >
              {[0, 1, 2, 3].map((slotIdx) => (
                <CoverArtwork
                  key={slotIdx}
                  uri={previewCovers[slotIdx] || previewCovers[0]}
                  size={mosaicTileSize}
                  borderRadius={6}
                  dark={colors.isDark}
                />
              ))}
            </View>
          ) : (
            <View
              style={[
                styles.folderIconFallback,
                {
                  width: mosaicBoxSize,
                  height: mosaicBoxSize,
                  backgroundColor: colors.accentSoft,
                },
              ]}
            >
              <Ionicons name="time-outline" size={26} color={colors.accent} />
            </View>
          )}
        </View>

        <View style={styles.folderMeta}>
          <View style={styles.folderTitleRow}>
            <Text
              style={[
                styles.folderTitle,
                {
                  color: colors.textPrimary,
                  fontSize: scaledFont(isTablet ? 17 : 15.5, fontScale),
                },
              ]}
              numberOfLines={1}
            >
              最近播放的歌曲
            </Text>
            <Text
              style={[styles.folderCountInline, { color: colors.accent }]}
              numberOfLines={1}
            >
              {tracks.length} 首
            </Text>
          </View>
          <Text
            style={[
              styles.folderPreview,
              {
                color: colors.textMuted,
                fontSize: scaledFont(12, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {previewTitles || '开始听歌后将自动保存最近 50 首，支持按歌名与歌手排序'}
          </Text>
        </View>

        <View style={styles.rightActions}>
          {tracks.length > 0 ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onQuickPlay();
              }}
              hitSlop={8}
              style={[
                styles.quickPlayBtn,
                !isTablet && styles.quickPlayBtnCompact,
                { backgroundColor: colors.accentSoft },
              ]}
              accessibilityLabel="播放最近播放列表"
            >
              <Ionicons name="play" size={14} color={colors.accent} />
            </Pressable>
          ) : null}

          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  sectionBlock: {
    gap: theme.spacing.sm,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: theme.spacing.sm,
    flexShrink: 1,
  },
  sectionSubtitle: {
    ...theme.typography.caption,
  },
  countText: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
  },
  framelessFolderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: 2,
  },
  framelessFolderRowCompact: {
    gap: 12,
  },
  folderMosaic: {
    width: 78,
    height: 78,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mosaicGrid: {
    width: 78,
    height: 78,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    alignContent: 'center',
    justifyContent: 'center',
  },
  folderIconFallback: {
    width: 78,
    height: 78,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderMeta: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    overflow: 'hidden',
  },
  folderTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    minWidth: 0,
  },
  folderTitle: {
    fontWeight: '700',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  folderCountInline: {
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  folderPreview: {
    ...theme.typography.caption,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  quickPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPlayBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
});

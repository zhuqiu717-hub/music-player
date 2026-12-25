import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import {
  MiniLiveEqualizer,
  SpotlightRhythmBackdrop,
} from '@/components/music/SpotlightRhythmBackdrop';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

interface LayeredHeroDeckProps {
  featuredTracks: MusicItem[];
  currentTrack: MusicItem | null;
  isPlaying: boolean;
  isWide: boolean;
  onPlayTrack: (track: MusicItem) => void;
  onOpenPlayer: () => void;
  onOpenFeaturedPlaylist: () => void;
}

/**
 * 无边框首页焦点舞台：
 * - 左侧：直读音源精选叠放封面画廊
 * - 右侧：正在播放焦点舞台（内置实时滚动歌词 + 播放/暂停联动的半透明背景音波律动与封面声波涟漪）
 */
export function LayeredHeroDeck({
  featuredTracks,
  currentTrack,
  isPlaying,
  isWide,
  onPlayTrack,
  onOpenPlayer,
  onOpenFeaturedPlaylist,
}: LayeredHeroDeckProps) {
  const { colors } = useAppTheme();

  const spotlightTrack =
    currentTrack ??
    featuredTracks.find((t) => t.id === 'mock-track-en-02') ??
    featuredTracks[0] ??
    null;
  const fanTracks = featuredTracks.slice(0, 4);
  const spotlightCoverSize = isWide ? 104 : 88;
  const fallbackTint =
    typeof spotlightTrack?.extra?.accentTint === 'string'
      ? spotlightTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(spotlightTrack?.coverUrl, fallbackTint);

  // 播放时封面舒展饱满，暂停时轻柔微收，呈现有呼吸感的物理反馈
  const coverBreathScale = useRef(
    new Animated.Value(isPlaying ? 1 : 0.95)
  ).current;

  useEffect(() => {
    Animated.spring(coverBreathScale, {
      toValue: isPlaying ? 1 : 0.95,
      ...originMotion.playBreathSpring,
    }).start();
  }, [isPlaying, coverBreathScale]);

  return (
    <View style={[styles.row, !isWide && styles.rowStack]}>
      <View
        style={[
          styles.fanStage,
          isWide && styles.fanStageWide,
        ]}
      >
        <View style={styles.fanHeader}>
          <View>
            <Text style={[styles.fanEyebrow, { color: colors.accent }]}>
              FEATURED SELECTION
            </Text>
            <Text style={[styles.fanTitle, { color: colors.textPrimary }]}>
              直读音源精选
            </Text>
          </View>
          <FramelessButton
            label="专辑滚动浏览"
            trailingIcon="arrow-forward"
            size="sm"
            onPress={onOpenFeaturedPlaylist}
          />
        </View>

        <View style={styles.fanCanvas}>
          {fanTracks.map((track, idx) => {
            const offsets = [
              { left: '4%', top: 24, scale: 0.84, rotate: '-5deg', zIndex: 2, opacity: 0.88 },
              { left: '25%', top: 4, scale: 0.98, rotate: '-1.5deg', zIndex: 5, opacity: 1 },
              { left: '49%', top: 12, scale: 0.94, rotate: '2deg', zIndex: 4, opacity: 0.96 },
              { left: '72%', top: 28, scale: 0.82, rotate: '5.5deg', zIndex: 1, opacity: 0.85 },
            ];
            const slot = offsets[idx] ?? offsets[0];

            return (
              <Pressable
                key={track.id}
                onPress={() => onPlayTrack(track)}
                style={[
                  styles.fanCard,
                  {
                    left: slot.left as `${number}%`,
                    top: slot.top,
                    zIndex: slot.zIndex,
                    opacity: slot.opacity,
                    transform: [{ scale: slot.scale }, { rotate: slot.rotate }],
                  },
                ]}
              >
                <CoverArtwork
                  uri={track.coverUrl}
                  size={isWide ? 168 : 132}
                  borderRadius={theme.radius.lg}
                  dark={colors.isDark}
                />
              </Pressable>
            );
          })}
        </View>

        {/* 无边框底部曲目索引：静息全透明，选中或点按轻显主题色 */}
        <View style={styles.shelfStrip}>
          {fanTracks.map((track) => {
            const isCurrent = currentTrack?.id === track.id;
            return (
              <Pressable
                key={track.id}
                style={({ pressed }) => [
                  styles.shelfItem,
                  (isCurrent || pressed) && { backgroundColor: colors.accentSoft },
                ]}
                onPress={() => onPlayTrack(track)}
              >
                <Text
                  style={[
                    styles.shelfTrackTitle,
                    { color: isCurrent ? colors.accent : colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {track.title}
                </Text>
                <Text
                  style={[styles.shelfTrackSub, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {track.artist}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.darkSpotlight,
          isWide && styles.darkSpotlightWide,
          { backgroundColor: colors.spotlightBg },
          pressed && { opacity: 0.94 },
        ]}
        onPress={() => {
          if (currentTrack) {
            onOpenPlayer();
          } else if (spotlightTrack) {
            onPlayTrack(spotlightTrack);
          }
        }}
      >
        {/* 8,800 颗实时 GPU 流动粒子水纹背景（跟随当前专辑封面主色动态浸染，播放流动/暂停静止） */}
        <SpotlightRhythmBackdrop
          isPlaying={isPlaying}
          accentColor={artworkPalette.glowColor || colors.accent}
          bgColor={colors.spotlightBg}
        />

        <View style={styles.darkTopRow}>
          <View style={styles.liveLabelRow}>
            <MiniLiveEqualizer
              isPlaying={isPlaying}
              color={isPlaying ? colors.accent : 'rgba(255,255,255,0.36)'}
            />
            <Text style={[styles.liveChipText, { color: colors.spotlightSubtext }]}>
              {currentTrack ? (isPlaying ? '正在播放' : '已暂停') : '准备就绪'}
            </Text>
          </View>
          <Ionicons
            name="arrow-up-outline"
            size={18}
            color={colors.spotlightSubtext}
            style={{ transform: [{ rotate: '45deg' }] }}
          />
        </View>

        {/* 上部：简洁呼吸封面 + 歌曲信息（去除冗余外框光圈） */}
        <View style={styles.darkHeaderBody}>
          <View
            style={[
              styles.coverStage,
              { width: spotlightCoverSize, height: spotlightCoverSize },
            ]}
          >
            <Animated.View style={{ transform: [{ scale: coverBreathScale }] }}>
              <CoverArtwork
                uri={spotlightTrack?.coverUrl}
                size={spotlightCoverSize}
                borderRadius={theme.radius.md}
                dark
                style={theme.shadows.artwork}
              />
            </Animated.View>
          </View>

          <View style={styles.darkMetaBlock}>
            <Text
              style={[styles.darkTitle, { color: colors.spotlightText }]}
              numberOfLines={2}
            >
              {spotlightTrack ? spotlightTrack.title : '等待选择曲目'}
            </Text>
            <Text
              style={[styles.darkSubtitle, { color: colors.spotlightSubtext }]}
              numberOfLines={1}
            >
              {spotlightTrack
                ? `${spotlightTrack.artist}${spotlightTrack.album ? ` · ${spotlightTrack.album}` : ''}`
                : '点击任意专辑封面即刻起播'}
            </Text>
          </View>
        </View>

        {/* 下部：实时同步滚动歌词 */}
        <SpotlightRollingLyrics
          isPlaying={isPlaying}
          accentColor={colors.accent}
          textColor={colors.spotlightText}
          subtextColor={colors.spotlightSubtext}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.lg,
  },
  rowStack: {
    flexDirection: 'column',
  },
  fanStage: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
    justifyContent: 'space-between',
  },
  fanStageWide: {
    flex: 1.45,
    minHeight: 284,
  },
  fanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    zIndex: 10,
  },
  fanEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  fanTitle: {
    ...theme.typography.titleMd,
    marginTop: 2,
  },
  fanCanvas: {
    height: 178,
    position: 'relative',
    marginTop: theme.spacing.sm,
  },
  fanCard: {
    position: 'absolute',
    borderRadius: theme.radius.lg,
    ...theme.shadows.float,
  },
  shelfStrip: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
    zIndex: 12,
  },
  shelfItem: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: theme.radius.md,
  },
  shelfTrackTitle: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  shelfTrackSub: {
    ...theme.typography.micro,
  },
  darkSpotlight: {
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    overflow: 'hidden',
    position: 'relative',
    ...theme.shadows.float,
  },
  darkSpotlightWide: {
    flex: 0.95,
    minHeight: 284,
  },
  darkTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  liveLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveChipText: {
    ...theme.typography.micro,
  },
  darkHeaderBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    zIndex: 2,
  },
  coverStage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  darkMetaBlock: {
    flex: 1,
    gap: 5,
  },
  darkTitle: {
    ...theme.typography.titleMd,
    lineHeight: 24,
  },
  darkSubtitle: {
    ...theme.typography.caption,
  },
});

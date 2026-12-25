import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import { MiniLiveEqualizer } from '@/components/music/MiniLiveEqualizer';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OBSIDIAN_STARFIELD = require('../../../assets/backgrounds/obsidian-starfield.jpg');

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
export const LayeredHeroDeck = React.memo(function LayeredHeroDeck({
  featuredTracks,
  currentTrack,
  isPlaying,
  isWide,
  onPlayTrack,
  onOpenPlayer,
  onOpenFeaturedPlaylist,
}: LayeredHeroDeckProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const pathname = usePathname();
  const isCoveredByPlayer = pathname === '/player';
  const [fanWidth, setFanWidth] = useState(0);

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
            <Text
              style={[
                styles.fanTitle,
                {
                  color: colors.textPrimary,
                  fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                },
              ]}
            >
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

        <View
          style={[styles.fanCanvas, { height: isWide ? 196 : 162 }]}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w > 0 && Math.abs(w - fanWidth) > 2) setFanWidth(w);
          }}
        >
          {fanTracks.map((track, idx) => {
            const cardSize = isWide ? 160 : 124;
            const usableW = Math.max(cardSize, (fanWidth || (isWide ? 480 : 320)) - cardSize);
            const maxFrac = fanTracks.length > 1 ? fanTracks.length - 1 : 1;
            const posX = Math.round((usableW * idx) / maxFrac);
            const presets = [
              { top: 22, scale: 0.84, rotate: '-5deg', zIndex: 2, opacity: 0.88 },
              { top: 4, scale: 0.98, rotate: '-1.5deg', zIndex: 5, opacity: 1 },
              { top: 10, scale: 0.94, rotate: '2deg', zIndex: 4, opacity: 0.96 },
              { top: 24, scale: 0.82, rotate: '5.5deg', zIndex: 1, opacity: 0.85 },
            ];
            const slot = presets[idx] ?? presets[0];

            return (
              <Pressable
                key={track.id}
                onPress={() => onPlayTrack(track)}
                style={[
                  styles.fanCard,
                  {
                    left: posX,
                    top: slot.top,
                    zIndex: slot.zIndex,
                    opacity: slot.opacity,
                    transform: [{ scale: slot.scale }, { rotate: slot.rotate }],
                  },
                ]}
              >
                <CoverArtwork
                  uri={track.coverUrl}
                  size={cardSize}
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

      {/* 深空黑曜轻度虚化星空 + 鲜活专辑封面双色真实取色光晕（无边框通透质感） */}
      <Pressable
        style={({ pressed }) => [
          styles.darkSpotlight,
          isWide && styles.darkSpotlightWide,
          { backgroundColor: artworkPalette.backdropTint },
          pressed && { opacity: 0.94, transform: [{ scale: 0.992 }] },
        ]}
        onPress={() => {
          if (currentTrack) {
            onOpenPlayer();
          } else if (spotlightTrack) {
            onPlayTrack(spotlightTrack);
          }
        }}
      >
        {/* 轻度虚化的深空黑曜星空纹理底层 */}
        <Image
          source={OBSIDIAN_STARFIELD}
          blurRadius={Platform.OS === 'web' ? 12 : 9}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, styles.spotlightBlurBg]}
        />

        {/* 当前播放歌曲的真实专辑主色 + 辅色双色鲜明渐变晕染 */}
        <LinearGradient
          colors={[
            artworkPalette.auraRgba,
            'rgba(10, 14, 24, 0.30)',
            artworkPalette.secondaryRgba,
          ]}
          start={{ x: 0.04, y: 0.0 }}
          end={{ x: 0.96, y: 1.0 }}
          style={[StyleSheet.absoluteFill, { opacity: 0.78 }]}
        />

        {/* 轻度暗角保护白色标题与歌词对比度 */}
        <LinearGradient
          colors={[
            'rgba(8, 10, 18, 0.14)',
            'rgba(8, 10, 18, 0.24)',
            'rgba(6, 8, 14, 0.52)',
          ]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* 极柔和的边缘内雾光晕（无硬边线，自然融入背景） */}
        <LinearGradient
          colors={[
            'rgba(255, 255, 255, 0.14)',
            'rgba(255, 255, 255, 0.0)',
            'rgba(255, 255, 255, 0.0)',
            'rgba(255, 255, 255, 0.08)',
          ]}
          locations={[0, 0.2, 0.84, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.darkTopRow}>
          <View style={styles.liveLabelRow}>
            <MiniLiveEqualizer
              isPlaying={isPlaying}
              paused={isCoveredByPlayer}
              color={isPlaying ? artworkPalette.glowColor : 'rgba(255,255,255,0.46)'}
            />
            <Text style={styles.liveChipText}>
              {currentTrack ? (isPlaying ? '正在播放' : '已暂停') : '准备就绪'}
            </Text>
          </View>
          <Ionicons
            name="arrow-up-outline"
            size={18}
            color="rgba(255, 255, 255, 0.78)"
            style={{ transform: [{ rotate: '45deg' }] }}
          />
        </View>

        {/* 上部：呼吸封面 + 高对比歌曲信息 */}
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
                borderRadius={theme.radius.lg}
                dark
                style={theme.shadows.artwork}
              />
            </Animated.View>
          </View>

          <View style={styles.darkMetaBlock}>
            <Text
              style={[
                styles.darkTitle,
                { fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale) },
              ]}
              numberOfLines={2}
            >
              {spotlightTrack ? spotlightTrack.title : '等待选择曲目'}
            </Text>
            <Text
              style={[
                styles.darkSubtitle,
                { fontSize: scaledFont(theme.typography.caption.fontSize, fontScale) },
              ]}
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
          paused={isCoveredByPlayer}
          accentColor={artworkPalette.glowColor}
          textColor="#FFFFFF"
          subtextColor="rgba(255, 255, 255, 0.74)"
        />
      </Pressable>
    </View>
  );
});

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
    borderRadius: 32,
    padding: theme.spacing.lg,
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    overflow: 'hidden',
    position: 'relative',
  },
  spotlightBlurBg: {
    opacity: 0.78,
    transform: [{ scale: 1.25 }],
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
    color: 'rgba(255, 255, 255, 0.82)',
    fontWeight: '600',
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
    color: '#FFFFFF',
    fontWeight: '700',
    lineHeight: 24,
  },
  darkSubtitle: {
    ...theme.typography.caption,
    color: 'rgba(255, 255, 255, 0.76)',
  },
});

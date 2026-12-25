import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import { MiniLiveEqualizer } from '@/components/music/MiniLiveEqualizer';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
import {
  FAVORITE_HERO_SELECTION,
  type CustomHeroShelf,
  type HeroSelectionId,
} from '@/store/customHeroStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OBSIDIAN_STARFIELD = require('../../../assets/backgrounds/obsidian-starfield.jpg');

export interface HeroDeckItem {
  key: string;
  kind: 'track' | 'album';
  title: string;
  subtitle: string;
  coverUrl?: string;
  trackCount?: number;
  primaryTrack: MusicItem;
  tracks: MusicItem[];
}

interface LayeredHeroDeckProps {
  activeSelection: HeroSelectionId;
  shelves: CustomHeroShelf[];
  items: HeroDeckItem[];
  loading?: boolean;
  currentTrack: MusicItem | null;
  isPlaying: boolean;
  isWide: boolean;
  isPhone?: boolean;
  canBrowseCarousel: boolean;
  canCreateShelf: boolean;
  onSelectMode: (selection: HeroSelectionId) => void;
  onCreateShelf: () => void;
  onSelectItem: (item: HeroDeckItem) => void;
  onOpenPlayer: () => void;
  onOpenBrowseCarousel: () => void;
  onOpenCustomManager: () => void;
  onOpenSettings?: () => void;
}

interface FanSlotStyle {
  top: number;
  scale: number;
  rotate: string;
  zIndex: number;
  opacity: number;
}

const WIDE_PRESETS_4: FanSlotStyle[] = [
  { top: 22, scale: 0.84, rotate: '-5deg', zIndex: 2, opacity: 0.88 },
  { top: 4, scale: 0.98, rotate: '-1.5deg', zIndex: 5, opacity: 1 },
  { top: 10, scale: 0.94, rotate: '2deg', zIndex: 4, opacity: 0.96 },
  { top: 24, scale: 0.82, rotate: '5.5deg', zIndex: 1, opacity: 0.85 },
];

/** 平板竖屏 5 张专辑金字塔层次预设：中央 C 位高亮凸出，两翼逐级退远叠层 */
const PORTRAIT_PRESETS_5: FanSlotStyle[] = [
  { top: 30, scale: 0.78, rotate: '-7deg', zIndex: 1, opacity: 0.8 },
  { top: 14, scale: 0.9, rotate: '-3deg', zIndex: 3, opacity: 0.93 },
  { top: 4, scale: 1.04, rotate: '0deg', zIndex: 6, opacity: 1 },
  { top: 14, scale: 0.9, rotate: '3deg', zIndex: 4, opacity: 0.93 },
  { top: 30, scale: 0.78, rotate: '7deg', zIndex: 2, opacity: 0.8 },
];

/** 4 张大尺寸叠层预设 */
const PORTRAIT_PRESETS_4: FanSlotStyle[] = [
  { top: 24, scale: 0.83, rotate: '-6deg', zIndex: 2, opacity: 0.86 },
  { top: 4, scale: 1.01, rotate: '-1.8deg', zIndex: 6, opacity: 1 },
  { top: 10, scale: 0.95, rotate: '2.2deg', zIndex: 4, opacity: 0.95 },
  { top: 26, scale: 0.81, rotate: '6.2deg', zIndex: 1, opacity: 0.84 },
];

const COMPACT_PRESETS_3: FanSlotStyle[] = [
  { top: 22, scale: 0.86, rotate: '-5.5deg', zIndex: 2, opacity: 0.88 },
  { top: 4, scale: 1.02, rotate: '0deg', zIndex: 5, opacity: 1 },
  { top: 22, scale: 0.86, rotate: '5.5deg', zIndex: 3, opacity: 0.88 },
];

const COMPACT_PRESETS_2: FanSlotStyle[] = [
  { top: 10, scale: 0.96, rotate: '-3.5deg', zIndex: 4, opacity: 0.96 },
  { top: 16, scale: 0.92, rotate: '4deg', zIndex: 3, opacity: 0.92 },
];

const COMPACT_PRESETS_1: FanSlotStyle[] = [
  { top: 8, scale: 1, rotate: '0deg', zIndex: 4, opacity: 1 },
];

function getSlotPresets(count: number, isWide: boolean): FanSlotStyle[] {
  if (count <= 1) return COMPACT_PRESETS_1;
  if (count === 2) return COMPACT_PRESETS_2;
  if (count === 3) return COMPACT_PRESETS_3;
  if (count >= 5) return PORTRAIT_PRESETS_5;
  return isWide ? WIDE_PRESETS_4 : PORTRAIT_PRESETS_4;
}

/**
 * 无边框首页焦点舞台：
 * - 左侧/上方：支持「喜欢」+ 多个可自由定制歌曲与专辑分组的叠放封面画廊（手机 4 张 / 平板竖屏 5 张金字塔叠层 / 横屏 4 张）
 * - 右侧/下方：正在播放焦点舞台（内置实时滚动歌词 + 播放/暂停联动的呼吸封面）
 */
export const LayeredHeroDeck = React.memo(function LayeredHeroDeck({
  activeSelection,
  shelves,
  items,
  loading = false,
  currentTrack,
  isPlaying,
  isWide,
  isPhone = false,
  canBrowseCarousel,
  canCreateShelf,
  onSelectMode,
  onCreateShelf,
  onSelectItem,
  onOpenPlayer,
  onOpenBrowseCarousel,
  onOpenCustomManager,
  onOpenSettings,
}: LayeredHeroDeckProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const pathname = usePathname();
  const isCoveredByPlayer = pathname === '/player';
  const [fanWidth, setFanWidth] = useState(0);

  const isFavoriteMode = activeSelection === FAVORITE_HERO_SELECTION;
  const activeShelf = isFavoriteMode
    ? null
    : (shelves.find((s) => s.id === activeSelection) ?? shelves[0] ?? null);

  const headerEyebrow = isFavoriteMode
    ? 'FAVORITE COLLECTION'
    : 'CUSTOM CURATION';
  const headerTitle = isFavoriteMode
    ? '我的喜欢'
    : (activeShelf?.name ?? '自定义精选');

  const effectiveWidth = fanWidth || (isWide ? 500 : isPhone ? 360 : 620);
  // 设备形态自适应：手机端固定展示 4 张专辑；平板竖屏展示 5 张金字塔叠层；横屏维持 4 张经典比例
  const portraitSupportsFive = !isPhone && !isWide && effectiveWidth >= 460;
  const maxVisibleSlots = isPhone ? 4 : isWide ? 4 : portraitSupportsFive ? 5 : 4;
  const fanItems = useMemo(
    () => items.slice(0, maxVisibleSlots),
    [items, maxVisibleSlots]
  );

  const fanLayout = useMemo(() => {
    const count = fanItems.length;
    if (isWide) {
      const cardSize = 160;
      const canvasHeight = 196;
      const usableW = Math.max(0, effectiveWidth - cardSize);
      const maxSpan =
        count > 1 ? Math.round(cardSize * (count - 1) * 0.84) : 0;
      const spanW = Math.min(usableW, maxSpan);
      const startX = Math.round((usableW - spanW) / 2);
      return { cardSize, canvasHeight, spanW, startX };
    }

    let cardSize: number;
    if (portraitSupportsFive) {
      if (count >= 5) {
        cardSize = Math.round(Math.min(184, Math.max(146, effectiveWidth * 0.258)));
      } else if (count === 4) {
        cardSize = Math.round(Math.min(196, Math.max(156, effectiveWidth * 0.295)));
      } else {
        cardSize = Math.round(Math.min(200, Math.max(164, effectiveWidth * 0.305)));
      }
    } else {
      cardSize = Math.round(Math.min(146, Math.max(108, effectiveWidth * 0.345)));
    }

    const canvasHeight = Math.round(cardSize + (portraitSupportsFive ? 44 : 34));
    const usableW = Math.max(0, effectiveWidth - cardSize);
    const overlapFactor = count >= 5 ? 0.72 : isPhone ? 0.72 : count === 4 ? 0.76 : 0.78;
    const maxSpan =
      count > 1 ? Math.round(cardSize * (count - 1) * overlapFactor) : 0;
    const spanW = Math.min(usableW, maxSpan);
    const startX = Math.round((usableW - spanW) / 2);
    return { cardSize, canvasHeight, spanW, startX };
  }, [fanItems.length, isWide, isPhone, effectiveWidth, portraitSupportsFive]);

  const spotlightTrack = currentTrack ?? items[0]?.primaryTrack ?? null;
  const spotlightCoverSize = isWide ? 104 : 92;
  const fallbackTint =
    typeof spotlightTrack?.extra?.accentTint === 'string'
      ? spotlightTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(spotlightTrack?.coverUrl, fallbackTint);

  const coverBreathScale = useRef(
    new Animated.Value(isPlaying ? 1 : 0.95)
  ).current;

  useEffect(() => {
    Animated.spring(coverBreathScale, {
      toValue: isPlaying ? 1 : 0.95,
      ...originMotion.playBreathSpring,
    }).start();
  }, [isPlaying, coverBreathScale]);

  const slotPresets = getSlotPresets(fanItems.length, isWide);

  const isItemActive = (item: HeroDeckItem) => {
    if (!currentTrack) return false;
    return item.tracks.some(
      (t) => t.id === currentTrack.id && t.pluginId === currentTrack.pluginId
    );
  };

  return (
    <View style={[styles.row, !isWide && styles.rowStack]}>
      <View style={[styles.fanStage, isWide && styles.fanStageWide]}>
        <View style={styles.fanHeader}>
          <View style={styles.fanTitleBlock}>
            <Text style={[styles.fanEyebrow, { color: colors.accent }]}>
              {headerEyebrow}
            </Text>
            <Text
              style={[
                styles.fanTitle,
                {
                  color: colors.textPrimary,
                  fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                },
              ]}
              numberOfLines={1}
            >
              {headerTitle}
            </Text>
          </View>

          <View style={styles.fanHeaderActions}>
            {!isFavoriteMode ? (
              <FramelessButton
                label="添加/管理"
                icon="add-outline"
                size="sm"
                active
                onPress={onOpenCustomManager}
              />
            ) : null}
            {canBrowseCarousel ? (
              <FramelessButton
                label={!isFavoriteMode ? '滚动浏览' : '专辑滚动浏览'}
                trailingIcon="arrow-forward"
                size="sm"
                onPress={onOpenBrowseCarousel}
              />
            ) : null}
          </View>
        </View>

        {/* 无边框横向选项栏：「喜欢」 + 多个自定义分组 + 新建自定义按钮 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.modeSwitchScroll}
          contentContainerStyle={styles.modeSwitchContent}
        >
          <View
            style={[
              styles.modePillGroup,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Pressable
              onPress={() => onSelectMode(FAVORITE_HERO_SELECTION)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFavoriteMode }}
              style={({ pressed }) => [
                styles.modePill,
                isFavoriteMode && { backgroundColor: colors.accent },
                !isFavoriteMode && pressed && { backgroundColor: colors.accentSoft },
              ]}
            >
              <Text
                style={[
                  styles.modePillText,
                  {
                    color: isFavoriteMode
                      ? colors.accentForeground
                      : colors.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                喜欢
              </Text>
            </Pressable>

            {shelves.map((shelf) => {
              const selected = !isFavoriteMode && activeShelf?.id === shelf.id;
              return (
                <Pressable
                  key={shelf.id}
                  onPress={() => onSelectMode(shelf.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.modePill,
                    selected && { backgroundColor: colors.accent },
                    !selected && pressed && { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      {
                        color: selected
                          ? colors.accentForeground
                          : colors.textSecondary,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {shelf.name}
                  </Text>
                </Pressable>
              );
            })}

            {canCreateShelf ? (
              <Pressable
                onPress={onCreateShelf}
                accessibilityLabel="新建自定义分组"
                style={({ pressed }) => [
                  styles.addShelfPill,
                  pressed && { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons name="add" size={15} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        </ScrollView>

        {fanItems.length > 0 ? (
          <>
            <View
              style={[styles.fanCanvas, { height: fanLayout.canvasHeight }]}
              onLayout={(e) => {
                const w = Math.round(e.nativeEvent.layout.width);
                if (w > 0 && Math.abs(w - fanWidth) > 2) setFanWidth(w);
              }}
            >
              {fanItems.map((item, idx) => {
                const count = fanItems.length;
                const posX =
                  count > 1
                    ? Math.round(
                        fanLayout.startX + (fanLayout.spanW * idx) / (count - 1)
                      )
                    : fanLayout.startX;
                const slot = slotPresets[idx] ?? slotPresets[0];
                const active = isItemActive(item);

                return (
                  <Pressable
                    key={item.key}
                    onPress={() => onSelectItem(item)}
                    style={({ pressed }) => [
                      styles.fanCard,
                      {
                        left: posX,
                        top: slot.top,
                        zIndex: pressed ? 10 : active ? slot.zIndex + 2 : slot.zIndex,
                        opacity: pressed ? 1 : slot.opacity,
                        transform: [
                          { scale: pressed ? slot.scale * 1.03 : slot.scale },
                          { rotate: slot.rotate },
                        ],
                      },
                    ]}
                  >
                    <CoverArtwork
                      uri={item.coverUrl}
                      size={fanLayout.cardSize}
                      borderRadius={theme.radius.lg}
                      dark={colors.isDark}
                    />
                    {item.kind === 'album' && (item.trackCount ?? item.tracks.length) > 1 ? (
                      <View style={styles.albumCountChip}>
                        <Ionicons name="disc-outline" size={11} color="#FFFFFF" />
                        <Text style={styles.albumCountText}>
                          {item.trackCount ?? item.tracks.length}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {/* 无边框底部曲目/专辑索引：静息全透明，选中或点按轻显主题色 */}
            <View style={styles.shelfStrip}>
              {fanItems.map((item) => {
                const isCurrent = isItemActive(item);
                return (
                  <Pressable
                    key={item.key}
                    style={({ pressed }) => [
                      styles.shelfItem,
                      (isCurrent || pressed) && { backgroundColor: colors.accentSoft },
                    ]}
                    onPress={() => onSelectItem(item)}
                  >
                    <Text
                      style={[
                        styles.shelfTrackTitle,
                        { color: isCurrent ? colors.accent : colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.shelfTrackSub, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {item.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <View
            style={[
              styles.fanEmptyStage,
              { minHeight: isWide ? 204 : 186 },
            ]}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0 && Math.abs(w - fanWidth) > 2) setFanWidth(w);
            }}
          >
            {loading ? (
              <>
                <ActivityIndicator color={colors.accent} />
                <Text style={[styles.fanEmptySub, { color: colors.textMuted }]}>
                  正在同步封面画廊…
                </Text>
              </>
            ) : !isFavoriteMode ? (
              <>
                <Ionicons name="disc-outline" size={30} color={colors.accent} />
                <Text style={[styles.fanEmptyTitle, { color: colors.textPrimary }]}>
                  往「{headerTitle}」放入你的音乐与专辑
                </Text>
                <Text style={[styles.fanEmptySub, { color: colors.textMuted }]}>
                  可从已同步歌单按专辑/单曲挑选，也可直接搜索任意音源添加或修改分组名
                </Text>
                <FramelessButton
                  label="添加歌曲 / 专辑"
                  icon="add-circle-outline"
                  active
                  onPress={onOpenCustomManager}
                />
              </>
            ) : (
              <>
                <Ionicons name="heart-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.fanEmptyTitle, { color: colors.textPrimary }]}>
                  暂无「喜欢」曲目
                </Text>
                <Text style={[styles.fanEmptySub, { color: colors.textMuted }]}>
                  登录 QQ 音乐或网易云音乐后，将自动直读你的「我喜欢」曲库
                </Text>
                {onOpenSettings ? (
                  <FramelessButton
                    label="前往登录账号"
                    icon="qr-code-outline"
                    active
                    onPress={onOpenSettings}
                  />
                ) : null}
              </>
            )}
          </View>
        )}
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
          } else if (items[0]) {
            onSelectItem(items[0]);
          }
        }}
      >
        <Image
          source={OBSIDIAN_STARFIELD}
          blurRadius={Platform.OS === 'web' ? 12 : 9}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, styles.spotlightBlurBg]}
        />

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
    minHeight: 300,
  },
  fanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    zIndex: 10,
  },
  fanTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  fanHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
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
  modeSwitchScroll: {
    flexGrow: 0,
    marginTop: 10,
    zIndex: 11,
  },
  modeSwitchContent: {
    alignItems: 'center',
    paddingRight: 8,
  },
  modePillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: theme.radius.pill,
    gap: 2,
  },
  modePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  addShelfPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  fanCanvas: {
    height: 196,
    position: 'relative',
    marginTop: theme.spacing.md,
  },
  fanCard: {
    position: 'absolute',
    borderRadius: theme.radius.lg,
    ...theme.shadows.float,
  },
  albumCountChip: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(10, 12, 18, 0.58)',
  },
  albumCountText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  shelfStrip: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 8,
    zIndex: 12,
  },
  shelfItem: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: theme.radius.md,
    minWidth: 0,
  },
  shelfTrackTitle: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  shelfTrackSub: {
    ...theme.typography.micro,
  },
  fanEmptyStage: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  fanEmptyTitle: {
    ...theme.typography.titleSm,
    textAlign: 'center',
  },
  fanEmptySub: {
    ...theme.typography.caption,
    textAlign: 'center',
    maxWidth: 360,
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
    minHeight: 300,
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

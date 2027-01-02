import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated as RNAnimated,
  Easing as RNEasing,
  Image,
  Modal,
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
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import { MiniLiveEqualizer } from '@/components/music/MiniLiveEqualizer';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
import {
  ALBUM_SPRING_SPEC,
  HERO_STAGE_SPEC,
  computeHeroCardTransform,
  computeHeroDeckLayout,
  resolveHeroVisibleVirtualIndices,
  wrapAlbumIndex,
} from '@/components/music/album3dPhysics';
import { useAlbumSpringSlider } from '@/components/music/useAlbumSpringSlider';
import { useResponsive } from '@/hooks/useResponsive';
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
import { prefetchCoverUrls } from '@/utils/coverPrefetch';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OBSIDIAN_STARFIELD = require('../../../assets/backgrounds/obsidian-starfield.jpg');

const MAX_INLINE_CUSTOM_SHELVES = 2;
const DOUBLE_TAP_WINDOW_MS = 270;
const cachedFanWidthByLayout: Record<string, number> = {};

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
  isPlatformConnected?: boolean;
  activePlatformLabel?: string;
  onSelectMode: (selection: HeroSelectionId) => void;
  onCreateShelf: () => void;
  onSelectItem: (item: HeroDeckItem) => void;
  onOpenPlayer: () => void;
  onOpenBrowseCarousel: () => void;
  onOpenCustomManager: () => void;
  onOpenSettings?: () => void;
  onRefreshFavorite?: () => void;
}

interface Hero3DCardSlotProps {
  vIdx: number;
  item: HeroDeckItem;
  pos: SharedValue<number>;
  stepX: number;
  cardSize: number;
  isDark: boolean;
  isCurrent: boolean;
  onPressSlot: (vIdx: number, item: HeroDeckItem) => void;
}

/**
 * 单张实体 3D 黑胶封套卡片（120fps 静态视图树零拆装 + 外/内双层彻底隔离）：
 * - 已挂载卡片在滑动期间 0 节点增删，零 Android 动态 elevation 杜绝阴影轮廓重建；
 * - 外层 Animated.View 仅算一次完整 3D 变换，压暗与塑封高光均为纯线性 UI 线程透明过渡。
 */
const Hero3DCardSlot = React.memo(function Hero3DCardSlot({
  vIdx,
  item,
  pos,
  stepX,
  cardSize,
  isDark,
  isCurrent,
  onPressSlot,
}: Hero3DCardSlotProps) {
  const pressScale = useSharedValue(1);

  const cardStyle = useAnimatedStyle(() => {
    const tf = computeHeroCardTransform(vIdx - pos.value, stepX);
    return {
      opacity: tf.opacity,
      zIndex: tf.zIndex,
      transform: [
        { perspective: HERO_STAGE_SPEC.perspective },
        { translateX: tf.translateX },
        { translateY: tf.translateY },
        { rotateY: `${tf.rotateYDeg}deg` },
        { rotateZ: `${tf.rotateZDeg}deg` },
        { scale: tf.scale },
      ],
    };
  }, [vIdx, stepX]);

  const innerPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const dimOverlayStyle = useAnimatedStyle(() => {
    const abs = Math.abs(vIdx - pos.value);
    return {
      opacity: Math.min(0.42, abs * 0.11),
    };
  }, [vIdx]);

  const halfCard = cardSize / 2;

  return (
    <Animated.View
      style={[
        styles.slotAnchor,
        {
          width: cardSize,
          height: cardSize,
          marginLeft: -halfCard,
        },
        cardStyle,
      ]}
    >
      <Animated.View style={innerPressStyle}>
        <Pressable
          onPressIn={() => {
            pressScale.value = withSpring(0.96, { stiffness: 360, damping: 24 });
          }}
          onPressOut={() => {
            pressScale.value = withSpring(1, { stiffness: 280, damping: 22 });
          }}
          onPress={() => onPressSlot(vIdx, item)}
          style={[
            styles.vinylCardOuter,
            {
              width: cardSize,
              height: cardSize,
              borderRadius: HERO_STAGE_SPEC.cardRadius,
            },
          ]}
        >
          <View
            style={[
              styles.vinylCardInner,
              {
                width: cardSize,
                height: cardSize,
                borderRadius: HERO_STAGE_SPEC.cardRadius,
              },
            ]}
          >
            <CoverArtwork
              uri={item.coverUrl}
              size={cardSize}
              borderRadius={HERO_STAGE_SPEC.cardRadius}
              dark={isDark}
              fadeDuration={0}
              maxPixelSize={300}
            />

            {/* 物理景深压暗遮罩：零离屏纹理开销，正前方 0 遮罩最亮，两侧平滑压暗至 0.42 */}
            <Animated.View
              pointerEvents="none"
              style={[styles.dimOverlay, dimOverlayStyle]}
            />

            {item.kind === 'album' &&
            (item.trackCount ?? item.tracks.length) > 1 ? (
              <View style={styles.albumCountChip}>
                <Ionicons name="disc-outline" size={11} color="#FFFFFF" />
                <Text style={styles.albumCountText}>
                  {item.trackCount ?? item.tracks.length}
                </Text>
              </View>
            ) : null}

            {isCurrent ? (
              <View style={styles.playingBadge}>
                <Ionicons name="musical-notes" size={11} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
});

/**
 * 无边框首页实体 3D 层叠专辑舞台：
 * - 使用 Reanimated useSharedValue + Gesture.Pan 60/120fps 跟手拖拽、惯性甩动、临界阻尼弹簧自动吸附；
 * - 9 槽虚拟循环窗口支持全量曲库零卡顿滑览，经过整数位触发轻触觉反馈；
 * - 平板右侧保留正在播放聚焦舞台，支持双击封面眼前放大精赏。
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
  isPlatformConnected = false,
  activePlatformLabel,
  onSelectMode,
  onCreateShelf,
  onSelectItem,
  onOpenPlayer,
  onOpenBrowseCarousel,
  onOpenCustomManager,
  onOpenSettings,
  onRefreshFavorite,
}: LayeredHeroDeckProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const { width: viewportW, height: viewportH } = useResponsive();
  const pathname = usePathname();
  const isCoveredByPlayer = pathname === '/player';
  const layoutCacheKey = `${Math.round(viewportW)}x${Math.round(viewportH)}:${isWide ? 1 : 0}`;
  const [fanWidth, setFanWidth] = useState<number>(
    () => cachedFanWidthByLayout[layoutCacheKey] ?? 0
  );
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);

  const isFavoriteMode = activeSelection === FAVORITE_HERO_SELECTION;
  const activeShelf = isFavoriteMode
    ? null
    : (shelves.find((s) => s.id === activeSelection) ?? shelves[0] ?? null);

  const inlineShelves = useMemo(
    () => shelves.slice(0, MAX_INLINE_CUSTOM_SHELVES),
    [shelves]
  );
  const overflowShelves = useMemo(
    () => shelves.slice(MAX_INLINE_CUSTOM_SHELVES),
    [shelves]
  );
  const isOverflowActive = useMemo(
    () =>
      !isFavoriteMode &&
      Boolean(activeShelf && overflowShelves.some((s) => s.id === activeShelf.id)),
    [isFavoriteMode, activeShelf, overflowShelves]
  );

  const headerEnLabel = isFavoriteMode ? 'FAVORITES' : 'CURATED';
  const headerTitle = isFavoriteMode
    ? '我的喜欢'
    : (activeShelf?.name ?? '自定义精选');

  const effectiveWidth = fanWidth || (isWide ? 540 : isPhone ? viewportW - 24 : 660);
  const heroLayout = useMemo(
    () => computeHeroDeckLayout(effectiveWidth, isPhone, isWide, viewportH),
    [effectiveWidth, isPhone, isWide, viewportH]
  );

  const [centerInt, setCenterInt] = useState(0);
  const [settledCenterInt, setSettledCenterInt] = useState(0);
  const centerIntRef = useRef(0);
  centerIntRef.current = centerInt;

  const handleCrossIntegerSlot = useCallback((nextInt: number) => {
    if (nextInt === centerIntRef.current) return;
    centerIntRef.current = nextInt;
    setCenterInt(nextInt);
  }, []);

  const handleSettleSlot = useCallback((nextInt: number) => {
    setSettledCenterInt(nextInt);
  }, []);

  // 随滑动步进由近到远超前预加载窗口外延前后各 12 张封面（共 24 张，300px 极速档位）
  useEffect(() => {
    if (items.length <= 1) return;
    const upcoming: Array<string | undefined> = [];
    for (let d = 1; d <= 12; d += 1) {
      upcoming.push(items[wrapAlbumIndex(centerInt + 4 + d, items.length)]?.coverUrl);
      upcoming.push(items[wrapAlbumIndex(centerInt - 4 - d, items.length)]?.coverUrl);
    }
    prefetchCoverUrls(upcoming, heroLayout.cardSize, 300, 24);
  }, [centerInt, items, heroLayout.cardSize]);

  const itemCount = items.length;

  // 统一底层双位置解耦物理引擎（无限循环，拖拽 255/27.5，归位 155/22.5，惯性限幅 ±2.5）
  const slider = useAlbumSpringSlider({
    initialPos: 0,
    itemCount,
    finite: false,
    dragUnit: heroLayout.dragUnit,
    snapToInteger: true,
    focusMode: 'round',
    dragSpring: ALBUM_SPRING_SPEC.drag,
    releaseSpring: ALBUM_SPRING_SPEC.release,
    inertiaFactor: ALBUM_SPRING_SPEC.inertiaFactor,
    maxInertia: ALBUM_SPRING_SPEC.defaultMaxInertia,
    enableHaptics: true,
    onFocusChange: handleCrossIntegerSlot,
    onSettle: handleSettleSlot,
  });

  const { pos, panGesture, scrollTo, jumpTo, wasRecentDrag } = slider;

  const prevDeckHeadKeyRef = useRef<string>(
    `${activeSelection}::${items[0]?.key ?? ''}`
  );

  useEffect(() => {
    const headKey = `${activeSelection}::${items[0]?.key ?? ''}`;
    if (headKey !== prevDeckHeadKeyRef.current) {
      prevDeckHeadKeyRef.current = headKey;
      jumpTo(0);
      centerIntRef.current = 0;
      setCenterInt(0);
      setSettledCenterInt(0);
    }
  }, [activeSelection, items, jumpTo]);

  // 单击起播 vs 双击放大到眼前精赏
  const [zoomedItem, setZoomedItem] = useState<HeroDeckItem | null>(null);
  const zoomAnim = useRef(new RNAnimated.Value(0)).current;
  const lastTapRef = useRef<{ key: string; time: number } | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const openZoomedItem = useCallback(
    (item: HeroDeckItem) => {
      setZoomedItem(item);
      zoomAnim.stopAnimation();
      zoomAnim.setValue(0);
      RNAnimated.spring(zoomAnim, {
        toValue: 1,
        stiffness: 220,
        damping: 19,
        mass: 0.92,
        useNativeDriver: true,
      }).start();
    },
    [zoomAnim]
  );

  const closeZoomedItem = useCallback(
    (afterClose?: () => void) => {
      zoomAnim.stopAnimation();
      RNAnimated.timing(zoomAnim, {
        toValue: 0,
        duration: 210,
        easing: RNEasing.in(RNEasing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setZoomedItem(null);
        afterClose?.();
      });
    },
    [zoomAnim]
  );

  const handlePressSlot = useCallback(
    (vIdx: number, item: HeroDeckItem) => {
      if (wasRecentDrag()) return;
      if (vIdx !== centerIntRef.current) {
        scrollTo(vIdx);
        return;
      }

      const now = Date.now();
      const prev = lastTapRef.current;

      if (prev && prev.key === item.key && now - prev.time < DOUBLE_TAP_WINDOW_MS) {
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        openZoomedItem(item);
        return;
      }

      lastTapRef.current = { key: item.key, time: now };
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        lastTapRef.current = null;
        onSelectItem(item);
      }, DOUBLE_TAP_WINDOW_MS);
    },
    [wasRecentDrag, scrollTo, openZoomedItem, onSelectItem]
  );

  const visibleVirtualIndices = useMemo(
    () => resolveHeroVisibleVirtualIndices(centerInt, itemCount),
    [centerInt, itemCount]
  );

  const isItemActive = useCallback(
    (item: HeroDeckItem) => {
      if (!currentTrack) return false;
      return item.tracks.some(
        (t) => t.id === currentTrack.id && t.pluginId === currentTrack.pluginId
      );
    },
    [currentTrack]
  );

  const focusedItem =
    itemCount > 0 ? items[wrapAlbumIndex(centerInt, itemCount)] : null;
  const settledItem =
    itemCount > 0 ? items[wrapAlbumIndex(settledCenterInt, itemCount)] : null;
  const focusedDisplayIdx =
    itemCount > 0 ? wrapAlbumIndex(centerInt, itemCount) + 1 : 0;

  // 背景取色与焦点卡片仅在彻底滑稳落定后切换，滑动途中路过中间专辑保持原背景色不变
  const spotlightTrack = currentTrack ?? settledItem?.primaryTrack ?? items[0]?.primaryTrack ?? null;
  const spotlightCoverSize = isWide ? 104 : 92;
  const fallbackTint =
    typeof spotlightTrack?.extra?.accentTint === 'string'
      ? spotlightTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(spotlightTrack?.coverUrl, fallbackTint);
  const zoomedPalette = useArtworkPalette(zoomedItem?.coverUrl);

  const coverBreathScale = useRef(
    new RNAnimated.Value(isPlaying ? 1 : 0.95)
  ).current;

  useEffect(() => {
    RNAnimated.spring(coverBreathScale, {
      toValue: isPlaying ? 1 : 0.95,
      ...originMotion.playBreathSpring,
    }).start();
  }, [isPlaying, coverBreathScale]);

  const isCompactZoomLandscape = viewportW > viewportH && viewportH < 520;
  const zoomedCoverSize = isCompactZoomLandscape
    ? Math.round(Math.min(220, Math.max(150, viewportH - 120)))
    : Math.round(Math.min(350, Math.max(220, Math.min(viewportW * 0.72, viewportH * 0.44))));

  return (
    <View style={[styles.row, !isWide && styles.rowStack]}>
      <View style={[styles.fanStage, isWide && styles.fanStageWide]}>
        <View style={styles.fanHeader}>
          <View style={styles.fanHeaderTopRow}>
            <View style={styles.fanTitleBlock}>
              <View style={styles.fanTitleInlineRow}>
                <Text
                  style={[
                    styles.fanTitle,
                    {
                      color: colors.textPrimary,
                      fontSize: scaledFont(
                        isPhone ? 19 : theme.typography.titleMd.fontSize,
                        fontScale
                      ),
                      lineHeight: scaledFont(
                        isPhone ? 24 : theme.typography.titleMd.lineHeight,
                        fontScale
                      ),
                    },
                  ]}
                  numberOfLines={1}
                >
                  {headerTitle}
                </Text>
                <Text
                  style={[
                    styles.fanTitleEn,
                    {
                      color: colors.textPrimary,
                      fontSize: scaledFont(isPhone ? 17 : 18, fontScale),
                      lineHeight: scaledFont(isPhone ? 24 : 26, fontScale),
                    },
                  ]}
                  numberOfLines={1}
                >
                  {headerEnLabel}
                </Text>
                {isPhone && items.length > 0 ? (
                  <Text
                    style={[
                      styles.fanTitleCount,
                      {
                        color: colors.textMuted,
                        fontSize: scaledFont(12, fontScale),
                      },
                    ]}
                  >
                    {items.length}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.fanHeaderActions}>
              {!isFavoriteMode ? (
                <FramelessButton
                  label={isPhone ? '管理' : '添加/管理'}
                  icon="add-outline"
                  size="sm"
                  active
                  onPress={onOpenCustomManager}
                />
              ) : null}
              {canBrowseCarousel ? (
                <FramelessButton
                  label={isPhone ? '全部' : !isFavoriteMode ? '滚动浏览' : '专辑滚动浏览'}
                  trailingIcon="arrow-forward"
                  size="sm"
                  onPress={onOpenBrowseCarousel}
                />
              ) : null}
            </View>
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

            {inlineShelves.map((shelf) => {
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

            {overflowShelves.length > 0 ? (
              <Pressable
                onPress={() => setOverflowMenuOpen(true)}
                accessibilityLabel="更多自定义分组"
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.overflowShelfPill,
                  isOverflowActive && { backgroundColor: colors.accent },
                  !isOverflowActive && pressed && { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons
                  name="ellipsis-horizontal"
                  size={15}
                  color={
                    isOverflowActive
                      ? colors.accentForeground
                      : colors.textSecondary
                  }
                />
              </Pressable>
            ) : null}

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

        {items.length > 0 ? (
          <View
            style={styles.deckWrap}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0) {
                cachedFanWidthByLayout[layoutCacheKey] = w;
                if (Math.abs(w - fanWidth) > 2) setFanWidth(w);
              }
            }}
          >
            <GestureDetector gesture={panGesture}>
              <View
                style={[
                  styles.stage3DViewport,
                  {
                    height: heroLayout.stageHeight,
                    paddingTop: heroLayout.topPadding,
                  },
                ]}
              >
                {visibleVirtualIndices.map((vIdx) => {
                  const wrappedIdx = wrapAlbumIndex(vIdx, itemCount);
                  const slotItem = items[wrappedIdx];
                  if (!slotItem) return null;

                  return (
                    <Hero3DCardSlot
                      key={`hero-v-${vIdx}`}
                      vIdx={vIdx}
                      item={slotItem}
                      pos={pos}
                      stepX={heroLayout.stepX}
                      cardSize={heroLayout.cardSize}
                      isDark={colors.isDark}
                      isCurrent={isItemActive(slotItem)}
                      onPressSlot={handlePressSlot}
                    />
                  );
                })}
              </View>
            </GestureDetector>

            {/* 中心聚焦唱片信息条：随滑动经过整数位即时联动 */}
            {focusedItem ? (
              <Pressable
                onPress={() => onSelectItem(focusedItem)}
                style={({ pressed }) => [
                  styles.focusedMetaBar,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Text
                  style={[
                    styles.focusedTitle,
                    {
                      color: isItemActive(focusedItem)
                        ? colors.accent
                        : colors.textPrimary,
                      fontSize: scaledFont(isPhone ? 15 : 16, fontScale),
                    },
                  ]}
                  numberOfLines={1}
                >
                  {focusedItem.title}
                </Text>
                <View style={styles.focusedSubRow}>
                  <Text
                    style={[
                      styles.focusedSubtitle,
                      {
                        color: colors.textMuted,
                        fontSize: scaledFont(isPhone ? 12 : 12.5, fontScale),
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {focusedItem.subtitle}
                  </Text>
                  <Text
                    style={[
                      styles.focusedIndexPill,
                      { color: colors.textMuted },
                    ]}
                  >
                    · {String(focusedDisplayIdx).padStart(2, '0')} / {itemCount}
                  </Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View
            style={[
              styles.fanEmptyStage,
              { minHeight: isWide ? 204 : 186 },
            ]}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0) {
                cachedFanWidthByLayout[layoutCacheKey] = w;
                if (Math.abs(w - fanWidth) > 2) setFanWidth(w);
              }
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
                  {isPlatformConnected
                    ? `${activePlatformLabel || '当前平台'}暂无「喜欢」曲目`
                    : '暂无「喜欢」曲目'}
                </Text>
                <Text style={[styles.fanEmptySub, { color: colors.textMuted }]}>
                  {isPlatformConnected
                    ? `已连接${activePlatformLabel || '当前账号'}，点击下方按钮可立即刷新同步「我喜欢」曲库`
                    : '登录 QQ 音乐、网易云音乐或酷狗音乐后，将自动直读你的「我喜欢」曲库'}
                </Text>
                {isPlatformConnected && onRefreshFavorite ? (
                  <FramelessButton
                    label="刷新同步「我喜欢」"
                    icon="refresh-outline"
                    active
                    onPress={onRefreshFavorite}
                  />
                ) : onOpenSettings ? (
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

      {/* 手机端已有底部悬浮播放条（且支持左右滑动切歌），隐藏首页重复的「正在播放」大卡片以释放首屏呼吸感；平板保留双栏展示 */}
      {!isPhone ? (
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
              <RNAnimated.View style={{ transform: [{ scale: coverBreathScale }] }}>
                <CoverArtwork
                  uri={spotlightTrack?.coverUrl}
                  size={spotlightCoverSize}
                  borderRadius={theme.radius.lg}
                  dark
                  style={theme.shadows.artwork}
                />
              </RNAnimated.View>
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
      ) : null}

      {/* 双击专辑封面弹出的「眼前放大精赏」浮层 */}
      <Modal
        visible={zoomedItem !== null}
        transparent
        animationType="none"
        onRequestClose={() => closeZoomedItem()}
      >
        <RNAnimated.View
          style={[
            styles.zoomBackdrop,
            {
              opacity: zoomAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 1],
              }),
            },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeZoomedItem()}
          />
          {zoomedItem ? (
            <RNAnimated.View
              style={[
                styles.zoomCard,
                isCompactZoomLandscape && styles.zoomCardLandscape,
                {
                  transform: [
                    {
                      scale: zoomAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.56, 1],
                      }),
                    },
                    {
                      translateY: zoomAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [36, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <LinearGradient
                colors={[
                  zoomedPalette.auraRgba,
                  'rgba(12, 16, 26, 0.92)',
                  zoomedPalette.secondaryRgba,
                ]}
                start={{ x: 0.05, y: 0 }}
                end={{ x: 0.95, y: 1 }}
                style={StyleSheet.absoluteFill}
              />

              <Pressable onPress={() => closeZoomedItem()}>
                <CoverArtwork
                  uri={zoomedItem.coverUrl}
                  size={zoomedCoverSize}
                  borderRadius={22}
                  dark
                  style={theme.shadows.artwork}
                />
              </Pressable>

              <View
                style={[
                  styles.zoomInfoCol,
                  isCompactZoomLandscape && styles.zoomInfoColLandscape,
                ]}
              >
                <Text
                  style={[
                    styles.zoomTitle,
                    isCompactZoomLandscape && styles.zoomTextLeft,
                  ]}
                  numberOfLines={2}
                >
                  {zoomedItem.title}
                </Text>
                <Text
                  style={[
                    styles.zoomSubtitle,
                    isCompactZoomLandscape && styles.zoomTextLeft,
                  ]}
                  numberOfLines={2}
                >
                  {zoomedItem.subtitle}
                  {zoomedItem.primaryTrack.album &&
                  zoomedItem.primaryTrack.album !== zoomedItem.title
                    ? ` · ${zoomedItem.primaryTrack.album}`
                    : ''}
                </Text>

                <View
                  style={[
                    styles.zoomActions,
                    isCompactZoomLandscape && styles.zoomActionsLeft,
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      const target = zoomedItem;
                      closeZoomedItem(() => onSelectItem(target));
                    }}
                    style={({ pressed }) => [
                      styles.zoomPlayBtn,
                      { backgroundColor: zoomedPalette.glowColor },
                      pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
                    ]}
                  >
                    <Ionicons name="play" size={16} color="#0A0E16" />
                    <Text style={styles.zoomPlayBtnText}>立即播放</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => closeZoomedItem()}
                    style={({ pressed }) => [
                      styles.zoomCloseBtn,
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <Text style={styles.zoomCloseBtnText}>收起</Text>
                  </Pressable>
                </View>
              </View>
            </RNAnimated.View>
          ) : null}
        </RNAnimated.View>
      </Modal>

      {/* 第 5 个及以后的自定义分组折叠弹层（点击省略号 ··· 弹出） */}
      <Modal
        visible={overflowMenuOpen && overflowShelves.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setOverflowMenuOpen(false)}
      >
        <View style={styles.overflowBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOverflowMenuOpen(false)}
          />
          <View
            style={[
              styles.overflowSheet,
              { backgroundColor: colors.modalBg },
            ]}
          >
            <View style={styles.overflowHeader}>
              <Text
                style={[
                  styles.overflowTitle,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(16, fontScale),
                  },
                ]}
              >
                更多自定义分组
              </Text>
              <Pressable
                onPress={() => setOverflowMenuOpen(false)}
                hitSlop={8}
                style={[
                  styles.overflowCloseBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Ionicons name="close" size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.overflowList}
              showsVerticalScrollIndicator={false}
            >
              {overflowShelves.map((shelf) => {
                const selected = !isFavoriteMode && activeShelf?.id === shelf.id;
                const firstCover = shelf.entries[0]?.coverUrl;
                return (
                  <Pressable
                    key={shelf.id}
                    onPress={() => {
                      setOverflowMenuOpen(false);
                      onSelectMode(shelf.id);
                    }}
                    style={({ pressed }) => [
                      styles.overflowRow,
                      selected && { backgroundColor: colors.accentSoft },
                      !selected && pressed && { backgroundColor: colors.surfaceSubtle },
                    ]}
                  >
                    <CoverArtwork
                      uri={firstCover}
                      size={40}
                      borderRadius={10}
                      dark={colors.isDark}
                    />
                    <View style={styles.overflowRowMeta}>
                      <Text
                        style={[
                          styles.overflowRowName,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontSize: scaledFont(14, fontScale),
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {shelf.name}
                      </Text>
                      <Text
                        style={[
                          styles.overflowRowSub,
                          {
                            color: colors.textMuted,
                            fontSize: scaledFont(11, fontScale),
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {shelf.entries.length > 0
                          ? `${shelf.entries.length} 项专辑/曲目`
                          : '暂未添加封面'}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={colors.accent}
                      />
                    ) : (
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.textMuted}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>

            {canCreateShelf ? (
              <Pressable
                onPress={() => {
                  setOverflowMenuOpen(false);
                  onCreateShelf();
                }}
                style={({ pressed }) => [
                  styles.overflowCreateBtn,
                  { backgroundColor: colors.surfaceMuted },
                  pressed && { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons name="add-circle-outline" size={17} color={colors.accent} />
                <Text
                  style={[
                    styles.overflowCreateText,
                    {
                      color: colors.accent,
                      fontSize: scaledFont(13, fontScale),
                    },
                  ]}
                >
                  新建自定义分组
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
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
    minHeight: 320,
  },
  fanHeader: {
    gap: 4,
    zIndex: 10,
  },
  fanHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  fanTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  fanHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  fanTitleInlineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  fanTitle: {
    ...theme.typography.titleMd,
  },
  fanTitleEn: {
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  fanTitleCount: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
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
  overflowShelfPill: {
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  addShelfPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  deckWrap: {
    marginTop: theme.spacing.md,
    alignItems: 'center',
  },
  stage3DViewport: {
    width: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  slotAnchor: {
    position: 'absolute',
    left: '50%',
    top: 8,
  },
  vinylCardOuter: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.46,
    shadowRadius: 20,
  },
  vinylCardPressed: {
    opacity: 0.94,
  },
  vinylCardInner: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#121622',
  },
  dimOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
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
    backgroundColor: 'rgba(10, 12, 18, 0.62)',
  },
  albumCountText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  playingBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(12, 16, 28, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusedMetaBar: {
    marginTop: 2,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 14,
    maxWidth: '92%',
  },
  focusedTitle: {
    fontWeight: '700',
    textAlign: 'center',
  },
  focusedSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  focusedSubtitle: {
    fontWeight: '500',
    flexShrink: 1,
  },
  focusedIndexPill: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  overflowBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 14, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  overflowSheet: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '68%',
    borderRadius: 24,
    padding: 18,
    gap: 12,
    ...theme.shadows.float,
  },
  overflowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overflowTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  overflowCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowList: {
    maxHeight: 280,
  },
  overflowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 14,
  },
  overflowRowMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  overflowRowName: {
    fontWeight: '600',
  },
  overflowRowSub: {
    fontWeight: '500',
  },
  overflowCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
  },
  overflowCreateText: {
    fontWeight: '600',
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
    minHeight: 320,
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
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 14, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  zoomCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 30,
    padding: 24,
    alignItems: 'center',
    gap: 18,
    overflow: 'hidden',
    backgroundColor: '#101420',
    ...theme.shadows.artwork,
  },
  zoomCardLandscape: {
    flexDirection: 'row',
    maxWidth: 580,
    padding: 20,
    gap: 22,
  },
  zoomInfoCol: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  zoomInfoColLandscape: {
    flex: 1,
    width: undefined,
    alignItems: 'flex-start',
    justifyContent: 'center',
    minWidth: 0,
  },
  zoomTitle: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'center',
  },
  zoomSubtitle: {
    color: 'rgba(255, 255, 255, 0.74)',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
  zoomTextLeft: {
    textAlign: 'left',
  },
  zoomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
  },
  zoomActionsLeft: {
    justifyContent: 'flex-start',
  },
  zoomPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
  },
  zoomPlayBtnText: {
    color: '#0A0E16',
    fontSize: 14,
    fontWeight: '700',
  },
  zoomCloseBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  zoomCloseBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});

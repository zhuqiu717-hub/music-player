import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import { MiniLiveEqualizer } from '@/components/music/MiniLiveEqualizer';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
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

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OBSIDIAN_STARFIELD = require('../../../assets/backgrounds/obsidian-starfield.jpg');

const PAGE_SIZE = 10;
const LOAD_MORE_THRESHOLD = 3;
const VISIBLE_SLOTS = 5;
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

function computeCenterSlotOffset(total: number): number {
  if (total <= 1) return 0;
  if (total < VISIBLE_SLOTS) return (total - 1) / 2;
  return (VISIBLE_SLOTS - 1) / 2;
}

interface HeroDeckSlideItemProps {
  item: HeroDeckItem;
  index: number;
  zIndex: number;
  itemSpacing: number;
  cardSize: number;
  coverStageHeight: number;
  centerSlotOffset: number;
  scrollX: Animated.Value;
  isDark: boolean;
  isPhone: boolean;
  fontScale: number;
  isCurrent: boolean;
  isFocused: boolean;
  accentColor: string;
  accentSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  onPressItem: (item: HeroDeckItem, index: number) => void;
}

/**
 * 原生 UI 线程驱动的单张金字塔叠层卡片（封面 + 名称绑定同一单元格 1:1 同步滑动）：
 * - 封面与标题/歌手在同一个 FlatList Cell 内移动，彻底杜绝滑动错位
 * - 首屏从左边界贴边排布 5 张专辑，C 位（第 3 张）自然隆起居焦，滑动全程 0 JS 逐帧重绘
 */
const HeroDeckSlideItem = React.memo(function HeroDeckSlideItem({
  item,
  index,
  zIndex,
  itemSpacing,
  cardSize,
  coverStageHeight,
  centerSlotOffset,
  scrollX,
  isDark,
  isPhone,
  fontScale,
  isCurrent,
  isFocused,
  accentColor,
  accentSoft,
  textPrimary,
  textSecondary,
  textMuted,
  onPressItem,
}: HeroDeckSlideItemProps) {
  const anims = useMemo(() => {
    // 当 scrollX === centerOffset 时，当前卡片正处于 5 张视口的视觉正中央（C 位）
    const centerOffset = (index - centerSlotOffset) * itemSpacing;
    const inputRange = [
      centerOffset - itemSpacing * 3,
      centerOffset - itemSpacing * 2,
      centerOffset - itemSpacing,
      centerOffset,
      centerOffset + itemSpacing,
      centerOffset + itemSpacing * 2,
      centerOffset + itemSpacing * 3,
    ];

    return {
      scale: scrollX.interpolate({
        inputRange,
        outputRange: [0.68, 0.78, 0.9, 1.03, 0.9, 0.78, 0.68],
        extrapolate: 'clamp',
      }),
      translateY: scrollX.interpolate({
        inputRange,
        outputRange: [30, 22, 11, 2, 11, 22, 30],
        extrapolate: 'clamp',
      }),
      // scrollX > centerOffset 表示卡片位于 C 位左侧（逆时针微倾），scrollX < centerOffset 位于右侧（顺时针微倾）
      rotate: scrollX.interpolate({
        inputRange,
        outputRange: ['8.5deg', '6deg', '3deg', '0deg', '-3deg', '-6deg', '-8.5deg'],
        extrapolate: 'clamp',
      }),
      opacity: scrollX.interpolate({
        inputRange,
        outputRange: [0.32, 0.82, 0.94, 1, 0.94, 0.82, 0.32],
        extrapolate: 'clamp',
      }),
      labelOpacity: scrollX.interpolate({
        inputRange,
        outputRange: [0.45, 0.84, 0.94, 1, 0.94, 0.84, 0.45],
        extrapolate: 'clamp',
      }),
    };
  }, [index, centerSlotOffset, itemSpacing, scrollX]);

  const labelWidth = Math.max(52, itemSpacing - (isPhone ? 2 : 6));

  return (
    <View
      style={{
        width: itemSpacing,
        alignItems: 'center',
        zIndex,
      }}
    >
      <View
        style={{
          width: itemSpacing,
          height: coverStageHeight,
          alignItems: 'center',
          justifyContent: 'flex-start',
        }}
      >
        <Animated.View
          style={{
            opacity: anims.opacity,
            transform: [
              { translateY: anims.translateY },
              { scale: anims.scale },
              { rotate: anims.rotate },
            ],
          }}
        >
          <Pressable
            onPress={() => onPressItem(item, index)}
            style={({ pressed }) => [
              styles.fanCard,
              { width: cardSize, height: cardSize },
              pressed && { transform: [{ scale: 1.03 }] },
            ]}
          >
            <CoverArtwork
              uri={item.coverUrl}
              size={cardSize}
              borderRadius={theme.radius.lg}
              dark={isDark}
              fadeDuration={0}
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
          </Pressable>
        </Animated.View>
      </View>

      {/* 曲目/专辑名称紧跟自身封面 1:1 原生同步移动，绝不与封面错位 */}
      <Animated.View style={{ opacity: anims.labelOpacity, marginTop: 6 }}>
        <Pressable
          onPress={() => onPressItem(item, index)}
          style={({ pressed }) => [
            styles.slideLabelBox,
            isPhone && styles.slideLabelBoxCompact,
            { width: labelWidth },
            (isCurrent || pressed) && { backgroundColor: accentSoft },
          ]}
        >
          <Text
            style={[
              styles.shelfTrackTitle,
              isPhone && styles.shelfTrackTitleCompact,
              {
                color: isCurrent
                  ? accentColor
                  : isFocused
                    ? textPrimary
                    : textSecondary,
                fontSize: scaledFont(isPhone ? 11 : 12, fontScale),
                lineHeight: scaledFont(isPhone ? 15 : 17, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <Text
            style={[
              styles.shelfTrackSub,
              isPhone && styles.shelfTrackSubCompact,
              {
                color: textMuted,
                fontSize: scaledFont(isPhone ? 10 : 11, fontScale),
                lineHeight: scaledFont(isPhone ? 13 : 15, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {item.subtitle}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}, (prev, next) =>
  prev.item.key === next.item.key &&
  prev.item.coverUrl === next.item.coverUrl &&
  prev.item.title === next.item.title &&
  prev.item.subtitle === next.item.subtitle &&
  prev.index === next.index &&
  prev.zIndex === next.zIndex &&
  prev.itemSpacing === next.itemSpacing &&
  prev.cardSize === next.cardSize &&
  prev.coverStageHeight === next.coverStageHeight &&
  prev.centerSlotOffset === next.centerSlotOffset &&
  prev.scrollX === next.scrollX &&
  prev.isDark === next.isDark &&
  prev.isPhone === next.isPhone &&
  prev.fontScale === next.fontScale &&
  prev.isCurrent === next.isCurrent &&
  prev.isFocused === next.isFocused &&
  prev.accentColor === next.accentColor &&
  prev.accentSoft === next.accentSoft &&
  prev.textPrimary === next.textPrimary &&
  prev.textSecondary === next.textSecondary &&
  prev.textMuted === next.textMuted &&
  prev.onPressItem === next.onPressItem
);

/**
 * 无边框首页焦点舞台：
 * - 左侧/上方：支持「喜欢」+ 多自定义分组的立体叠层画廊；支持手指左右滑动翻阅全部专辑、双击任意专辑封面放大到眼前精赏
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

  const effectiveWidth = fanWidth || (isWide ? 540 : isPhone ? 364 : 660);
  const isCompactLandscape = viewportW > viewportH && viewportH < 540;
  const centerSlotOffset = computeCenterSlotOffset(items.length);

  // 统一为 5 张满宽贴左加载：
  // 依据真实可用宽度与横屏高度自适应封面尺寸，并限制步距不超过封面宽度的 78%，
  // 确保手机横屏与平板均保持紧凑叠层层次感，绝不出现过宽缝隙
  const fanLayout = useMemo(() => {
    let cardSize: number;

    if (isWide) {
      cardSize = Math.round(Math.min(156, Math.max(122, effectiveWidth * 0.275)));
    } else if (isCompactLandscape) {
      const heightBudget = Math.max(118, Math.round(viewportH * 0.44));
      cardSize = Math.round(
        Math.min(168, heightBudget, Math.max(126, effectiveWidth * 0.255))
      );
    } else if (!isPhone) {
      cardSize = Math.round(Math.min(180, Math.max(140, effectiveWidth * 0.255)));
    } else {
      cardSize = Math.round(Math.min(122, Math.max(96, effectiveWidth * 0.295)));
    }

    const fitStep = Math.floor((effectiveWidth - cardSize) / (VISIBLE_SLOTS - 1));
    const maxLayeredStep = Math.round(cardSize * 0.78);
    const itemSpacing = Math.max(54, Math.min(fitStep, maxLayeredStep));
    // 两侧仅保留卡片超出单元格步距的半宽，确保首张封面左边缘严格顶着最左边界
    const edgePad = Math.max(0, Math.ceil((cardSize - itemSpacing) / 2));
    const coverStageHeight = Math.round(cardSize + 24);
    const labelBlockHeight = Math.round(
      (isPhone && !isCompactLandscape ? 46 : 52) * Math.max(1, fontScale)
    );
    const canvasHeight = coverStageHeight + labelBlockHeight + 12;

    return {
      cardSize,
      itemSpacing,
      edgePad,
      coverStageHeight,
      canvasHeight,
    };
  }, [isWide, isPhone, isCompactLandscape, effectiveWidth, viewportH, fontScale]);

  // 与 AlbumCarousel 一致的按需分批懒加载：首屏仅渲染 10 张，滑动接近末尾时自动追加下 10 张，无 30 张上限
  const initialCenter = Math.floor(centerSlotOffset);
  const [loadedCount, setLoadedCount] = useState(() =>
    Math.min(PAGE_SIZE, items.length)
  );
  const [focusedIndex, setFocusedIndex] = useState<number>(initialCenter);
  const focusedIndexRef = useRef<number>(initialCenter);
  focusedIndexRef.current = focusedIndex;

  // scrollX 原生从 0 开始，首屏无需跳转即可直接顶左展示前 5 张专辑
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef<React.ComponentRef<typeof Animated.FlatList<HeroDeckItem>>>(
    null
  );
  const pendingScrollTargetRef = useRef<number | null>(null);
  const prevItemSpacingRef = useRef<number>(fanLayout.itemSpacing);
  const prevDeckHeadKeyRef = useRef<string>(
    `${activeSelection}::${items[0]?.key ?? ''}`
  );

  // 屏幕宽度测量完成或横竖屏切换导致 itemSpacing 变化时，按当前左起序号重新对齐
  useEffect(() => {
    if (prevItemSpacingRef.current === fanLayout.itemSpacing) return;
    prevItemSpacingRef.current = fanLayout.itemSpacing;
    const leftIdx = Math.max(0, focusedIndexRef.current - Math.floor(centerSlotOffset));
    const offset = leftIdx * fanLayout.itemSpacing;
    scrollX.setValue(offset);
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, [fanLayout.itemSpacing, centerSlotOffset, scrollX]);

  // 切换「喜欢 / 自定义分组」或首项变化时重置为首批 10 张并顶左归零；仅尾部追加曲目时保持当前进度
  useEffect(() => {
    const headKey = `${activeSelection}::${items[0]?.key ?? ''}`;
    if (headKey !== prevDeckHeadKeyRef.current) {
      prevDeckHeadKeyRef.current = headKey;
      const nextLoaded = Math.min(PAGE_SIZE, items.length);
      const nextCenter = Math.min(
        Math.max(0, items.length - 1),
        Math.floor(computeCenterSlotOffset(items.length))
      );
      setLoadedCount(nextLoaded);
      setFocusedIndex(nextCenter);
      focusedIndexRef.current = nextCenter;
      scrollX.setValue(0);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      return;
    }

    setLoadedCount((prev) => {
      if (items.length === 0) return 0;
      if (prev === 0) return Math.min(PAGE_SIZE, items.length);
      return Math.min(Math.max(prev, Math.min(PAGE_SIZE, items.length)), items.length);
    });
    setFocusedIndex((prev) =>
      items.length === 0 ? 0 : Math.min(prev, items.length - 1)
    );
  }, [activeSelection, items, scrollX]);

  const loadMoreIfNeeded = useCallback(
    (rightmostIndex?: number) => {
      setLoadedCount((prev) => {
        if (prev >= items.length) return prev;
        if (
          rightmostIndex !== undefined &&
          rightmostIndex < prev - LOAD_MORE_THRESHOLD
        ) {
          return prev;
        }
        return Math.min(prev + PAGE_SIZE, items.length);
      });
    },
    [items.length]
  );

  const visibleItems = useMemo(
    () => items.slice(0, loadedCount),
    [items, loadedCount]
  );

  useEffect(() => {
    const pending = pendingScrollTargetRef.current;
    if (pending !== null && pending < visibleItems.length) {
      pendingScrollTargetRef.current = null;
      const maxLeft = Math.max(0, visibleItems.length - VISIBLE_SLOTS);
      const leftIdx = Math.max(
        0,
        Math.min(maxLeft, pending - Math.floor(centerSlotOffset))
      );
      listRef.current?.scrollToOffset({
        offset: leftIdx * fanLayout.itemSpacing,
        animated: true,
      });
    }
  }, [visibleItems.length, centerSlotOffset, fanLayout.itemSpacing]);

  const scrollToIndex = useCallback(
    (index: number) => {
      if (items.length === 0) return;
      const target = Math.max(0, Math.min(items.length - 1, index));
      const rightmostNeeded = target + VISIBLE_SLOTS;
      if (rightmostNeeded >= loadedCount - LOAD_MORE_THRESHOLD && loadedCount < items.length) {
        const nextLoaded = Math.min(
          Math.max(loadedCount + PAGE_SIZE, rightmostNeeded + 1),
          items.length
        );
        setLoadedCount(nextLoaded);
        if (target >= visibleItems.length) {
          pendingScrollTargetRef.current = target;
          setFocusedIndex(target);
          return;
        }
      }
      setFocusedIndex(target);
      const maxLeft = Math.max(0, visibleItems.length - VISIBLE_SLOTS);
      const leftIdx = Math.max(
        0,
        Math.min(maxLeft, target - Math.floor(centerSlotOffset))
      );
      listRef.current?.scrollToOffset({
        offset: leftIdx * fanLayout.itemSpacing,
        animated: true,
      });
    },
    [
      items.length,
      loadedCount,
      visibleItems.length,
      centerSlotOffset,
      fanLayout.itemSpacing,
    ]
  );

  const handleScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = e.nativeEvent.contentOffset.x;
      const leftIndex = Math.max(0, Math.round(offsetX / fanLayout.itemSpacing));
      const maxReachable = Math.max(0, visibleItems.length - 1);
      const nextCenter = Math.max(
        0,
        Math.min(maxReachable, leftIndex + Math.floor(centerSlotOffset))
      );
      if (nextCenter !== focusedIndexRef.current) {
        setFocusedIndex(nextCenter);
      }
      const rightmostVisible = leftIndex + VISIBLE_SLOTS - 1;
      if (
        rightmostVisible >= loadedCount - LOAD_MORE_THRESHOLD &&
        loadedCount < items.length
      ) {
        loadMoreIfNeeded(rightmostVisible);
      }
    },
    [
      fanLayout.itemSpacing,
      visibleItems.length,
      centerSlotOffset,
      loadedCount,
      items.length,
      loadMoreIfNeeded,
    ]
  );

  const handleOnScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: Platform.OS !== 'web',
      }),
    [scrollX]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<HeroDeckItem> | null | undefined, index: number) => ({
      length: fanLayout.itemSpacing,
      offset: fanLayout.itemSpacing * index,
      index,
    }),
    [fanLayout.itemSpacing]
  );

  const keyExtractor = useCallback(
    (item: HeroDeckItem, index: number) => `${item.key}-${index}`,
    []
  );

  // 单击起播 vs 双击放大到眼前精赏
  const [zoomedItem, setZoomedItem] = useState<HeroDeckItem | null>(null);
  const zoomAnim = useRef(new Animated.Value(0)).current;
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
      Animated.spring(zoomAnim, {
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
      Animated.timing(zoomAnim, {
        toValue: 0,
        duration: 210,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setZoomedItem(null);
        afterClose?.();
      });
    },
    [zoomAnim]
  );

  const handleCardPress = useCallback(
    (item: HeroDeckItem, itemIndex: number) => {
      const now = Date.now();
      const prev = lastTapRef.current;

      if (prev && prev.key === item.key && now - prev.time < DOUBLE_TAP_WINDOW_MS) {
        // 双击命中：取消单击起播，将专辑直接放大到眼前精赏
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        scrollToIndex(itemIndex);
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
    [scrollToIndex, openZoomedItem, onSelectItem]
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

  const renderSlideItem = useCallback(
    ({ item, index }: ListRenderItemInfo<HeroDeckItem>) => {
      const dist = Math.min(3, Math.abs(index - focusedIndex));
      const zIndex = index === focusedIndex ? 30 : Math.max(1, 24 - dist * 4);
      return (
        <HeroDeckSlideItem
          item={item}
          index={index}
          zIndex={zIndex}
          itemSpacing={fanLayout.itemSpacing}
          cardSize={fanLayout.cardSize}
          coverStageHeight={fanLayout.coverStageHeight}
          centerSlotOffset={centerSlotOffset}
          scrollX={scrollX}
          isDark={colors.isDark}
          isPhone={isPhone && !isCompactLandscape}
          fontScale={fontScale}
          isCurrent={isItemActive(item)}
          isFocused={index === focusedIndex}
          accentColor={colors.accent}
          accentSoft={colors.accentSoft}
          textPrimary={colors.textPrimary}
          textSecondary={colors.textSecondary}
          textMuted={colors.textMuted}
          onPressItem={handleCardPress}
        />
      );
    },
    [
      focusedIndex,
      fanLayout.itemSpacing,
      fanLayout.cardSize,
      fanLayout.coverStageHeight,
      centerSlotOffset,
      scrollX,
      colors.isDark,
      colors.accent,
      colors.accentSoft,
      colors.textPrimary,
      colors.textSecondary,
      colors.textMuted,
      isPhone,
      isCompactLandscape,
      fontScale,
      isItemActive,
      handleCardPress,
    ]
  );

  const spotlightTrack = currentTrack ?? items[0]?.primaryTrack ?? null;
  const spotlightCoverSize = isWide ? 104 : 92;
  const fallbackTint =
    typeof spotlightTrack?.extra?.accentTint === 'string'
      ? spotlightTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(spotlightTrack?.coverUrl, fallbackTint);
  const zoomedPalette = useArtworkPalette(zoomedItem?.coverUrl);

  const coverBreathScale = useRef(
    new Animated.Value(isPlaying ? 1 : 0.95)
  ).current;

  useEffect(() => {
    Animated.spring(coverBreathScale, {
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
            style={[styles.fanCanvas, { height: fanLayout.canvasHeight }]}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0) {
                cachedFanWidthByLayout[layoutCacheKey] = w;
                if (Math.abs(w - fanWidth) > 2) setFanWidth(w);
              }
            }}
          >
            <Animated.FlatList
              ref={listRef}
              data={visibleItems}
              keyExtractor={keyExtractor}
              renderItem={renderSlideItem}
              getItemLayout={getItemLayout}
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={fanLayout.itemSpacing}
              snapToAlignment="start"
              scrollEventThrottle={16}
              initialNumToRender={7}
              maxToRenderPerBatch={6}
              windowSize={5}
              removeClippedSubviews={false}
              onEndReached={() => loadMoreIfNeeded()}
              onEndReachedThreshold={0.4}
              style={styles.fanList}
              contentContainerStyle={{
                paddingHorizontal: fanLayout.edgePad,
                paddingTop: 6,
                alignItems: 'flex-start',
              }}
              onScroll={handleOnScroll}
              onMomentumScrollEnd={handleScrollEnd}
              onScrollEndDrag={(e) => {
                const vx = Math.abs(e.nativeEvent.velocity?.x ?? 0);
                if (Platform.OS === 'web' || vx < 0.05) {
                  handleScrollEnd(e);
                }
              }}
            />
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
      ) : null}

      {/* 双击专辑封面弹出的「眼前放大精赏」浮层 */}
      <Modal
        visible={zoomedItem !== null}
        transparent
        animationType="none"
        onRequestClose={() => closeZoomedItem()}
      >
        <Animated.View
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
            <Animated.View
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
            </Animated.View>
          ) : null}
        </Animated.View>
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
    minHeight: 300,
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
  gestureHint: {
    fontSize: 11,
    fontWeight: '500',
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
  fanCanvas: {
    height: 204,
    position: 'relative',
    marginTop: theme.spacing.md,
    overflow: 'hidden',
  },
  fanList: {
    flex: 1,
    overflow: 'visible',
  },
  fanCard: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    position: 'relative',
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
  slideLabelBox: {
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: theme.radius.md,
    alignItems: 'center',
  },
  slideLabelBoxCompact: {
    paddingHorizontal: 3,
    paddingVertical: 4,
  },
  shelfTrackTitle: {
    ...theme.typography.caption,
    fontWeight: '600',
    textAlign: 'center',
  },
  shelfTrackTitleCompact: {
    fontSize: 11,
    lineHeight: 15,
  },
  shelfTrackSub: {
    ...theme.typography.micro,
    textAlign: 'center',
  },
  shelfTrackSubCompact: {
    fontSize: 10,
    lineHeight: 13,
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

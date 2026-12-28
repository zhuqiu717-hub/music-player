import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AuroraGlassOverlay,
  getGlowTextStyle,
} from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useSettingsStore } from '@/store/settingsStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

const PAGE_SIZE = 10;
const LOAD_MORE_THRESHOLD = 3;
const MAX_VISIBLE_DOTS = 10;

export type CarouselPerspective = 'outside' | 'inside';

interface AlbumCarouselProps {
  tracks: MusicItem[];
  viewportWidth: number;
  viewportHeight: number;
  activeTrackId?: string;
  isPlaying?: boolean;
  perspectiveMode?: CarouselPerspective;
  locateRequest?: { index: number; token: number } | null;
  isFocusedFavorite?: boolean;
  focusedFavoriteBusy?: boolean;
  onToggleFocusedFavorite?: (track: MusicItem) => void;
  onFocusChange?: (track: MusicItem, index: number) => void;
  onSelectTrack: (track: MusicItem, index: number) => void;
}

interface CoverSlideItemProps {
  track: MusicItem;
  index: number;
  zIndex: number;
  itemSpacing: number;
  coverSize: number;
  reflectionHeight: number;
  scrollX: Animated.Value;
  isCenter: boolean;
  isFocusedPlaying: boolean;
  glowEnabled: boolean;
  perspectiveMode: CarouselPerspective;
  onPressCenter: (track: MusicItem, index: number) => void;
  onPressSide: (index: number) => void;
}

const CoverSlideItem = React.memo(function CoverSlideItem({
  track,
  index,
  zIndex,
  itemSpacing,
  coverSize,
  reflectionHeight,
  scrollX,
  isCenter,
  isFocusedPlaying,
  glowEnabled,
  perspectiveMode,
  onPressCenter,
  onPressSide,
}: CoverSlideItemProps) {
  const isInside = perspectiveMode === 'inside';

  const slideAnims = useMemo(() => {
    const centerOffset = index * itemSpacing;
    // 扩展至 ±3 张相邻封面，高密度呈现 5~7 张立体唱片长廊
    const inputRange = [
      centerOffset - itemSpacing * 3,
      centerOffset - itemSpacing * 2,
      centerOffset - itemSpacing * 1,
      centerOffset,
      centerOffset + itemSpacing * 1,
      centerOffset + itemSpacing * 2,
      centerOffset + itemSpacing * 3,
    ];
    return {
      scale: scrollX.interpolate({
        inputRange,
        outputRange: isInside
          ? [1.06, 0.98, 0.92, 0.9, 0.92, 0.98, 1.06]
          : [0.54, 0.66, 0.84, 1, 0.84, 0.66, 0.54],
        extrapolate: 'clamp',
      }),
      opacity: scrollX.interpolate({
        inputRange,
        outputRange: isInside
          ? [0.44, 0.72, 0.88, 1, 0.88, 0.72, 0.44]
          : [0.26, 0.54, 0.86, 1, 0.86, 0.54, 0.26],
        extrapolate: 'clamp',
      }),
      rotateY: scrollX.interpolate({
        inputRange,
        outputRange: isInside
          ? ['-56deg', '-40deg', '-22deg', '0deg', '22deg', '40deg', '56deg']
          : ['54deg', '42deg', '24deg', '0deg', '-24deg', '-42deg', '-54deg'],
        extrapolate: 'clamp',
      }),
      translateY: scrollX.interpolate({
        inputRange,
        outputRange: isInside
          ? [-16, -8, -2, 6, -2, -8, -16]
          : [34, 22, 8, 0, 8, 22, 34],
        extrapolate: 'clamp',
      }),
    };
  }, [index, itemSpacing, scrollX, isInside]);

  return (
    <View
      style={{
        width: itemSpacing,
        alignItems: 'center',
        zIndex,
      }}
    >
      <Animated.View
        style={{
          opacity: slideAnims.opacity,
          transform: [
            { perspective: isInside ? 780 : 920 },
            { translateY: slideAnims.translateY },
            { scale: slideAnims.scale },
            { rotateY: slideAnims.rotateY },
          ],
        }}
      >
        <Pressable
          onPress={() => {
            if (isCenter) {
              onPressCenter(track, index);
            } else {
              onPressSide(index);
            }
          }}
          style={[
            styles.coverCard,
            { width: coverSize, height: coverSize },
            isCenter && theme.shadows.artwork,
          ]}
        >
          <CoverArtwork
            uri={track.coverUrl}
            size={coverSize}
            borderRadius={theme.radius.lg}
            dark
          />
          {isCenter ? (
            <AuroraGlassOverlay
              enabled={glowEnabled}
              variant="sunset"
              borderRadius={theme.radius.lg}
              subtle
            />
          ) : null}
          {isCenter ? (
            <View style={styles.centerPlayBadge}>
              <Ionicons
                name={isFocusedPlaying ? 'volume-high' : 'play'}
                size={18}
                color="#FFFFFF"
              />
            </View>
          ) : null}
        </Pressable>

        {/* 专辑底部柔化镜像倒影 */}
        <View
          pointerEvents="none"
          style={[
            styles.reflectionWrap,
            { width: coverSize, height: reflectionHeight },
          ]}
        >
          {track.coverUrl ? (
            <Image
              source={{ uri: getOptimizedCoverUrl(track.coverUrl, Math.round(coverSize * 0.5)) }}
              style={{
                width: coverSize,
                height: coverSize,
                borderRadius: theme.radius.lg,
                opacity: 0.26,
                transform: [{ scaleY: -1 }],
              }}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              fadeDuration={Platform.OS === 'android' ? 0 : undefined}
            />
          ) : null}
          <LinearGradient
            colors={['rgba(0, 0, 0, 0.08)', 'rgba(0, 0, 0, 0.78)']}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </Animated.View>
    </View>
  );
}, (prev, next) =>
  prev.track.id === next.track.id &&
  prev.track.pluginId === next.track.pluginId &&
  prev.track.coverUrl === next.track.coverUrl &&
  prev.index === next.index &&
  prev.zIndex === next.zIndex &&
  prev.itemSpacing === next.itemSpacing &&
  prev.coverSize === next.coverSize &&
  prev.reflectionHeight === next.reflectionHeight &&
  prev.scrollX === next.scrollX &&
  prev.isCenter === next.isCenter &&
  prev.isFocusedPlaying === next.isFocusedPlaying &&
  prev.glowEnabled === next.glowEnabled &&
  prev.perspectiveMode === next.perspectiveMode &&
  prev.onPressCenter === next.onPressCenter &&
  prev.onPressSide === next.onPressSide
);

/**
 * 选歌页横向 3D 专辑封面滚动视图（Cover Flow）：
 * - 按需分批加载：首屏仅加载 10 张专辑封面，滑动接近末尾时自动追加下 10 张
 * - 基于 Animated.FlatList 虚拟化 + 原生驱动动画，大歌单也能保持流畅滚动
 * - 点击两侧封面平滑滚至居中；点击居中封面即刻播放并进入沉浸播放页
 */
export function AlbumCarousel({
  tracks,
  viewportWidth,
  viewportHeight,
  activeTrackId,
  isPlaying = false,
  perspectiveMode = 'outside',
  locateRequest = null,
  isFocusedFavorite = false,
  focusedFavoriteBusy = false,
  onToggleFocusedFavorite,
  onFocusChange,
  onSelectTrack,
}: AlbumCarouselProps) {
  const fontScale = useFontScale();
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef<React.ComponentRef<typeof Animated.FlatList<MusicItem>>>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [loadedCount, setLoadedCount] = useState(() =>
    Math.min(PAGE_SIZE, tracks.length)
  );
  const captionAnim = useRef(new Animated.Value(1)).current;
  const prevFocusedIdRef = useRef<string | undefined>(tracks[0]?.id);
  const prevFirstTrackKeyRef = useRef<string>(
    tracks[0] ? `${tracks[0].pluginId}-${tracks[0].id}` : ''
  );

  const isCompact = viewportWidth < 600;
  // 适度精炼单张尺寸并收紧排布步距（0.62），提升一屏专辑密度至 5~7 张立体环列
  const coverSize = Math.round(
    Math.min(
      isCompact ? viewportWidth * 0.62 : 390,
      Math.max(220, viewportHeight * 0.50)
    )
  );
  const itemSpacing = Math.round(coverSize * 0.62);
  const sideSpacer = Math.max(24, Math.round((viewportWidth - itemSpacing) / 2));
  const reflectionHeight = Math.round(coverSize * 0.22);

  const pendingScrollTargetRef = useRef<number | null>(null);
  const prevItemSpacingRef = useRef<number>(itemSpacing);

  // 屏幕旋转或分屏导致 itemSpacing 变化时，立即按当前 focusedIndex 重新对齐，防止偏移错位
  useEffect(() => {
    if (prevItemSpacingRef.current === itemSpacing) return;
    prevItemSpacingRef.current = itemSpacing;
    const offset = focusedIndex * itemSpacing;
    scrollX.setValue(offset);
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, [itemSpacing, focusedIndex, scrollX]);

  // 歌单切换或初次拉取完成时，重置为首批 10 张；若只是列表长度增长，保持已加载进度
  useEffect(() => {
    const firstKey = tracks[0] ? `${tracks[0].pluginId}-${tracks[0].id}` : '';
    if (firstKey !== prevFirstTrackKeyRef.current) {
      prevFirstTrackKeyRef.current = firstKey;
      setFocusedIndex(0);
      setLoadedCount(Math.min(PAGE_SIZE, tracks.length));
      scrollX.setValue(0);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      return;
    }
    setLoadedCount((prev) => {
      if (tracks.length === 0) return 0;
      if (prev === 0) return Math.min(PAGE_SIZE, tracks.length);
      return Math.min(Math.max(prev, Math.min(PAGE_SIZE, tracks.length)), tracks.length);
    });
  }, [tracks, scrollX]);

  const loadMoreIfNeeded = useCallback(
    (targetIndex?: number) => {
      setLoadedCount((prev) => {
        if (prev >= tracks.length) return prev;
        if (
          targetIndex !== undefined &&
          targetIndex < prev - LOAD_MORE_THRESHOLD
        ) {
          return prev;
        }
        return Math.min(prev + PAGE_SIZE, tracks.length);
      });
    },
    [tracks.length]
  );

  const visibleTracks = useMemo(
    () => tracks.slice(0, loadedCount),
    [tracks, loadedCount]
  );

  useEffect(() => {
    if (tracks.length === 0) return;
    const clamped = Math.min(focusedIndex, tracks.length - 1);
    const current = tracks[clamped];
    onFocusChange?.(current, clamped);

    if (current && current.id !== prevFocusedIdRef.current) {
      prevFocusedIdRef.current = current.id;
      captionAnim.stopAnimation();
      captionAnim.setValue(0);
      Animated.timing(captionAnim, {
        toValue: 1,
        ...originMotion.captionSwapTiming,
      }).start();
    }

    if (clamped >= loadedCount - LOAD_MORE_THRESHOLD && loadedCount < tracks.length) {
      loadMoreIfNeeded(clamped);
    }
  }, [focusedIndex, tracks, loadedCount, onFocusChange, captionAnim, loadMoreIfNeeded]);

  useEffect(() => {
    const pending = pendingScrollTargetRef.current;
    if (pending !== null && pending < visibleTracks.length) {
      pendingScrollTargetRef.current = null;
      listRef.current?.scrollToOffset({
        offset: pending * itemSpacing,
        animated: true,
      });
    }
  }, [visibleTracks.length, itemSpacing]);

  const scrollToIndex = useCallback(
    (index: number) => {
      if (tracks.length === 0) return;
      const target = Math.max(0, Math.min(tracks.length - 1, index));
      if (target >= loadedCount - LOAD_MORE_THRESHOLD && loadedCount < tracks.length) {
        const nextLoaded = Math.min(
          Math.max(loadedCount + PAGE_SIZE, target + LOAD_MORE_THRESHOLD + 1),
          tracks.length
        );
        setLoadedCount(nextLoaded);
        if (target >= visibleTracks.length) {
          pendingScrollTargetRef.current = target;
          setFocusedIndex(target);
          return;
        }
      }
      setFocusedIndex(target);
      listRef.current?.scrollToOffset({
        offset: target * itemSpacing,
        animated: true,
      });
    },
    [tracks.length, loadedCount, visibleTracks.length, itemSpacing]
  );

  const lastLocateTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!locateRequest || locateRequest.token === lastLocateTokenRef.current) {
      return;
    }
    lastLocateTokenRef.current = locateRequest.token;
    scrollToIndex(locateRequest.index);
  }, [locateRequest, scrollToIndex]);

  const handleScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = e.nativeEvent.contentOffset.x;
      const nextIndex = Math.round(offsetX / itemSpacing);
      const maxReachable = Math.max(0, visibleTracks.length - 1);
      const clamped = Math.max(0, Math.min(maxReachable, nextIndex));
      if (clamped !== focusedIndex) {
        setFocusedIndex(clamped);
      }
      if (clamped >= loadedCount - LOAD_MORE_THRESHOLD && loadedCount < tracks.length) {
        loadMoreIfNeeded(clamped);
      }
    },
    [itemSpacing, visibleTracks.length, focusedIndex, loadedCount, tracks.length, loadMoreIfNeeded]
  );

  const handleOnScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: Platform.OS !== 'web',
      }),
    [scrollX]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<MusicItem> | null | undefined, index: number) => ({
      length: itemSpacing,
      offset: itemSpacing * index,
      index,
    }),
    [itemSpacing]
  );

  const keyExtractor = useCallback(
    (item: MusicItem, index: number) => `${item.pluginId}-${item.id}-${index}`,
    []
  );

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<MusicItem>) => {
      const isCenter = index === focusedIndex;
      const isFocusedPlaying = Boolean(
        isCenter && activeTrackId === item.id && isPlaying
      );
      const dist = Math.min(3, Math.abs(index - focusedIndex));
      const zIndex =
        perspectiveMode === 'inside'
          ? isCenter
            ? 24
            : Math.min(20, 4 + dist * 4)
          : isCenter
            ? 24
            : Math.max(1, 20 - dist * 4);
      return (
        <CoverSlideItem
          track={item}
          index={index}
          zIndex={zIndex}
          itemSpacing={itemSpacing}
          coverSize={coverSize}
          reflectionHeight={reflectionHeight}
          scrollX={scrollX}
          isCenter={isCenter}
          isFocusedPlaying={isFocusedPlaying}
          glowEnabled={auroraGlowUi}
          perspectiveMode={perspectiveMode}
          onPressCenter={onSelectTrack}
          onPressSide={scrollToIndex}
        />
      );
    },
    [
      focusedIndex,
      activeTrackId,
      isPlaying,
      auroraGlowUi,
      itemSpacing,
      coverSize,
      reflectionHeight,
      scrollX,
      perspectiveMode,
      onSelectTrack,
      scrollToIndex,
    ]
  );

  const focusedTrack = tracks[focusedIndex];
  const focusedTag =
    typeof focusedTrack?.extra?.tag === 'string' ? focusedTrack.extra.tag : undefined;

  // 指示器圆点最多展示 10 个（围绕当前页窗口），防止大歌单渲染数百个点卡顿
  const dotWindow = useMemo(() => {
    const total = visibleTracks.length;
    if (total <= MAX_VISIBLE_DOTS) {
      return { start: 0, end: total };
    }
    const half = Math.floor(MAX_VISIBLE_DOTS / 2);
    let start = Math.max(0, focusedIndex - half);
    let end = start + MAX_VISIBLE_DOTS;
    if (end > total) {
      end = total;
      start = Math.max(0, end - MAX_VISIBLE_DOTS);
    }
    return { start, end };
  }, [visibleTracks.length, focusedIndex]);

  if (tracks.length === 0) {
    return null;
  }

  return (
    <View style={styles.root}>
      <View style={styles.stageWrap}>
        {/* 宽屏左右轻触翻页箭头（适配桌面鼠标与平板点按） */}
        {!isCompact && focusedIndex > 0 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowLeft]}
            onPress={() => scrollToIndex(focusedIndex - 1)}
            accessibilityLabel="上一张专辑"
          >
            <Ionicons name="chevron-back" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        {!isCompact && focusedIndex < tracks.length - 1 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowRight]}
            onPress={() => scrollToIndex(focusedIndex + 1)}
            accessibilityLabel="下一张专辑"
          >
            <Ionicons name="chevron-forward" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        <Animated.FlatList
          ref={listRef}
          data={visibleTracks}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          getItemLayout={getItemLayout}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={itemSpacing}
          snapToAlignment="start"
          scrollEventThrottle={16}
          initialNumToRender={7}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          onEndReached={() => loadMoreIfNeeded()}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{
            paddingHorizontal: sideSpacer,
            alignItems: 'center',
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

      {/* 居中双层曲目信息：切专辑时非线性轻浮交叉淡入 */}
      {focusedTrack ? (
        <View style={styles.captionArea}>
          <Animated.View
            style={{
              opacity: captionAnim,
              transform: [
                {
                  translateY: captionAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
                {
                  scale: captionAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.97, 1],
                  }),
                },
              ],
            }}
          >
            <Pressable
              style={styles.captionPress}
              onPress={() => onSelectTrack(focusedTrack, focusedIndex)}
            >
              <Text
                style={[
                  styles.trackTitle,
                  { fontSize: scaledFont(24, fontScale) },
                  getGlowTextStyle(auroraGlowUi, { intensity: 'medium' }),
                ]}
                numberOfLines={1}
              >
                {focusedTrack.title}
              </Text>
              <Text
                style={[
                  styles.trackMeta,
                  { fontSize: scaledFont(15, fontScale) },
                ]}
                numberOfLines={1}
              >
                {focusedTrack.artist}
                {focusedTrack.album ? ` · ${focusedTrack.album}` : ''}
              </Text>
              {focusedTag ? (
                <View style={styles.langTag}>
                  <Text style={styles.langTagText}>{focusedTag}</Text>
                </View>
              ) : null}
            </Pressable>
          </Animated.View>

          {onToggleFocusedFavorite ? (
            <Pressable
              disabled={focusedFavoriteBusy}
              onPress={() => onToggleFocusedFavorite(focusedTrack)}
              style={({ pressed }) => [
                styles.favChip,
                isFocusedFavorite && styles.favChipActive,
                pressed && { opacity: 0.8 },
                focusedFavoriteBusy && { opacity: 0.45 },
              ]}
              accessibilityLabel={isFocusedFavorite ? '取消收藏' : '收藏到我喜欢'}
            >
              <Ionicons
                name={isFocusedFavorite ? 'heart' : 'heart-outline'}
                size={15}
                color={isFocusedFavorite ? '#F472B6' : 'rgba(255,255,255,0.88)'}
              />
              <Text style={styles.favChipText}>
                {isFocusedFavorite ? '已收藏' : '收藏'}
              </Text>
            </Pressable>
          ) : null}

          {/* 专辑指示器圆点（窗口最多 10 个）+ 分批加载进度 */}
          <View style={styles.indicatorWrap}>
            <View style={styles.dotsRow}>
              {visibleTracks
                .slice(dotWindow.start, dotWindow.end)
                .map((item, offset) => {
                  const idx = dotWindow.start + offset;
                  return (
                    <Pressable
                      key={`${item.id}-${idx}`}
                      onPress={() => scrollToIndex(idx)}
                      hitSlop={6}
                      style={[styles.dot, idx === focusedIndex && styles.dotActive]}
                    />
                  );
                })}
            </View>
            {tracks.length > PAGE_SIZE ? (
              <Text style={styles.pagerHint}>
                {focusedIndex + 1} / {tracks.length}
                {loadedCount < tracks.length ? ` · 已加载 ${loadedCount} 张` : ''}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  stageWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  coverCard: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  centerPlayBadge: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(12, 16, 24, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reflectionWrap: {
    marginTop: 6,
    overflow: 'hidden',
    borderRadius: theme.radius.lg,
  },
  navArrow: {
    position: 'absolute',
    top: '36%',
    zIndex: 40,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowLeft: {
    left: 24,
  },
  navArrowRight: {
    right: 24,
  },
  captionArea: {
    alignItems: 'center',
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  captionPress: {
    alignItems: 'center',
    gap: 5,
    maxWidth: 520,
  },
  trackTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  trackMeta: {
    fontSize: 15,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.68)',
    textAlign: 'center',
  },
  langTag: {
    marginTop: 4,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  langTagText: {
    ...theme.typography.micro,
    color: 'rgba(255, 255, 255, 0.90)',
  },
  indicatorWrap: {
    alignItems: 'center',
    gap: 6,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  dotActive: {
    width: 22,
    backgroundColor: '#FFFFFF',
  },
  pagerHint: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.56)',
    letterSpacing: 0.3,
  },
  favChip: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  favChipActive: {
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
  },
  favChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});

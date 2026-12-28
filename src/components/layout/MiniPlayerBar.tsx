import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import {
  AuroraGlassOverlay,
  getGlowTextStyle,
} from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import {
  getPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

/** 独立进度细线组件：直接订阅 store 并用原生 scaleX 驱动，彻底隔绝 MiniPlayerBar 的 12.5fps 重渲染 */
const MiniPlayerProgressBar = React.memo(function MiniPlayerProgressBar({
  color,
  paused,
}: {
  color: string;
  paused: boolean;
}) {
  const barProgress = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(1);

  useEffect(() => {
    if (paused) return;
    const apply = (pos: number, dur: number) => {
      const ratio = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;
      barProgress.setValue(ratio);
    };
    const init = getPlaybackClock();
    apply(init.positionMs, init.durationMs);
    return subscribePlaybackClock((snap) => {
      apply(snap.positionMs, snap.durationMs);
    });
  }, [barProgress, paused]);

  return (
    <View
      pointerEvents="none"
      style={styles.progressTrackTop}
      onLayout={(e) => {
        widthRef.current = Math.max(1, e.nativeEvent.layout.width);
      }}
    >
      <Animated.View
        style={[
          styles.progressFill,
          {
            backgroundColor: color,
            transform: [
              {
                translateX: barProgress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-1, 0],
                }),
              },
              { scaleX: barProgress },
            ],
          },
        ]}
      />
    </View>
  );
});

/** 独立播放控制按钮组：单独订阅 status，避免 loading/buffering/playing 切换触发 FlatList 重渲染 */
const MiniPlayerControls = React.memo(function MiniPlayerControls({
  hasTrack,
  playBg,
  playIconColor,
}: {
  hasTrack: boolean;
  playBg: string;
  playIconColor: string;
}) {
  const status = usePlayerStore((s) => s.status);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const previous = usePlayerStore((s) => s.previous);
  const next = usePlayerStore((s) => s.next);

  const isLoading = status === 'loading' || status === 'buffering';
  const isPlaying = status === 'playing';

  return (
    <View style={styles.controls}>
      <Pressable
        style={[styles.iconButton, !hasTrack && styles.disabledButton]}
        disabled={!hasTrack}
        onPress={(e) => {
          e.stopPropagation();
          void previous();
        }}
        hitSlop={8}
        accessibilityLabel="上一首"
      >
        <Ionicons name="play-skip-back" size={18} color="rgba(255,255,255,0.86)" />
      </Pressable>

      <Pressable
        style={[
          styles.playPill,
          { backgroundColor: playBg },
          !hasTrack && styles.disabledButton,
        ]}
        disabled={!hasTrack}
        onPress={(e) => {
          e.stopPropagation();
          void togglePlayPause();
        }}
        hitSlop={6}
        accessibilityLabel={isPlaying ? '暂停' : '播放'}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={playIconColor} />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={19}
            color={playIconColor}
          />
        )}
      </Pressable>

      <Pressable
        style={[styles.iconButton, !hasTrack && styles.disabledButton]}
        disabled={!hasTrack}
        onPress={(e) => {
          e.stopPropagation();
          void next();
        }}
        hitSlop={8}
        accessibilityLabel="下一首"
      >
        <Ionicons name="play-skip-forward" size={18} color="rgba(255,255,255,0.86)" />
      </Pressable>
    </View>
  );
});

const TrackSlotContent = React.memo(function TrackSlotContent({
  track,
  textColor,
  subtextColor,
  fontScale,
  glowEnabled,
}: {
  track: MusicItem | null;
  textColor: string;
  subtextColor: string;
  fontScale: number;
  glowEnabled: boolean;
}) {
  return (
    <View style={styles.trackSlotInner}>
      <CoverArtwork
        uri={track?.coverUrl}
        size={38}
        borderRadius={theme.radius.sm}
        dark
        fadeDuration={0}
      />

      <View style={styles.meta}>
        <Text
          style={[
            styles.title,
            {
              color: textColor,
              fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale),
            },
            getGlowTextStyle(glowEnabled, { intensity: 'subtle' }),
          ]}
          numberOfLines={1}
        >
          {track ? track.title : '尚未播放曲目'}
        </Text>
        <Text
          style={[
            styles.subtitle,
            {
              color: subtextColor,
              fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
            },
          ]}
          numberOfLines={1}
        >
          {track
            ? `${track.artist}${track.album ? ` · ${track.album}` : ''}`
            : '点击任意专辑封面或歌单开始沉浸聆听'}
        </Text>
      </View>
    </View>
  );
});

interface LoopSlideItem {
  key: string;
  track: MusicItem;
  queueIndex: number;
}

const keyExtractor = (item: LoopSlideItem) => item.key;

interface MiniPlayerBarProps {
  bottomOffset?: number;
}

export const MiniPlayerBar = React.memo(function MiniPlayerBar({
  bottomOffset,
}: MiniPlayerBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isAppActive = useIsAppActive();
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const glowActive = auroraGlowUi && colors.isDark;
  const artworkPalette = useArtworkPalette(
    glowActive ? currentTrack?.coverUrl : undefined
  );

  const progressPaused = pathname === '/player' || !isAppActive;

  const flatListRef = useRef<FlatList<LoopSlideItem>>(null);
  const [slotWidth, setSlotWidth] = useState(0);
  const slotWidthRef = useRef(0);

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const playQueueRef = useRef(playQueue);
  playQueueRef.current = playQueue;

  const lastSettledIndexRef = useRef<number>(currentIndex);
  const lastQueueRef = useRef<MusicItem[]>(queue);
  const lastSyncedWidthRef = useRef<number>(0);

  // 首尾各补 1 首形成无缝循环列表：[最后一首, ...queue, 第一首]
  const loopItems = useMemo<LoopSlideItem[]>(() => {
    if (queue.length <= 1) return [];
    const lastIdx = queue.length - 1;
    const items: LoopSlideItem[] = [
      {
        key: `wrap-head-${queue[lastIdx].pluginId}-${queue[lastIdx].id}`,
        track: queue[lastIdx],
        queueIndex: lastIdx,
      },
    ];
    for (let i = 0; i < queue.length; i += 1) {
      const t = queue[i];
      items.push({
        key: `q-${i}-${t.pluginId}-${t.id}`,
        track: t,
        queueIndex: i,
      });
    }
    items.push({
      key: `wrap-tail-${queue[0].pluginId}-${queue[0].id}`,
      track: queue[0],
      queueIndex: 0,
    });
    return items;
  }, [queue]);

  const initialListIndex = useMemo(() => {
    if (queue.length <= 1 || currentIndex < 0) return 0;
    return Math.min(queue.length, currentIndex + 1);
  }, [queue.length, currentIndex]);

  // 外部切歌（点按钮 / 歌单选曲 / 播放完毕自动切歌）或宽度变化时同步 FlatList 位置
  useEffect(() => {
    if (slotWidth <= 0 || queue.length <= 1 || currentIndex < 0) return;
    const prevSettled = lastSettledIndexRef.current;
    const sameQueue = lastQueueRef.current === queue;
    const sameWidth = lastSyncedWidthRef.current === slotWidth;

    if (prevSettled === currentIndex && sameQueue && sameWidth) {
      return;
    }

    const shouldAnimate =
      sameQueue && sameWidth && Math.abs(prevSettled - currentIndex) === 1;

    lastSettledIndexRef.current = currentIndex;
    lastQueueRef.current = queue;
    lastSyncedWidthRef.current = slotWidth;

    flatListRef.current?.scrollToOffset({
      offset: (currentIndex + 1) * slotWidth,
      animated: shouldAnimate,
    });
  }, [currentIndex, queue, slotWidth]);

  const handleOpenPlayer = useCallback(() => {
    router.push('/player');
  }, [router]);

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const w = slotWidthRef.current;
      const q = queueRef.current;
      if (w <= 0 || q.length <= 1) return;

      const maxListIdx = q.length + 1;
      const rawPage = Math.round(e.nativeEvent.contentOffset.x / w);
      const clampedPage = Math.max(0, Math.min(maxListIdx, rawPage));

      let targetIdx: number;
      if (clampedPage === 0) {
        targetIdx = q.length - 1;
        flatListRef.current?.scrollToOffset({
          offset: q.length * w,
          animated: false,
        });
      } else if (clampedPage === maxListIdx) {
        targetIdx = 0;
        flatListRef.current?.scrollToOffset({
          offset: w,
          animated: false,
        });
      } else {
        targetIdx = clampedPage - 1;
      }

      if (targetIdx === currentIndexRef.current) return;
      lastSettledIndexRef.current = targetIdx;
      lastQueueRef.current = q;
      lastSyncedWidthRef.current = w;
      void playQueueRef.current(q, targetIdx);
    },
    []
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<LoopSlideItem> | null | undefined, index: number) => ({
      length: slotWidth,
      offset: slotWidth * index,
      index,
    }),
    [slotWidth]
  );

  const renderSlide = useCallback(
    ({ item }: ListRenderItemInfo<LoopSlideItem>) => (
      <Pressable
        style={[styles.carouselSlide, { width: slotWidth }]}
        onPress={handleOpenPlayer}
        accessibilityRole="button"
        accessibilityLabel="打开全屏播放页，左右滑动可无缝切换歌曲"
      >
        <TrackSlotContent
          track={item.track}
          textColor={colors.miniPlayerText}
          subtextColor={colors.miniPlayerSubtext}
          fontScale={fontScale}
          glowEnabled={glowActive}
        />
      </Pressable>
    ),
    [slotWidth, handleOpenPlayer, colors.miniPlayerText, colors.miniPlayerSubtext, fontScale, glowActive]
  );

  const showPager = queue.length > 1 && slotWidth > 0;

  return (
    <View
      style={[
        styles.outerWrap,
        bottomOffset !== undefined ? { bottom: bottomOffset } : null,
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: colors.miniPlayerBg,
          },
        ]}
      >
        <AuroraGlassOverlay
          enabled={glowActive}
          variant="frost"
          borderRadius={18}
          accentGlowColor={artworkPalette.auraRgba}
        />

        {/* 顶部 1.5px 极细播放进度微光丝（独立订阅零重绘） */}
        <MiniPlayerProgressBar
          color={colors.miniPlayerProgress}
          paused={progressPaused}
        />

        {/* 原生横向分页滚动轨道：100% 原生 UI 线程滑动，保留系统默认惯性速度 */}
        <View
          style={styles.carouselViewport}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w > 40 && Math.abs(w - slotWidthRef.current) > 1) {
              slotWidthRef.current = w;
              setSlotWidth(w);
            }
          }}
        >
          {showPager ? (
            <FlatList
              ref={flatListRef}
              data={loopItems}
              keyExtractor={keyExtractor}
              renderItem={renderSlide}
              getItemLayout={getItemLayout}
              initialScrollIndex={initialListIndex}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              bounces={false}
              overScrollMode="never"
              directionalLockEnabled
              nestedScrollEnabled
              windowSize={5}
              initialNumToRender={5}
              maxToRenderPerBatch={3}
              removeClippedSubviews={false}
              onMomentumScrollEnd={handleMomentumScrollEnd}
              onScrollToIndexFailed={({ index }) => {
                if (slotWidthRef.current > 0) {
                  flatListRef.current?.scrollToOffset({
                    offset: index * slotWidthRef.current,
                    animated: false,
                  });
                }
              }}
            />
          ) : (
            <Pressable
              style={[styles.carouselSlide, styles.singleSlide]}
              onPress={handleOpenPlayer}
              accessibilityRole="button"
              accessibilityLabel="打开全屏播放页"
            >
              <TrackSlotContent
                track={currentTrack}
                textColor={colors.miniPlayerText}
                subtextColor={colors.miniPlayerSubtext}
                fontScale={fontScale}
                glowEnabled={glowActive}
              />
            </Pressable>
          )}
        </View>

        <MiniPlayerControls
          hasTrack={Boolean(currentTrack)}
          playBg={colors.miniPlayerPlayBg}
          playIconColor={colors.miniPlayerPlayIcon}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: theme.spacing.lg,
    right: theme.spacing.lg,
    bottom: theme.spacing.md,
    alignItems: 'center',
    zIndex: 50,
  },
  capsule: {
    width: '100%',
    maxWidth: 960,
    height: theme.layout.miniPlayerHeight,
    borderRadius: 18,
    paddingLeft: 0,
    paddingRight: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    overflow: 'hidden',
    ...theme.shadows.soft,
  },
  carouselViewport: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    borderRadius: 18,
    overflow: 'hidden',
  },
  carouselSlide: {
    height: '100%',
    justifyContent: 'center',
    paddingLeft: theme.spacing.md,
    paddingRight: 8,
  },
  singleSlide: {
    width: '100%',
  },
  trackSlotInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    width: '100%',
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...theme.typography.titleSm,
  },
  subtitle: {
    ...theme.typography.caption,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.32,
  },
  progressTrackTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: '100%',
  },
});

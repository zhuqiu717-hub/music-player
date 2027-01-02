import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type { AlbumWallItem } from '@/data/albumWallCovers';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';
import {
  WALL_TILT_SPEC,
  buildWallRows,
  computeRowDurationSec,
  computeWallMetrics,
  type WallCoverSizeKey,
} from './albumWallLayout';

interface AlbumWallTileProps {
  item: AlbumWallItem;
  tileSize: number;
  borderRadius: number;
  onSelect: (item: AlbumWallItem) => void;
  onLongPress?: (item: AlbumWallItem) => void;
}

/**
 * 单张 1:1 专辑封面卡片：
 * - 圆角 10~12dp，无 1px 描边，带柔和深色阴影；
 * - 长按触发时平滑回缩至 scale 0.92 并触发快捷菜单，松手弹性回正，且不会误触点击事件。
 */
const AlbumWallTile = React.memo(function AlbumWallTile({
  item,
  tileSize,
  borderRadius,
  onSelect,
  onLongPress,
}: AlbumWallTileProps) {
  const pressScale = useRef(new Animated.Value(1)).current;
  const longPressedRef = useRef(false);

  const src = useMemo(() => {
    if (
      item.source &&
      typeof item.source === 'object' &&
      !Array.isArray(item.source) &&
      'uri' in item.source &&
      typeof item.source.uri === 'string'
    ) {
      return { uri: getOptimizedCoverUrl(item.source.uri, tileSize) };
    }
    return item.source;
  }, [item.source, tileSize]);

  const animateScaleTo = useCallback(
    (target: number, duration: number) => {
      pressScale.stopAnimation();
      Animated.timing(pressScale, {
        toValue: target,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [pressScale]
  );

  const handlePressIn = useCallback(() => {
    longPressedRef.current = false;
    animateScaleTo(0.96, 130);
  }, [animateScaleTo]);

  const handlePressOut = useCallback(() => {
    pressScale.stopAnimation();
    Animated.spring(pressScale, {
      toValue: 1,
      stiffness: 260,
      damping: 20,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [pressScale]);

  const handleLongPress = useCallback(() => {
    if (!onLongPress) return;
    longPressedRef.current = true;
    animateScaleTo(0.92, 120);
    onLongPress(item);
  }, [animateScaleTo, item, onLongPress]);

  const handlePress = useCallback(() => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onSelect(item);
  }, [item, onSelect]);

  return (
    <Pressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      onLongPress={onLongPress ? handleLongPress : undefined}
      delayLongPress={300}
      style={[
        styles.tileShadowWrap,
        {
          width: tileSize,
          height: tileSize,
          borderRadius,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.tileClip,
          {
            width: tileSize,
            height: tileSize,
            borderRadius,
            transform: [{ scale: pressScale }],
          },
        ]}
      >
        <Image
          source={src}
          resizeMode="cover"
          resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
          fadeDuration={Platform.OS === 'android' ? 0 : undefined}
          style={[styles.tileImage, { borderRadius }]}
        />
      </Animated.View>
    </Pressable>
  );
});

interface MarqueeRowProps {
  items: AlbumWallItem[];
  tileSize: number;
  gap: number;
  borderRadius: number;
  direction: 'left' | 'right';
  durationSec: number;
  paused: boolean;
  onSelectItem: (item: AlbumWallItem) => void;
  onLongPressItem?: (item: AlbumWallItem) => void;
}

/**
 * 单行无缝无限滚动轨道（原生 UI 线程驱动）：
 * - 偶数行向左（0 -> -50%），奇数行向右（-50% -> 0），两份拼接无缝衔接；
 * - 暂停/恢复或切换速度档位时从当前精确进度续跑，零跳闪回位。
 */
const MarqueeRow = React.memo(function MarqueeRow({
  items,
  tileSize,
  gap,
  borderRadius,
  direction,
  durationSec,
  paused,
  onSelectItem,
  onLongPressItem,
}: MarqueeRowProps) {
  const stepWidth = tileSize + gap;
  const cycleWidth = Math.max(1, items.length * stepWidth);
  const fullDurationMs = Math.max(24000, Math.round(durationSec * 1000));

  const progress = useRef(new Animated.Value(0)).current;
  const savedProgressRef = useRef(0);
  const runningAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    runningAnimRef.current?.stop();
    runningAnimRef.current = null;

    if (paused) {
      progress.stopAnimation((val) => {
        savedProgressRef.current = Number.isFinite(val) ? ((val % 1) + 1) % 1 : 0;
      });
      return;
    }

    let cancelled = false;
    const startFrom = ((savedProgressRef.current % 1) + 1) % 1;
    progress.setValue(startFrom);

    const startInfiniteLoop = () => {
      if (cancelled) return;
      progress.setValue(0);
      const loopAnim = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: fullDurationMs,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      runningAnimRef.current = loopAnim;
      loopAnim.start();
    };

    if (startFrom > 0.002) {
      const remainMs = Math.max(60, Math.round((1 - startFrom) * fullDurationMs));
      const finishCurrent = Animated.timing(progress, {
        toValue: 1,
        duration: remainMs,
        easing: Easing.linear,
        useNativeDriver: true,
      });
      runningAnimRef.current = finishCurrent;
      finishCurrent.start(({ finished }) => {
        if (finished && !cancelled) {
          savedProgressRef.current = 0;
          startInfiniteLoop();
        }
      });
    } else {
      startInfiniteLoop();
    }

    return () => {
      cancelled = true;
      runningAnimRef.current?.stop();
      runningAnimRef.current = null;
      progress.stopAnimation((val) => {
        savedProgressRef.current = Number.isFinite(val) ? ((val % 1) + 1) % 1 : 0;
      });
    };
  }, [paused, fullDurationMs, progress]);

  const translateX = useMemo(
    () =>
      progress.interpolate({
        inputRange: [0, 1],
        outputRange:
          direction === 'left' ? [0, -cycleWidth] : [-cycleWidth, 0],
      }),
    [progress, direction, cycleWidth]
  );

  const doubledItems = useMemo(() => [...items, ...items], [items]);

  return (
    <View style={[styles.rowViewport, { height: tileSize }]}>
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.rowTrack,
          {
            width: cycleWidth * 2,
            gap,
            transform: [{ translateX }],
          },
        ]}
      >
        {doubledItems.map((item, idx) => (
          <AlbumWallTile
            key={`${item.id}-${idx}`}
            item={item}
            tileSize={tileSize}
            borderRadius={borderRadius}
            onSelect={onSelectItem}
            onLongPress={onLongPressItem}
          />
        ))}
      </Animated.View>
    </View>
  );
});

interface AlbumWallMarqueeProps {
  covers: AlbumWallItem[];
  viewportWidth: number;
  viewportHeight: number;
  /** 单张封面经过秒数（漫游 4.5 / 标准 2.8 / 流光 1.7） */
  secPerCard: number;
  /** 封面大小档位（微缩 / 精致 / 标准 / 大图） */
  coverSize?: WallCoverSizeKey;
  /** 光谱色系模式按行顺序切片，其他模式交错分布 */
  sequentialSlice?: boolean;
  tilted: boolean;
  paused: boolean;
  onSelectItem: (item: AlbumWallItem) => void;
  onLongPressItem?: (item: AlbumWallItem) => void;
}

/**
 * 全出血多行交错对流动态专辑墙：
 * - 绝对定位铺满整屏并主动向四周外扩 8%~10%，3D 倾斜旋转时四角零露黑；
 * - 平铺（0deg / 0deg / 1）与微倾（-6deg / 9deg / 1.18）通过原生 UI 线程共享动画 550ms bezier(0.22, 1, 0.36, 1) 平滑过渡；
 * - 严格按单张经过秒数与视差系数动态计算每行周期，大歌单永不加速暴走。
 */
export const AlbumWallMarquee = React.memo(function AlbumWallMarquee({
  covers,
  viewportWidth,
  viewportHeight,
  secPerCard,
  coverSize = 'md',
  sequentialSlice = false,
  tilted,
  paused,
  onSelectItem,
  onLongPressItem,
}: AlbumWallMarqueeProps) {
  const isAppActive = useIsAppActive();
  const effectivePaused = paused || !isAppActive;

  // 共享平滑过渡值：0 = 平铺态，1 = 微倾 3D 态
  const tiltProgress = useRef(new Animated.Value(tilted ? 1 : 0)).current;

  useEffect(() => {
    tiltProgress.stopAnimation();
    Animated.timing(tiltProgress, {
      toValue: tilted ? 1 : 0,
      duration: WALL_TILT_SPEC.transitionDurationMs,
      easing: Easing.bezier(
        WALL_TILT_SPEC.easingBezier[0],
        WALL_TILT_SPEC.easingBezier[1],
        WALL_TILT_SPEC.easingBezier[2],
        WALL_TILT_SPEC.easingBezier[3]
      ),
      useNativeDriver: true,
    }).start();
  }, [tilted, tiltProgress]);

  const metrics = useMemo(
    () => computeWallMetrics(viewportWidth, viewportHeight, coverSize),
    [viewportWidth, viewportHeight, coverSize]
  );

  const rows = useMemo(
    () =>
      buildWallRows(
        covers,
        metrics.rowCount,
        metrics.maxCardsPerRow,
        metrics.minCardsPerRow,
        sequentialSlice
      ),
    [
      covers,
      metrics.rowCount,
      metrics.maxCardsPerRow,
      metrics.minCardsPerRow,
      sequentialSlice,
    ]
  );

  // Android 上必须将 perspective 放在 transform 数组最前面
  const stageTransform = useMemo(
    () => [
      { perspective: WALL_TILT_SPEC.perspective },
      {
        rotateZ: tiltProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [
            `${WALL_TILT_SPEC.flatRotateZDeg}deg`,
            `${WALL_TILT_SPEC.tiltedRotateZDeg}deg`,
          ],
        }),
      },
      {
        rotateX: tiltProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [
            `${WALL_TILT_SPEC.flatRotateXDeg}deg`,
            `${WALL_TILT_SPEC.tiltedRotateXDeg}deg`,
          ],
        }),
      },
      {
        scale: tiltProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [WALL_TILT_SPEC.flatScale, metrics.tiltedScale],
        }),
      },
    ],
    [tiltProgress, metrics.tiltedScale]
  );

  return (
    <View style={styles.root}>
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.fullBleedStage,
          {
            top: -metrics.bleedY,
            bottom: -metrics.bleedY,
            left: -metrics.bleedX,
            right: -metrics.bleedX,
            gap: metrics.rowGap,
            transform: stageTransform,
          },
        ]}
      >
        {rows.map((rowItems, rowIdx) => {
          const direction: 'left' | 'right' = rowIdx % 2 === 0 ? 'left' : 'right';
          const durationSec = computeRowDurationSec(
            rowItems.length,
            secPerCard,
            rowIdx
          );

          return (
            <MarqueeRow
              key={`row-${rowIdx}-${metrics.rowCount}-${metrics.tileSize}`}
              items={rowItems}
              tileSize={metrics.tileSize}
              gap={metrics.itemGap}
              borderRadius={metrics.tileRadius}
              direction={direction}
              durationSec={durationSec}
              paused={effectivePaused}
              onSelectItem={onSelectItem}
              onLongPressItem={onLongPressItem}
            />
          );
        })}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  fullBleedStage: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowViewport: {
    width: '100%',
    overflow: 'visible',
  },
  rowTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tileShadowWrap: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.42,
    shadowRadius: 12,
    elevation: 6,
  },
  tileClip: {
    overflow: 'hidden',
    backgroundColor: '#111521',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
});

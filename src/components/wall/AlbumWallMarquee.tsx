import React, { useEffect, useMemo, useRef } from 'react';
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

interface MarqueeRowProps {
  items: AlbumWallItem[];
  tileSize: number;
  gap: number;
  direction: 'left' | 'right';
  /** 像素/秒 基础滚动速度 */
  speedPxPerSec: number;
  paused: boolean;
  onSelectItem: (item: AlbumWallItem) => void;
  onLongPressItem?: (item: AlbumWallItem) => void;
}

/**
 * 单行无缝无限滚动轨道（100% 原生 UI 线程驱动）：
 * - 复制两份完全一致的循环列，沿 X 轴线性位移恰好 1 个周期宽度后无痕接回；
 * - 暂停/恢复或切换速度时，从当前精确像素进度继续流动，绝不跳闪回位。
 */
const MarqueeRow = React.memo(function MarqueeRow({
  items,
  tileSize,
  gap,
  direction,
  speedPxPerSec,
  paused,
  onSelectItem,
  onLongPressItem,
}: MarqueeRowProps) {
  const stepWidth = tileSize + gap;
  const cycleWidth = Math.max(1, items.length * stepWidth);
  const fullDurationMs = Math.max(
    4000,
    Math.round((cycleWidth / Math.max(10, speedPxPerSec)) * 1000)
  );

  const progress = useRef(new Animated.Value(0)).current;
  const savedProgressRef = useRef(0);
  const runningAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    runningAnimRef.current?.stop();
    runningAnimRef.current = null;

    if (paused) {
      progress.stopAnimation((val) => {
        savedProgressRef.current = Number.isFinite(val) ? val % 1 : 0;
      });
      return;
    }

    let cancelled = false;
    const startFrom = savedProgressRef.current % 1;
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
        savedProgressRef.current = Number.isFinite(val) ? val % 1 : 0;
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
  const borderRadius = Math.round(Math.max(10, Math.min(18, tileSize * 0.09)));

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
        {doubledItems.map((item, idx) => {
          const src =
            item.source &&
            typeof item.source === 'object' &&
            !Array.isArray(item.source) &&
            'uri' in item.source &&
            typeof item.source.uri === 'string'
              ? { uri: getOptimizedCoverUrl(item.source.uri, tileSize) }
              : item.source;
          return (
            <Pressable
              key={`${item.id}-${idx}`}
              onPress={() => onSelectItem(item)}
              onLongPress={onLongPressItem ? () => onLongPressItem(item) : undefined}
              delayLongPress={320}
              style={({ pressed }) => [
                styles.tile,
                {
                  width: tileSize,
                  height: tileSize,
                  borderRadius,
                },
                pressed && styles.tilePressed,
              ]}
            >
              <Image
                source={src}
                resizeMode="cover"
                resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
                fadeDuration={Platform.OS === 'android' ? 0 : undefined}
                style={[styles.tileImage, { borderRadius }]}
              />
            </Pressable>
          );
        })}
      </Animated.View>
    </View>
  );
});

interface AlbumWallMarqueeProps {
  covers: AlbumWallItem[];
  viewportWidth: number;
  viewportHeight: number;
  speedMultiplier: number;
  tilted: boolean;
  paused: boolean;
  onSelectItem: (item: AlbumWallItem) => void;
  onLongPressItem?: (item: AlbumWallItem) => void;
}

/**
 * 多行交错反向无缝滚动专辑墙：
 * - 偶数行向左、奇数行向右，相邻行严格反向并附带轻微视差速度差；
 * - 支持「经典平铺」与「电影微倾 (-6deg)」双构图，自动填满整个屏幕无露边。
 */
export const AlbumWallMarquee = React.memo(function AlbumWallMarquee({
  covers,
  viewportWidth,
  viewportHeight,
  speedMultiplier,
  tilted,
  paused,
  onSelectItem,
  onLongPressItem,
}: AlbumWallMarqueeProps) {
  const isAppActive = useIsAppActive();
  const effectivePaused = paused || !isAppActive;

  const layout = useMemo(() => {
    const isLandscape = viewportWidth > viewportHeight;
    const shortSide = Math.min(viewportWidth, viewportHeight);
    const isTabletLike = shortSide >= 600;

    // 根据设备与横竖屏自适应封面尺寸与行数，保证全屏饱满无空白
    const gap = isTabletLike ? 12 : 9;
    let targetTile: number;
    if (isTabletLike) {
      targetTile = isLandscape ? 182 : 162;
    } else {
      targetTile = isLandscape ? 116 : 128;
    }

    // 微倾模式需要额外上下行覆盖旋转外扩区域，彻底消除四角露黑
    const neededHeight = tilted ? viewportHeight * 1.32 : viewportHeight + targetTile * 0.5;
    const rowCount = Math.max(
      3,
      Math.min(8, Math.ceil(neededHeight / (targetTile + gap)))
    );

    // 确保每一行单周期宽度远大于屏幕宽度，滚动无缝且视觉不重复
    const minItemsPerRow = Math.max(
      9,
      Math.ceil((Math.max(viewportWidth, viewportHeight) * 1.35) / (targetTile + gap))
    );

    const rows: AlbumWallItem[][] = [];
    if (covers.length > 0) {
      const perRowBase = Math.max(minItemsPerRow, Math.ceil(covers.length / rowCount));
      for (let r = 0; r < rowCount; r += 1) {
        const rowItems: AlbumWallItem[] = [];
        // 每行错开起始索引，尽量把 51 张不同封面均匀分散到各行
        const startOffset = Math.floor((r * covers.length) / rowCount);
        for (let i = 0; i < perRowBase; i += 1) {
          rowItems.push(covers[(startOffset + i) % covers.length]);
        }
        rows.push(rowItems);
      }
    }

    return { tileSize: targetTile, gap, rows };
  }, [covers, viewportWidth, viewportHeight, tilted]);

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.wallStage,
          { gap: layout.gap },
          tilted && styles.wallStageTilted,
        ]}
      >
        {layout.rows.map((rowItems, rowIdx) => {
          // 偶数行向左、奇数行向右，相邻行严格反向；附带温和视差速度变化
          const direction: 'left' | 'right' = rowIdx % 2 === 0 ? 'left' : 'right';
          const parallaxFactor = [1.0, 0.86, 1.14, 0.92, 1.08, 0.88, 1.12, 0.95][
            rowIdx % 8
          ];
          const baseSpeed = 30 * parallaxFactor * speedMultiplier;

          return (
            <MarqueeRow
              key={`row-${rowIdx}-${layout.rows.length}-${layout.tileSize}`}
              items={rowItems}
              tileSize={layout.tileSize}
              gap={layout.gap}
              direction={direction}
              speedPxPerSec={baseSpeed}
              paused={effectivePaused}
              onSelectItem={onSelectItem}
              onLongPressItem={onLongPressItem}
            />
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  wallStage: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wallStageTilted: {
    width: '128%',
    transform: [{ rotate: '-6deg' }, { scale: 1.06 }],
  },
  rowViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  rowTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tile: {
    overflow: 'hidden',
    backgroundColor: '#12141B',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  tilePressed: {
    transform: [{ scale: 0.95 }],
    opacity: 0.9,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
});

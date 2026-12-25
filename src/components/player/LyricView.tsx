import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  findActiveLyricIndex,
  resolveLyricDisplayState,
} from '@/core/lyricEngine';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { LyricLine, LyricWordToken, ParsedLyric } from '@/types/lyric';
import { formatTimeMs } from '@/utils/time';

interface LyricViewProps {
  parsedLyric: ParsedLyric;
  positionMs: number;
  isPlaying?: boolean;
  accentColor?: string;
  loading?: boolean;
  compact?: boolean;
  showTranslation: boolean;
  showRomanization: boolean;
  onToggleTranslation: () => void;
  onToggleRomanization: () => void;
  onSeekTo: (timeMs: number) => void;
}

interface AnimatedLyricLineProps {
  line: LyricLine;
  isCurrent: boolean;
  isCrosshairTarget: boolean;
  distance: number;
  positionMs: number;
  compact: boolean;
  renderTranslation: boolean;
  renderRomanization: boolean;
  onLayoutRect: (y: number, height: number) => void;
  onPress: () => void;
}

function getTargetOpacity(
  isCurrent: boolean,
  isCrosshairTarget: boolean,
  distance: number
): number {
  if (isCurrent) return 1;
  if (isCrosshairTarget) return 0.92;
  if (distance === 1) return 0.36;
  if (distance === 2) return 0.22;
  return 0.13;
}

/**
 * 仅当 LRC 包含真实逐字时间戳（<mm:ss.xx>）时才逐词高亮；
 * 普通逐行 LRC 绝不做伪线性匀速扫字，避免与真实歌声脱节且大幅减轻移动端渲染开销。
 */
function RealWordTimedText({
  words,
  positionMs,
  style,
}: {
  words: LyricWordToken[];
  positionMs: number;
  style: TextStyle;
}) {
  return (
    <Text style={style}>
      {words.map((token, idx) => {
        const lit = positionMs >= token.startMs;
        return (
          <Text
            key={idx}
            style={{
              color: lit ? '#FFFFFF' : 'rgba(255, 255, 255, 0.40)',
            }}
          >
            {token.text}
          </Text>
        );
      })}
    </Text>
  );
}

/**
 * 单行弹性缓冲歌词：
 * 严格按真实音频时间戳切换高亮行，用 500ms 非线性缩放 + 明度过渡消除生硬跳变，
 * 零高频 60fps React 重绘，保证安卓平板真机丝滑不卡顿。
 */
const AnimatedLyricLine = React.memo(function AnimatedLyricLine({
  line,
  isCurrent,
  isCrosshairTarget,
  distance,
  positionMs,
  compact,
  renderTranslation,
  renderRomanization,
  onLayoutRect,
  onPress,
}: AnimatedLyricLineProps) {
  const emphasized = isCurrent || isCrosshairTarget;
  const focusAnim = useRef(new Animated.Value(emphasized ? 1 : 0)).current;
  const opacityAnim = useRef(
    new Animated.Value(getTargetOpacity(isCurrent, isCrosshairTarget, distance))
  ).current;

  useEffect(() => {
    const targetOpacity = getTargetOpacity(isCurrent, isCrosshairTarget, distance);
    focusAnim.stopAnimation();
    opacityAnim.stopAnimation();

    Animated.parallel([
      Animated.timing(focusAnim, {
        toValue: emphasized ? 1 : 0,
        ...originMotion.lyricBufferTiming,
      }),
      Animated.timing(opacityAnim, {
        toValue: targetOpacity,
        ...originMotion.lyricBufferTiming,
      }),
    ]).start();
  }, [isCurrent, isCrosshairTarget, emphasized, distance, focusAnim, opacityAnim]);

  const scale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  const translateY = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [6, 0],
  });

  const translateX = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 4],
  });

  const webDepthStyle = (
    Platform.OS === 'web'
      ? {
          transformOrigin: 'left center',
          filter: emphasized
            ? 'blur(0px)'
            : distance === 1
              ? 'blur(1.0px)'
              : 'blur(2.0px)',
          transition: 'filter 480ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : undefined
  ) as ViewStyle | undefined;

  const baseTextStyle = compact ? styles.originalCompact : styles.originalText;
  const hasGenuineWordTimings = Boolean(line.words && line.words.length > 0);

  return (
    <Pressable
      onLayout={(e) =>
        onLayoutRect(e.nativeEvent.layout.y, e.nativeEvent.layout.height)
      }
      onPress={onPress}
      style={({ pressed }) => [styles.linePress, pressed && { opacity: 0.9 }]}
    >
      <Animated.View
        style={[
          styles.lineItem,
          {
            opacity: opacityAnim,
            transform: [{ translateY }, { translateX }, { scale }],
          },
          webDepthStyle,
        ]}
      >
        {renderRomanization && line.romanization ? (
          <Text
            style={[
              styles.romanizationText,
              emphasized && styles.romanizationTextActive,
            ]}
          >
            {line.romanization}
          </Text>
        ) : null}

        {isCurrent && hasGenuineWordTimings ? (
          <RealWordTimedText
            words={line.words!}
            positionMs={positionMs}
            style={baseTextStyle}
          />
        ) : (
          <Text style={baseTextStyle}>{line.text}</Text>
        )}

        {renderTranslation && line.translation ? (
          <Text
            style={[
              compact ? styles.translationCompact : styles.translationText,
              emphasized && styles.translationTextActive,
            ]}
          >
            {line.translation}
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
});

/**
 * 高帧率无边框歌词视图：
 * - 严格跟随真实音频播放时间戳高亮对应行（不再做脱离人声的伪线性匀速扫字）
 * - 安卓/iOS 端使用原生 UI 线程平滑滚屏（0 JS 线程卡顿）；Web 端使用 680ms 四次缓出缓冲滚屏
 * - 手动滑动歌词时出现居中时间准星线 + 一键起播按钮
 */
export function LyricView({
  parsedLyric,
  positionMs,
  accentColor = '#FFFFFF',
  loading = false,
  compact = false,
  showTranslation,
  showRomanization,
  onToggleTranslation,
  onToggleRomanization,
  onSeekTo,
}: LyricViewProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lineRectsRef = useRef<Record<number, { y: number; height: number }>>({});
  const currentScrollYRef = useRef(0);
  const scrollRafIdRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const browseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [viewportHeight, setViewportHeight] = useState(0);
  const [browsingIndex, setBrowsingIndex] = useState<number | null>(null);
  const crosshairOpacity = useRef(new Animated.Value(0)).current;
  const deckEntrance = useRef(new Animated.Value(1)).current;

  const activeIndex = useMemo(
    () => findActiveLyricIndex(parsedLyric.lines, positionMs),
    [parsedLyric.lines, positionMs]
  );

  // 未到第一句歌词时，若开场有前奏则先让第一句柔缓待命而不提前抢跑
  const focusIndex = activeIndex >= 0 ? activeIndex : -1;

  const displayState = useMemo(
    () =>
      resolveLyricDisplayState(parsedLyric, {
        showTranslation,
        showRomanization,
      }),
    [parsedLyric, showTranslation, showRomanization]
  );

  const cancelSmoothScroll = useCallback(() => {
    if (scrollRafIdRef.current !== null) {
      cancelAnimationFrame(scrollRafIdRef.current);
      scrollRafIdRef.current = null;
    }
    isProgrammaticScrollRef.current = false;
  }, []);

  const hideCrosshair = useCallback(() => {
    if (browseTimeoutRef.current) {
      clearTimeout(browseTimeoutRef.current);
      browseTimeoutRef.current = null;
    }
    Animated.timing(crosshairOpacity, {
      toValue: 0,
      duration: 240,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setBrowsingIndex(null);
      }
    });
  }, [crosshairOpacity]);

  const crosshairAnchorRatio = 0.34;

  const findLineClosestToCrosshair = useCallback(
    (scrollY: number): number | null => {
      if (viewportHeight <= 0 || parsedLyric.lines.length === 0) return null;
      const targetY = scrollY + viewportHeight * crosshairAnchorRatio;
      let bestIdx: number | null = null;
      let bestDist = Infinity;

      for (let i = 0; i < parsedLyric.lines.length; i += 1) {
        if (parsedLyric.lines[i].isInterlude) continue;
        const rect = lineRectsRef.current[i];
        if (!rect) continue;
        const centerY = rect.y + rect.height / 2;
        const dist = Math.abs(centerY - targetY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    },
    [viewportHeight, parsedLyric.lines]
  );

  const triggerManualBrowse = useCallback(
    (scrollY: number) => {
      const closest = findLineClosestToCrosshair(scrollY);
      if (closest === null) return;
      setBrowsingIndex(closest);

      Animated.timing(crosshairOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();

      if (browseTimeoutRef.current) {
        clearTimeout(browseTimeoutRef.current);
      }
      browseTimeoutRef.current = setTimeout(() => {
        hideCrosshair();
      }, 3200);
    },
    [findLineClosestToCrosshair, crosshairOpacity, hideCrosshair]
  );

  const smoothScrollTo = useCallback(
    (targetY: number) => {
      cancelSmoothScroll();
      const clampedTarget = Math.max(0, targetY);

      // Android/iOS 原生端直接走底层 UI 线程平滑滚动，完全不占用 JS 帧预算
      if (Platform.OS !== 'web') {
        isProgrammaticScrollRef.current = true;
        scrollRef.current?.scrollTo({ y: clampedTarget, animated: true });
        setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 420);
        return;
      }

      const startY = currentScrollYRef.current;
      const delta = clampedTarget - startY;
      if (Math.abs(delta) < 1.5) return;

      isProgrammaticScrollRef.current = true;
      const startTime = Date.now();
      const duration = originMotion.lyricScrollDurationMs;

      const step = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - progress, 4);
        const nextY = startY + delta * eased;

        currentScrollYRef.current = nextY;
        scrollRef.current?.scrollTo({ y: nextY, animated: false });

        if (progress < 1) {
          scrollRafIdRef.current = requestAnimationFrame(step);
        } else {
          scrollRafIdRef.current = null;
          setTimeout(() => {
            isProgrammaticScrollRef.current = false;
          }, 80);
        }
      };

      scrollRafIdRef.current = requestAnimationFrame(step);
    },
    [cancelSmoothScroll]
  );

  useEffect(() => {
    return () => {
      cancelSmoothScroll();
      if (browseTimeoutRef.current) clearTimeout(browseTimeoutRef.current);
    };
  }, [cancelSmoothScroll]);

  useEffect(() => {
    cancelSmoothScroll();
    if (browseTimeoutRef.current) {
      clearTimeout(browseTimeoutRef.current);
      browseTimeoutRef.current = null;
    }
    setBrowsingIndex(null);
    crosshairOpacity.setValue(0);
    lineRectsRef.current = {};
    currentScrollYRef.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });

    deckEntrance.stopAnimation();
    deckEntrance.setValue(0);
    Animated.sequence([
      Animated.delay(originMotion.staggerMs),
      Animated.spring(deckEntrance, {
        toValue: 1,
        ...originMotion.pageSpring,
      }),
    ]).start();
  }, [parsedLyric, cancelSmoothScroll, crosshairOpacity, deckEntrance]);

  useEffect(() => {
    if (activeIndex < 0 || viewportHeight <= 0) return;
    if (browsingIndex !== null) return;

    const rect = lineRectsRef.current[activeIndex];
    if (!rect) return;

    const targetY = Math.max(
      0,
      rect.y + rect.height / 2 - viewportHeight * crosshairAnchorRatio
    );
    smoothScrollTo(targetY);
  }, [
    activeIndex,
    viewportHeight,
    browsingIndex,
    showTranslation,
    showRomanization,
    smoothScrollTo,
  ]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const prevY = currentScrollYRef.current;
    currentScrollYRef.current = y;

    if (!isProgrammaticScrollRef.current && Math.abs(y - prevY) > 1.5) {
      triggerManualBrowse(y);
    }
  };

  const handleCrosshairPlay = () => {
    if (browsingIndex === null) return;
    const targetLine = parsedLyric.lines[browsingIndex];
    if (!targetLine) return;
    hideCrosshair();
    onSeekTo(targetLine.timeMs);
  };

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color="rgba(255,255,255,0.85)" />
        <Text style={styles.loadingText}>正在解析多语种歌词...</Text>
      </View>
    );
  }

  const deckTranslateY = deckEntrance.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });

  const crosshairLine =
    browsingIndex !== null ? parsedLyric.lines[browsingIndex] : null;
  const crosshairTop = Math.round(viewportHeight * crosshairAnchorRatio);
  const referenceIndex =
    browsingIndex !== null ? browsingIndex : focusIndex >= 0 ? focusIndex : 0;

  return (
    <Animated.View
      style={[
        styles.container,
        { opacity: deckEntrance, transform: [{ translateY: deckTranslateY }] },
      ]}
      onLayout={(e) => setViewportHeight(e.nativeEvent.layout.height)}
    >
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={handleScroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(48, Math.round(viewportHeight * crosshairAnchorRatio - 28)),
            paddingBottom: Math.max(120, Math.round(viewportHeight * 0.56)),
          },
        ]}
        onScrollBeginDrag={() => {
          cancelSmoothScroll();
          triggerManualBrowse(currentScrollYRef.current);
        }}
      >
        {parsedLyric.lines.map((line, index) => {
          const isCurrent = focusIndex >= 0 && index === focusIndex;
          const isCrosshairTarget = browsingIndex === index;
          const distance = Math.abs(index - referenceIndex);

          if (line.isInterlude) {
            return (
              <View
                key={`${line.timeMs}-${index}`}
                style={styles.interludeRow}
                onLayout={(e) => {
                  lineRectsRef.current[index] = {
                    y: e.nativeEvent.layout.y,
                    height: e.nativeEvent.layout.height,
                  };
                }}
              >
                <Text
                  style={[
                    styles.interludeDots,
                    isCurrent && styles.interludeDotsActive,
                  ]}
                >
                  •  •  •
                </Text>
              </View>
            );
          }

          return (
            <AnimatedLyricLine
              key={`${line.timeMs}-${index}`}
              line={line}
              isCurrent={isCurrent}
              isCrosshairTarget={isCrosshairTarget}
              distance={distance}
              positionMs={isCurrent && line.words ? positionMs : 0}
              compact={compact}
              renderTranslation={displayState.renderTranslation}
              renderRomanization={displayState.renderRomanization}
              onLayoutRect={(y, height) => {
                lineRectsRef.current[index] = { y, height };
              }}
              onPress={() => {
                hideCrosshair();
                onSeekTo(line.timeMs);
              }}
            />
          );
        })}
      </ScrollView>

      {crosshairLine && viewportHeight > 0 ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.crosshairBar,
            {
              top: Math.max(24, crosshairTop - 18),
              opacity: crosshairOpacity,
            },
          ]}
        >
          <View style={styles.crosshairTimePill}>
            <Text style={styles.crosshairTimeText}>
              {formatTimeMs(crosshairLine.timeMs)}
            </Text>
          </View>

          <View pointerEvents="none" style={styles.crosshairLine} />

          <Pressable
            style={[styles.crosshairPlayBtn, { backgroundColor: accentColor }]}
            onPress={handleCrosshairPlay}
            accessibilityLabel={`从 ${formatTimeMs(crosshairLine.timeMs)} 开始播放`}
          >
            <Ionicons name="play" size={14} color="#0A121E" />
          </Pressable>
        </Animated.View>
      ) : null}

      {displayState.canToggleTranslation || displayState.canToggleRomanization ? (
        <View style={styles.toggleBar}>
          {displayState.canToggleRomanization ? (
            <Pressable
              style={[
                styles.toggleChip,
                showRomanization && styles.toggleChipActive,
              ]}
              onPress={onToggleRomanization}
              accessibilityRole="switch"
              accessibilityState={{ checked: showRomanization }}
              accessibilityLabel="切换罗马音显示"
            >
              <Text
                style={[
                  styles.toggleChipText,
                  showRomanization && styles.toggleChipTextActive,
                ]}
              >
                音
              </Text>
            </Pressable>
          ) : null}

          {displayState.canToggleTranslation ? (
            <Pressable
              style={[
                styles.toggleChip,
                showTranslation && styles.toggleChipActive,
              ]}
              onPress={onToggleTranslation}
              accessibilityRole="switch"
              accessibilityState={{ checked: showTranslation }}
              accessibilityLabel="切换中文翻译显示"
            >
              <Text
                style={[
                  styles.toggleChipText,
                  showTranslation && styles.toggleChipTextActive,
                ]}
              >
                译
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
  },
  loadingText: {
    ...theme.typography.body,
    color: 'rgba(255, 255, 255, 0.56)',
  },
  scrollContent: {
    paddingRight: 44,
    gap: 24,
  },
  linePress: {
    paddingVertical: 4,
  },
  lineItem: {
    gap: 6,
  },
  originalText: {
    fontSize: 30,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  originalCompact: {
    fontSize: 22,
    lineHeight: 32,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  translationText: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.64)',
  },
  translationCompact: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.64)',
  },
  translationTextActive: {
    color: 'rgba(255, 255, 255, 0.82)',
  },
  romanizationText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: 0.3,
    color: 'rgba(255, 255, 255, 0.54)',
  },
  romanizationTextActive: {
    color: 'rgba(255, 255, 255, 0.76)',
  },
  interludeRow: {
    paddingVertical: 8,
  },
  interludeDots: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.22)',
  },
  interludeDotsActive: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  crosshairBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 30,
  },
  crosshairTimePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(10, 16, 26, 0.64)',
  },
  crosshairTimeText: {
    ...theme.typography.micro,
    color: 'rgba(255, 255, 255, 0.90)',
    fontVariant: ['tabular-nums'],
  },
  crosshairLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  crosshairPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.soft,
  },
  toggleBar: {
    position: 'absolute',
    right: 4,
    bottom: 8,
    flexDirection: 'row',
    gap: 8,
  },
  toggleChip: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleChipActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  toggleChipText: {
    fontSize: 14,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  toggleChipTextActive: {
    color: '#0E1724',
  },
});

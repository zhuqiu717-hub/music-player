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
import { getGlowTextStyle } from '@/components/common/AuroraGlassSurface';
import {
  findActiveLyricIndex,
  resolveLyricDisplayState,
} from '@/core/lyricEngine';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import {
  getPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';
import { useSettingsStore } from '@/store/settingsStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { LyricLine, LyricWordToken, ParsedLyric } from '@/types/lyric';
import { formatTimeMs } from '@/utils/time';

interface LyricViewProps {
  parsedLyric: ParsedLyric;
  /** 可选受控播放进度；省略时自动通过 store subscribe 零重绘驱动 */
  positionMs?: number;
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
  index: number;
  line: LyricLine;
  isCurrent: boolean;
  isCrosshairTarget: boolean;
  clampedDistance: number;
  fontScale: number;
  userOffsetMs: number;
  isPlaying: boolean;
  compact: boolean;
  glowEnabled: boolean;
  renderTranslation: boolean;
  renderRomanization: boolean;
  onLayoutRect: (index: number, y: number, height: number) => void;
  onPress: (timeMs: number) => void;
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
 * 仅在当前激活且包含真实逐字时间戳（<mm:ss.xx> / YRC）的那 1 行内独立轮询，
 * 其余 79+ 行歌词完全不随 60ms 进度刷新重渲染！
 */
function WordTimedActiveLine({
  words,
  style,
  isPlaying,
  userOffsetMs,
  glowEnabled,
}: {
  words: LyricWordToken[];
  style: TextStyle;
  isPlaying: boolean;
  userOffsetMs: number;
  glowEnabled: boolean;
}) {
  const isAppActive = useIsAppActive();
  const [wordPosMs, setWordPosMs] = useState(() => getPlaybackClock().positionMs);

  useEffect(() => {
    const sync = () => {
      const raw = getPlaybackClock().positionMs;
      setWordPosMs(Math.max(0, raw + (raw > 0 ? 160 : 0) + userOffsetMs));
    };
    sync();
    if (!isPlaying || !isAppActive) return;
    const timer = setInterval(sync, 60);
    return () => clearInterval(timer);
  }, [isPlaying, isAppActive, userOffsetMs]);

  const litGlowStyle = useMemo(
    () =>
      getGlowTextStyle(glowEnabled, {
        color: 'rgba(255, 255, 255, 0.72)',
        intensity: 'strong',
      }),
    [glowEnabled]
  );

  return (
    <Text style={style}>
      {words.map((token, idx) => {
        const lit = wordPosMs >= token.startMs;
        return (
          <Text
            key={idx}
            style={[
              {
                color: lit ? '#FFFFFF' : 'rgba(255, 255, 255, 0.40)',
              },
              lit ? litGlowStyle : undefined,
            ]}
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
 * 严格按真实音频时间戳切换高亮行，稳定回调 + 外部传入 fontScale + clampedDistance，
 * 确保 80+ 行歌词在播放中仅当前行与相邻行发生动画，零无效重绘。
 */
const AnimatedLyricLine = React.memo(function AnimatedLyricLine({
  index,
  line,
  isCurrent,
  isCrosshairTarget,
  clampedDistance,
  fontScale,
  userOffsetMs,
  isPlaying,
  compact,
  glowEnabled,
  renderTranslation,
  renderRomanization,
  onLayoutRect,
  onPress,
}: AnimatedLyricLineProps) {
  const emphasized = isCurrent || isCrosshairTarget;
  const focusAnim = useRef(new Animated.Value(emphasized ? 1 : 0)).current;
  const opacityAnim = useRef(
    new Animated.Value(getTargetOpacity(isCurrent, isCrosshairTarget, clampedDistance))
  ).current;

  useEffect(() => {
    const targetOpacity = getTargetOpacity(isCurrent, isCrosshairTarget, clampedDistance);
    focusAnim.stopAnimation();
    opacityAnim.stopAnimation();

    // 上一句退场更快（120ms 干脆收回），当前句入场利落（180ms），彻底告别拖尾感
    const duration = emphasized ? 180 : 120;

    Animated.parallel([
      Animated.timing(focusAnim, {
        toValue: emphasized ? 1 : 0,
        duration,
        easing: originMotion.lyricBufferTiming.easing,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: targetOpacity,
        duration,
        easing: originMotion.lyricBufferTiming.easing,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isCurrent, isCrosshairTarget, emphasized, clampedDistance, focusAnim, opacityAnim]);

  const animTransforms = useMemo(
    () => ({
      scale: focusAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }),
      translateY: focusAnim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }),
      translateX: focusAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 4] }),
    }),
    [focusAnim]
  );

  const webDepthStyle = (
    Platform.OS === 'web'
      ? {
          transformOrigin: 'left center',
          filter: emphasized
            ? 'blur(0px)'
            : clampedDistance === 1
              ? 'blur(1.0px)'
              : 'blur(2.0px)',
          transition: 'filter 480ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : undefined
  ) as ViewStyle | undefined;

  const baseTextStyle: TextStyle = useMemo(
    () =>
      compact
        ? {
            ...styles.originalCompact,
            fontSize: scaledFont(23, fontScale),
            lineHeight: scaledFont(33, fontScale),
          }
        : {
            ...styles.originalText,
            fontSize: scaledFont(32, fontScale),
            lineHeight: scaledFont(42, fontScale),
          },
    [compact, fontScale]
  );
  const hasGenuineWordTimings = Boolean(line.words && line.words.length > 0);

  return (
    <Pressable
      onLayout={(e) =>
        onLayoutRect(index, e.nativeEvent.layout.y, e.nativeEvent.layout.height)
      }
      onPress={() => onPress(line.timeMs)}
      style={({ pressed }) => [styles.linePress, pressed && { opacity: 0.9 }]}
    >
      <Animated.View
        style={[
          styles.lineItem,
          {
            opacity: opacityAnim,
            transform: [
              { translateY: animTransforms.translateY },
              { translateX: animTransforms.translateX },
              { scale: animTransforms.scale },
            ],
          },
          webDepthStyle,
        ]}
      >
        {renderRomanization && line.romanization ? (
          <Text
            style={[
              styles.romanizationText,
              { fontSize: scaledFont(13, fontScale) },
              emphasized && styles.romanizationTextActive,
            ]}
          >
            {line.romanization}
          </Text>
        ) : null}

        {isCurrent && hasGenuineWordTimings ? (
          <WordTimedActiveLine
            words={line.words!}
            style={baseTextStyle}
            isPlaying={isPlaying}
            userOffsetMs={userOffsetMs}
            glowEnabled={glowEnabled}
          />
        ) : (
          <Text
            style={[
              baseTextStyle,
              emphasized
                ? getGlowTextStyle(glowEnabled, {
                    color: 'rgba(255, 255, 255, 0.68)',
                    intensity: 'strong',
                  })
                : undefined,
            ]}
          >
            {line.text}
          </Text>
        )}

        {renderTranslation && line.translation ? (
          <Text
            style={[
              compact ? styles.translationCompact : styles.translationText,
              { fontSize: scaledFont(compact ? 14 : 16, fontScale) },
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
export const LyricView = React.memo(function LyricView({
  parsedLyric,
  positionMs: propPositionMs,
  isPlaying = false,
  accentColor = '#FFFFFF',
  loading = false,
  compact = false,
  showTranslation,
  showRomanization,
  onToggleTranslation,
  onToggleRomanization,
  onSeekTo,
}: LyricViewProps) {
  const isAppActive = useIsAppActive();
  const fontScale = useFontScale();
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lineRectsRef = useRef<Record<number, { y: number; height: number }>>({});
  const currentScrollYRef = useRef(0);
  const scrollRafIdRef = useRef<number | null>(null);
  const programmaticScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  // 仅在用户手指真正拖动歌词时才允许触发校准线，彻底杜绝自动滚动误触发
  const isUserDraggingRef = useRef(false);
  const dragClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const browseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didInitialScrollRef = useRef(false);

  // 独立 playbackClock + 精准下一行定时调度：稳态按行歌词 95%+ 无多余 JS 唤醒
  const initialPos = propPositionMs ?? getPlaybackClock().positionMs;
  const anchorRef = useRef<{ posMs: number; wallMs: number }>({
    posMs: initialPos,
    wallMs: Date.now(),
  });
  const userOffsetMs = useSettingsStore((s) => s.lyricOffsetMs);
  const userOffsetRef = useRef(userOffsetMs);
  userOffsetRef.current = userOffsetMs;

  const linesRef = useRef(parsedLyric.lines);
  linesRef.current = parsedLyric.lines;

  const computeEffectivePos = useCallback((rawPos: number, elapsedMs: number) => {
    const base = rawPos + elapsedMs;
    const lead = base > 0 ? 160 : 0;
    return Math.max(0, base + lead + userOffsetRef.current);
  }, []);

  const [activeIndex, setActiveIndex] = useState(() =>
    findActiveLyricIndex(parsedLyric.lines, computeEffectivePos(initialPos, 0))
  );
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  // 长歌词（>28 行）首帧仅挂当前句周围 ~24 行保障转场满帧，转场结束后无缝展开全量
  const [expandedFullLyrics, setExpandedFullLyrics] = useState(
    () => parsedLyric.lines.length <= 28
  );

  useEffect(() => {
    if (parsedLyric.lines.length <= 28) {
      setExpandedFullLyrics(true);
      return;
    }
    setExpandedFullLyrics(false);
    let done = false;
    let rafId: number | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      setExpandedFullLyrics(true);
    };
    const expandTimer = setTimeout(() => {
      rafId = requestAnimationFrame(finish);
    }, 300);
    return () => {
      done = true;
      clearTimeout(expandTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [parsedLyric]);

  const syncAnchor = useCallback(
    (posMs: number) => {
      anchorRef.current = { posMs, wallMs: Date.now() };
      const effective = computeEffectivePos(posMs, 0);
      const nextIdx = findActiveLyricIndex(linesRef.current, effective);
      if (nextIdx !== activeIndexRef.current) {
        activeIndexRef.current = nextIdx;
        setActiveIndex(nextIdx);
      }
    },
    [computeEffectivePos]
  );

  useEffect(() => {
    if (propPositionMs !== undefined) {
      syncAnchor(propPositionMs);
      return;
    }
    syncAnchor(getPlaybackClock().positionMs);
    return subscribePlaybackClock((snap) => {
      syncAnchor(snap.positionMs);
    });
  }, [propPositionMs, parsedLyric.lines, userOffsetMs, syncAnchor]);

  useEffect(() => {
    if (!isPlaying || !isAppActive || parsedLyric.lines.length === 0) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNextLine = () => {
      if (cancelled) return;
      const lines = linesRef.current;
      const { posMs, wallMs } = anchorRef.current;
      const elapsed = Math.max(0, Math.min(1200, Date.now() - wallMs));
      const effective = computeEffectivePos(posMs, elapsed);
      const curIdx = findActiveLyricIndex(lines, effective);
      if (curIdx !== activeIndexRef.current) {
        activeIndexRef.current = curIdx;
        setActiveIndex(curIdx);
      }
      const nextLine = lines[curIdx + 1];
      if (!nextLine) return;
      const waitMs = Math.max(40, Math.min(1500, nextLine.timeMs - effective + 16));
      timer = setTimeout(scheduleNextLine, waitMs);
    };

    scheduleNextLine();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isPlaying, isAppActive, parsedLyric.lines, activeIndex, userOffsetMs, computeEffectivePos]);

  const [viewportHeight, setViewportHeight] = useState(0);
  const [browsingIndex, setBrowsingIndex] = useState<number | null>(null);
  const crosshairOpacity = useRef(new Animated.Value(0)).current;
  const deckEntrance = useRef(new Animated.Value(1)).current;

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
    if (programmaticScrollTimerRef.current !== null) {
      clearTimeout(programmaticScrollTimerRef.current);
      programmaticScrollTimerRef.current = null;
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

  const crosshairAnchorRatio = 0.28;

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
        programmaticScrollTimerRef.current = setTimeout(() => {
          programmaticScrollTimerRef.current = null;
          isProgrammaticScrollRef.current = false;
        }, 240);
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
          programmaticScrollTimerRef.current = setTimeout(() => {
            programmaticScrollTimerRef.current = null;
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
      if (dragClearTimerRef.current) clearTimeout(dragClearTimerRef.current);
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
    didInitialScrollRef.current = false;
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
    didInitialScrollRef.current = true;
    smoothScrollTo(targetY);
  }, [
    activeIndex,
    viewportHeight,
    browsingIndex,
    showTranslation,
    showRomanization,
    smoothScrollTo,
  ]);

  const handleLineLayoutRect = useCallback(
    (index: number, y: number, height: number) => {
      lineRectsRef.current[index] = { y, height };
      // 歌曲播放中途打开播放页时，等当前激活行完成首次测量立刻无闪烁对齐到位
      if (
        !didInitialScrollRef.current &&
        index === activeIndexRef.current &&
        viewportHeight > 0 &&
        browsingIndex === null
      ) {
        didInitialScrollRef.current = true;
        const targetY = Math.max(
          0,
          y + height / 2 - viewportHeight * crosshairAnchorRatio
        );
        currentScrollYRef.current = targetY;
        scrollRef.current?.scrollTo({ y: targetY, animated: false });
      }
    },
    [viewportHeight, browsingIndex]
  );

  const handleLinePress = useCallback(
    (timeMs: number) => {
      hideCrosshair();
      onSeekTo(timeMs);
    },
    [hideCrosshair, onSeekTo]
  );

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const prevY = currentScrollYRef.current;
    currentScrollYRef.current = y;

    if (
      isUserDraggingRef.current &&
      !isProgrammaticScrollRef.current &&
      Math.abs(y - prevY) > 1.5
    ) {
      triggerManualBrowse(y);
      if (dragClearTimerRef.current) clearTimeout(dragClearTimerRef.current);
      dragClearTimerRef.current = setTimeout(() => {
        isUserDraggingRef.current = false;
      }, 650);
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
          isUserDraggingRef.current = true;
          cancelSmoothScroll();
          triggerManualBrowse(currentScrollYRef.current);
        }}
        onScrollEndDrag={(e) => {
          const vy = Math.abs(e.nativeEvent.velocity?.y ?? 0);
          if (vy < 0.05) {
            isUserDraggingRef.current = false;
          }
        }}
        onMomentumScrollEnd={() => {
          isUserDraggingRef.current = false;
        }}
      >
        {parsedLyric.lines.map((line, index) => {
          // 首帧转场窗口：长歌词先挂当前句前后 12 行（共 ~25 行），转场完立刻展开全部
          if (!expandedFullLyrics) {
            const center = focusIndex >= 0 ? focusIndex : 0;
            if (index < center - 12 || index > center + 12) {
              return null;
            }
          }
          const isCurrent = focusIndex >= 0 && index === focusIndex;
          const isCrosshairTarget = browsingIndex === index;
          const clampedDistance = Math.min(3, Math.abs(index - referenceIndex));

          if (line.isInterlude) {
            return (
              <View
                key={`${line.timeMs}-${index}`}
                style={styles.interludeRow}
                onLayout={(e) => {
                  handleLineLayoutRect(
                    index,
                    e.nativeEvent.layout.y,
                    e.nativeEvent.layout.height
                  );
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
              index={index}
              line={line}
              isCurrent={isCurrent}
              isCrosshairTarget={isCrosshairTarget}
              clampedDistance={clampedDistance}
              fontScale={fontScale}
              userOffsetMs={userOffsetMs}
              isPlaying={isPlaying}
              compact={compact}
              glowEnabled={auroraGlowUi}
              renderTranslation={displayState.renderTranslation}
              renderRomanization={displayState.renderRomanization}
              onLayoutRect={handleLineLayoutRect}
              onPress={handleLinePress}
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

      {displayState.canToggleRomanization || displayState.canToggleTranslation ? (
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
});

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
    fontSize: 32,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#FFFFFF',
  },
  originalCompact: {
    fontSize: 23,
    lineHeight: 33,
    fontWeight: '800',
    letterSpacing: -0.3,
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
    minWidth: 38,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleChipActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
  },
  toggleChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.80)',
    fontVariant: ['tabular-nums'],
  },
  toggleChipTextActive: {
    color: '#0E1724',
  },
});

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { formatTimeMs } from '@/utils/time';

interface ProgressSliderProps {
  /** 可选外部受控值；省略时自动订阅独立 playbackClock，避免父页或主 Store 高频重渲染 */
  positionMs?: number;
  durationMs?: number;
  accentColor?: string;
  onSeek: (targetMs: number) => void;
  disabled?: boolean;
}

const THUMB_SIZE = 14;
const THUMB_HALF = THUMB_SIZE / 2;

/**
 * 静息极细、触控展开且零高频重绘的音乐进度条：
 * - 稳态播放：由独立 playbackClock 驱动 Animated.Value（120Hz 丝滑推进），仅整秒变化时才刷新时间文字（React 重渲染从 12.5 次/秒 → 1 次/秒）
 * - 拖拽态：轨道平滑微胀、圆点直接跟手 translateX（位置与缩放动画层分离，兼容 Android Fabric 零冲突）
 * - 松手态：短暂保持目标定位防回弹闪烁，待音频内核 seek 到位后无缝交接
 */
export const ProgressSlider = React.memo(function ProgressSlider({
  positionMs: propPos,
  durationMs: propDur,
  accentColor,
  onSeek,
  disabled = false,
}: ProgressSliderProps) {
  const initialClock = getPlaybackClock();
  const [trackWidth, setTrackWidth] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [displayPosSec, setDisplayPosSec] = useState(() =>
    Math.floor((propPos ?? initialClock.positionMs) / 1000)
  );
  const [displayDurSec, setDisplayDurSec] = useState(() =>
    Math.floor((propDur ?? initialClock.durationMs) / 1000)
  );

  const touchAreaRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const trackWidthRef = useRef(0);
  const trackPageXRef = useRef<number | null>(null);
  const grantXRef = useRef(0);
  const latestMsRef = useRef(0);
  const durationRef = useRef(propDur ?? initialClock.durationMs);
  const scrubbingRef = useRef(false);
  const pendingSeekMsRef = useRef<number | null>(null);
  const displayPosSecRef = useRef(displayPosSec);
  const displayDurSecRef = useRef(displayDurSec);
  const onSeekRef = useRef(onSeek);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  onSeekRef.current = onSeek;

  const progressRatioAnim = useRef(
    new Animated.Value(
      durationRef.current > 0
        ? Math.max(0, Math.min(1, (propPos ?? initialClock.positionMs) / durationRef.current))
        : 0
    )
  ).current;
  const expandAnim = useRef(new Animated.Value(0)).current;

  const applyVisualPosition = (posMs: number, durMs: number) => {
    const safeDur = Math.max(0, durMs);
    const safePos = Math.max(0, safeDur > 0 ? Math.min(posMs, safeDur) : posMs);
    durationRef.current = safeDur;
    const ratio = safeDur > 0 ? Math.max(0, Math.min(1, safePos / safeDur)) : 0;
    progressRatioAnim.setValue(ratio);

    const posSec = Math.floor(safePos / 1000);
    if (posSec !== displayPosSecRef.current) {
      displayPosSecRef.current = posSec;
      setDisplayPosSec(posSec);
    }
    const durSec = Math.floor(safeDur / 1000);
    if (durSec !== displayDurSecRef.current) {
      displayDurSecRef.current = durSec;
      setDisplayDurSec(durSec);
    }
  };

  useEffect(() => {
    Animated.spring(expandAnim, {
      toValue: isScrubbing ? 1 : 0,
      ...originMotion.tactileSpring,
    }).start();
  }, [isScrubbing, expandAnim]);

  useEffect(() => {
    if (propPos !== undefined && propDur !== undefined) {
      if (scrubbingRef.current) return;
      if (pendingSeekMsRef.current !== null && Math.abs(propPos - pendingSeekMsRef.current) < 1200) {
        pendingSeekMsRef.current = null;
        if (pendingTimerRef.current) {
          clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
      }
      if (pendingSeekMsRef.current === null) {
        applyVisualPosition(propPos, propDur);
      }
      return;
    }

    const syncFromClock = (posMs: number, durMs: number) => {
      if (scrubbingRef.current) return;
      if (pendingSeekMsRef.current !== null) {
        if (Math.abs(posMs - pendingSeekMsRef.current) < 1200) {
          pendingSeekMsRef.current = null;
          if (pendingTimerRef.current) {
            clearTimeout(pendingTimerRef.current);
            pendingTimerRef.current = null;
          }
        } else {
          return;
        }
      }
      applyVisualPosition(posMs, durMs);
    };

    const now = getPlaybackClock();
    syncFromClock(now.positionMs, now.durationMs);
    return subscribePlaybackClock((snap) => {
      syncFromClock(snap.positionMs, snap.durationMs);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propPos, propDur]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
    };
  }, []);

  const refreshTrackMetrics = () => {
    touchAreaRef.current?.measureInWindow((x, _y, w) => {
      if (Number.isFinite(x)) trackPageXRef.current = x;
      if (w > 0) {
        trackWidthRef.current = w;
        setTrackWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
      }
    });
  };

  const computeMsFromX = (x: number): number => {
    const width = trackWidthRef.current;
    const total = durationRef.current;
    if (width <= 0 || total <= 0) return 0;
    const clampedX = Math.max(0, Math.min(width, x));
    return Math.round((clampedX / width) * total);
  };

  const commitSeek = () => {
    const target = latestMsRef.current;
    scrubbingRef.current = false;
    setIsScrubbing(false);
    pendingSeekMsRef.current = target;
    applyVisualPosition(target, durationRef.current);
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      pendingSeekMsRef.current = null;
    }, 600);
    onSeekRef.current(target);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled && durationRef.current > 0,
        onStartShouldSetPanResponderCapture: () => !disabled && durationRef.current > 0,
        onMoveShouldSetPanResponder: () => !disabled && durationRef.current > 0,
        onMoveShouldSetPanResponderCapture: () => !disabled && durationRef.current > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          if (pendingTimerRef.current) {
            clearTimeout(pendingTimerRef.current);
            pendingTimerRef.current = null;
          }
          pendingSeekMsRef.current = null;
          scrubbingRef.current = true;
          setIsScrubbing(true);

          const { pageX, locationX } = evt.nativeEvent;
          const localX =
            trackPageXRef.current !== null && Number.isFinite(pageX)
              ? pageX - trackPageXRef.current
              : locationX;
          const clampedX = Math.max(0, Math.min(trackWidthRef.current, localX));
          grantXRef.current = clampedX;
          const next = computeMsFromX(clampedX);
          latestMsRef.current = next;
          applyVisualPosition(next, durationRef.current);
          refreshTrackMetrics();
        },
        onPanResponderMove: (evt, gesture) => {
          let localX: number;
          const moveX = gesture.moveX || evt.nativeEvent.pageX;
          if (trackPageXRef.current !== null && Number.isFinite(moveX) && moveX > 0) {
            localX = moveX - trackPageXRef.current;
          } else {
            localX = grantXRef.current + gesture.dx;
          }
          const next = computeMsFromX(localX);
          latestMsRef.current = next;
          applyVisualPosition(next, durationRef.current);
        },
        onPanResponderRelease: () => {
          commitSeek();
        },
        onPanResponderTerminate: () => {
          commitSeek();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [disabled]
  );

  const trackScaleY = useMemo(
    () =>
      expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 2.1],
      }),
    [expandAnim]
  );
  const thumbScale = useMemo(
    () =>
      expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.68, 1.18],
      }),
    [expandAnim]
  );
  const thumbOpacity = useMemo(
    () =>
      expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.65, 1],
      }),
    [expandAnim]
  );
  const fillTranslateX = useMemo(
    () =>
      progressRatioAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, trackWidth],
      }),
    [progressRatioAnim, trackWidth]
  );

  return (
    <View style={styles.container}>
      <View
        ref={touchAreaRef}
        collapsable={false}
        style={styles.touchArea}
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          trackWidthRef.current = width;
          setTrackWidth(width);
          refreshTrackMetrics();
        }}
        {...panResponder.panHandlers}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.trackBg,
            { transform: [{ scaleY: trackScaleY }] },
          ]}
        >
          {trackWidth > 0 ? (
            <Animated.View
              style={[
                styles.trackFill,
                {
                  width: trackWidth,
                  left: -trackWidth,
                  backgroundColor: accentColor || 'rgba(255, 255, 255, 0.92)',
                  transform: [{ translateX: fillTranslateX }],
                },
              ]}
            />
          ) : null}
        </Animated.View>

        {trackWidth > 0 ? (
          /* 外层 Animated.View 仅驱动 translateX 位移，内层 Animated.View 仅驱动 scale/opacity，100% 兼容 Android Fabric */
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumbAnchor,
              {
                left: -THUMB_HALF,
                transform: [{ translateX: fillTranslateX }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.thumb,
                {
                  opacity: thumbOpacity,
                  transform: [{ scale: thumbScale }],
                },
              ]}
            />
          </Animated.View>
        ) : null}
      </View>

      <View style={styles.timeRow}>
        <Text style={[styles.timeText, isScrubbing && styles.timeTextActive]}>
          {formatTimeMs(displayPosSec * 1000)}
        </Text>
        <Text style={[styles.timeText, isScrubbing && styles.timeTextActive]}>
          {formatTimeMs(displayDurSec * 1000)}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 2,
  },
  touchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    overflow: 'hidden',
    position: 'relative',
  },
  trackFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: theme.radius.pill,
  },
  thumbAnchor: {
    position: 'absolute',
    top: (36 - THUMB_SIZE) / 2,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_HALF,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    ...theme.typography.micro,
    color: 'rgba(255, 255, 255, 0.46)',
    fontVariant: ['tabular-nums'],
  },
  timeTextActive: {
    color: 'rgba(255, 255, 255, 0.92)',
  },
});

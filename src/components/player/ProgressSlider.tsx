import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { usePlayerStore } from '@/store/playerStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { formatTimeMs } from '@/utils/time';

interface ProgressSliderProps {
  /** 可选外部受控值；省略时自动订阅 playerStore，避免父页因 80ms 进度频繁重渲染 */
  positionMs?: number;
  durationMs?: number;
  accentColor?: string;
  onSeek: (targetMs: number) => void;
  disabled?: boolean;
}

const THUMB_SIZE = 14;
const THUMB_HALF = THUMB_SIZE / 2;

/**
 * 静息极细、触控展开且精准跟手的音乐进度条：
 * - 静息态：3px 极细流光线，淡雅小圆点轻伏轨道
 * - 拖拽态：轨道平滑微胀、滑块圆点放大并严格跟随手指移动（位置与原生缩放层分离，避免 Android Fabric transform 冲突）
 * - 松手态：短暂保持目标定位防回弹闪烁，待音频内核 seek 到位后无缝交接
 */
export const ProgressSlider = React.memo(function ProgressSlider({
  positionMs: propPos,
  durationMs: propDur,
  accentColor,
  onSeek,
  disabled = false,
}: ProgressSliderProps) {
  const storePos = usePlayerStore((s) => (propPos === undefined ? s.positionMs : 0));
  const storeDur = usePlayerStore((s) => (propDur === undefined ? s.durationMs : 0));
  const positionMs = propPos ?? storePos;
  const durationMs = propDur ?? storeDur;

  const [trackWidth, setTrackWidth] = useState(0);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [pendingSeekMs, setPendingSeekMs] = useState<number | null>(null);

  const touchAreaRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const trackWidthRef = useRef(0);
  const trackPageXRef = useRef<number | null>(null);
  const grantXRef = useRef(0);
  const latestMsRef = useRef(0);
  const durationRef = useRef(durationMs);
  const onSeekRef = useRef(onSeek);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  durationRef.current = durationMs;
  onSeekRef.current = onSeek;

  const isScrubbing = scrubMs !== null;
  const expandAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(expandAnim, {
      toValue: isScrubbing ? 1 : 0,
      ...originMotion.tactileSpring,
    }).start();
  }, [isScrubbing, expandAnim]);

  // 当播放器进度已接近 seek 目标时，立即释放松手防回弹锁
  useEffect(() => {
    if (pendingSeekMs === null) return;
    if (Math.abs(positionMs - pendingSeekMs) < 1200) {
      setPendingSeekMs(null);
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    }
  }, [positionMs, pendingSeekMs]);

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
    setScrubMs(null);
    setPendingSeekMs(target);
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      setPendingSeekMs(null);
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
          setPendingSeekMs(null);

          const { pageX, locationX } = evt.nativeEvent;
          const localX =
            trackPageXRef.current !== null && Number.isFinite(pageX)
              ? pageX - trackPageXRef.current
              : locationX;
          const clampedX = Math.max(0, Math.min(trackWidthRef.current, localX));
          grantXRef.current = clampedX;
          const next = computeMsFromX(clampedX);
          latestMsRef.current = next;
          setScrubMs(next);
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
          setScrubMs(next);
        },
        onPanResponderRelease: () => {
          commitSeek();
        },
        onPanResponderTerminate: () => {
          commitSeek();
        },
      }),
    [disabled]
  );

  const effectivePosition = scrubMs ?? pendingSeekMs ?? positionMs;
  const ratio =
    durationMs > 0 ? Math.max(0, Math.min(1, effectivePosition / durationMs)) : 0;
  const thumbLeft = trackWidth > 0 ? Math.max(0, Math.min(trackWidth, ratio * trackWidth)) : 0;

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
          <View
            style={[
              styles.trackFill,
              {
                width: `${ratio * 100}%`,
                backgroundColor: accentColor || 'rgba(255, 255, 255, 0.92)',
              },
            ]}
          />
        </Animated.View>

        {trackWidth > 0 ? (
          /* 外层纯 View 负责实时 left 坐标，内层 Animated.View 仅驱动原生 scale/opacity，彻底避免 Fabric 锁死位移 */
          <View
            pointerEvents="none"
            style={[
              styles.thumbAnchor,
              { left: thumbLeft - THUMB_HALF },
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
          </View>
        ) : null}
      </View>

      <View style={styles.timeRow}>
        <Text style={[styles.timeText, isScrubbing && styles.timeTextActive]}>
          {formatTimeMs(effectivePosition)}
        </Text>
        <Text style={[styles.timeText, isScrubbing && styles.timeTextActive]}>
          {formatTimeMs(durationMs)}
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
  },
  trackFill: {
    height: '100%',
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

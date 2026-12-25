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

/**
 * 静息极细、触控展开进度条：
 * - 静息态：2.5px 极细流光线，隐藏滑块圆点，克制无工具感
 * - 拖拽态：使用 grantX + gesture.dx 稳定偏移与终止锁，非线性弹簧平滑变粗至 ~5.8px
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
  const trackWidthRef = useRef(0);
  const grantXRef = useRef(0);
  const latestMsRef = useRef(0);
  const durationRef = useRef(durationMs);
  const onSeekRef = useRef(onSeek);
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

  const computeMsFromX = (x: number): number => {
    const width = trackWidthRef.current;
    const total = durationRef.current;
    if (width <= 0 || total <= 0) return 0;
    const clampedX = Math.max(0, Math.min(width, x));
    return Math.round((clampedX / width) * total);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled && durationRef.current > 0,
        onMoveShouldSetPanResponder: () => !disabled && durationRef.current > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const x = Math.max(0, Math.min(trackWidthRef.current, evt.nativeEvent.locationX));
          grantXRef.current = x;
          const next = computeMsFromX(x);
          latestMsRef.current = next;
          setScrubMs(next);
        },
        onPanResponderMove: (_, gesture) => {
          const next = computeMsFromX(grantXRef.current + gesture.dx);
          latestMsRef.current = next;
          setScrubMs(next);
        },
        onPanResponderRelease: () => {
          const target = latestMsRef.current;
          setScrubMs(null);
          onSeekRef.current(target);
        },
        onPanResponderTerminate: () => {
          const target = latestMsRef.current;
          setScrubMs(null);
          onSeekRef.current(target);
        },
      }),
    [disabled]
  );

  const effectivePosition = scrubMs ?? positionMs;
  const ratio =
    durationMs > 0 ? Math.max(0, Math.min(1, effectivePosition / durationMs)) : 0;
  const thumbLeft = trackWidth > 0 ? ratio * trackWidth : 0;

  const trackScaleY = useMemo(
    () =>
      expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 2.3],
      }),
    [expandAnim]
  );
  const thumbScale = useMemo(
    () =>
      expandAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.25, 1],
      }),
    [expandAnim]
  );

  return (
    <View style={styles.container}>
      <View
        style={styles.touchArea}
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          trackWidthRef.current = width;
          setTrackWidth(width);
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
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                opacity: expandAnim,
                transform: [
                  { translateX: thumbLeft - 6.5 },
                  { scale: thumbScale },
                ],
              },
            ]}
          />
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
    height: 34,
    justifyContent: 'center',
  },
  trackBg: {
    height: 2.5,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: theme.radius.pill,
  },
  thumb: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#FFFFFF',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    ...theme.typography.micro,
    color: 'rgba(255, 255, 255, 0.42)',
    fontVariant: ['tabular-nums'],
  },
  timeTextActive: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
});

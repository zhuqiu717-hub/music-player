import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import { originMotion } from '@/theme/motion';

interface LinearSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  accentColor: string;
  trackColor: string;
  disabled?: boolean;
  onChange?: (val: number) => void;
  onCommit: (val: number) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function quantize(v: number, min: number, max: number, step?: number): number {
  const clamped = clamp(v, min, max);
  if (!step || step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return clamp(Number(snapped.toFixed(4)), min, max);
}

/**
 * 线性可拖拽滑动条：
 * - 支持点按轨道任意位置直达、按住左右丝滑线性拖动；
 * - 拖拽时锁定水平手势（不与外层 ScrollView 冲突），轨道与滑块弹簧微胀反馈；
 * - 拖动过程实时回调 onChange（即时预览），松手回调 onCommit（持久化）。
 */
export function LinearSlider({
  value,
  min,
  max,
  step,
  accentColor,
  trackColor,
  disabled = false,
  onChange,
  onCommit,
}: LinearSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const trackWidthRef = useRef(0);
  const grantXRef = useRef(0);
  const latestValRef = useRef(value);
  const minRef = useRef(min);
  const maxRef = useRef(max);
  const stepRef = useRef(step);
  const onChangeRef = useRef(onChange);
  const onCommitRef = useRef(onCommit);

  minRef.current = min;
  maxRef.current = max;
  stepRef.current = step;
  onChangeRef.current = onChange;
  onCommitRef.current = onCommit;

  const activeScale = useRef(new Animated.Value(0)).current;

  const setActiveAnim = (active: boolean) => {
    Animated.spring(activeScale, {
      toValue: active ? 1 : 0,
      ...originMotion.tactileSpring,
    }).start();
  };

  const valueFromX = (x: number) => {
    const w = trackWidthRef.current;
    if (w <= 0) return minRef.current;
    const ratio = clamp(x / w, 0, 1);
    const raw = minRef.current + ratio * (maxRef.current - minRef.current);
    return quantize(raw, minRef.current, maxRef.current, stepRef.current);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: (_, g) =>
          !disabled && Math.abs(g.dx) > Math.abs(g.dy) * 0.6,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const x = clamp(evt.nativeEvent.locationX, 0, trackWidthRef.current);
          grantXRef.current = x;
          const next = valueFromX(x);
          latestValRef.current = next;
          setDragValue(next);
          setActiveAnim(true);
          onChangeRef.current?.(next);
        },
        onPanResponderMove: (_, gesture) => {
          const x = clamp(grantXRef.current + gesture.dx, 0, trackWidthRef.current);
          const next = valueFromX(x);
          if (next !== latestValRef.current) {
            latestValRef.current = next;
            setDragValue(next);
            onChangeRef.current?.(next);
          }
        },
        onPanResponderRelease: () => {
          const finalVal = latestValRef.current;
          setDragValue(null);
          setActiveAnim(false);
          onCommitRef.current(finalVal);
        },
        onPanResponderTerminate: () => {
          const finalVal = latestValRef.current;
          setDragValue(null);
          setActiveAnim(false);
          onCommitRef.current(finalVal);
        },
      }),
    [disabled]
  );

  const effective = dragValue ?? value;
  const span = max - min;
  const ratio = span > 0 ? clamp((effective - min) / span, 0, 1) : 0;
  const thumbLeft = trackWidth > 0 ? ratio * trackWidth : 0;

  const thumbScale = useMemo(
    () =>
      activeScale.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.24],
      }),
    [activeScale]
  );

  return (
    <View
      style={[styles.touchArea, disabled && styles.disabled]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        trackWidthRef.current = w;
        setTrackWidth(w);
      }}
      {...panResponder.panHandlers}
    >
      <View pointerEvents="none" style={[styles.track, { backgroundColor: trackColor }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${ratio * 100}%`,
              backgroundColor: accentColor,
            },
          ]}
        />
      </View>

      {trackWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: thumbLeft - 10,
              borderColor: accentColor,
              transform: [{ scale: thumbScale }],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  touchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  disabled: {
    opacity: 0.4,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 4,
    elevation: 3,
  },
});

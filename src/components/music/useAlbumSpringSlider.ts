import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture } from 'react-native-gesture-handler';
import {
  useAnimatedReaction,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  ALBUM_SPRING_SPEC,
  computeReleaseTarget,
  isSpringVisuallySettled,
  stepSpringFrame,
} from '@/components/music/album3dPhysics';
import { useUiStore } from '@/store/uiStore';

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

export interface UseAlbumSpringSliderOptions {
  /** 初始位置 */
  initialPos?: number;
  /** 总条目数 */
  itemCount: number;
  /** 是否有限边界（true: 端点 [-rubberBand, maxIndex + rubberBand] 橡皮筋；false: 无限循环） */
  finite: boolean;
  /** 有限列表最大位置（默认为 max(0, itemCount - 1)） */
  maxIndex?: number;
  /** 横拖多少 dp 对应滑动 1 张专辑 */
  dragUnit: number;
  /** 松手是否吸附整数位（Hero 与圆柱舞台 true；横放唱片堆 false 自由停稳） */
  snapToInteger?: boolean;
  /** 焦点索引取整方式（round 用于居中聚焦舞台，floor 用于唱片堆起始槽位） */
  focusMode?: 'round' | 'floor';
  /** 有限边界拖拽橡皮筋允许越界量（默认 0.35） */
  rubberBand?: number;
  /** 拖拽中弹簧参数（默认 stiffness=255, damping=27.5） */
  dragSpring?: SpringConfig;
  /** 松手归位弹簧参数（默认 stiffness=155, damping=22.5） */
  releaseSpring?: SpringConfig;
  /** 惯性系数（默认 0.14） */
  inertiaFactor?: number;
  /** 单次惯性投掷最大步数限幅（默认 2.5） */
  maxInertia?: number;
  /** 跨过整数位时是否触发轻触觉反馈（默认 true） */
  enableHaptics?: boolean;
  /** 仅当跨过整数位时触发的低频 JS 回调（用于标题、页码等轻量联动） */
  onFocusChange?: (nextFocus: number) => void;
  /** 仅当手指松开且弹簧彻底落定到最终专辑时触发一次（用于取色/切换背景等，滑动路过中间专辑绝不触发） */
  onSettle?: (settledFocus: number) => void;
  /** 滑动运动状态变化期间是否自动协同冻结底层流体背景（默认 true） */
  freezeAmbientDuringMotion?: boolean;
  /** 水平拖拽正式开始时的 JS 回调（如收起飞出态） */
  onDragStart?: () => void;
  /** 水平拖拽正式开始时的 UI 线程回调（必须为 worklet） */
  onDragStartWorklet?: () => void;
}

export interface AlbumSpringSliderController {
  pos: SharedValue<number>;
  targetPos: SharedValue<number>;
  vel: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  hasMoved: SharedValue<boolean>;
  panGesture: ReturnType<typeof Gesture.Pan>;
  scrollTo: (nextPos: number, immediate?: boolean, notifySettle?: boolean) => void;
  shiftBy: (delta: number) => void;
  jumpTo: (nextPos: number, notifySettle?: boolean) => void;
  wasRecentDrag: () => boolean;
}

function triggerSliderHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.selectionAsync();
  } catch {
    // 忽略不支持触觉反馈的设备
  }
}

/**
 * 全套专辑面统一底层 3D 物理滑动引擎（Reanimated UI 线程）：
 * - 双位置解耦（targetPos / pos / vel）+ useFrameCallback 二阶临界阻尼弹簧实时追随；
 * - 拖拽中（255 / 27.5）极低延迟跟手熨平采样抖动，松手归位（155 / 22.5 或唱片堆 170 / 24）干脆不晃荡；
 * - 静止后自动休眠 frameCallback（零后台唤醒耗电），触摸 onBegin 抢先唤醒零首帧延迟；
 * - 仅在跨过整数位时通过 scheduleOnRN 低频通知 React 并触发 Haptics.selectionAsync()。
 */
export function useAlbumSpringSlider({
  initialPos = 0,
  itemCount,
  finite,
  maxIndex,
  dragUnit,
  snapToInteger = true,
  focusMode = 'round',
  rubberBand = ALBUM_SPRING_SPEC.rubberBand,
  dragSpring = ALBUM_SPRING_SPEC.drag,
  releaseSpring = ALBUM_SPRING_SPEC.release,
  inertiaFactor = ALBUM_SPRING_SPEC.inertiaFactor,
  maxInertia = ALBUM_SPRING_SPEC.defaultMaxInertia,
  enableHaptics = true,
  onFocusChange,
  onSettle,
  freezeAmbientDuringMotion = true,
  onDragStart,
  onDragStartWorklet,
}: UseAlbumSpringSliderOptions): AlbumSpringSliderController {
  const resolvedMaxIdx = Math.max(0, maxIndex ?? Math.max(0, itemCount - 1));

  // 核心双位置状态 + 速度（全部驻留 UI 线程）
  const pos = useSharedValue(initialPos);
  const targetPos = useSharedValue(initialPos);
  const vel = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const hasMoved = useSharedValue(false);
  const startTarget = useSharedValue(initialPos);
  const wakeGen = useSharedValue(0);
  const loopSleeping = useSharedValue(true);
  const settleNotified = useSharedValue(true);

  // 将可变配置同步到 SharedValue，避免 frameCallback 频繁注销重建
  const itemCountSV = useSharedValue(itemCount);
  const finiteSV = useSharedValue(finite);
  const maxIdxSV = useSharedValue(resolvedMaxIdx);
  const dragUnitSV = useSharedValue(Math.max(36, dragUnit));
  const snapToIntegerSV = useSharedValue(snapToInteger);
  const focusFloorSV = useSharedValue(focusMode === 'floor');
  const rubberBandSV = useSharedValue(rubberBand);
  const dragStiffSV = useSharedValue(dragSpring.stiffness);
  const dragDampSV = useSharedValue(dragSpring.damping);
  const relStiffSV = useSharedValue(releaseSpring.stiffness);
  const relDampSV = useSharedValue(releaseSpring.damping);
  const inertiaFactorSV = useSharedValue(inertiaFactor);
  const maxInertiaSV = useSharedValue(maxInertia);

  useEffect(() => {
    itemCountSV.value = itemCount;
    finiteSV.value = finite;
    maxIdxSV.value = resolvedMaxIdx;
    dragUnitSV.value = Math.max(36, dragUnit);
    snapToIntegerSV.value = snapToInteger;
    focusFloorSV.value = focusMode === 'floor';
    rubberBandSV.value = rubberBand;
    dragStiffSV.value = dragSpring.stiffness;
    dragDampSV.value = dragSpring.damping;
    relStiffSV.value = releaseSpring.stiffness;
    relDampSV.value = releaseSpring.damping;
    inertiaFactorSV.value = inertiaFactor;
    maxInertiaSV.value = maxInertia;
  }, [
    itemCount,
    finite,
    resolvedMaxIdx,
    dragUnit,
    snapToInteger,
    focusMode,
    rubberBand,
    dragSpring.stiffness,
    dragSpring.damping,
    releaseSpring.stiffness,
    releaseSpring.damping,
    inertiaFactor,
    maxInertia,
    itemCountSV,
    finiteSV,
    maxIdxSV,
    dragUnitSV,
    snapToIntegerSV,
    focusFloorSV,
    rubberBandSV,
    dragStiffSV,
    dragDampSV,
    relStiffSV,
    relDampSV,
    inertiaFactorSV,
    maxInertiaSV,
  ]);

  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;
  const enableHapticsRef = useRef(enableHaptics);
  enableHapticsRef.current = enableHaptics;
  const lastDragEndTimeRef = useRef(0);
  const suppressNextHapticRef = useRef(false);
  const lastSettledFocusRef = useRef<number | null>(null);
  const freezeAmbientRef = useRef(freezeAmbientDuringMotion);
  freezeAmbientRef.current = freezeAmbientDuringMotion;
  const motionFrozenBySelfRef = useRef(false);

  const frameCallbackRef = useRef<{ setActive: (active: boolean) => void } | null>(null);

  const setSelfMotionFrozen = useCallback((frozen: boolean) => {
    if (!freezeAmbientRef.current) return;
    if (frozen && !motionFrozenBySelfRef.current) {
      motionFrozenBySelfRef.current = true;
      useUiStore.getState().beginMotionFreeze();
    } else if (!frozen && motionFrozenBySelfRef.current) {
      motionFrozenBySelfRef.current = false;
      useUiStore.getState().endMotionFreeze();
    }
  }, []);

  // 组件卸载时确保释放自身持有的运动冻结计数，防止泄漏
  useEffect(() => {
    return () => {
      if (motionFrozenBySelfRef.current) {
        motionFrozenBySelfRef.current = false;
        useUiStore.getState().endMotionFreeze();
      }
    };
  }, []);

  const wakeFrameLoop = useCallback(() => {
    setSelfMotionFrozen(true);
    frameCallbackRef.current?.setActive(true);
  }, [setSelfMotionFrozen]);

  const sleepFrameLoopIfStale = useCallback(
    (settledGen: number) => {
      if (
        settledGen === wakeGen.value &&
        !isDragging.value &&
        Math.abs(targetPos.value - pos.value) < ALBUM_SPRING_SPEC.settlePosEps * 2 &&
        Math.abs(vel.value) < ALBUM_SPRING_SPEC.settleVelEps * 2
      ) {
        frameCallbackRef.current?.setActive(false);
        setSelfMotionFrozen(false);
      }
    },
    [wakeGen, isDragging, targetPos, pos, vel, setSelfMotionFrozen]
  );

  const markDragEndedOnJS = useCallback(() => {
    lastDragEndTimeRef.current = Date.now();
  }, []);

  const notifyDragStartOnJS = useCallback(() => {
    onDragStartRef.current?.();
  }, []);

  const handleFocusStep = useCallback((nextFocus: number) => {
    onFocusChangeRef.current?.(nextFocus);
    if (suppressNextHapticRef.current) {
      suppressNextHapticRef.current = false;
      return;
    }
    if (enableHapticsRef.current) {
      triggerSliderHaptic();
    }
  }, []);

  const handleSettleOnJS = useCallback(
    (settledFocus: number) => {
      setSelfMotionFrozen(false);
      if (lastSettledFocusRef.current === settledFocus) return;
      lastSettledFocusRef.current = settledFocus;
      onSettleRef.current?.(settledFocus);
    },
    [setSelfMotionFrozen]
  );

  // UI 线程二阶弹簧追随积分器：空闲时自动暂停，触摸或命令时即时唤醒
  const frameCallback = useFrameCallback(
    (frameInfo) => {
      'worklet';
      const rawMs = frameInfo.timeSincePreviousFrame;
      // 刚唤醒首帧可能为 null 或间隔过大，兜底为 16.67ms 防止首帧跳变
      const dtSec =
        rawMs === null || rawMs <= 0 || rawMs > 100
          ? 1 / 60
          : rawMs / 1000;

      const dragging = isDragging.value;
      const stiffness = dragging ? dragStiffSV.value : relStiffSV.value;
      const damping = dragging ? dragDampSV.value : relDampSV.value;

      const res = stepSpringFrame(
        pos.value,
        targetPos.value,
        vel.value,
        dtSec,
        stiffness,
        damping,
        dragging
      );

      pos.value = res.pos;
      vel.value = res.vel;

      // 仅当手指已松开且弹簧逼近最终静止位时触发一次 onSettle，中间路过的专辑绝不触发取色
      if (
        !settleNotified.value &&
        (res.settled ||
          isSpringVisuallySettled(res.pos, targetPos.value, res.vel, dragging))
      ) {
        settleNotified.value = true;
        const rawFinal = focusFloorSV.value
          ? Math.floor(targetPos.value)
          : Math.round(targetPos.value);
        const finalFocus = finiteSV.value
          ? Math.max(0, Math.min(maxIdxSV.value, rawFinal))
          : rawFinal;
        scheduleOnRN(handleSettleOnJS, finalFocus);
      }

      if (res.settled && !loopSleeping.value) {
        loopSleeping.value = true;
        const gen = wakeGen.value;
        scheduleOnRN(sleepFrameLoopIfStale, gen);
      }
    },
    false
  );

  frameCallbackRef.current = frameCallback;

  // 仅当跨过整数位时通知 JS 更新焦点信息 + 轻触觉反馈
  useAnimatedReaction(
    () => {
      const raw = focusFloorSV.value
        ? Math.floor(pos.value)
        : Math.round(pos.value);
      if (finiteSV.value) {
        return Math.max(0, Math.min(maxIdxSV.value, raw));
      }
      return raw;
    },
    (curr, prev) => {
      if (prev !== null && curr !== prev) {
        scheduleOnRN(handleFocusStep, curr);
      }
    },
    [handleFocusStep]
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onBegin(() => {
          'worklet';
          hasMoved.value = false;
          loopSleeping.value = false;
          wakeGen.value += 1;
          scheduleOnRN(wakeFrameLoop);
        })
        .onStart(() => {
          'worklet';
          isDragging.value = true;
          hasMoved.value = false;
          loopSleeping.value = false;
          settleNotified.value = false;
          startTarget.value = targetPos.value;
          wakeGen.value += 1;
          scheduleOnRN(wakeFrameLoop);
          if (onDragStartWorklet) {
            onDragStartWorklet();
          }
          scheduleOnRN(notifyDragStartOnJS);
        })
        .onUpdate((e) => {
          'worklet';
          if (!hasMoved.value && Math.abs(e.translationX) > ALBUM_SPRING_SPEC.moveThresholdDp) {
            hasMoved.value = true;
          }

          const unit = dragUnitSV.value;
          const count = itemCountSV.value;
          const maxIdx = maxIdxSV.value;

          if (count <= 1 || (finiteSV.value && maxIdx <= 0)) {
            const resist = (-e.translationX / Math.max(80, unit)) * 0.16;
            targetPos.value = Math.max(-0.22, Math.min(0.22, resist));
            return;
          }

          const rawTarget = startTarget.value - e.translationX / unit;
          if (finiteSV.value) {
            const rb = rubberBandSV.value;
            targetPos.value = Math.max(-rb, Math.min(maxIdx + rb, rawTarget));
          } else {
            targetPos.value = rawTarget;
          }
        })
        .onEnd((e) => {
          'worklet';
          isDragging.value = false;
          const moved = hasMoved.value;
          const count = itemCountSV.value;
          const maxIdx = maxIdxSV.value;

          if (moved) {
            scheduleOnRN(markDragEndedOnJS);
          }

          if (count <= 1 || (finiteSV.value && maxIdx <= 0)) {
            targetPos.value = 0;
            loopSleeping.value = false;
            wakeGen.value += 1;
            scheduleOnRN(wakeFrameLoop);
            return;
          }

          if (moved) {
            targetPos.value = computeReleaseTarget(
              targetPos.value,
              e.velocityX,
              dragUnitSV.value,
              {
                finite: finiteSV.value,
                maxIdx,
                snapToInteger: snapToIntegerSV.value,
                inertiaFactor: inertiaFactorSV.value,
                maxInertia: maxInertiaSV.value,
              }
            );
          } else if (finiteSV.value) {
            targetPos.value = Math.max(0, Math.min(maxIdx, targetPos.value));
          }

          loopSleeping.value = false;
          wakeGen.value += 1;
          scheduleOnRN(wakeFrameLoop);
        })
        .onFinalize(() => {
          'worklet';
          if (isDragging.value) {
            isDragging.value = false;
            if (finiteSV.value) {
              const clamped = Math.max(
                0,
                Math.min(
                  maxIdxSV.value,
                  snapToIntegerSV.value
                    ? Math.round(targetPos.value)
                    : targetPos.value
                )
              );
              targetPos.value = clamped;
            } else if (snapToIntegerSV.value) {
              targetPos.value = Math.round(targetPos.value);
            }
          }
          loopSleeping.value = false;
          wakeGen.value += 1;
          scheduleOnRN(wakeFrameLoop);
        }),
    [
      hasMoved,
      loopSleeping,
      settleNotified,
      wakeGen,
      wakeFrameLoop,
      isDragging,
      startTarget,
      targetPos,
      onDragStartWorklet,
      notifyDragStartOnJS,
      dragUnitSV,
      itemCountSV,
      maxIdxSV,
      finiteSV,
      rubberBandSV,
      markDragEndedOnJS,
      snapToIntegerSV,
      inertiaFactorSV,
      maxInertiaSV,
    ]
  );

  const scrollTo = useCallback(
    (nextPos: number, immediate = false, notifySettle = true) => {
      const target = finite
        ? Math.max(0, Math.min(resolvedMaxIdx, nextPos))
        : nextPos;
      if (immediate) {
        suppressNextHapticRef.current = true;
        targetPos.value = target;
        pos.value = target;
        vel.value = 0;
        loopSleeping.value = true;
        settleNotified.value = true;
        wakeGen.value += 1;
        frameCallbackRef.current?.setActive(false);
        setSelfMotionFrozen(false);
        if (notifySettle) {
          const rawFinal = focusMode === 'floor' ? Math.floor(target) : Math.round(target);
          const finalFocus = finite
            ? Math.max(0, Math.min(resolvedMaxIdx, rawFinal))
            : rawFinal;
          lastSettledFocusRef.current = finalFocus;
          onSettleRef.current?.(finalFocus);
        }
        return;
      }
      targetPos.value = target;
      loopSleeping.value = false;
      settleNotified.value = false;
      wakeGen.value += 1;
      setSelfMotionFrozen(true);
      frameCallbackRef.current?.setActive(true);
    },
    [
      finite,
      focusMode,
      resolvedMaxIdx,
      targetPos,
      pos,
      vel,
      loopSleeping,
      settleNotified,
      wakeGen,
      setSelfMotionFrozen,
    ]
  );

  const shiftBy = useCallback(
    (delta: number) => {
      const base = snapToInteger ? Math.round(targetPos.value) : targetPos.value;
      scrollTo(base + delta, false);
    },
    [snapToInteger, targetPos, scrollTo]
  );

  const jumpTo = useCallback(
    (nextPos: number, notifySettle = true) => {
      scrollTo(nextPos, true, notifySettle);
    },
    [scrollTo]
  );

  const wasRecentDrag = useCallback(() => {
    return Date.now() - lastDragEndTimeRef.current < 160;
  }, []);

  return {
    pos,
    targetPos,
    vel,
    isDragging,
    hasMoved,
    panGesture,
    scrollTo,
    shiftBy,
    jumpTo,
    wasRecentDrag,
  };
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AuroraGlassOverlay } from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import {
  ALBUM_SPRING_SPEC,
  RACK_SPEC,
  computeRackLayout,
  computeRackSleeveTransform,
} from '@/components/music/album3dPhysics';
import { useAlbumSpringSlider } from '@/components/music/useAlbumSpringSlider';
import { useResponsive } from '@/hooks/useResponsive';
import { useSettingsStore } from '@/store/settingsStore';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';
import { prefetchCoverUrls } from '@/utils/coverPrefetch';

function triggerRackHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.selectionAsync();
  } catch {
    // 忽略不支持触觉反馈的设备
  }
}

export interface RackDisplayItem {
  key: string;
  title: string;
  subtitle: string;
  coverUrl?: string;
  actionIndex: number;
}

export interface RackPreviewItem {
  key: string;
  title: string;
  subtitle: string;
  index: number;
}

interface RackSleeveCardProps {
  idx: number;
  item: RackDisplayItem;
  scrollPos: SharedValue<number>;
  flyingIdxSV: SharedValue<number>;
  flyProgress: SharedValue<number>;
  visibleCount: number;
  stepX: number;
  cardSize: number;
  isFlying: boolean;
  isDark: boolean;
  accentColor: string;
  onPressSleeve: (idx: number, actionIndex: number) => void;
}

/**
 * 有限列表虚拟窗口中的单张横放 3D 黑胶唱片封套（外/内双层彻底隔离）：
 * - 外层 Animated.View：仅负责 scrollPos 水平队列排布、邻卡物理让位（-16 / +38dp）、退场淡隐与 zIndex；
 * - 内层 Animated.View（Flyer）：负责默认斜立姿态（perspective 1000 / rotateY -26deg / rotateX 5deg）与
 *   飞出凌空抽出（translateY -30dp / 精确反旋 +26deg,-5deg 摆正 / scale 1.18），避免 RN 嵌套二次投影失真；
 * - React key 绑定绝对索引 idx，横滑时已可见卡片零卸载零闪屏。
 */
const RackSleeveCard = React.memo(function RackSleeveCard({
  idx,
  item,
  scrollPos,
  flyingIdxSV,
  flyProgress,
  visibleCount,
  stepX,
  cardSize,
  isFlying,
  isDark,
  accentColor,
  onPressSleeve,
}: RackSleeveCardProps) {
  // 外层：纯粹负责 pos 水平排布 + 邻卡让位 + 层级
  const outerStyle = useAnimatedStyle(() => {
    const rel = idx - scrollPos.value;
    const tf = computeRackSleeveTransform(rel, idx, -1, visibleCount, stepX);

    const activeFly = flyingIdxSV.value;
    const flyP = flyProgress.value;
    const isSelfFlying = activeFly === idx;

    let pushAway = 0;
    if (activeFly >= 0 && !isSelfFlying) {
      pushAway =
        (idx < activeFly
          ? RACK_SPEC.neighborPushLeft
          : RACK_SPEC.neighborPushRight) * flyP;
    }

    const zIndex = isSelfFlying && flyP > 0.05 ? RACK_SPEC.flyZIndex : tf.zIndex;

    return {
      opacity: isSelfFlying ? 1 : tf.opacity,
      zIndex,
      transform: [{ translateX: tf.tx + pushAway }, { translateY: tf.ty }],
    };
  }, [idx, visibleCount, stepX]);

  // 内层 Flyer：轻量化直算 3D 斜立姿态与飞出反旋弹跳（免重复调用完整变换函数）
  const flyerStyle = useAnimatedStyle(() => {
    const rel = idx - scrollPos.value;
    const isSelfFlying = flyingIdxSV.value === idx;
    const selfP = isSelfFlying ? flyProgress.value : 0;

    let baseRotY: number = RACK_SPEC.defaultRotateYDeg;
    let baseScale = 1;
    if (rel < 0) {
      const out = Math.min(2.2, -rel);
      baseRotY = RACK_SPEC.defaultRotateYDeg - out * 16;
      baseScale = Math.max(0.84, 1 - out * 0.08);
    } else if (rel > visibleCount - 1) {
      const enter = rel - (visibleCount - 1);
      baseScale = Math.max(0.86, 1 - enter * 0.07);
    }

    const rotY = baseRotY + RACK_SPEC.flyCounterRotateYDeg * selfP;
    const rotX = RACK_SPEC.defaultRotateXDeg + RACK_SPEC.flyCounterRotateXDeg * selfP;
    const ty = selfP * RACK_SPEC.flyTranslateY;
    const scale = baseScale * (1 + selfP * (RACK_SPEC.flyScale - 1));

    return {
      transform: [
        { perspective: RACK_SPEC.perspective },
        { translateY: ty },
        { rotateY: `${rotY}deg` },
        { rotateX: `${rotX}deg` },
        { scale },
      ],
    };
  }, [idx, visibleCount]);

  // 纯线性直算景深压暗遮罩（零离屏模糊图开销，免重复完整矩阵计算）
  const dimStyle = useAnimatedStyle(() => {
    const rel = idx - scrollPos.value;
    const activeFly = flyingIdxSV.value;
    if (activeFly === idx) {
      return { opacity: 0 };
    }
    let dimOpacity = 0;
    if (rel < 0) {
      const out = Math.min(2.2, -rel);
      dimOpacity = Math.min(0.32, 0.12 + out * 0.12);
    } else if (rel > visibleCount - 1) {
      dimOpacity = 0.28;
    } else if (activeFly >= 0) {
      dimOpacity = 0.22;
    } else {
      dimOpacity = Math.min(0.28, Math.max(0, rel - 5) * 0.08);
    }
    return { opacity: dimOpacity };
  }, [idx, visibleCount]);

  const flyOverlayStyle = useAnimatedStyle(
    () => ({
      opacity: flyingIdxSV.value === idx ? flyProgress.value : 0,
    }),
    [idx]
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.sleeveSlotAnchor,
        {
          width: cardSize,
          height: cardSize,
        },
        outerStyle,
      ]}
    >
      <Animated.View style={flyerStyle}>
        <Pressable
          onPress={() => onPressSleeve(idx, item.actionIndex)}
          style={[
            styles.sleevePressable,
            {
              width: cardSize,
              height: cardSize,
              borderRadius: RACK_SPEC.cardRadius,
            },
            isFlying && {
              shadowColor: accentColor,
              shadowOpacity: 0.55,
              shadowRadius: 16,
            },
          ]}
        >
          {/* 右侧轻量方向投影条：在 Android 零 elevation 下还原立体黑胶层叠分离阴影 */}
          {!isFlying ? (
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(0, 0, 0, 0.46)', 'rgba(0, 0, 0, 0.14)', 'rgba(0, 0, 0, 0)']}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.sleeveCastShadowRight}
            />
          ) : null}

          <View
            style={[
              styles.sleeveClip,
              {
                width: cardSize,
                height: cardSize,
                borderRadius: RACK_SPEC.cardRadius,
              },
            ]}
          >
            <CoverArtwork
              uri={item.coverUrl}
              size={cardSize}
              borderRadius={RACK_SPEC.cardRadius}
              dark={isDark}
              fadeDuration={0}
              maxPixelSize={300}
            />

            {/* 斜插景深压暗遮罩（飞出时自动归零变最亮） */}
            <Animated.View
              pointerEvents="none"
              style={[styles.sleeveDimOverlay, dimStyle]}
            />

            {/* 仅在飞出态挂载极光光晕 + 中心播放圆钮 + 底部歌名浮签，静默槽位零多余渐变开销 */}
            {isFlying ? (
              <Animated.View
                pointerEvents="none"
                style={[styles.flyHighlightLayer, flyOverlayStyle]}
              >
                <LinearGradient
                  colors={[
                    'rgba(255, 255, 255, 0.24)',
                    'rgba(255, 255, 255, 0.04)',
                    'rgba(8, 12, 22, 0.62)',
                  ]}
                  locations={[0, 0.48, 1]}
                  start={{ x: 0.1, y: 0 }}
                  end={{ x: 0.85, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.flyPlayDot}>
                  <Ionicons name="play" size={14} color="#0B0E14" style={{ marginLeft: 2 }} />
                </View>
                <View style={styles.flyCaptionWrap}>
                  <Text style={styles.flyCaptionTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>
              </Animated.View>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
});

interface RackSummaryCardProps {
  title: string;
  countText: string;
  activeEntry: RackDisplayItem | null;
  previewSource: RackPreviewItem[];
  isFlyingActive: boolean;
  isWideRack: boolean;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  auroraGlowUi: boolean;
  fontScale: number;
  onActivateItem: (actionIndex: number) => void;
  onOpenAll?: () => void;
}

/**
 * 独立记忆化摘要玻璃卡：与高频横滑槽位池解耦，快甩翻阅期间不拖累主线程。
 */
const RackSummaryCard = React.memo(function RackSummaryCard({
  title,
  countText,
  activeEntry,
  previewSource,
  isFlyingActive,
  isWideRack,
  primaryCtaLabel,
  secondaryCtaLabel,
  auroraGlowUi,
  fontScale,
  onActivateItem,
  onOpenAll,
}: RackSummaryCardProps) {
  const { colors } = useThemeColors();
  const anchorActionIdx = activeEntry?.actionIndex ?? 0;
  const previewStart = Math.min(
    Math.max(0, previewSource.length - 4),
    anchorActionIdx
  );
  const previewItems = previewSource.slice(previewStart, previewStart + 4);

  return (
    <View
      style={[
        styles.summaryGlassCard,
        isWideRack && styles.summaryGlassCardWide,
        {
          backgroundColor: colors.isDark
            ? 'rgba(16, 21, 34, 0.56)'
            : 'rgba(255, 255, 255, 0.66)',
        },
      ]}
    >
      <AuroraGlassOverlay
        enabled={auroraGlowUi}
        variant="frost"
        borderRadius={20}
        subtle
      />

      <View style={styles.summaryHead}>
        <Text
          style={[
            styles.summaryTitle,
            {
              color: colors.textPrimary,
              fontSize: scaledFont(15, fontScale),
            },
          ]}
          numberOfLines={1}
        >
          {activeEntry ? activeEntry.title : title}
        </Text>
        <Text
          style={[
            styles.summarySub,
            {
              color: colors.textMuted,
              fontSize: scaledFont(12, fontScale),
            },
          ]}
          numberOfLines={1}
        >
          {activeEntry ? activeEntry.subtitle : countText}
        </Text>
      </View>

      <View style={styles.previewList}>
        {previewItems.map((it, i) => {
          const displayIdx = previewStart + i;
          const isSelectedRow = it.index === anchorActionIdx && isFlyingActive;
          return (
            <Pressable
              key={it.key}
              onPress={() => onActivateItem(it.index)}
              style={({ pressed }) => [
                styles.previewRow,
                isSelectedRow && { backgroundColor: colors.accentSoft },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text
                style={[
                  styles.previewNum,
                  { color: isSelectedRow ? colors.accent : colors.textMuted },
                ]}
              >
                {String(displayIdx + 1).padStart(2, '0')}
              </Text>
              <Text
                style={[
                  styles.previewName,
                  {
                    color: isSelectedRow ? colors.accent : colors.textPrimary,
                    fontSize: scaledFont(13, fontScale),
                  },
                ]}
                numberOfLines={1}
              >
                {it.title}
              </Text>
              <Text
                style={[
                  styles.previewArtist,
                  {
                    color: colors.textMuted,
                    fontSize: scaledFont(11.5, fontScale),
                  },
                ]}
                numberOfLines={1}
              >
                {it.subtitle}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.ctaRow}>
        <Pressable
          onPress={() => onActivateItem(anchorActionIdx)}
          style={({ pressed }) => [
            styles.primaryPill,
            { backgroundColor: colors.accent },
            pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
          ]}
        >
          <Ionicons
            name="play"
            size={13}
            color={colors.accentForeground}
            style={{ marginLeft: 1 }}
          />
          <Text
            style={[styles.primaryPillText, { color: colors.accentForeground }]}
          >
            {primaryCtaLabel}
          </Text>
        </Pressable>

        {onOpenAll ? (
          <Pressable
            onPress={onOpenAll}
            style={({ pressed }) => [
              styles.ghostPill,
              { backgroundColor: colors.surfaceMuted },
              pressed && { opacity: 0.82, transform: [{ scale: 0.97 }] },
            ]}
          >
            <Ionicons name="layers-outline" size={13} color={colors.textPrimary} />
            <Text style={[styles.ghostPillText, { color: colors.textPrimary }]}>
              {secondaryCtaLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

export interface HorizontalRackCoreProps {
  title: string;
  enLabel: string;
  countText: string;
  entries: RackDisplayItem[];
  previewSource: RackPreviewItem[];
  primaryCtaLabel?: string;
  secondaryCtaLabel?: string;
  headerExtra?: React.ReactNode;
  onActivateItem: (actionIndex: number) => void;
  onOpenAll?: () => void;
}

/**
 * 通用横放可滑动飞出 3D 专辑堆（支持歌曲队列与歌单/专辑合集）：
 * - 手势横滑推拉（stiffness=170, damping=24）+ 垂直滑动绝不拦截页面 ScrollView；
 * - 轻点抽出飞出（-30dp / 反旋摆正 / scale 1.18 / 邻卡左 -16dp 右 +38dp 让位），再点起播；
 * - 长按唱片堆并横向拖动掠过时随手指实时抽出预览 + 轻触觉反馈；
 * - 手机竖屏采用「上 3D 唱片堆 + 下无边框极光玻璃摘要条」，平板宽屏采用左右双栏。
 */
export const HorizontalRackCore = React.memo(function HorizontalRackCore({
  title,
  enLabel,
  countText,
  entries,
  previewSource,
  primaryCtaLabel = '立即播放',
  secondaryCtaLabel = '3D 选歌',
  headerExtra,
  onActivateItem,
  onOpenAll,
}: HorizontalRackCoreProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const { width: viewportW, isTablet } = useResponsive();
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);

  const isWideRack = isTablet && viewportW >= 820;
  const isPhone = !isTablet;
  const [measuredWidth, setMeasuredWidth] = useState(0);

  const availableStageWidth = useMemo(() => {
    if (measuredWidth > 0) {
      return isWideRack ? Math.round(measuredWidth * 0.6) : measuredWidth;
    }
    return isWideRack ? Math.round((viewportW - 140) * 0.6) : viewportW - 32;
  }, [measuredWidth, isWideRack, viewportW]);

  const layout = useMemo(
    () => computeRackLayout(availableStageWidth, isPhone),
    [availableStageWidth, isPhone]
  );

  const maxScroll = Math.max(0, entries.length - layout.visibleCount);
  const flyingIdxSV = useSharedValue(-1);
  const flyProgress = useSharedValue(0);

  const [windowStart, setWindowStart] = useState(0);
  const [summaryStart, setSummaryStart] = useState(0);
  const [flyingIdx, setFlyingIdx] = useState<number | null>(null);
  const windowStartRef = useRef(0);
  const flyingIdxRef = useRef<number | null>(null);
  windowStartRef.current = windowStart;
  flyingIdxRef.current = flyingIdx;

  // 驱动单一 rack 级抽出/让位弹簧（0 = 静默斜插，1 = 飞出展示）；切换不同卡片时重新弹起
  useEffect(() => {
    if (flyingIdx !== null) {
      flyProgress.value = 0;
      flyProgress.value = withSpring(1, RACK_SPEC.flySpring);
    } else {
      flyProgress.value = withSpring(0, RACK_SPEC.flySpring);
    }
  }, [flyingIdx, flyProgress]);

  const syncWindowStart = useCallback((nextStart: number) => {
    if (nextStart === windowStartRef.current) return;
    windowStartRef.current = nextStart;
    setWindowStart(nextStart);
  }, []);

  // 底部 4 行玻璃摘要条仅在唱片堆彻底滑稳后一次性刷新，拖滑途中零重渲
  const syncSettledSummary = useCallback((settledStart: number) => {
    setSummaryStart(settledStart);
  }, []);

  // 随滑动窗口步进由近到远超前预加载右侧 16 张 + 左侧 8 张封套（共 24 张，300px 极速档位）
  useEffect(() => {
    if (entries.length <= layout.visibleCount) return;
    const upcoming: Array<string | undefined> = [];
    const rightStart = windowStart + layout.visibleCount;
    for (let i = 0; i < 16; i += 1) {
      upcoming.push(entries[rightStart + i]?.coverUrl);
      if (i < 8) {
        upcoming.push(entries[windowStart - 1 - i]?.coverUrl);
      }
    }
    prefetchCoverUrls(upcoming, layout.cardSize, 300, 24);
  }, [windowStart, entries, layout.visibleCount, layout.cardSize]);

  const syncScrubFlying = useCallback((nextIdx: number) => {
    if (nextIdx === flyingIdxRef.current) return;
    flyingIdxRef.current = nextIdx;
    setFlyingIdx(nextIdx);
    triggerRackHaptic();
  }, []);

  const clearFlyingFromWorklet = useCallback(() => {
    if (flyingIdxRef.current === null) return;
    flyingIdxRef.current = null;
    setFlyingIdx(null);
  }, []);

  const handleDragStartWorklet = useCallback(() => {
    'worklet';
    if (flyingIdxSV.value >= 0) {
      flyingIdxSV.value = -1;
      flyProgress.value = withSpring(0, RACK_SPEC.flySpring);
    }
  }, [flyingIdxSV, flyProgress]);

  const stepX = layout.stepX;
  const totalCount = entries.length;

  // 统一底层双位置物理引擎（有限列表自由停稳，stiffness=170, damping=24，橡皮筋 ±0.35）
  const slider = useAlbumSpringSlider({
    initialPos: 0,
    itemCount: totalCount,
    finite: true,
    maxIndex: maxScroll,
    dragUnit: Math.max(46, stepX),
    snapToInteger: false,
    focusMode: 'floor',
    rubberBand: ALBUM_SPRING_SPEC.rubberBand,
    dragSpring: RACK_SPEC.dragSpring,
    releaseSpring: RACK_SPEC.scrollSpring,
    inertiaFactor: 0.16,
    maxInertia: ALBUM_SPRING_SPEC.rackMaxInertia,
    enableHaptics: false,
    onFocusChange: syncWindowStart,
    onSettle: syncSettledSummary,
    onDragStart: clearFlyingFromWorklet,
    onDragStartWorklet: handleDragStartWorklet,
  });

  const { pos: scrollPos, panGesture, scrollTo, wasRecentDrag } = slider;

  // 当数据缩短时安全夹紧 scrollPos 与 flyingIdx
  useEffect(() => {
    if (scrollPos.value > maxScroll) {
      scrollTo(maxScroll);
    }
    if (flyingIdxRef.current !== null && flyingIdxRef.current >= entries.length) {
      flyingIdxRef.current = null;
      flyingIdxSV.value = -1;
      setFlyingIdx(null);
    }
  }, [maxScroll, entries.length, scrollPos, scrollTo, flyingIdxSV]);

  // 长按唱片堆并横向拖动掠过：随手指位置实时抽出对应唱片预览 + 轻震动反馈
  const scrubGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(260)
        .onStart((e) => {
          'worklet';
          if (totalCount <= 0) return;
          const relIdx = Math.floor((e.x - 12) / Math.max(36, stepX));
          const hit = Math.max(
            0,
            Math.min(totalCount - 1, Math.round(scrollPos.value) + relIdx)
          );
          flyingIdxSV.value = hit;
          flyProgress.value = withSpring(1, RACK_SPEC.flySpring);
          scheduleOnRN(syncScrubFlying, hit);
        })
        .onUpdate((e) => {
          'worklet';
          if (totalCount <= 0) return;
          const relIdx = Math.floor((e.x - 12) / Math.max(36, stepX));
          const hit = Math.max(
            0,
            Math.min(totalCount - 1, Math.round(scrollPos.value) + relIdx)
          );
          if (hit !== flyingIdxSV.value) {
            flyingIdxSV.value = hit;
            scheduleOnRN(syncScrubFlying, hit);
          }
        }),
    [totalCount, stepX, scrollPos, flyingIdxSV, flyProgress, syncScrubFlying]
  );

  const composedGesture = useMemo(
    () => Gesture.Race(scrubGesture, panGesture),
    [scrubGesture, panGesture]
  );

  const handlePressSleeve = useCallback(
    (idx: number, actionIndex: number) => {
      if (wasRecentDrag()) return;
      if (flyingIdxRef.current === idx) {
        onActivateItem(actionIndex);
        return;
      }
      flyingIdxRef.current = idx;
      flyingIdxSV.value = idx;
      setFlyingIdx(idx);
      triggerRackHaptic();
    },
    [wasRecentDrag, flyingIdxSV, onActivateItem]
  );

  // 有限列表虚拟窗口 [windowStart - 2 .. windowStart + visibleCount + 2]，key 严格绑定绝对索引 idx
  const visibleEntries = useMemo(() => {
    const start = Math.max(0, windowStart - 2);
    const end = Math.min(entries.length - 1, windowStart + layout.visibleCount + 2);
    const out: Array<{ idx: number; item: RackDisplayItem }> = [];
    for (let i = start; i <= end; i += 1) {
      out.push({ idx: i, item: entries[i] });
    }
    return out;
  }, [entries, windowStart, layout.visibleCount]);

  const activeEntry =
    flyingIdx !== null
      ? (entries[flyingIdx] ?? entries[summaryStart] ?? entries[0] ?? null)
      : (entries[summaryStart] ?? entries[0] ?? null);

  const rangeStart = entries.length > 0 ? Math.min(entries.length, windowStart + 1) : 0;
  const rangeEnd =
    entries.length > 0
      ? Math.min(entries.length, windowStart + layout.visibleCount)
      : 0;

  if (entries.length === 0) return null;

  return (
    <View
      style={styles.sectionWrap}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && Math.abs(w - measuredWidth) > 2) {
          setMeasuredWidth(w);
        }
      }}
    >
      {/* 分区标题栏 */}
      <View style={styles.sectionHeader}>
        <View style={styles.headerTitleGroup}>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          <View
            style={[
              styles.countChip,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Text style={[styles.countChipText, { color: colors.textSecondary }]}>
              {countText}
            </Text>
          </View>
          <Text
            style={[
              styles.enLabel,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(15, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {enLabel}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {headerExtra}
          {onOpenAll ? (
            <Pressable
              onPress={onOpenAll}
              style={({ pressed }) => [
                styles.allLinkBtn,
                { backgroundColor: colors.surfaceMuted },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={[styles.allLinkText, { color: colors.textSecondary }]}>
                全部
              </Text>
              <Ionicons name="chevron-forward" size={13} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* 主体：手机上下排布，平板宽屏左右双栏 */}
      <View style={[styles.bodyRow, !isWideRack && styles.bodyColumn]}>
        {/* 3D 横放黑胶唱片堆（顶部预留 40dp 飞出净空且 overflow: visible） */}
        <View style={[styles.rackStageCol, isWideRack && styles.rackStageColWide]}>
          <GestureDetector gesture={composedGesture}>
            <View
              style={[
                styles.rackViewport,
                {
                  height: layout.stageHeight,
                  paddingTop: layout.topClearance,
                },
              ]}
            >
              {visibleEntries.map(({ idx, item }) => (
                <RackSleeveCard
                  key={`rack-idx-${idx}-${item.key}`}
                  idx={idx}
                  item={item}
                  scrollPos={scrollPos}
                  flyingIdxSV={flyingIdxSV}
                  flyProgress={flyProgress}
                  visibleCount={layout.visibleCount}
                  stepX={layout.stepX}
                  cardSize={layout.cardSize}
                  isFlying={flyingIdx === idx}
                  isDark={colors.isDark}
                  accentColor={colors.accent}
                  onPressSleeve={handlePressSleeve}
                />
              ))}
            </View>
          </GestureDetector>

          <Text style={[styles.scrollHintText, { color: colors.textMuted }]}>
            {flyingIdx !== null
              ? `再点抽出封面即刻打开 · 长按可横向掠过预览 · ${rangeStart}–${rangeEnd} / ${entries.length}`
              : `左右横滑翻阅 · ${rangeStart}–${rangeEnd} / ${entries.length}`}
          </Text>
        </View>

        {/* 无边框极光玻璃摘要条 / 卡（记忆化防抖，快滑不阻塞 UI 线程） */}
        <RackSummaryCard
          title={title}
          countText={countText}
          activeEntry={activeEntry}
          previewSource={previewSource}
          isFlyingActive={flyingIdx !== null}
          isWideRack={isWideRack}
          primaryCtaLabel={primaryCtaLabel}
          secondaryCtaLabel={secondaryCtaLabel}
          auroraGlowUi={auroraGlowUi}
          fontScale={fontScale}
          onActivateItem={onActivateItem}
          onOpenAll={onOpenAll}
        />
      </View>
    </View>
  );
});

interface HorizontalAlbumRackProps {
  title: string;
  enLabel: string;
  tracks: MusicItem[];
  totalCount?: number;
  primaryCtaLabel?: string;
  secondaryCtaLabel?: string;
  headerExtra?: React.ReactNode;
  onPlayTrack: (trackIndex: number) => void;
  onOpenAll?: () => void;
}

/**
 * 面向歌曲队列（「最近播放」「我喜欢」）的横放 3D 唱片堆
 */
export const HorizontalAlbumRack = React.memo(function HorizontalAlbumRack({
  title,
  enLabel,
  tracks,
  totalCount,
  primaryCtaLabel = '立即播放',
  secondaryCtaLabel = '3D 选歌',
  headerExtra,
  onPlayTrack,
  onOpenAll,
}: HorizontalAlbumRackProps) {
  const entries = useMemo<RackDisplayItem[]>(() => {
    const seen = new Set<string>();
    const list: RackDisplayItem[] = [];
    tracks.forEach((t, idx) => {
      const cover = t.coverUrl || '';
      const dedupeKey = cover ? cover : `${t.pluginId}:${t.id}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      list.push({
        key: `${t.pluginId}:${t.id}:${idx}`,
        actionIndex: idx,
        title: t.title,
        subtitle: t.artist,
        coverUrl: cover || undefined,
      });
    });
    return list;
  }, [tracks]);

  const previewSource = useMemo<RackPreviewItem[]>(
    () =>
      tracks.map((t, idx) => ({
        key: `rk-${t.pluginId}:${t.id}:${idx}`,
        title: t.title,
        subtitle: t.artist,
        index: idx,
      })),
    [tracks]
  );

  return (
    <HorizontalRackCore
      title={title}
      enLabel={enLabel}
      countText={`${totalCount ?? tracks.length} 首`}
      entries={entries}
      previewSource={previewSource}
      primaryCtaLabel={primaryCtaLabel}
      secondaryCtaLabel={secondaryCtaLabel}
      headerExtra={headerExtra}
      onActivateItem={onPlayTrack}
      onOpenAll={onOpenAll}
    />
  );
});

interface HorizontalPlaylistRackProps {
  title: string;
  enLabel: string;
  playlists: PlaylistItem[];
  unitLabel?: string;
  headerExtra?: React.ReactNode;
  onOpenPlaylist: (playlist: PlaylistItem) => void;
  onOpenAll?: () => void;
}

/**
 * 面向歌单/专辑集合（「自建歌单」「收藏歌单」「收藏专辑」）的横放 3D 唱片堆
 */
export const HorizontalPlaylistRack = React.memo(function HorizontalPlaylistRack({
  title,
  enLabel,
  playlists,
  unitLabel = '个',
  headerExtra,
  onOpenPlaylist,
  onOpenAll,
}: HorizontalPlaylistRackProps) {
  const entries = useMemo<RackDisplayItem[]>(
    () =>
      playlists.map((pl, idx) => ({
        key: `${pl.pluginId}:${pl.id}:${idx}`,
        actionIndex: idx,
        title: pl.name,
        subtitle: pl.trackCount ? `${pl.trackCount} 首曲目` : pl.description || '歌单合集',
        coverUrl: pl.coverUrl,
      })),
    [playlists]
  );

  const previewSource = useMemo<RackPreviewItem[]>(
    () =>
      playlists.map((pl, idx) => ({
        key: `plrk-${pl.pluginId}:${pl.id}:${idx}`,
        title: pl.name,
        subtitle: pl.trackCount ? `${pl.trackCount} 首` : '歌单',
        index: idx,
      })),
    [playlists]
  );

  const handleActivate = useCallback(
    (actionIdx: number) => {
      const target = playlists[actionIdx];
      if (target) onOpenPlaylist(target);
    },
    [playlists, onOpenPlaylist]
  );

  return (
    <HorizontalRackCore
      title={title}
      enLabel={enLabel}
      countText={`${playlists.length} ${unitLabel}`}
      entries={entries}
      previewSource={previewSource}
      primaryCtaLabel="打开歌单"
      secondaryCtaLabel="查看全部"
      headerExtra={headerExtra}
      onActivateItem={handleActivate}
      onOpenAll={onOpenAll}
    />
  );
});

const styles = StyleSheet.create({
  sectionWrap: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  sectionTitle: {
    ...theme.typography.titleMd,
    fontWeight: '700',
  },
  countChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  countChipText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  enLabel: {
    fontWeight: '800',
    letterSpacing: 0.9,
    opacity: 0.72,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  allLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  allLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 16,
  },
  bodyColumn: {
    flexDirection: 'column',
    gap: 10,
  },
  rackStageCol: {
    overflow: 'visible',
  },
  rackStageColWide: {
    flex: 1.35,
  },
  rackViewport: {
    width: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  sleeveSlotAnchor: {
    position: 'absolute',
    left: 12,
    top: RACK_SPEC.topClearance,
  },
  sleevePressable: {
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 6, height: 8 },
    shadowOpacity: 0.42,
    shadowRadius: 12,
  },
  sleeveCastShadowRight: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    right: -12,
    width: 12,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
  },
  sleeveClip: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#121622',
  },
  sleeveDimOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  flyHighlightLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flyPlayDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  flyCaptionWrap: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
  },
  flyCaptionTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textShadowColor: 'rgba(0, 0, 0, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  scrollHintText: {
    fontSize: 11,
    fontWeight: '500',
    paddingHorizontal: 12,
    fontVariant: ['tabular-nums'],
  },
  summaryGlassCard: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  summaryGlassCardWide: {
    flex: 1,
    justifyContent: 'space-between',
    marginTop: 22,
  },
  summaryHead: {
    gap: 2,
  },
  summaryTitle: {
    fontWeight: '700',
  },
  summarySub: {
    fontWeight: '500',
  },
  previewList: {
    gap: 3,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  previewNum: {
    fontSize: 11,
    fontWeight: '700',
    width: 18,
    fontVariant: ['tabular-nums'],
  },
  previewName: {
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
  },
  previewArtist: {
    fontWeight: '500',
    maxWidth: '34%',
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  primaryPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  ghostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  ghostPillText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});

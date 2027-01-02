import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated as RNAnimated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { getGlowTextStyle } from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import {
  ALBUM_SPRING_SPEC,
  CYLINDER_SPEC,
  computeCylinderCardTransform,
  computeCylinderLayout,
  type CylinderLayout,
  type CylinderPerspectiveMode,
} from '@/components/music/album3dPhysics';
import { useAlbumSpringSlider } from '@/components/music/useAlbumSpringSlider';
import { useSettingsStore } from '@/store/settingsStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
import { prefetchCoverUrls } from '@/utils/coverPrefetch';

const MAX_VISIBLE_DOTS = 10;

export type CarouselPerspective = CylinderPerspectiveMode;

interface AlbumCarouselProps {
  tracks: MusicItem[];
  viewportWidth: number;
  viewportHeight: number;
  activeTrackId?: string;
  isPlaying?: boolean;
  perspectiveMode?: CarouselPerspective;
  locateRequest?: { index: number; token: number } | null;
  isFocusedFavorite?: boolean;
  focusedFavoriteBusy?: boolean;
  onToggleFocusedFavorite?: (track: MusicItem) => void;
  onFocusChange?: (track: MusicItem, index: number) => void;
  /** 仅当滑动彻底停稳落定在最终专辑时回调，用于提取背景色而不闪屏 */
  onSettledFocusChange?: (track: MusicItem, index: number) => void;
  onSelectTrack: (track: MusicItem, index: number) => void;
}

interface CylinderAlbumCardProps {
  track: MusicItem;
  index: number;
  pos: SharedValue<number>;
  layout: CylinderLayout;
  perspectiveMode: CarouselPerspective;
  isFocusedPlaying: boolean;
  maxPixelSize: number;
  onPressCard: (track: MusicItem, index: number) => void;
}

/**
 * 歌单详情「3D 圆柱内 / 圆柱外环绕舞台」单张专辑卡片（120fps 静态视图树零拆装架构）：
 * - 已挂载卡片在滑动期间 0 节点增删（彻底消除切整位时的原生视图重建抖动）；
 * - 外层 Animated.View：唯一调用三角函数变换的 worklet，负责 3D 圆柱排布（perspective 置首）；
 * - 内层 Animated.View：独立承载按压缩放，绝不与外层 pos 抢动画；
 * - 去掉冗余镜像 <Image> 倒影与多渐变极光层，采用轻量单层玻璃接地光泽，单卡仅 1 张 300px 封面图。
 */
const CylinderAlbumCard = React.memo(function CylinderAlbumCard({
  track,
  index,
  pos,
  layout,
  perspectiveMode,
  isFocusedPlaying,
  maxPixelSize,
  onPressCard,
}: CylinderAlbumCardProps) {
  const pressScale = useSharedValue(1);
  const { cardSize, reflectionHeight, perspectiveDist } = layout;
  const isInside = perspectiveMode === 'inside';

  const outerStyle = useAnimatedStyle(() => {
    const tf = computeCylinderCardTransform(
      index - pos.value,
      perspectiveMode,
      layout
    );
    return {
      opacity: tf.opacity,
      zIndex: tf.zIndex,
      transform: [
        { perspective: perspectiveDist },
        { translateX: tf.projectedX },
        { translateY: tf.projectedY },
        { rotateY: `${tf.rotateYDeg}deg` },
        { scale: tf.projectedScale },
      ],
    };
  }, [index, perspectiveMode, layout, perspectiveDist]);

  const innerPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  // 纯线性计算景深压暗，免去每帧重复执行 sin/cos 矩阵运算
  const dimOverlayStyle = useAnimatedStyle(() => {
    const abs = Math.min(5.8, Math.abs(index - pos.value));
    const opacity = isInside
      ? Math.min(0.55, abs * 0.09)
      : Math.min(0.58, abs * 0.1);
    return { opacity };
  }, [index, isInside]);

  const centerChromeStyle = useAnimatedStyle(() => {
    const abs = Math.abs(index - pos.value);
    return { opacity: Math.max(0, Math.min(1, 1 - abs * 1.8)) };
  }, [index]);

  const halfCard = cardSize / 2;

  return (
    <Animated.View
      style={[
        styles.cardSlotAnchor,
        {
          width: cardSize,
          marginLeft: -halfCard,
        },
        outerStyle,
      ]}
    >
      <Animated.View style={innerPressStyle}>
        <Pressable
          onPressIn={() => {
            pressScale.value = withSpring(0.965, { stiffness: 360, damping: 24 });
          }}
          onPressOut={() => {
            pressScale.value = withSpring(1, { stiffness: 280, damping: 22 });
          }}
          onPress={() => onPressCard(track, index)}
          style={[
            styles.coverCard,
            {
              width: cardSize,
              height: cardSize,
              borderRadius: CYLINDER_SPEC.cardRadius,
            },
          ]}
        >
          <CoverArtwork
            uri={track.coverUrl}
            size={cardSize}
            borderRadius={CYLINDER_SPEC.cardRadius}
            dark
            fadeDuration={0}
            maxPixelSize={maxPixelSize}
          />

          {/* 物理景深压暗遮罩：零离屏纹理开销，中心 0 最亮，两侧平滑压暗 */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.dimOverlay,
              { borderRadius: CYLINDER_SPEC.cardRadius },
              dimOverlayStyle,
            ]}
          />

          {/* 纯 UI 线程淡显播放角标（零条件卸载重挂，零重渐变叠加） */}
          <Animated.View
            pointerEvents="none"
            style={[styles.centerPlayBadge, centerChromeStyle]}
          >
            <Ionicons
              name={isFocusedPlaying ? 'volume-high' : 'play'}
              size={18}
              color="#FFFFFF"
            />
          </Animated.View>
        </Pressable>

        {/* 轻量接地暗玻璃光泽条（零第二张倒影 Image 解码，静态挂载零抖动） */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255, 255, 255, 0.11)', 'rgba(0, 0, 0, 0.28)', 'rgba(0, 0, 0, 0)']}
          locations={[0, 0.35, 1]}
          style={[
            styles.reflectionWrap,
            {
              width: cardSize,
              height: reflectionHeight,
              borderRadius: CYLINDER_SPEC.cardRadius,
            },
          ]}
        />
      </Animated.View>
    </Animated.View>
  );
});

/**
 * 歌单详情「3D 选歌圆柱内 / 圆柱外环绕舞台」：
 * - 彻底摒弃 FlatList / ScrollView，统一使用 useAlbumSpringSlider（UI 线程临界阻尼弹簧 + 橡皮筋 ±0.35 + 惯性限幅 ±2.4）；
 * - 11~13 张虚拟窗口（手机 -5..+5，平板 -6..+6），支持上千首歌单零卡顿极速定位与 60/120fps 环绕滑览；
 * - 一键无缝切换「圆柱内（全景凹面环抱 + 透视反补偿缩放）」与「圆柱外（凸面环绕）」。
 */
export function AlbumCarousel({
  tracks,
  viewportWidth,
  viewportHeight,
  activeTrackId,
  isPlaying = false,
  perspectiveMode = 'outside',
  locateRequest = null,
  isFocusedFavorite = false,
  focusedFavoriteBusy = false,
  onToggleFocusedFavorite,
  onFocusChange,
  onSettledFocusChange,
  onSelectTrack,
}: AlbumCarouselProps) {
  const fontScale = useFontScale();
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);

  const isCompact = viewportWidth < 600;
  // 统一采用 300px 极速 CDN 档位（单图仅 15–25KB，比 500px 下载快 4 倍、显存省 64%）
  const coverMaxPixelSize = 300;
  const layout = useMemo(
    () => computeCylinderLayout(viewportWidth, viewportHeight, perspectiveMode),
    [viewportWidth, viewportHeight, perspectiveMode]
  );

  const [focusedIndex, setFocusedIndex] = useState(0);
  const focusedIndexRef = useRef(0);
  focusedIndexRef.current = focusedIndex;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const onSettledFocusChangeRef = useRef(onSettledFocusChange);
  onSettledFocusChangeRef.current = onSettledFocusChange;
  const handleSettleCaptionAnimRef = useRef<((track: MusicItem) => void) | null>(null);

  const captionAnim = useRef(new RNAnimated.Value(1)).current;
  const prevFocusedIdRef = useRef<string | undefined>(tracks[0]?.id);
  const prevFirstTrackKeyRef = useRef<string>(
    tracks[0] ? `${tracks[0].pluginId}-${tracks[0].id}` : ''
  );

  const handleFocusStep = useCallback((nextIdx: number) => {
    if (nextIdx === focusedIndexRef.current) return;
    focusedIndexRef.current = nextIdx;
    setFocusedIndex(nextIdx);
  }, []);

  const handleSettleStep = useCallback((settledIdx: number) => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const clamped = Math.max(0, Math.min(list.length - 1, settledIdx));
    const settledTrack = list[clamped];
    if (settledTrack) {
      onSettledFocusChangeRef.current?.(settledTrack, clamped);
      handleSettleCaptionAnimRef.current?.(settledTrack);
    }
  }, []);

  // 随滑动步进由近到远超前预加载窗口外延前后各 12 张封面（共 24 张，300px 极速档位）
  useEffect(() => {
    if (tracks.length <= 1) return;
    const upcoming: Array<string | undefined> = [];
    for (let d = 1; d <= 12; d += 1) {
      upcoming.push(tracks[focusedIndex + layout.halfSpan + d]?.coverUrl);
      upcoming.push(tracks[focusedIndex - layout.halfSpan - d]?.coverUrl);
    }
    prefetchCoverUrls(upcoming, layout.cardSize, coverMaxPixelSize, 24);
  }, [focusedIndex, tracks, layout.halfSpan, layout.cardSize, coverMaxPixelSize]);

  const maxIdx = Math.max(0, tracks.length - 1);

  const slider = useAlbumSpringSlider({
    initialPos: 0,
    itemCount: tracks.length,
    finite: true,
    maxIndex: maxIdx,
    dragUnit: layout.dragUnit,
    snapToInteger: true,
    focusMode: 'round',
    rubberBand: CYLINDER_SPEC.rubberBand,
    dragSpring: ALBUM_SPRING_SPEC.drag,
    releaseSpring: ALBUM_SPRING_SPEC.release,
    inertiaFactor: ALBUM_SPRING_SPEC.inertiaFactor,
    maxInertia: CYLINDER_SPEC.maxInertia,
    enableHaptics: true,
    onFocusChange: handleFocusStep,
    onSettle: handleSettleStep,
  });

  const { pos, panGesture, scrollTo, shiftBy, jumpTo, wasRecentDrag } = slider;

  // 歌单切换或首曲变动时归零；仅列表缩短时安全夹紧
  useEffect(() => {
    const firstKey = tracks[0] ? `${tracks[0].pluginId}-${tracks[0].id}` : '';
    if (firstKey !== prevFirstTrackKeyRef.current) {
      prevFirstTrackKeyRef.current = firstKey;
      jumpTo(0);
      focusedIndexRef.current = 0;
      setFocusedIndex(0);
      return;
    }
    if (tracks.length > 0 && focusedIndexRef.current >= tracks.length) {
      const clamped = tracks.length - 1;
      jumpTo(clamped);
      focusedIndexRef.current = clamped;
      setFocusedIndex(clamped);
    }
  }, [tracks, jumpTo]);

  const safeFocus =
    tracks.length > 0 ? Math.max(0, Math.min(tracks.length - 1, focusedIndex)) : 0;
  const focusedTrack = tracks[safeFocus];

  // 通知外部更新（仅在显式传入 onFocusChange 时调用；背景取色等重负载改由 onSettledFocusChange 停稳后触发）
  useEffect(() => {
    if (tracks.length === 0 || !focusedTrack) return;
    onFocusChange?.(focusedTrack, safeFocus);
  }, [focusedTrack, safeFocus, tracks.length, onFocusChange]);

  // 仅在彻底停稳切换曲目时播放轻浮切题动画，避免快速甩动划过中间专辑时连续启动 JS 动画
  const handleSettleCaptionAnim = useCallback(
    (track: MusicItem) => {
      if (track.id !== prevFocusedIdRef.current) {
        prevFocusedIdRef.current = track.id;
        captionAnim.stopAnimation();
        captionAnim.setValue(0);
        RNAnimated.timing(captionAnim, {
          toValue: 1,
          ...originMotion.captionSwapTiming,
        }).start();
      }
    },
    [captionAnim]
  );
  handleSettleCaptionAnimRef.current = handleSettleCaptionAnim;

  const navigateToIndex = useCallback(
    (index: number) => {
      if (tracks.length === 0) return;
      const target = Math.max(0, Math.min(tracks.length - 1, index));
      const dist = Math.abs(target - focusedIndexRef.current);
      // 跨度极大（如在 500 首大歌单中快速定位）时先跃迁至邻近 3 张再弹簧入位，兼具速度与实体滑入感
      if (dist > 10) {
        const approach = Math.max(
          0,
          Math.min(
            tracks.length - 1,
            target - Math.sign(target - focusedIndexRef.current) * 3
          )
        );
        jumpTo(approach, false);
        focusedIndexRef.current = target;
        setFocusedIndex(target);
        scrollTo(target);
        return;
      }
      scrollTo(target);
    },
    [tracks.length, jumpTo, scrollTo]
  );

  const lastLocateTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!locateRequest || locateRequest.token === lastLocateTokenRef.current) {
      return;
    }
    lastLocateTokenRef.current = locateRequest.token;
    navigateToIndex(locateRequest.index);
  }, [locateRequest, navigateToIndex]);

  const handlePressCard = useCallback(
    (track: MusicItem, index: number) => {
      if (wasRecentDrag()) return;
      if (index !== focusedIndexRef.current) {
        scrollTo(index);
        return;
      }
      onSelectTrack(track, index);
    },
    [wasRecentDrag, scrollTo, onSelectTrack]
  );

  // 11~13 张虚拟窗口（手机 -5..+5，平板 -6..+6），key 绑定绝对 idx 零卸载闪屏
  const visibleSlots = useMemo(() => {
    const out: Array<{ idx: number; track: MusicItem }> = [];
    const start = Math.max(0, safeFocus - layout.halfSpan);
    const end = Math.min(tracks.length - 1, safeFocus + layout.halfSpan);
    for (let idx = start; idx <= end; idx += 1) {
      out.push({ idx, track: tracks[idx] });
    }
    return out;
  }, [tracks, safeFocus, layout.halfSpan]);

  const focusedTag =
    typeof focusedTrack?.extra?.tag === 'string' ? focusedTrack.extra.tag : undefined;

  // 指示器圆点最多展示 10 个（围绕当前焦点窗口）
  const dotWindow = useMemo(() => {
    const total = tracks.length;
    if (total <= MAX_VISIBLE_DOTS) {
      return { start: 0, end: total };
    }
    const half = Math.floor(MAX_VISIBLE_DOTS / 2);
    let start = Math.max(0, safeFocus - half);
    let end = start + MAX_VISIBLE_DOTS;
    if (end > total) {
      end = total;
      start = Math.max(0, end - MAX_VISIBLE_DOTS);
    }
    return { start, end };
  }, [tracks.length, safeFocus]);

  if (tracks.length === 0) {
    return null;
  }

  return (
    <View style={styles.root}>
      <View style={styles.stageWrap}>
        {/* 宽屏左右轻触翻页箭头（适配桌面鼠标与平板点按） */}
        {!isCompact && safeFocus > 0 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowLeft]}
            onPress={() => shiftBy(-1)}
            accessibilityLabel="上一张专辑"
          >
            <Ionicons name="chevron-back" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        {!isCompact && safeFocus < tracks.length - 1 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowRight]}
            onPress={() => shiftBy(1)}
            accessibilityLabel="下一张专辑"
          >
            <Ionicons name="chevron-forward" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        <GestureDetector gesture={panGesture}>
          <View
            style={[
              styles.cylinderStage,
              {
                height: layout.stageHeight,
              },
            ]}
          >
            {visibleSlots.map(({ idx, track }) => {
              const isFocusedPlaying = Boolean(
                idx === safeFocus && activeTrackId === track.id && isPlaying
              );
              return (
                <CylinderAlbumCard
                  key={`cyl-${idx}-${track.pluginId}-${track.id}`}
                  track={track}
                  index={idx}
                  pos={pos}
                  layout={layout}
                  perspectiveMode={perspectiveMode}
                  isFocusedPlaying={isFocusedPlaying}
                  maxPixelSize={coverMaxPixelSize}
                  onPressCard={handlePressCard}
                />
              );
            })}
          </View>
        </GestureDetector>
      </View>

      {/* 居中双层曲目信息：切专辑时非线性轻浮交叉淡入 */}
      {focusedTrack ? (
        <View style={styles.captionArea}>
          <RNAnimated.View
            style={{
              opacity: captionAnim,
              transform: [
                {
                  translateY: captionAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
                {
                  scale: captionAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.97, 1],
                  }),
                },
              ],
            }}
          >
            <Pressable
              style={styles.captionPress}
              onPress={() => onSelectTrack(focusedTrack, safeFocus)}
            >
              <Text
                style={[
                  styles.trackTitle,
                  { fontSize: scaledFont(24, fontScale) },
                  getGlowTextStyle(auroraGlowUi, { intensity: 'medium' }),
                ]}
                numberOfLines={1}
              >
                {focusedTrack.title}
              </Text>
              <Text
                style={[
                  styles.trackMeta,
                  { fontSize: scaledFont(15, fontScale) },
                ]}
                numberOfLines={1}
              >
                {focusedTrack.artist}
                {focusedTrack.album ? ` · ${focusedTrack.album}` : ''}
              </Text>
              {focusedTag ? (
                <View style={styles.langTag}>
                  <Text style={styles.langTagText}>{focusedTag}</Text>
                </View>
              ) : null}
            </Pressable>
          </RNAnimated.View>

          {onToggleFocusedFavorite ? (
            <Pressable
              disabled={focusedFavoriteBusy}
              onPress={() => onToggleFocusedFavorite(focusedTrack)}
              style={({ pressed }) => [
                styles.favChip,
                isFocusedFavorite && styles.favChipActive,
                pressed && { opacity: 0.8 },
                focusedFavoriteBusy && { opacity: 0.45 },
              ]}
              accessibilityLabel={isFocusedFavorite ? '取消收藏' : '收藏到我喜欢'}
            >
              <Ionicons
                name={isFocusedFavorite ? 'heart' : 'heart-outline'}
                size={15}
                color={isFocusedFavorite ? '#F472B6' : 'rgba(255,255,255,0.88)'}
              />
              <Text style={styles.favChipText}>
                {isFocusedFavorite ? '已收藏' : '收藏'}
              </Text>
            </Pressable>
          ) : null}

          {/* 专辑指示器圆点（窗口最多 10 个）+ 曲目序号 */}
          <View style={styles.indicatorWrap}>
            <View style={styles.dotsRow}>
              {tracks
                .slice(dotWindow.start, dotWindow.end)
                .map((item, offset) => {
                  const idx = dotWindow.start + offset;
                  return (
                    <Pressable
                      key={`dot-${idx}-${item.id}`}
                      onPress={() => navigateToIndex(idx)}
                      hitSlop={6}
                      style={[styles.dot, idx === safeFocus && styles.dotActive]}
                    />
                  );
                })}
            </View>
            {tracks.length > 1 ? (
              <Text style={styles.pagerHint}>
                {safeFocus + 1} / {tracks.length}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  stageWrap: {
    position: 'relative',
    justifyContent: 'center',
    overflow: 'visible',
  },
  cylinderStage: {
    width: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  cardSlotAnchor: {
    position: 'absolute',
    left: '50%',
    top: 18,
    alignItems: 'center',
  },
  coverCard: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#121622',
  },
  coverCardFocusedShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
  },
  dimOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  centerPlayBadge: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(12, 16, 24, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reflectionWrap: {
    marginTop: 6,
    overflow: 'hidden',
  },
  navArrow: {
    position: 'absolute',
    top: '36%',
    zIndex: 95,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowLeft: {
    left: 24,
  },
  navArrowRight: {
    right: 24,
  },
  captionArea: {
    alignItems: 'center',
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  captionPress: {
    alignItems: 'center',
    gap: 5,
    maxWidth: 520,
  },
  trackTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  trackMeta: {
    fontSize: 15,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.68)',
    textAlign: 'center',
  },
  langTag: {
    marginTop: 4,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  langTagText: {
    ...theme.typography.micro,
    color: 'rgba(255, 255, 255, 0.90)',
  },
  indicatorWrap: {
    alignItems: 'center',
    gap: 6,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  dotActive: {
    width: 22,
    backgroundColor: '#FFFFFF',
  },
  pagerHint: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.56)',
    letterSpacing: 0.3,
  },
  favChip: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  favChipActive: {
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
  },
  favChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';

interface AlbumCarouselProps {
  tracks: MusicItem[];
  viewportWidth: number;
  viewportHeight: number;
  activeTrackId?: string;
  isPlaying?: boolean;
  onFocusChange?: (track: MusicItem, index: number) => void;
  onSelectTrack: (track: MusicItem, index: number) => void;
}

/**
 * 选歌页横向 3D 专辑封面滚动视图（Cover Flow）：
 * - 居中封面等比突出，左右封面随滚动平滑透视倾斜、缩放退隐
 * - 封面下方附带柔和渐变倒影与清晰双层曲目文字层次
 * - 点击两侧封面平滑滚至居中；点击居中封面即刻播放并进入沉浸播放页
 */
export function AlbumCarousel({
  tracks,
  viewportWidth,
  viewportHeight,
  activeTrackId,
  isPlaying = false,
  onFocusChange,
  onSelectTrack,
}: AlbumCarouselProps) {
  const scrollX = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const captionAnim = useRef(new Animated.Value(1)).current;
  const prevFocusedIdRef = useRef<string | undefined>(tracks[0]?.id);

  const isCompact = viewportWidth < 600;
  const coverSize = Math.round(
    Math.min(
      isCompact ? viewportWidth * 0.68 : 440,
      Math.max(240, viewportHeight * 0.54)
    )
  );
  const itemSpacing = Math.round(coverSize * 0.84);
  const sideSpacer = Math.max(24, Math.round((viewportWidth - itemSpacing) / 2));
  const reflectionHeight = Math.round(coverSize * 0.24);

  useEffect(() => {
    if (tracks.length === 0) return;
    const clamped = Math.min(focusedIndex, tracks.length - 1);
    const current = tracks[clamped];
    onFocusChange?.(current, clamped);

    if (current && current.id !== prevFocusedIdRef.current) {
      prevFocusedIdRef.current = current.id;
      captionAnim.stopAnimation();
      captionAnim.setValue(0);
      Animated.timing(captionAnim, {
        toValue: 1,
        ...originMotion.captionSwapTiming,
      }).start();
    }
  }, [focusedIndex, tracks, onFocusChange, captionAnim]);

  const scrollToIndex = (index: number) => {
    if (tracks.length === 0) return;
    const target = Math.max(0, Math.min(tracks.length - 1, index));
    setFocusedIndex(target);
    scrollRef.current?.scrollTo({
      x: target * itemSpacing,
      animated: true,
    });
  };

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / itemSpacing);
    const clamped = Math.max(0, Math.min(tracks.length - 1, nextIndex));
    if (clamped !== focusedIndex) {
      setFocusedIndex(clamped);
    }
  };

  const focusedTrack = tracks[focusedIndex];
  const focusedTag =
    typeof focusedTrack?.extra?.tag === 'string' ? focusedTrack.extra.tag : undefined;
  const isFocusedPlaying =
    Boolean(focusedTrack && activeTrackId === focusedTrack.id && isPlaying);

  if (tracks.length === 0) {
    return null;
  }

  return (
    <View style={styles.root}>
      <View style={styles.stageWrap}>
        {/* 宽屏左右轻触翻页箭头（适配桌面鼠标与平板点按） */}
        {!isCompact && focusedIndex > 0 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowLeft]}
            onPress={() => scrollToIndex(focusedIndex - 1)}
            accessibilityLabel="上一张专辑"
          >
            <Ionicons name="chevron-back" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        {!isCompact && focusedIndex < tracks.length - 1 ? (
          <Pressable
            style={[styles.navArrow, styles.navArrowRight]}
            onPress={() => scrollToIndex(focusedIndex + 1)}
            accessibilityLabel="下一张专辑"
          >
            <Ionicons name="chevron-forward" size={24} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}

        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={itemSpacing}
          snapToAlignment="start"
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: sideSpacer,
            alignItems: 'center',
          }}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
            { useNativeDriver: false }
          )}
          onMomentumScrollEnd={handleScrollEnd}
          onScrollEndDrag={(e) => {
            if (Platform.OS === 'web') {
              handleScrollEnd(e);
            }
          }}
        >
          {tracks.map((track, index) => {
            const centerOffset = index * itemSpacing;
            // 7 点非线性 S 曲线插值：居中附近更沉稳，两侧平滑加速倾斜与退隐
            const inputRange = [
              centerOffset - itemSpacing * 2,
              centerOffset - itemSpacing * 1.35,
              centerOffset - itemSpacing * 0.52,
              centerOffset,
              centerOffset + itemSpacing * 0.52,
              centerOffset + itemSpacing * 1.35,
              centerOffset + itemSpacing * 2,
            ];

            const scale = scrollX.interpolate({
              inputRange,
              outputRange: [0.65, 0.74, 0.94, 1, 0.94, 0.74, 0.65],
              extrapolate: 'clamp',
            });

            const opacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.22, 0.48, 0.90, 1, 0.90, 0.48, 0.22],
              extrapolate: 'clamp',
            });

            const rotateY = scrollX.interpolate({
              inputRange,
              outputRange: ['38deg', '33deg', '13deg', '0deg', '-13deg', '-33deg', '-38deg'],
              extrapolate: 'clamp',
            });

            const translateY = scrollX.interpolate({
              inputRange,
              outputRange: [24, 17, 3, 0, 3, 17, 24],
              extrapolate: 'clamp',
            });

            const isCenter = index === focusedIndex;

            return (
              <View
                key={`${track.pluginId}-${track.id}`}
                style={{
                  width: itemSpacing,
                  alignItems: 'center',
                  zIndex: isCenter ? 20 : Math.max(1, 10 - Math.abs(index - focusedIndex)),
                }}
              >
                <Animated.View
                  style={{
                    opacity,
                    transform: [
                      { perspective: 950 },
                      { translateY },
                      { scale },
                      { rotateY },
                    ],
                  }}
                >
                  <Pressable
                    onPress={() => {
                      if (isCenter) {
                        onSelectTrack(track, index);
                      } else {
                        scrollToIndex(index);
                      }
                    }}
                    style={[
                      styles.coverCard,
                      { width: coverSize, height: coverSize },
                      isCenter && theme.shadows.artwork,
                    ]}
                  >
                    <CoverArtwork
                      uri={track.coverUrl}
                      size={coverSize}
                      borderRadius={theme.radius.lg}
                      dark
                    />
                    {isCenter ? (
                      <View style={styles.centerPlayBadge}>
                        <Ionicons
                          name={isFocusedPlaying ? 'volume-high' : 'play'}
                          size={18}
                          color="#FFFFFF"
                        />
                      </View>
                    ) : null}
                  </Pressable>

                  {/* 专辑底部柔化镜像倒影 */}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.reflectionWrap,
                      { width: coverSize, height: reflectionHeight },
                    ]}
                  >
                    {track.coverUrl ? (
                      <Image
                        source={{ uri: track.coverUrl }}
                        style={{
                          width: coverSize,
                          height: coverSize,
                          borderRadius: theme.radius.lg,
                          opacity: 0.26,
                          transform: [{ scaleY: -1 }],
                        }}
                        resizeMode="cover"
                      />
                    ) : null}
                    <LinearGradient
                      colors={['rgba(10, 18, 28, 0.22)', 'rgba(10, 18, 28, 0.96)']}
                      style={StyleSheet.absoluteFill}
                    />
                  </View>
                </Animated.View>
              </View>
            );
          })}
        </Animated.ScrollView>
      </View>

      {/* 居中双层曲目信息：切专辑时非线性轻浮交叉淡入 */}
      {focusedTrack ? (
        <View style={styles.captionArea}>
          <Animated.View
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
              onPress={() => onSelectTrack(focusedTrack, focusedIndex)}
            >
              <Text style={styles.trackTitle} numberOfLines={1}>
                {focusedTrack.title}
              </Text>
              <Text style={styles.trackMeta} numberOfLines={1}>
                {focusedTrack.artist}
                {focusedTrack.album ? ` · ${focusedTrack.album}` : ''}
              </Text>
              {focusedTag ? (
                <View style={styles.langTag}>
                  <Text style={styles.langTagText}>{focusedTag}</Text>
                </View>
              ) : null}
            </Pressable>
          </Animated.View>

          {/* 专辑指示器圆点 */}
          <View style={styles.dotsRow}>
            {tracks.map((item, idx) => (
              <Pressable
                key={item.id}
                onPress={() => scrollToIndex(idx)}
                hitSlop={6}
                style={[styles.dot, idx === focusedIndex && styles.dotActive]}
              />
            ))}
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
  },
  coverCard: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    position: 'relative',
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
    borderRadius: theme.radius.lg,
  },
  navArrow: {
    position: 'absolute',
    top: '36%',
    zIndex: 40,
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
});

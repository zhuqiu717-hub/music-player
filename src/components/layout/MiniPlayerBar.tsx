import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import {
  getPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';
import { usePlayerStore } from '@/store/playerStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';

/** 独立进度细线组件：直接订阅 store 并用原生 scaleX 驱动，彻底隔绝 MiniPlayerBar 的 12.5fps 重渲染 */
const MiniPlayerProgressBar = React.memo(function MiniPlayerProgressBar({
  color,
  paused,
}: {
  color: string;
  paused: boolean;
}) {
  const barProgress = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(1);

  useEffect(() => {
    if (paused) return;
    const apply = (pos: number, dur: number) => {
      const ratio = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;
      barProgress.setValue(ratio);
    };
    const init = getPlaybackClock();
    apply(init.positionMs, init.durationMs);
    return subscribePlaybackClock((snap) => {
      apply(snap.positionMs, snap.durationMs);
    });
  }, [barProgress, paused]);

  return (
    <View
      pointerEvents="none"
      style={styles.progressTrackTop}
      onLayout={(e) => {
        widthRef.current = Math.max(1, e.nativeEvent.layout.width);
      }}
    >
      <Animated.View
        style={[
          styles.progressFill,
          {
            backgroundColor: color,
            transform: [
              {
                translateX: barProgress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-1, 0],
                }),
              },
              { scaleX: barProgress },
            ],
          },
        ]}
      />
    </View>
  );
});

interface MiniPlayerBarProps {
  bottomOffset?: number;
}

export const MiniPlayerBar = React.memo(function MiniPlayerBar({
  bottomOffset,
}: MiniPlayerBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isAppActive = useIsAppActive();
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const previous = usePlayerStore((s) => s.previous);
  const next = usePlayerStore((s) => s.next);

  const isLoading = status === 'loading' || status === 'buffering';
  const isPlaying = status === 'playing';
  const progressPaused = pathname === '/player' || !isAppActive;
  const pressScale = useRef(new Animated.Value(1)).current;
  const swipeX = useRef(new Animated.Value(0)).current;
  const swipedAtRef = useRef(0);

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const nextRef = useRef(next);
  nextRef.current = next;
  const previousRef = useRef(previous);
  previousRef.current = previous;

  const animatePress = (toValue: number) => {
    Animated.spring(pressScale, {
      toValue,
      ...originMotion.tactileSpring,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        Boolean(currentTrackRef.current) &&
        Math.abs(g.dx) > 10 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.25,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        swipeX.stopAnimation();
        Animated.spring(pressScale, {
          toValue: 1,
          ...originMotion.tactileSpring,
        }).start();
      },
      onPanResponderMove: (_evt, g) => {
        const damped = Math.max(-110, Math.min(110, g.dx * 0.72));
        swipeX.setValue(damped);
      },
      onPanResponderRelease: (_evt, g) => {
        const swipedNext = g.dx < -44 || g.vx < -0.35;
        const swipedPrev = g.dx > 44 || g.vx > 0.35;

        if (swipedNext && currentTrackRef.current) {
          swipedAtRef.current = Date.now();
          void nextRef.current();
          Animated.timing(swipeX, {
            toValue: -64,
            duration: 110,
            useNativeDriver: true,
          }).start(() => {
            swipeX.setValue(40);
            Animated.spring(swipeX, {
              toValue: 0,
              stiffness: 240,
              damping: 22,
              mass: 0.9,
              useNativeDriver: true,
            }).start();
          });
          return;
        }

        if (swipedPrev && currentTrackRef.current) {
          swipedAtRef.current = Date.now();
          void previousRef.current();
          Animated.timing(swipeX, {
            toValue: 64,
            duration: 110,
            useNativeDriver: true,
          }).start(() => {
            swipeX.setValue(-40);
            Animated.spring(swipeX, {
              toValue: 0,
              stiffness: 240,
              damping: 22,
              mass: 0.9,
              useNativeDriver: true,
            }).start();
          });
          return;
        }

        Animated.spring(swipeX, {
          toValue: 0,
          stiffness: 260,
          damping: 22,
          mass: 0.85,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(swipeX, {
          toValue: 0,
          stiffness: 260,
          damping: 22,
          mass: 0.85,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  const swipeOpacity = swipeX.interpolate({
    inputRange: [-110, 0, 110],
    outputRange: [0.68, 1, 0.68],
    extrapolate: 'clamp',
  });

  return (
    <View
      style={[
        styles.outerWrap,
        bottomOffset !== undefined ? { bottom: bottomOffset } : null,
      ]}
      pointerEvents="box-none"
    >
      <Animated.View
        {...panResponder.panHandlers}
        style={{
          width: '100%',
          maxWidth: 960,
          opacity: swipeOpacity,
          transform: [{ translateX: swipeX }, { scale: pressScale }],
        }}
      >
        <Pressable
          style={[
            styles.capsule,
            {
              backgroundColor: colors.miniPlayerBg,
            },
          ]}
          onPressIn={() => animatePress(0.98)}
          onPressOut={() => animatePress(1)}
          onPress={() => {
            if (Date.now() - swipedAtRef.current < 260) return;
            router.push('/player');
          }}
          accessibilityRole="button"
          accessibilityLabel="打开全屏播放页，左右滑动可切换歌曲"
        >
          {/* 顶部 1.5px 极细播放进度微光丝（独立订阅零重绘） */}
          <MiniPlayerProgressBar
            color={colors.miniPlayerProgress}
            paused={progressPaused}
          />

          <CoverArtwork
            uri={currentTrack?.coverUrl}
            size={38}
            borderRadius={theme.radius.sm}
            dark
          />

          <View style={styles.meta}>
            <Text
              style={[
                styles.title,
                {
                  color: colors.miniPlayerText,
                  fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale),
                },
              ]}
              numberOfLines={1}
            >
              {currentTrack ? currentTrack.title : '尚未播放曲目'}
            </Text>
            <Text
              style={[
                styles.subtitle,
                {
                  color: colors.miniPlayerSubtext,
                  fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                },
              ]}
              numberOfLines={1}
            >
              {currentTrack
                ? `${currentTrack.artist}${currentTrack.album ? ` · ${currentTrack.album}` : ''}`
                : '点击任意专辑封面或歌单开始沉浸聆听'}
            </Text>
          </View>

          <View style={styles.controls}>
            <Pressable
              style={[styles.iconButton, !currentTrack && styles.disabledButton]}
              disabled={!currentTrack}
              onPress={(e) => {
                e.stopPropagation();
                void previous();
              }}
              hitSlop={8}
              accessibilityLabel="上一首"
            >
              <Ionicons name="play-skip-back" size={18} color="rgba(255,255,255,0.86)" />
            </Pressable>

            <Pressable
              style={[
                styles.playPill,
                { backgroundColor: colors.miniPlayerPlayBg },
                !currentTrack && styles.disabledButton,
              ]}
              disabled={!currentTrack}
              onPress={(e) => {
                e.stopPropagation();
                void togglePlayPause();
              }}
              hitSlop={6}
              accessibilityLabel={isPlaying ? '暂停' : '播放'}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={colors.miniPlayerPlayIcon} />
              ) : (
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={19}
                  color={colors.miniPlayerPlayIcon}
                />
              )}
            </Pressable>

            <Pressable
              style={[styles.iconButton, !currentTrack && styles.disabledButton]}
              disabled={!currentTrack}
              onPress={(e) => {
                e.stopPropagation();
                void next();
              }}
              hitSlop={8}
              accessibilityLabel="下一首"
            >
              <Ionicons name="play-skip-forward" size={18} color="rgba(255,255,255,0.86)" />
            </Pressable>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: theme.spacing.lg,
    right: theme.spacing.lg,
    bottom: theme.spacing.md,
    alignItems: 'center',
    zIndex: 50,
  },
  capsule: {
    width: '100%',
    height: theme.layout.miniPlayerHeight,
    borderRadius: 18,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    overflow: 'hidden',
    ...theme.shadows.soft,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...theme.typography.titleSm,
  },
  subtitle: {
    ...theme.typography.caption,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.32,
  },
  progressTrackTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: '100%',
  },
});

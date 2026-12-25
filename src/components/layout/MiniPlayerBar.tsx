import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { useIsAppActive } from '@/hooks/useIsAppActive';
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
    const init = usePlayerStore.getState();
    apply(init.positionMs, init.durationMs);
    return usePlayerStore.subscribe((state, prev) => {
      if (state.positionMs !== prev.positionMs || state.durationMs !== prev.durationMs) {
        apply(state.positionMs, state.durationMs);
      }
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

export const MiniPlayerBar = React.memo(function MiniPlayerBar() {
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

  const animatePress = (toValue: number) => {
    Animated.spring(pressScale, {
      toValue,
      ...originMotion.tactileSpring,
    }).start();
  };

  return (
    <View style={styles.outerWrap} pointerEvents="box-none">
      <Animated.View
        style={{ width: '100%', maxWidth: 960, transform: [{ scale: pressScale }] }}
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
          onPress={() => router.push('/player')}
          accessibilityRole="button"
          accessibilityLabel="打开全屏播放页"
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

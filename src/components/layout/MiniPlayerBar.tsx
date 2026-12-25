import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { usePlayerStore } from '@/store/playerStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export function MiniPlayerBar() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const positionMs = usePlayerStore((s) => s.positionMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const previous = usePlayerStore((s) => s.previous);
  const next = usePlayerStore((s) => s.next);

  const progressRatio =
    durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const isLoading = status === 'loading' || status === 'buffering';
  const isPlaying = status === 'playing';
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
          {/* 顶部 1.5px 极细播放进度微光丝 */}
          <View pointerEvents="none" style={styles.progressTrackTop}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressRatio * 100}%`,
                  backgroundColor: colors.miniPlayerProgress,
                },
              ]}
            />
          </View>

          <CoverArtwork
            uri={currentTrack?.coverUrl}
            size={38}
            borderRadius={theme.radius.sm}
            dark
          />

          <View style={styles.meta}>
            <Text style={[styles.title, { color: colors.miniPlayerText }]} numberOfLines={1}>
              {currentTrack ? currentTrack.title : '尚未播放曲目'}
            </Text>
            <Text
              style={[styles.subtitle, { color: colors.miniPlayerSubtext }]}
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
}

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
    height: '100%',
  },
});

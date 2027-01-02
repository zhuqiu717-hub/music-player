import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { findActiveLyricIndex } from '@/core/lyricEngine';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import {
  getPlaybackClock,
  subscribePlaybackClock,
} from '@/services/audio/playbackClock';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';

interface SpotlightRollingLyricsProps {
  isPlaying: boolean;
  paused?: boolean;
  accentColor: string;
  textColor: string;
  subtextColor: string;
}

/**
 * 首页右侧「正在播放」卡片内的轻量实时滚动歌词窗口：
 * - 通过 usePlayerStore.subscribe 仅在歌词真正换行时更新 state；
 * - App 切后台或被全屏播放页遮挡时自动静默暂停订阅省电。
 */
export const SpotlightRollingLyrics = React.memo(function SpotlightRollingLyrics({
  isPlaying,
  paused = false,
  accentColor,
  textColor,
  subtextColor,
}: SpotlightRollingLyricsProps) {
  const isAppActive = useIsAppActive();
  const isMotionFrozen = useUiStore((s) => s.motionFreezeCount > 0);
  const fontScale = useFontScale();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const parsedLyric = usePlayerStore((s) => s.parsedLyric);
  const lyricLoading = usePlayerStore((s) => s.lyricLoading);
  const showTranslation = useSettingsStore((s) => s.showTranslation);

  const [activeIndex, setActiveIndex] = useState(() => {
    const s = usePlayerStore.getState();
    return s.currentTrack && s.parsedLyric.mode === 'lyrics'
      ? findActiveLyricIndex(s.parsedLyric.lines, getPlaybackClock().positionMs)
      : -1;
  });
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  // 页面滚动或 3D 专辑面滑动期间暂缓迷你歌词动画，停稳后立刻同步到当前句
  const effectivePaused = paused || !isAppActive || isMotionFrozen;

  useEffect(() => {
    if (effectivePaused) return;
    const check = (posMs = getPlaybackClock().positionMs) => {
      const state = usePlayerStore.getState();
      const next =
        state.currentTrack && state.parsedLyric.mode === 'lyrics'
          ? findActiveLyricIndex(state.parsedLyric.lines, posMs)
          : -1;
      if (next !== activeIndexRef.current) {
        activeIndexRef.current = next;
        setActiveIndex(next);
      }
    };
    check();
    const unsubClock = subscribePlaybackClock((snap) => {
      check(snap.positionMs);
    });
    const unsubTrack = usePlayerStore.subscribe((state, prev) => {
      if (
        state.parsedLyric !== prev.parsedLyric ||
        state.currentTrack !== prev.currentTrack
      ) {
        check();
      }
    });
    return () => {
      unsubClock();
      unsubTrack();
    };
  }, [effectivePaused, parsedLyric, currentTrack]);

  // 过滤掉空白间奏行，确保 3 行窗口始终饱满清晰
  const visibleLines = useMemo(() => {
    if (parsedLyric.mode !== 'lyrics') return [];
    return parsedLyric.lines
      .map((line, rawIndex) => ({ line, rawIndex }))
      .filter((entry) => !entry.line.isInterlude && entry.line.text.trim().length > 0);
  }, [parsedLyric]);

  const activeVisiblePos = useMemo(() => {
    if (visibleLines.length === 0) return -1;
    if (activeIndex < 0) return -1;
    let found = -1;
    for (let i = 0; i < visibleLines.length; i += 1) {
      if (visibleLines[i].rawIndex <= activeIndex) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [visibleLines, activeIndex]);

  const rollY = useRef(new Animated.Value(0)).current;
  const rollOpacity = useRef(new Animated.Value(1)).current;
  const prevPosRef = useRef<number>(activeVisiblePos);

  useEffect(() => {
    if (prevPosRef.current === activeVisiblePos) return;
    const movingForward = activeVisiblePos >= prevPosRef.current;
    prevPosRef.current = activeVisiblePos;

    rollY.stopAnimation();
    rollOpacity.stopAnimation();
    rollY.setValue(movingForward ? 14 : -14);
    rollOpacity.setValue(0.35);

    Animated.parallel([
      Animated.timing(rollY, {
        toValue: 0,
        duration: 460,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(rollOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeVisiblePos, rollY, rollOpacity]);

  if (!currentTrack) {
    return (
      <View style={styles.placeholderBox}>
        <Text style={[styles.placeholderText, { color: subtextColor }]}>
          点击封面播放 · 同步滚动歌词
        </Text>
      </View>
    );
  }

  if (lyricLoading) {
    return (
      <View style={styles.placeholderBox}>
        <Text style={[styles.placeholderText, { color: subtextColor }]}>
          正在加载歌词…
        </Text>
      </View>
    );
  }

  if (parsedLyric.mode === 'instrumental' || visibleLines.length === 0) {
    return (
      <View style={styles.placeholderBox}>
        <Text style={[styles.placeholderText, { color: subtextColor }]}>
          闭上眼睛去欣赏吧
        </Text>
      </View>
    );
  }

  const focusPos = activeVisiblePos >= 0 ? activeVisiblePos : 0;
  const prevLine = focusPos > 0 ? visibleLines[focusPos - 1]?.line : null;
  const currentLine = visibleLines[focusPos]?.line ?? null;
  const nextLine = visibleLines[focusPos + 1]?.line ?? null;
  const hasReachedFirst = activeVisiblePos >= 0;
  const translationText =
    showTranslation && hasReachedFirst ? currentLine?.translation : undefined;

  return (
    <View style={styles.viewport}>
      <Animated.View
        style={[
          styles.linesTrack,
          {
            opacity: rollOpacity,
            transform: [{ translateY: rollY }],
          },
        ]}
      >
        <Text
          style={[styles.secondaryLine, { color: subtextColor }]}
          numberOfLines={1}
        >
          {prevLine ? prevLine.text : ' '}
        </Text>

        <View style={styles.activeLineBlock}>
          <Text
            style={[
              styles.activeLine,
              {
                fontSize: scaledFont(15, fontScale),
                lineHeight: scaledFont(21, fontScale),
                color: hasReachedFirst ? textColor : subtextColor,
                opacity: hasReachedFirst ? (isPlaying ? 1 : 0.82) : 0.72,
              },
            ]}
            numberOfLines={1}
          >
            {currentLine?.text ?? ''}
          </Text>
          {translationText ? (
            <Text
              style={[
                styles.translationLine,
                {
                  fontSize: scaledFont(11.5, fontScale),
                  color: isPlaying ? accentColor : subtextColor,
                },
              ]}
              numberOfLines={1}
            >
              {translationText}
            </Text>
          ) : null}
        </View>

        <Text
          style={[styles.secondaryLine, { color: subtextColor }]}
          numberOfLines={1}
        >
          {nextLine ? nextLine.text : ' '}
        </Text>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  viewport: {
    height: 92,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  linesTrack: {
    gap: 6,
  },
  activeLineBlock: {
    gap: 2,
  },
  activeLine: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  translationLine: {
    fontSize: 11.5,
    fontWeight: '500',
    lineHeight: 15,
    opacity: 0.86,
  },
  secondaryLine: {
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 17,
    opacity: 0.42,
  },
  placeholderBox: {
    height: 92,
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 12.5,
    fontWeight: '500',
    opacity: 0.56,
  },
});

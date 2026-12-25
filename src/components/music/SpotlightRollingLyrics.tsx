import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { findActiveLyricIndex } from '@/core/lyricEngine';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';

interface SpotlightRollingLyricsProps {
  isPlaying: boolean;
  accentColor: string;
  textColor: string;
  subtextColor: string;
}

/**
 * 首页右侧「正在播放」卡片内的轻量实时滚动歌词窗口：
 * - 通过 Zustand 派生选择器直接订阅 activeIndex，仅在歌词真正换行时才触发重渲染（零 250ms 高频重绘）
 * - 每次切换歌词行时以非线性缓动柔滑上滚淡入，严格跟随真实音频时间戳
 */
export function SpotlightRollingLyrics({
  isPlaying,
  accentColor,
  textColor,
  subtextColor,
}: SpotlightRollingLyricsProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const parsedLyric = usePlayerStore((s) => s.parsedLyric);
  const lyricLoading = usePlayerStore((s) => s.lyricLoading);
  const showTranslation = useSettingsStore((s) => s.showTranslation);

  // 派生选择器：仅当真实当前歌词行索引变化时才触发组件更新
  const activeIndex = usePlayerStore((s) =>
    s.currentTrack && s.parsedLyric.mode === 'lyrics'
      ? findActiveLyricIndex(s.parsedLyric.lines, s.positionMs)
      : -1
  );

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
          {parsedLyric.mode === 'instrumental'
            ? '纯音乐 · 请静心欣赏'
            : '暂无歌词 · 静听旋律'}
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
                { color: isPlaying ? accentColor : subtextColor },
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
}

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

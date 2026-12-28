import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { TrackSortDirection, TrackSortMode } from '@/utils/trackSort';

interface TrackSortBarProps {
  mode: TrackSortMode;
  direction?: TrackSortDirection;
  onChange: (mode: TrackSortMode, direction: TrackSortDirection) => void;
  /** 深色玻璃背景模式（用于歌单详情页、播放队列弹窗等） */
  dark?: boolean;
  compact?: boolean;
  /** 可选右侧说明或统计文字 */
  rightText?: string;
}

const SORT_OPTIONS: Array<{
  mode: TrackSortMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { mode: 'default', label: '默认排列', icon: 'list-outline' },
  { mode: 'title', label: '按歌名', icon: 'musical-note-outline' },
  { mode: 'artist', label: '按歌手', icon: 'person-outline' },
  { mode: 'album', label: '按专辑', icon: 'disc-outline' },
];

export const TrackSortBar = React.memo(function TrackSortBar({
  mode,
  direction = 'asc',
  onChange,
  dark = false,
  compact = false,
  rightText,
}: TrackSortBarProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();

  const handlePress = (targetMode: TrackSortMode) => {
    if (targetMode === 'default') {
      onChange('default', 'asc');
      return;
    }
    if (mode === targetMode) {
      onChange(targetMode, direction === 'asc' ? 'desc' : 'asc');
      return;
    }
    onChange(targetMode, 'asc');
  };

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <View style={styles.pillsGroup}>
        {SORT_OPTIONS.map((opt) => {
          const active = mode === opt.mode;
          const bg = dark
            ? active
              ? 'rgba(255, 255, 255, 0.22)'
              : 'rgba(255, 255, 255, 0.08)'
            : active
              ? colors.accentSoft
              : colors.surfaceSubtle;
          const textColor = dark
            ? active
              ? '#FFFFFF'
              : 'rgba(255, 255, 255, 0.72)'
            : active
              ? colors.accent
              : colors.textSecondary;

          return (
            <Pressable
              key={opt.mode}
              onPress={() => handlePress(opt.mode)}
              style={({ pressed }) => [
                styles.pill,
                compact && styles.pillCompact,
                { backgroundColor: bg },
                pressed && { opacity: 0.82, transform: [{ scale: 0.97 }] },
              ]}
              accessibilityLabel={`切换排序：${opt.label}`}
            >
              <Ionicons name={opt.icon} size={compact ? 12 : 13} color={textColor} />
              <Text
                style={[
                  styles.pillText,
                  {
                    color: textColor,
                    fontSize: scaledFont(compact ? 11.5 : 12.5, fontScale),
                  },
                  active && styles.pillTextActive,
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
              {active && opt.mode !== 'default' ? (
                <Ionicons
                  name={direction === 'asc' ? 'arrow-up' : 'arrow-down'}
                  size={11}
                  color={textColor}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {rightText ? (
        <Text
          style={[
            styles.rightText,
            {
              color: dark ? 'rgba(255, 255, 255, 0.56)' : colors.textMuted,
              fontSize: scaledFont(11.5, fontScale),
            },
          ]}
          numberOfLines={1}
        >
          {rightText}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  rowCompact: {
    gap: 6,
  },
  pillsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  pillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 3,
  },
  pillText: {
    fontWeight: '500',
  },
  pillTextActive: {
    fontWeight: '700',
  },
  rightText: {
    fontVariant: ['tabular-nums'],
  },
});

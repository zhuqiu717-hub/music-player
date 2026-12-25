import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/theme/tokens';

interface VisualizerSlotProps {
  isPlaying: boolean;
  placeholderText?: string;
}

const BAR_HEIGHTS = [10, 20, 30, 18, 34, 24, 14, 28, 16, 22, 10];

/**
 * 纯音乐态无边框视觉插槽（VisualizerSlot）：
 * 去掉生硬虚线框，以极简柔光谐波律动条呈现，后续可直接替换为实时音频频谱或黑胶动效。
 */
export function VisualizerSlot({
  isPlaying,
  placeholderText = '纯音乐，请欣赏',
}: VisualizerSlotProps) {
  return (
    <View style={styles.slot}>
      <View style={styles.barsRow}>
        {BAR_HEIGHTS.map((height, idx) => (
          <View
            key={idx}
            style={[
              styles.bar,
              {
                height: isPlaying ? height : Math.max(6, Math.round(height * 0.36)),
                opacity: isPlaying ? 0.86 : 0.32,
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.caption}>{placeholderText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    width: '100%',
    maxWidth: 340,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
    gap: 10,
  },
  barsRow: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bar: {
    width: 3.5,
    borderRadius: theme.radius.pill,
    backgroundColor: '#FFFFFF',
  },
  caption: {
    ...theme.typography.caption,
    color: 'rgba(255, 255, 255, 0.56)',
    letterSpacing: 0.6,
  },
});

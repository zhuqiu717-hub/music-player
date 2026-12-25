import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';

interface FramelessButtonProps {
  label: string;
  active?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  dotColor?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * 统一「无框静息 · 选中/悬停显色」交互按钮（与左侧导航栏同一套视觉语法）：
 * - 默认状态：零边框、完全透明底，只保留克制排版的文字与图标
 * - 悬停 / 按压 / 选中状态：平滑浮现主题柔彩浅底 + 强调色文字
 */
export const FramelessButton = React.memo(function FramelessButton({
  label,
  active = false,
  icon,
  trailingIcon,
  dotColor,
  size = 'md',
  disabled = false,
  onPress,
  style,
}: FramelessButtonProps) {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const [hovered, setHovered] = useState(false);

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => {
        const revealed = active || hovered || pressed;
        return [
          styles.base,
          size === 'sm' ? styles.sm : styles.md,
          revealed && {
            backgroundColor: active
              ? colors.accentSoft
              : pressed
                ? colors.accentSoft
                : colors.surfaceSubtle,
          },
          pressed && styles.pressed,
          disabled && styles.disabled,
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const highlightText = active || pressed;
        const inkColor = highlightText
          ? colors.accent
          : hovered
            ? colors.textPrimary
            : colors.textSecondary;

        return (
          <>
            {dotColor ? (
              <View style={[styles.dot, { backgroundColor: dotColor }]} />
            ) : null}
            {icon ? (
              <Ionicons
                name={icon}
                size={size === 'sm' ? 14 : 16}
                color={inkColor}
              />
            ) : null}
            <Text
              style={[
                size === 'sm' ? styles.textSm : styles.textMd,
                {
                  color: inkColor,
                  fontSize: scaledFont(size === 'sm' ? 12 : 13, fontScale),
                },
                active && styles.textActive,
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
            {trailingIcon ? (
              <Ionicons
                name={trailingIcon}
                size={size === 'sm' ? 13 : 15}
                color={inkColor}
              />
            ) : null}
          </>
        );
      }}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: theme.radius.md,
    backgroundColor: 'transparent',
  },
  sm: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  md: {
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  textSm: {
    ...theme.typography.caption,
    fontWeight: '500',
  },
  textMd: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  textActive: {
    fontWeight: '600',
  },
});

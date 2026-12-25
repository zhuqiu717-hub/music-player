import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import {
  ACCENT_TONES,
  THEME_PALETTES,
  type AccentToneId,
  type ThemePaletteId,
} from '@/theme/palettes';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

/**
 * 参考「黑曜棱镜 (Obsidian Prism)」的无边框外观配色选择器：
 * - 4 套深浅基础色板卡片：未选中零描边，选中浮现主题柔彩底色
 * - 5 档工业强调色：静息无框，选中/悬停显色
 */
export function ThemePickerSection() {
  const { paletteId, accentTone, colors, setThemePalette, setAccentTone } =
    useAppTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.surface }]}>
      <View style={styles.blockHeader}>
        <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
          光学基础色板
        </Text>
        <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
          参考黑曜棱镜 · 两套深色与两套浅色，切换后立即生效并持久保存
        </Text>
      </View>

      <View style={styles.paletteGrid}>
        {THEME_PALETTES.map((item) => {
          const active = item.id === paletteId;
          return (
            <Pressable
              key={item.id}
              onPress={() => void setThemePalette(item.id as ThemePaletteId)}
              style={({ pressed }) => [
                styles.paletteCard,
                {
                  backgroundColor: active
                    ? colors.accentSoft
                    : pressed
                      ? colors.surfaceSubtle
                      : 'transparent',
                },
              ]}
            >
              <View
                style={[
                  styles.miniPreview,
                  { backgroundColor: item.previewCanvas },
                ]}
              >
                <View
                  style={[
                    styles.miniSidebar,
                    { backgroundColor: item.previewSidebar },
                  ]}
                >
                  <View
                    style={[
                      styles.miniNavActive,
                      { backgroundColor: item.previewAccent },
                    ]}
                  />
                  <View
                    style={[
                      styles.miniNavDot,
                      {
                        backgroundColor: item.isDark
                          ? 'rgba(255,255,255,0.22)'
                          : 'rgba(15,23,42,0.16)',
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.miniNavDot,
                      {
                        backgroundColor: item.isDark
                          ? 'rgba(255,255,255,0.14)'
                          : 'rgba(15,23,42,0.10)',
                      },
                    ]}
                  />
                </View>

                <View style={styles.miniContent}>
                  <View
                    style={[
                      styles.miniHero,
                      { backgroundColor: item.previewCard },
                    ]}
                  >
                    <View
                      style={[
                        styles.miniAccentBar,
                        { backgroundColor: item.previewAccent },
                      ]}
                    />
                  </View>
                  <View style={styles.miniRow}>
                    <View
                      style={[
                        styles.miniTile,
                        { backgroundColor: item.previewCard },
                      ]}
                    />
                    <View
                      style={[
                        styles.miniTile,
                        { backgroundColor: item.previewCard },
                      ]}
                    />
                  </View>
                </View>

                {active ? (
                  <View
                    style={[
                      styles.activeCheck,
                      { backgroundColor: colors.accent },
                    ]}
                  >
                    <Ionicons
                      name="checkmark"
                      size={12}
                      color={colors.accentForeground}
                    />
                  </View>
                ) : null}
              </View>

              <View style={styles.paletteMeta}>
                <View style={styles.paletteTitleRow}>
                  <Text
                    style={[
                      styles.paletteName,
                      { color: active ? colors.accent : colors.textPrimary },
                    ]}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={[styles.paletteModeTag, { color: colors.textMuted }]}
                  >
                    {item.isDark ? '深色' : '浅色'}
                  </Text>
                </View>
                <Text
                  style={[styles.paletteDesc, { color: colors.textMuted }]}
                  numberOfLines={2}
                >
                  {item.description}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.accentBlock}>
        <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
          工业强调色
        </Text>
        <View style={styles.accentRow}>
          {ACCENT_TONES.map((tone) => {
            const active = tone.id === accentTone;
            const swatchColor =
              tone.id === 'default'
                ? THEME_PALETTES.find((p) => p.id === paletteId)?.previewAccent ??
                  tone.darkHex
                : colors.isDark
                  ? tone.darkHex
                  : tone.lightHex;

            return (
              <FramelessButton
                key={tone.id}
                label={tone.name}
                dotColor={swatchColor}
                size="sm"
                active={active}
                onPress={() => void setAccentTone(tone.id as AccentToneId)}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
    ...theme.shadows.soft,
  },
  blockHeader: {
    gap: 3,
  },
  blockTitle: {
    ...theme.typography.titleSm,
  },
  blockSubtitle: {
    ...theme.typography.caption,
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  paletteCard: {
    flexGrow: 1,
    flexBasis: 190,
    minWidth: 168,
    borderRadius: theme.radius.lg,
    padding: 10,
    gap: 10,
  },
  miniPreview: {
    height: 76,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    overflow: 'hidden',
    position: 'relative',
  },
  miniSidebar: {
    width: 34,
    padding: 7,
    gap: 5,
  },
  miniNavActive: {
    height: 10,
    borderRadius: 4,
  },
  miniNavDot: {
    height: 6,
    borderRadius: 3,
  },
  miniContent: {
    flex: 1,
    padding: 7,
    gap: 6,
  },
  miniHero: {
    height: 28,
    borderRadius: 6,
    padding: 6,
    justifyContent: 'center',
  },
  miniAccentBar: {
    width: 28,
    height: 5,
    borderRadius: 3,
  },
  miniRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  miniTile: {
    flex: 1,
    borderRadius: 6,
  },
  activeCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paletteMeta: {
    gap: 3,
    paddingHorizontal: 2,
  },
  paletteTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paletteName: {
    ...theme.typography.titleSm,
  },
  paletteModeTag: {
    ...theme.typography.micro,
  },
  paletteDesc: {
    ...theme.typography.micro,
    lineHeight: 15,
  },
  accentBlock: {
    gap: theme.spacing.sm,
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
});

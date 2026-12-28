import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import {
  AuroraGlassOverlay,
  getGlowTextStyle,
} from '@/components/common/AuroraGlassSurface';
import { FramelessButton } from '@/components/common/FramelessButton';
import { LinearSlider } from '@/components/common/LinearSlider';
import { useSettingsStore } from '@/store/settingsStore';
import {
  ACCENT_TONES,
  THEME_PALETTES,
  contrastForegroundForHex,
  type AccentToneId,
  type ThemePaletteId,
} from '@/theme/palettes';
import { theme } from '@/theme/tokens';
import { scaledFont, useAppTheme } from '@/theme/useAppTheme';

// 12 色相 × 3 档明度 = 36 色自由取色卡矩阵
const SWATCH_ROWS: string[][] = [
  ['#FDA4AF', '#FDBA74', '#FDE047', '#BEF264', '#6EE7B7', '#67E8F9', '#93C5FD', '#A5B4FC', '#C4B5FD', '#D8B4FE', '#F0ABFC', '#F9A8D4'],
  ['#F43F5E', '#F97316', '#EAB308', '#84CC16', '#10B981', '#06B6D4', '#3B82F6', '#6366F1', '#9B7EDE', '#A855F7', '#D946EF', '#EC4899'],
  ['#BE123C', '#C2410C', '#A16207', '#4D7C0F', '#047857', '#0E7490', '#1D4ED8', '#4338CA', '#6D28D9', '#7E22CE', '#A21CAF', '#BE185D'],
];

export function ThemePickerSection() {
  const {
    paletteId,
    accentTone,
    customAccentHex,
    customBackgroundUri,
    useAlbumBackground,
    backgroundBlur,
    backgroundOpacity,
    fontScale,
    customTextColor,
    ambientEdgeGlow,
    ambientEdgeIntensity,
    colors,
    setThemePalette,
    setAccentTone,
    setCustomAccentHex,
    setCustomBackgroundUri,
    setUseAlbumBackground,
    setBackgroundBlur,
    setBackgroundOpacity,
    setFontScale,
    setCustomTextColor,
    setAmbientEdgeGlow,
    setAmbientEdgeIntensity,
  } = useAppTheme();
  const [hexDraft, setHexDraft] = useState(customAccentHex ?? colors.accent);
  const [textHexDraft, setTextHexDraft] = useState(customTextColor ?? colors.textPrimary);
  const [paletteExpanded, setPaletteExpanded] = useState(false);
  const [accentSwatchExpanded, setAccentSwatchExpanded] = useState(false);
  const [textColorExpanded, setTextColorExpanded] = useState(false);
  const activePalette =
    THEME_PALETTES.find((item) => item.id === paletteId) ?? THEME_PALETTES[0];
  const [glowPreview, setGlowPreview] = useState(ambientEdgeIntensity);
  const [blurPreview, setBlurPreview] = useState(backgroundBlur);
  const [opacityPreview, setOpacityPreview] = useState(backgroundOpacity);

  useEffect(() => {
    setGlowPreview(ambientEdgeIntensity);
  }, [ambientEdgeIntensity]);

  useEffect(() => {
    setBlurPreview(backgroundBlur);
  }, [backgroundBlur]);

  useEffect(() => {
    setOpacityPreview(backgroundOpacity);
  }, [backgroundOpacity]);

  useEffect(() => {
    setHexDraft(customAccentHex ?? colors.accent);
  }, [customAccentHex, colors.accent]);

  useEffect(() => {
    setTextHexDraft(customTextColor ?? colors.textPrimary);
  }, [customTextColor, colors.textPrimary]);

  const applyTextHexDraft = (raw: string) => {
    const cleaned = raw.trim();
    setTextHexDraft(cleaned);
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      void setCustomTextColor(normalized.toUpperCase());
    }
  };

  const handlePickBackground = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        await setCustomBackgroundUri(res.assets[0].uri);
      }
    } catch {
      // 忽略取消或选择异常
    }
  };

  const previewBackgroundBlur = useSettingsStore((s) => s.previewBackgroundBlur);
  const previewBackgroundOpacity = useSettingsStore((s) => s.previewBackgroundOpacity);
  const previewAmbientEdgeIntensity = useSettingsStore((s) => s.previewAmbientEdgeIntensity);
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const setAuroraGlowUi = useSettingsStore((s) => s.setAuroraGlowUi);
  const resetBackgroundToDefault = useSettingsStore((s) => s.resetBackgroundToDefault);

  const applyHexDraft = (raw: string) => {
    const cleaned = raw.trim();
    setHexDraft(cleaned);
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      void setCustomAccentHex(normalized.toUpperCase());
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.surface }]}>
      <Pressable
        onPress={() => setPaletteExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={paletteExpanded ? '收起光学基础色板' : '展开光学基础色板'}
        style={({ pressed }) => [
          styles.collapsibleHeaderRow,
          { backgroundColor: colors.surfaceMuted },
          pressed && { opacity: 0.84 },
        ]}
      >
        <View style={styles.collapsibleHeaderText}>
          <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
            光学基础色板
          </Text>
          <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
            当前：{activePalette.name}（{activePalette.isDark ? '深色' : '浅色'}）· 三套深色与一套浅色
          </Text>
        </View>
        <View style={styles.collapsibleHeaderRight}>
          <View
            style={[
              styles.collapsibleSwatchDot,
              { backgroundColor: activePalette.previewCanvas },
            ]}
          />
          <Text style={[styles.collapsibleToggleText, { color: colors.textSecondary }]}>
            {paletteExpanded ? '收起' : '展开色板'}
          </Text>
          <Ionicons
            name={paletteExpanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textMuted}
          />
        </View>
      </Pressable>

      {paletteExpanded ? (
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
      ) : null}

      <View style={styles.accentBlock}>
        <Pressable
          onPress={() => setAccentSwatchExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={accentSwatchExpanded ? '收起自由取色卡' : '展开自由取色卡'}
          style={({ pressed }) => [
            styles.collapsibleHeaderRow,
            { backgroundColor: colors.surfaceMuted },
            pressed && { opacity: 0.84 },
          ]}
        >
          <View style={styles.collapsibleHeaderText}>
            <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
              自由取色卡
            </Text>
            <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
              点选 36 色块或输入 #HEX 色值，实时全局生效
            </Text>
          </View>
          <View style={styles.collapsibleHeaderRight}>
            <View
              style={[
                styles.collapsibleSwatchDot,
                { backgroundColor: colors.accent },
              ]}
            />
            <Text style={[styles.collapsibleToggleText, { color: colors.textSecondary }]}>
              {accentSwatchExpanded ? '收起' : '展开选色卡'}
            </Text>
            <Ionicons
              name={accentSwatchExpanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        {accentSwatchExpanded ? (
          <>
            <View style={styles.accentRow}>
              {ACCENT_TONES.map((tone) => {
                const active = !customAccentHex && tone.id === accentTone;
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
                    onPress={() => {
                      setHexDraft(swatchColor);
                      void setAccentTone(tone.id as AccentToneId);
                    }}
                  />
                );
              })}
            </View>

            <View style={styles.swatchCard}>
              {SWATCH_ROWS.map((row, rowIdx) => (
                <View key={rowIdx} style={styles.swatchRow}>
                  {row.map((hex) => {
                    const selected =
                      (customAccentHex || colors.accent).toUpperCase() === hex.toUpperCase();
                    return (
                      <Pressable
                        key={hex}
                        onPress={() => {
                          setHexDraft(hex);
                          void setCustomAccentHex(hex);
                        }}
                        style={[
                          styles.swatchCell,
                          { backgroundColor: hex },
                          selected && styles.swatchCellSelected,
                        ]}
                        accessibilityLabel={`选择颜色 ${hex}`}
                      >
                        {selected ? (
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color={contrastForegroundForHex(hex)}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={styles.customHexRow}>
              <View
                style={[styles.customHexPreview, { backgroundColor: colors.accent }]}
              />
              <TextInput
                value={hexDraft}
                onChangeText={applyHexDraft}
                placeholder="#C4B5FD"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={7}
                style={[
                  styles.customHexInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              {customAccentHex ? (
                <FramelessButton
                  label="恢复默认"
                  size="sm"
                  onPress={() => {
                    void setCustomAccentHex(undefined);
                  }}
                />
              ) : null}
            </View>
          </>
        ) : null}
      </View>

      {/* 自定义背景图片 + 磨砂度与不透明度实时调节 */}
      <View style={styles.accentBlock}>
        <View style={styles.blockHeader}>
          <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
            自定义背景与磨砂质感
          </Text>
          <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
            深空黑曜默认采用银河星空背景；也可从本机任选图片，并自由调节磨砂度与不透明度
          </Text>
        </View>

        <View style={styles.accentRow}>
          <FramelessButton
            label="跟随当前专辑封面"
            icon="disc-outline"
            size="sm"
            active={useAlbumBackground}
            onPress={() => void setUseAlbumBackground(!useAlbumBackground)}
          />
          <FramelessButton
            label={customBackgroundUri ? '更换自定义图片' : '选择自定义背景图片'}
            icon="image-outline"
            size="sm"
            active={!useAlbumBackground && Boolean(customBackgroundUri)}
            onPress={() => void handlePickBackground()}
          />
          {customBackgroundUri || useAlbumBackground ? (
            <FramelessButton
              label="恢复默认背景"
              icon="refresh-outline"
              size="sm"
              onPress={() => {
                void resetBackgroundToDefault();
              }}
            />
          ) : null}
        </View>

        <View style={styles.sliderControlBlock}>
          <View style={styles.sliderLabelRow}>
            <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>
              背景磨砂度（模糊半径）
            </Text>
            <Text style={[styles.sliderValue, { color: colors.accent }]}>
              {Math.round(blurPreview)} px
            </Text>
          </View>
          <LinearSlider
            value={blurPreview}
            min={0}
            max={36}
            step={1}
            accentColor={colors.accent}
            trackColor={colors.surfaceMuted}
            onChange={(v) => {
              setBlurPreview(v);
              previewBackgroundBlur(v);
            }}
            onCommit={(v) => void setBackgroundBlur(v)}
          />
        </View>

        <View style={styles.sliderControlBlock}>
          <View style={styles.sliderLabelRow}>
            <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>
              背景不透明度
            </Text>
            <Text style={[styles.sliderValue, { color: colors.accent }]}>
              {Math.round(opacityPreview * 100)}%
            </Text>
          </View>
          <LinearSlider
            value={opacityPreview}
            min={0.1}
            max={1}
            step={0.01}
            accentColor={colors.accent}
            trackColor={colors.surfaceMuted}
            onChange={(v) => {
              setOpacityPreview(v);
              previewBackgroundOpacity(v);
            }}
            onCommit={(v) => void setBackgroundOpacity(v)}
          />
        </View>
      </View>

      {/* 字体大小与字体颜色自定义（适配任意自定义背景确保清晰易读） */}
      <View style={styles.accentBlock}>
        <View style={styles.blockHeader}>
          <Text
            style={[
              styles.blockTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale),
                lineHeight: scaledFont(theme.typography.titleSm.lineHeight, fontScale),
              },
            ]}
          >
            字体大小与颜色
          </Text>
          <Text
            style={[
              styles.blockSubtitle,
              {
                color: colors.textMuted,
                fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                lineHeight: scaledFont(theme.typography.caption.lineHeight, fontScale),
              },
            ]}
          >
            更换自定义背景后若文字不够清晰，可随时调节全局文字颜色与字号比例
          </Text>
        </View>

        <View
          style={[
            styles.fontPreviewCard,
            { backgroundColor: colors.surfaceMuted },
          ]}
        >
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: scaledFont(16, fontScale),
              lineHeight: scaledFont(22, fontScale),
              fontWeight: '700',
            }}
            numberOfLines={1}
          >
            字体实时预览 · 我的音乐 MUSIC
          </Text>
          <Text
            style={{
              color: colors.textSecondary,
              fontSize: scaledFont(13, fontScale),
              lineHeight: scaledFont(18, fontScale),
            }}
            numberOfLines={1}
          >
            当前缩放 {Math.round(fontScale * 100)}% · 首页、歌单、播放页与设置页同步生效
          </Text>
        </View>

        <View style={styles.sliderControlBlock}>
          <View style={styles.sliderLabelRow}>
            <Text
              style={[
                styles.sliderLabel,
                {
                  color: colors.textSecondary,
                  fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                },
              ]}
            >
              字体大小比例
            </Text>
            <Text
              style={[
                styles.sliderValue,
                {
                  color: colors.accent,
                  fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                },
              ]}
            >
              {Math.round(fontScale * 100)}%
            </Text>
          </View>
          <View style={styles.stepPillRow}>
            {[
              { label: '小 85%', val: 0.85 },
              { label: '标准 100%', val: 1.0 },
              { label: '偏大 115%', val: 1.15 },
              { label: '特大 130%', val: 1.3 },
            ].map((opt) => (
              <FramelessButton
                key={opt.label}
                label={opt.label}
                size="sm"
                active={Math.abs(fontScale - opt.val) < 0.03}
                onPress={() => void setFontScale(opt.val)}
              />
            ))}
          </View>
        </View>

        <View style={styles.sliderControlBlock}>
          <Pressable
            onPress={() => setTextColorExpanded((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={textColorExpanded ? '收起全局文字颜色' : '展开全局文字颜色'}
            style={({ pressed }) => [
              styles.collapsibleHeaderRow,
              { backgroundColor: colors.surfaceMuted },
              pressed && { opacity: 0.84 },
            ]}
          >
            <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>
              全局文字颜色
            </Text>
            <View style={styles.collapsibleHeaderRight}>
              <View
                style={[
                  styles.collapsibleSwatchDot,
                  { backgroundColor: colors.textPrimary },
                ]}
              />
              <Text style={[styles.collapsibleToggleText, { color: colors.textSecondary }]}>
                {textColorExpanded ? '收起' : '展开选色'}
              </Text>
              <Ionicons
                name={textColorExpanded ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            </View>
          </Pressable>

          {textColorExpanded ? (
            <>
              <View style={styles.accentRow}>
                {[
                  { label: '跟随主题', hex: undefined },
                  { label: '纯白', hex: '#FFFFFF' },
                  { label: '雾银', hex: '#E2E8F0' },
                  { label: '暖米白', hex: '#FEF3C7' },
                  { label: '薰衣草白', hex: '#EDE9FE' },
                  { label: '深墨黑', hex: '#0F172A' },
                ].map((opt) => {
                  const active = opt.hex
                    ? customTextColor?.toUpperCase() === opt.hex
                    : !customTextColor;
                  return (
                    <FramelessButton
                      key={opt.label}
                      label={opt.label}
                      dotColor={opt.hex ?? colors.textPrimary}
                      size="sm"
                      active={active}
                      onPress={() => {
                        setTextHexDraft(opt.hex ?? colors.textPrimary);
                        void setCustomTextColor(opt.hex);
                      }}
                    />
                  );
                })}
              </View>
              <View style={styles.customHexRow}>
                <View
                  style={[styles.customHexPreview, { backgroundColor: colors.textPrimary }]}
                />
                <TextInput
                  value={textHexDraft}
                  onChangeText={applyTextHexDraft}
                  placeholder="#FFFFFF"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={7}
                  style={[
                    styles.customHexInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </>
          ) : null}
        </View>
      </View>

      {/* 极光玻璃质感与发光字效（发光 / 不发光二选一 + 实时预览） */}
      <View style={styles.accentBlock}>
        <View style={styles.edgeGlowRow}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
              极光玻璃与发光字效
            </Text>
            <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
              控制迷你播放条、3D 专辑封面、高亮歌词与睡眠定时弹窗的极光玻璃折射与字体微辉光
            </Text>
          </View>
          <View style={styles.glowModeRow}>
            <FramelessButton
              label="发光"
              icon="sparkles-outline"
              size="sm"
              active={auroraGlowUi}
              onPress={() => void setAuroraGlowUi(true)}
            />
            <FramelessButton
              label="不发光"
              size="sm"
              active={!auroraGlowUi}
              onPress={() => void setAuroraGlowUi(false)}
            />
          </View>
        </View>

        <View
          style={[
            styles.auroraPreviewCard,
            {
              backgroundColor: colors.isDark ? '#0B1320' : '#182234',
            },
          ]}
        >
          <AuroraGlassOverlay
            enabled={auroraGlowUi}
            variant="halo"
            borderRadius={16}
          />
          <View style={styles.auroraPreviewContent}>
            <Text
              style={[
                styles.auroraPreviewTitle,
                getGlowTextStyle(auroraGlowUi, { intensity: 'strong' }),
              ]}
            >
              Chordy7 · 极光玻璃预览
            </Text>
            <Text style={styles.auroraPreviewSub}>
              {auroraGlowUi
                ? '当前为发光模式：深底极光内光边 + 高纯度微辉光字效'
                : '当前为不发光模式：纯净扁平玻璃，关闭所有边缘与文字发光'}
            </Text>
          </View>
        </View>
      </View>

      {/* 屏幕边缘音乐氛围灯开关 + 线性光效强弱滑动条 */}
      <View style={styles.accentBlock}>
        <View style={styles.edgeGlowRow}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[styles.blockTitle, { color: colors.textPrimary }]}>
              屏幕边缘音乐氛围灯
            </Text>
            <Text style={[styles.blockSubtitle, { color: colors.textMuted }]}>
              按专辑封面实时取色，在屏幕四边随音乐柔和呼吸律动
            </Text>
          </View>
          <Switch
            value={ambientEdgeGlow}
            onValueChange={(v) => void setAmbientEdgeGlow(v)}
            trackColor={{ false: colors.surfaceMuted, true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.sliderControlBlock}>
          <View style={styles.sliderLabelRow}>
            <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>
              氛围灯效强弱
            </Text>
            <Text style={[styles.sliderValue, { color: colors.accent }]}>
              {Math.round(glowPreview * 100)}%
            </Text>
          </View>
          <LinearSlider
            value={glowPreview}
            min={0.1}
            max={1}
            step={0.01}
            disabled={!ambientEdgeGlow}
            accentColor={colors.accent}
            trackColor={colors.surfaceMuted}
            onChange={(v) => {
              setGlowPreview(v);
              previewAmbientEdgeIntensity(v);
            }}
            onCommit={(v) => void setAmbientEdgeIntensity(v)}
          />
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
  glowModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  auroraPreviewCard: {
    position: 'relative',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  auroraPreviewContent: {
    gap: 4,
  },
  auroraPreviewTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  auroraPreviewSub: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 12,
    lineHeight: 17,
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
  collapsibleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: theme.radius.md,
  },
  collapsibleHeaderText: {
    flex: 1,
    gap: 2,
  },
  collapsibleHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  collapsibleSwatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  collapsibleToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  swatchCard: {
    gap: 6,
    marginTop: 4,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 6,
  },
  swatchCell: {
    flex: 1,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchCellSelected: {
    transform: [{ scale: 1.08 }],
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  customHexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  customHexPreview: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  customHexInput: {
    width: 112,
    height: 34,
    borderRadius: theme.radius.md,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sliderControlBlock: {
    gap: 6,
    marginTop: 4,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  sliderValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stepPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  fontPreviewCard: {
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 4,
  },
  edgeGlowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingTop: 4,
  },
});

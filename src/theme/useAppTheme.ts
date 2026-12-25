import { useMemo } from 'react';
import { useSettingsStore } from '@/store/settingsStore';
import {
  resolveThemeColors,
  type AccentToneId,
  type ResolvedThemeColors,
  type ThemePaletteId,
} from '@/theme/palettes';

export interface AppThemeContextValue {
  paletteId: ThemePaletteId;
  accentTone: AccentToneId;
  customAccentHex?: string;
  customBackgroundUri?: string;
  useAlbumBackground: boolean;
  backgroundBlur: number;
  backgroundOpacity: number;
  fontScale: number;
  customTextColor?: string;
  ambientEdgeGlow: boolean;
  ambientEdgeIntensity: number;
  colors: ResolvedThemeColors;
  isDark: boolean;
  setThemePalette: (palette: ThemePaletteId) => Promise<void>;
  setAccentTone: (tone: AccentToneId) => Promise<void>;
  setCustomAccentHex: (hex: string | undefined) => Promise<void>;
  setCustomBackgroundUri: (uri: string | undefined) => Promise<void>;
  setUseAlbumBackground: (enabled: boolean) => Promise<void>;
  setBackgroundBlur: (blur: number) => Promise<void>;
  setBackgroundOpacity: (opacity: number) => Promise<void>;
  setFontScale: (scale: number) => Promise<void>;
  setCustomTextColor: (hex: string | undefined) => Promise<void>;
  setAmbientEdgeGlow: (enabled: boolean) => Promise<void>;
  setAmbientEdgeIntensity: (intensity: number) => Promise<void>;
}

export function scaledFont(baseSize: number, fontScale: number): number {
  return Math.round(baseSize * fontScale * 10) / 10;
}

/** 仅订阅配色与明暗态，避免滑块拖动模糊度/灯效强度时触发全局重绘 */
export function useThemeColors(): { colors: ResolvedThemeColors; isDark: boolean } {
  const paletteId = useSettingsStore((s) => s.themePalette);
  const accentTone = useSettingsStore((s) => s.accentTone);
  const customAccentHex = useSettingsStore((s) => s.customAccentHex);
  const customTextColor = useSettingsStore((s) => s.customTextColor);

  const colors = useMemo(
    () => resolveThemeColors(paletteId, accentTone, customAccentHex, customTextColor),
    [paletteId, accentTone, customAccentHex, customTextColor]
  );

  return useMemo(() => ({ colors, isDark: colors.isDark }), [colors]);
}

export function useFontScale(): number {
  return useSettingsStore((s) => s.fontScale);
}

export function useBackgroundSettings() {
  const customBackgroundUri = useSettingsStore((s) => s.customBackgroundUri);
  const useAlbumBackground = useSettingsStore((s) => s.useAlbumBackground);
  const backgroundBlur = useSettingsStore((s) => s.backgroundBlur);
  const backgroundOpacity = useSettingsStore((s) => s.backgroundOpacity);
  return useMemo(
    () => ({
      customBackgroundUri,
      useAlbumBackground,
      backgroundBlur,
      backgroundOpacity,
    }),
    [customBackgroundUri, useAlbumBackground, backgroundBlur, backgroundOpacity]
  );
}

export function useAppTheme(): AppThemeContextValue {
  const paletteId = useSettingsStore((s) => s.themePalette);
  const accentTone = useSettingsStore((s) => s.accentTone);
  const customAccentHex = useSettingsStore((s) => s.customAccentHex);
  const customBackgroundUri = useSettingsStore((s) => s.customBackgroundUri);
  const useAlbumBackground = useSettingsStore((s) => s.useAlbumBackground);
  const backgroundBlur = useSettingsStore((s) => s.backgroundBlur);
  const backgroundOpacity = useSettingsStore((s) => s.backgroundOpacity);
  const fontScale = useSettingsStore((s) => s.fontScale);
  const customTextColor = useSettingsStore((s) => s.customTextColor);
  const ambientEdgeGlow = useSettingsStore((s) => s.ambientEdgeGlow);
  const ambientEdgeIntensity = useSettingsStore((s) => s.ambientEdgeIntensity);
  const setThemePalette = useSettingsStore((s) => s.setThemePalette);
  const setAccentTone = useSettingsStore((s) => s.setAccentTone);
  const setCustomAccentHex = useSettingsStore((s) => s.setCustomAccentHex);
  const setCustomBackgroundUri = useSettingsStore((s) => s.setCustomBackgroundUri);
  const setUseAlbumBackground = useSettingsStore((s) => s.setUseAlbumBackground);
  const setBackgroundBlur = useSettingsStore((s) => s.setBackgroundBlur);
  const setBackgroundOpacity = useSettingsStore((s) => s.setBackgroundOpacity);
  const setFontScale = useSettingsStore((s) => s.setFontScale);
  const setCustomTextColor = useSettingsStore((s) => s.setCustomTextColor);
  const setAmbientEdgeGlow = useSettingsStore((s) => s.setAmbientEdgeGlow);
  const setAmbientEdgeIntensity = useSettingsStore((s) => s.setAmbientEdgeIntensity);

  const colors = useMemo(
    () => resolveThemeColors(paletteId, accentTone, customAccentHex, customTextColor),
    [paletteId, accentTone, customAccentHex, customTextColor]
  );

  return useMemo(
    () => ({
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
      isDark: colors.isDark,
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
    }),
    [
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
    ]
  );
}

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
  colors: ResolvedThemeColors;
  isDark: boolean;
  setThemePalette: (palette: ThemePaletteId) => Promise<void>;
  setAccentTone: (tone: AccentToneId) => Promise<void>;
}

export function useAppTheme(): AppThemeContextValue {
  const paletteId = useSettingsStore((s) => s.themePalette);
  const accentTone = useSettingsStore((s) => s.accentTone);
  const setThemePalette = useSettingsStore((s) => s.setThemePalette);
  const setAccentTone = useSettingsStore((s) => s.setAccentTone);

  const colors = useMemo(
    () => resolveThemeColors(paletteId, accentTone),
    [paletteId, accentTone]
  );

  return {
    paletteId,
    accentTone,
    colors,
    isDark: colors.isDark,
    setThemePalette,
    setAccentTone,
  };
}

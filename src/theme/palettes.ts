export type ThemePaletteId = 'obsidian' | 'warm' | 'crystal' | 'alabaster';

export type AccentToneId = 'default' | 'cobalt' | 'iris' | 'amber' | 'mono';

export interface PaletteMeta {
  id: ThemePaletteId;
  name: string;
  enName: string;
  description: string;
  isDark: boolean;
  previewSidebar: string;
  previewCanvas: string;
  previewCard: string;
  previewAccent: string;
}

export interface AccentToneMeta {
  id: AccentToneId;
  name: string;
  darkHex: string;
  lightHex: string;
  darkForeground: string;
  lightForeground: string;
}

export const THEME_PALETTES: PaletteMeta[] = [
  {
    id: 'obsidian',
    name: '深空黑曜',
    enName: 'Obsidian',
    description: '冷调烟熏黑曜底色，高对比沉浸听歌',
    isDark: true,
    previewSidebar: '#09090B',
    previewCanvas: '#0E0E11',
    previewCard: '#161820',
    previewAccent: '#669DF6',
  },
  {
    id: 'warm',
    name: '暖炭玄岩',
    enName: 'Warm Basalt',
    description: '暖炭褐低蓝光夜间护眼质感',
    isDark: true,
    previewSidebar: '#10100F',
    previewCanvas: '#141413',
    previewCard: '#1E1C19',
    previewAccent: '#D97757',
  },
  {
    id: 'crystal',
    name: '白昼冷晶',
    enName: 'Daylight Crystal',
    description: '清透冷灰蓝侧栏与高明度晶莹画布',
    isDark: false,
    previewSidebar: '#E8EEF6',
    previewCanvas: '#F4F7FB',
    previewCard: '#FFFFFF',
    previewAccent: '#2563EB',
  },
  {
    id: 'alabaster',
    name: '暖白画册',
    enName: 'Alabaster',
    description: '柔和暖白纸色画布，编辑画册般温润层次',
    isDark: false,
    previewSidebar: '#EBE6DC',
    previewCanvas: '#F6F4EE',
    previewCard: '#FFFFFF',
    previewAccent: '#C25934',
  },
];

export const ACCENT_TONES: AccentToneMeta[] = [
  {
    id: 'default',
    name: '跟随主题',
    darkHex: '#669DF6',
    lightHex: '#C25934',
    darkForeground: '#0A0D14',
    lightForeground: '#FFFFFF',
  },
  {
    id: 'cobalt',
    name: '钴蓝',
    darkHex: '#669DF6',
    lightHex: '#2563EB',
    darkForeground: '#09111F',
    lightForeground: '#FFFFFF',
  },
  {
    id: 'iris',
    name: '鸢尾紫',
    darkHex: '#A58AF8',
    lightHex: '#7C3AED',
    darkForeground: '#120D24',
    lightForeground: '#FFFFFF',
  },
  {
    id: 'amber',
    name: '琥珀金',
    darkHex: '#F2B84B',
    lightHex: '#D97706',
    darkForeground: '#161108',
    lightForeground: '#FFFFFF',
  },
  {
    id: 'mono',
    name: '钛银单色',
    darkHex: '#D4D7E0',
    lightHex: '#272C36',
    darkForeground: '#0E0F14',
    lightForeground: '#F8FAFC',
  },
];

export interface ResolvedThemeColors {
  isDark: boolean;
  statusBarStyle: 'light' | 'dark';
  canvasGradient: readonly [string, string, string];
  sidebarBg: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  surfaceSubtle: string;
  specularEdge: string;
  backplateOne: string;
  backplateTwo: string;
  spotlightBg: string;
  spotlightBackplate: string;
  spotlightText: string;
  spotlightSubtext: string;
  spotlightChipBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentForeground: string;
  sidebarActiveBg: string;
  sidebarActiveText: string;
  miniPlayerBg: string;
  miniPlayerBorder: string;
  miniPlayerText: string;
  miniPlayerSubtext: string;
  miniPlayerPlayBg: string;
  miniPlayerPlayIcon: string;
  miniPlayerProgress: string;
  bottomTabBg: string;
  modalBg: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface BasePaletteSpec {
  isDark: boolean;
  canvasGradient: readonly [string, string, string];
  sidebarBg: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  surfaceSubtle: string;
  specularEdge: string;
  backplateOne: string;
  backplateTwo: string;
  spotlightBg: string;
  spotlightBackplate: string;
  spotlightText: string;
  spotlightSubtext: string;
  spotlightChipBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  defaultAccent: string;
  defaultAccentForeground: string;
  miniPlayerBg: string;
  miniPlayerBorder: string;
  bottomTabBg: string;
  modalBg: string;
}

const BASE_PALETTES: Record<ThemePaletteId, BasePaletteSpec> = {
  obsidian: {
    isDark: true,
    canvasGradient: ['#08090C', '#0B0C10', '#101218'],
    sidebarBg: '#09090B',
    background: '#0B0B0E',
    surface: 'rgba(20, 21, 27, 0.88)',
    surfaceElevated: '#1C1E26',
    surfaceMuted: 'rgba(255, 255, 255, 0.065)',
    surfaceSubtle: 'rgba(255, 255, 255, 0.036)',
    specularEdge: 'rgba(218, 228, 255, 0.09)',
    backplateOne: 'rgba(218, 228, 255, 0.14)',
    backplateTwo: 'rgba(218, 228, 255, 0.07)',
    spotlightBg: '#171A24',
    spotlightBackplate: 'rgba(218, 228, 255, 0.10)',
    spotlightText: '#F2F2F5',
    spotlightSubtext: 'rgba(242, 242, 245, 0.62)',
    spotlightChipBg: 'rgba(255, 255, 255, 0.09)',
    textPrimary: '#F2F2F5',
    textSecondary: '#C4C4CE',
    textMuted: '#8A8A98',
    defaultAccent: '#669DF6',
    defaultAccentForeground: '#09111F',
    miniPlayerBg: 'rgba(20, 22, 30, 0.94)',
    miniPlayerBorder: 'rgba(218, 228, 255, 0.11)',
    bottomTabBg: 'rgba(12, 13, 18, 0.95)',
    modalBg: '#15171F',
  },
  warm: {
    isDark: true,
    canvasGradient: ['#0E0D0C', '#141312', '#191715'],
    sidebarBg: '#10100F',
    background: '#141413',
    surface: 'rgba(27, 25, 23, 0.90)',
    surfaceElevated: '#23201D',
    surfaceMuted: 'rgba(245, 240, 230, 0.068)',
    surfaceSubtle: 'rgba(245, 240, 230, 0.038)',
    specularEdge: 'rgba(245, 240, 230, 0.095)',
    backplateOne: 'rgba(245, 240, 230, 0.14)',
    backplateTwo: 'rgba(245, 240, 230, 0.07)',
    spotlightBg: '#221E1A',
    spotlightBackplate: 'rgba(245, 240, 230, 0.10)',
    spotlightText: '#F2EFE9',
    spotlightSubtext: 'rgba(242, 239, 233, 0.62)',
    spotlightChipBg: 'rgba(245, 240, 230, 0.09)',
    textPrimary: '#F2EFE9',
    textSecondary: '#CEC8BC',
    textMuted: '#A39E93',
    defaultAccent: '#D97757',
    defaultAccentForeground: '#FFFFFF',
    miniPlayerBg: 'rgba(26, 24, 21, 0.94)',
    miniPlayerBorder: 'rgba(245, 240, 230, 0.11)',
    bottomTabBg: 'rgba(17, 16, 14, 0.95)',
    modalBg: '#1B1917',
  },
  crystal: {
    isDark: false,
    canvasGradient: ['#E8EEF6', '#F1F5FB', '#F6F9FD'],
    sidebarBg: '#E8EEF6',
    background: '#F4F7FB',
    surface: 'rgba(255, 255, 255, 0.84)',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: 'rgba(15, 23, 42, 0.055)',
    surfaceSubtle: 'rgba(15, 23, 42, 0.032)',
    specularEdge: 'rgba(15, 23, 42, 0.06)',
    backplateOne: 'rgba(15, 23, 42, 0.12)',
    backplateTwo: 'rgba(15, 23, 42, 0.06)',
    spotlightBg: '#0F172A',
    spotlightBackplate: 'rgba(255, 255, 255, 0.10)',
    spotlightText: '#F8FAFC',
    spotlightSubtext: 'rgba(248, 250, 252, 0.62)',
    spotlightChipBg: 'rgba(255, 255, 255, 0.11)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#596880',
    defaultAccent: '#2563EB',
    defaultAccentForeground: '#FFFFFF',
    miniPlayerBg: 'rgba(15, 23, 42, 0.90)',
    miniPlayerBorder: 'rgba(255, 255, 255, 0.08)',
    bottomTabBg: 'rgba(244, 247, 251, 0.95)',
    modalBg: '#FFFFFF',
  },
  alabaster: {
    isDark: false,
    canvasGradient: ['#EBE6DC', '#F2EEE6', '#F6F4EE'],
    sidebarBg: '#EBE6DC',
    background: '#F6F4EE',
    surface: 'rgba(255, 255, 255, 0.80)',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: 'rgba(42, 32, 20, 0.058)',
    surfaceSubtle: 'rgba(42, 32, 20, 0.034)',
    specularEdge: 'rgba(42, 32, 20, 0.065)',
    backplateOne: 'rgba(42, 32, 20, 0.13)',
    backplateTwo: 'rgba(42, 32, 20, 0.065)',
    spotlightBg: '#1C1814',
    spotlightBackplate: 'rgba(255, 255, 255, 0.09)',
    spotlightText: '#FAF8F5',
    spotlightSubtext: 'rgba(250, 248, 245, 0.62)',
    spotlightChipBg: 'rgba(255, 255, 255, 0.10)',
    textPrimary: '#1C1814',
    textSecondary: '#3F3830',
    textMuted: '#645B50',
    defaultAccent: '#C25934',
    defaultAccentForeground: '#FFFFFF',
    miniPlayerBg: 'rgba(28, 24, 20, 0.91)',
    miniPlayerBorder: 'rgba(255, 255, 255, 0.08)',
    bottomTabBg: 'rgba(246, 244, 238, 0.95)',
    modalBg: '#FAF8F4',
  },
};

export function resolveThemeColors(
  paletteId: ThemePaletteId,
  accentTone: AccentToneId
): ResolvedThemeColors {
  const base = BASE_PALETTES[paletteId] ?? BASE_PALETTES.obsidian;
  const toneMeta = ACCENT_TONES.find((t) => t.id === accentTone);

  const accent =
    accentTone === 'default' || !toneMeta
      ? base.defaultAccent
      : base.isDark
        ? toneMeta.darkHex
        : toneMeta.lightHex;

  const accentForeground =
    accentTone === 'default' || !toneMeta
      ? base.defaultAccentForeground
      : base.isDark
        ? toneMeta.darkForeground
        : toneMeta.lightForeground;

  return {
    isDark: base.isDark,
    statusBarStyle: base.isDark ? 'light' : 'dark',
    canvasGradient: base.canvasGradient,
    sidebarBg: base.sidebarBg,
    background: base.background,
    surface: base.surface,
    surfaceElevated: base.surfaceElevated,
    surfaceMuted: base.surfaceMuted,
    surfaceSubtle: base.surfaceSubtle,
    specularEdge: base.specularEdge,
    backplateOne: base.backplateOne,
    backplateTwo: base.backplateTwo,
    spotlightBg: base.spotlightBg,
    spotlightBackplate: base.spotlightBackplate,
    spotlightText: base.spotlightText,
    spotlightSubtext: base.spotlightSubtext,
    spotlightChipBg: base.spotlightChipBg,
    textPrimary: base.textPrimary,
    textSecondary: base.textSecondary,
    textMuted: base.textMuted,
    accent,
    accentSoft: hexToRgba(accent, base.isDark ? 0.18 : 0.12),
    accentForeground,
    // 侧栏与全局统一选中态：静息无框，选中后浮现主题柔彩浅底 + 强调色文字（深浅双模一致克制）
    sidebarActiveBg: hexToRgba(accent, base.isDark ? 0.16 : 0.12),
    sidebarActiveText: accent,
    miniPlayerBg: base.miniPlayerBg,
    miniPlayerBorder: base.miniPlayerBorder,
    miniPlayerText: '#FFFFFF',
    miniPlayerSubtext: 'rgba(255, 255, 255, 0.58)',
    miniPlayerPlayBg: accent,
    miniPlayerPlayIcon: accentForeground,
    miniPlayerProgress: accent,
    bottomTabBg: base.bottomTabBg,
    modalBg: base.modalBg,
    danger: base.isDark ? '#E5534B' : '#DC2626',
    dangerSoft: base.isDark ? 'rgba(229, 83, 75, 0.16)' : 'rgba(220, 38, 38, 0.10)',
    success: base.isDark ? '#50A37B' : '#059669',
    successSoft: base.isDark ? 'rgba(80, 163, 123, 0.16)' : 'rgba(5, 150, 105, 0.12)',
  };
}

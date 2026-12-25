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
    name: '星蓝柔粉',
    enName: 'Azure Blush',
    description: '深邃星蓝底色碰撞柔亮樱花粉，浪漫通透层次',
    isDark: true,
    previewSidebar: '#0B132B',
    previewCanvas: '#132043',
    previewCard: '#1C2951',
    previewAccent: '#F472B6',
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
    name: '静谧雾灰',
    enName: 'Slate Sage',
    description: '低饱和雾炭灰画布搭配柔和冷白与鼠尾草抹茶绿高亮',
    isDark: true,
    previewSidebar: '#1F2227',
    previewCanvas: '#26292F',
    previewCard: '#2F333B',
    previewAccent: '#A7C080',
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
    name: '薰衣草紫',
    darkHex: '#C4B5FD',
    lightHex: '#9B7EDE',
    darkForeground: '#150E28',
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
    canvasGradient: ['#0B132B', '#132043', '#231942'],
    sidebarBg: '#0B132B',
    background: '#132043',
    surface: 'rgba(24, 34, 68, 0.88)',
    surfaceElevated: '#1D2951',
    surfaceMuted: 'rgba(244, 180, 224, 0.085)',
    surfaceSubtle: 'rgba(244, 180, 224, 0.045)',
    specularEdge: 'rgba(244, 180, 224, 0.13)',
    backplateOne: 'rgba(244, 114, 182, 0.16)',
    backplateTwo: 'rgba(147, 197, 253, 0.10)',
    spotlightBg: '#162040',
    spotlightBackplate: 'rgba(244, 114, 182, 0.12)',
    spotlightText: '#F8F4FF',
    spotlightSubtext: 'rgba(240, 228, 255, 0.68)',
    spotlightChipBg: 'rgba(244, 114, 182, 0.12)',
    textPrimary: '#F8F4FF',
    textSecondary: '#D8CBEB',
    textMuted: '#9F97BE',
    defaultAccent: '#F472B6',
    defaultAccentForeground: '#1B0C1C',
    miniPlayerBg: 'rgba(18, 28, 56, 0.94)',
    miniPlayerBorder: 'rgba(244, 114, 182, 0.16)',
    bottomTabBg: 'rgba(11, 19, 43, 0.95)',
    modalBg: '#152042',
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
    isDark: true,
    canvasGradient: ['#22252A', '#26292F', '#2B2E35'],
    sidebarBg: '#1F2227',
    background: '#26292F',
    surface: 'rgba(47, 51, 59, 0.88)',
    surfaceElevated: '#333842',
    surfaceMuted: 'rgba(230, 234, 242, 0.075)',
    surfaceSubtle: 'rgba(230, 234, 242, 0.04)',
    specularEdge: 'rgba(230, 234, 242, 0.09)',
    backplateOne: 'rgba(230, 234, 242, 0.12)',
    backplateTwo: 'rgba(230, 234, 242, 0.06)',
    spotlightBg: '#2B2F37',
    spotlightBackplate: 'rgba(230, 234, 242, 0.09)',
    spotlightText: '#E6E8EC',
    spotlightSubtext: 'rgba(230, 232, 236, 0.62)',
    spotlightChipBg: 'rgba(230, 234, 242, 0.08)',
    textPrimary: '#E6E8EC',
    textSecondary: '#B5BAC4',
    textMuted: '#848B98',
    defaultAccent: '#A7C080',
    defaultAccentForeground: '#181E14',
    miniPlayerBg: 'rgba(34, 37, 43, 0.95)',
    miniPlayerBorder: 'rgba(230, 234, 242, 0.10)',
    bottomTabBg: 'rgba(31, 34, 39, 0.96)',
    modalBg: '#2B2F37',
  },
};

function isValidHexColor(hex?: string): hex is string {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function contrastForegroundForHex(hex: string): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0E1117' : '#FFFFFF';
}

export function resolveThemeColors(
  paletteId: ThemePaletteId,
  accentTone: AccentToneId,
  customAccentHex?: string,
  customTextHex?: string
): ResolvedThemeColors {
  const base = BASE_PALETTES[paletteId] ?? BASE_PALETTES.obsidian;
  const toneMeta = ACCENT_TONES.find((t) => t.id === accentTone);

  const hasCustom = isValidHexColor(customAccentHex);
  const accent = hasCustom
    ? customAccentHex.trim().toUpperCase()
    : accentTone === 'default' || !toneMeta
      ? base.defaultAccent
      : base.isDark
        ? toneMeta.darkHex
        : toneMeta.lightHex;

  const accentForeground = hasCustom
    ? contrastForegroundForHex(accent)
    : accentTone === 'default' || !toneMeta
      ? base.defaultAccentForeground
      : base.isDark
        ? toneMeta.darkForeground
        : toneMeta.lightForeground;

  const hasCustomText = isValidHexColor(customTextHex);
  const resolvedTextPrimary = hasCustomText ? customTextHex.trim().toUpperCase() : base.textPrimary;
  const resolvedTextSecondary = hasCustomText
    ? hexToRgba(resolvedTextPrimary, 0.80)
    : base.textSecondary;
  const resolvedTextMuted = hasCustomText
    ? hexToRgba(resolvedTextPrimary, 0.58)
    : base.textMuted;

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
    textPrimary: resolvedTextPrimary,
    textSecondary: resolvedTextSecondary,
    textMuted: resolvedTextMuted,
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

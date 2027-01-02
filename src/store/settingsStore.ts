import { create } from 'zustand';
import { appStorage, type PersistedSettingsState } from '@/services/storage/storage';
import type { AccentToneId, ThemePaletteId } from '@/theme/palettes';
import type { PlayMode } from '@/types/player';
import { unrefTimer } from '@/utils/timer';

interface SettingsStoreState extends PersistedSettingsState {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setShowTranslation: (value: boolean) => Promise<void>;
  setShowRomanization: (value: boolean) => Promise<void>;
  toggleTranslation: () => Promise<void>;
  toggleRomanization: () => Promise<void>;
  setPlayMode: (mode: PlayMode) => Promise<void>;
  setPreferredQuality: (quality: 'standard' | 'high' | 'lossless') => Promise<void>;
  setLyricOffsetMs: (offsetMs: number) => Promise<void>;
  adjustLyricOffsetMs: (deltaMs: number) => Promise<void>;
  setThemePalette: (palette: ThemePaletteId) => Promise<void>;
  setAccentTone: (tone: AccentToneId) => Promise<void>;
  setCustomAccentHex: (hex: string | undefined) => Promise<void>;
  setCustomBackgroundUri: (uri: string | undefined) => Promise<void>;
  setUseAlbumBackground: (enabled: boolean) => Promise<void>;
  previewBackgroundBlur: (blur: number) => void;
  setBackgroundBlur: (blur: number) => Promise<void>;
  previewBackgroundOpacity: (opacity: number) => void;
  setBackgroundOpacity: (opacity: number) => Promise<void>;
  setFontScale: (scale: number) => Promise<void>;
  setCustomTextColor: (hex: string | undefined) => Promise<void>;
  setAmbientEdgeGlow: (enabled: boolean) => Promise<void>;
  previewAmbientEdgeIntensity: (intensity: number) => void;
  setAmbientEdgeIntensity: (intensity: number) => Promise<void>;
  setSyncPlayCount: (enabled: boolean) => Promise<void>;
  setCrossfadeDurationSec: (seconds: number) => Promise<void>;
  setLoudnessNormalization: (enabled: boolean) => Promise<void>;
  setFluidGradientBackground: (enabled: boolean) => Promise<void>;
  setAuroraGlowUi: (enabled: boolean) => Promise<void>;
  setHomeShelfViewMode: (
    category: 'recent' | 'favorite' | 'created' | 'collected' | 'album',
    mode: 'grid' | 'rack'
  ) => Promise<void>;
  resetBackgroundToDefault: () => Promise<void>;
}

function pickPersisted(state: SettingsStoreState): PersistedSettingsState {
  return {
    showTranslation: state.showTranslation,
    showRomanization: state.showRomanization,
    playMode: state.playMode,
    preferredQuality: state.preferredQuality,
    lyricOffsetMs: state.lyricOffsetMs,
    themePalette: state.themePalette,
    accentTone: state.accentTone,
    customAccentHex: state.customAccentHex,
    customBackgroundUri: state.customBackgroundUri,
    useAlbumBackground: state.useAlbumBackground,
    backgroundBlur: state.backgroundBlur,
    backgroundOpacity: state.backgroundOpacity,
    fontScale: state.fontScale,
    customTextColor: state.customTextColor,
    ambientEdgeGlow: state.ambientEdgeGlow,
    ambientEdgeIntensity: state.ambientEdgeIntensity,
    syncPlayCount: state.syncPlayCount,
    crossfadeDurationSec: state.crossfadeDurationSec,
    loudnessNormalization: state.loudnessNormalization,
    fluidGradientBackground: state.fluidGradientBackground,
    auroraGlowUi: state.auroraGlowUi,
    homeShelfViewModes: state.homeShelfViewModes,
  };
}

let settingsHydratePromise: Promise<void> | null = null;
let settingsPersistTimer: ReturnType<typeof setTimeout> | null = null;
let settingsWriteChain: Promise<void> = Promise.resolve();

function enqueueSettingsPersist(snapshot: PersistedSettingsState): Promise<void> {
  settingsWriteChain = settingsWriteChain
    .then(() => appStorage.saveSettings(snapshot))
    .catch(() => {
      // ignore
    });
  return settingsWriteChain;
}

function clampBlur(blur: number): number {
  return Math.max(0, Math.min(36, Math.round(blur)));
}

function clampOpacity(opacity: number): number {
  return Math.max(0.1, Math.min(1, Math.round(opacity * 100) / 100));
}

function clampIntensity(intensity: number): number {
  return Math.max(0.1, Math.min(1, Math.round(intensity * 100) / 100));
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => {
  const flushSave = (): Promise<void> => {
    if (settingsPersistTimer) {
      clearTimeout(settingsPersistTimer);
      settingsPersistTimer = null;
    }
    return enqueueSettingsPersist(pickPersisted(get()));
  };

  const scheduleSave = (): void => {
    if (settingsPersistTimer) {
      clearTimeout(settingsPersistTimer);
    }
    settingsPersistTimer = unrefTimer(
      setTimeout(() => {
        settingsPersistTimer = null;
        void enqueueSettingsPersist(pickPersisted(get()));
      }, 260)
    );
  };

  return {
    showTranslation: true,
    showRomanization: false,
    playMode: 'sequence',
    preferredQuality: 'high',
    lyricOffsetMs: 0,
    themePalette: 'obsidian',
    accentTone: 'default',
    customAccentHex: undefined,
    customBackgroundUri: undefined,
    useAlbumBackground: false,
    backgroundBlur: 8,
    backgroundOpacity: 0.78,
    fontScale: 1,
    customTextColor: undefined,
    ambientEdgeGlow: true,
    ambientEdgeIntensity: 0.65,
    syncPlayCount: true,
    crossfadeDurationSec: 0,
    loudnessNormalization: true,
    fluidGradientBackground: true,
    auroraGlowUi: true,
    homeShelfViewModes: {
      recent: 'rack',
      favorite: 'rack',
      created: 'grid',
      collected: 'grid',
      album: 'grid',
    },
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;
      if (settingsHydratePromise) return settingsHydratePromise;
      settingsHydratePromise = (async () => {
        const saved = await appStorage.loadSettings();
        set({ ...saved, hydrated: true });
      })().finally(() => {
        settingsHydratePromise = null;
      });
      return settingsHydratePromise;
    },

    setShowTranslation: async (value) => {
      if (get().showTranslation === value) return;
      set({ showTranslation: value });
      await flushSave();
    },

    setShowRomanization: async (value) => {
      if (get().showRomanization === value) return;
      set({ showRomanization: value });
      await flushSave();
    },

    toggleTranslation: async () => {
      await get().setShowTranslation(!get().showTranslation);
    },

    toggleRomanization: async () => {
      await get().setShowRomanization(!get().showRomanization);
    },

    setPlayMode: async (playMode) => {
      if (get().playMode === playMode) return;
      set({ playMode });
      await flushSave();
    },

    setPreferredQuality: async (preferredQuality) => {
      if (get().preferredQuality === preferredQuality) return;
      set({ preferredQuality });
      await flushSave();
    },

    setLyricOffsetMs: async (offsetMs) => {
      const clamped = Math.max(-5000, Math.min(5000, Math.round(offsetMs / 100) * 100));
      if (get().lyricOffsetMs === clamped) return;
      set({ lyricOffsetMs: clamped });
      await flushSave();
    },

    adjustLyricOffsetMs: async (deltaMs) => {
      await get().setLyricOffsetMs(get().lyricOffsetMs + deltaMs);
    },

    setThemePalette: async (themePalette) => {
      if (get().themePalette === themePalette) return;
      set({ themePalette });
      await flushSave();
    },

    setAccentTone: async (accentTone) => {
      if (get().accentTone === accentTone && get().customAccentHex === undefined) return;
      set({ accentTone, customAccentHex: undefined });
      await flushSave();
    },

    setCustomAccentHex: async (customAccentHex) => {
      if (get().customAccentHex === customAccentHex) return;
      set({ customAccentHex });
      await flushSave();
    },

    setCustomBackgroundUri: async (customBackgroundUri) => {
      const nextUseAlbum = customBackgroundUri ? false : get().useAlbumBackground;
      if (
        get().customBackgroundUri === customBackgroundUri &&
        get().useAlbumBackground === nextUseAlbum
      ) {
        return;
      }
      set({
        customBackgroundUri,
        useAlbumBackground: nextUseAlbum,
      });
      await flushSave();
    },

    setUseAlbumBackground: async (useAlbumBackground) => {
      if (get().useAlbumBackground === useAlbumBackground) return;
      set({ useAlbumBackground });
      await flushSave();
    },

    resetBackgroundToDefault: async () => {
      if (!get().customBackgroundUri && !get().useAlbumBackground) return;
      set({ customBackgroundUri: undefined, useAlbumBackground: false });
      await flushSave();
    },

    previewBackgroundBlur: (blur) => {
      const clamped = clampBlur(blur);
      if (get().backgroundBlur === clamped) return;
      set({ backgroundBlur: clamped });
      scheduleSave();
    },

    setBackgroundBlur: async (blur) => {
      const clamped = clampBlur(blur);
      if (get().backgroundBlur !== clamped) {
        set({ backgroundBlur: clamped });
      }
      await flushSave();
    },

    previewBackgroundOpacity: (opacity) => {
      const clamped = clampOpacity(opacity);
      if (get().backgroundOpacity === clamped) return;
      set({ backgroundOpacity: clamped });
      scheduleSave();
    },

    setBackgroundOpacity: async (opacity) => {
      const clamped = clampOpacity(opacity);
      if (get().backgroundOpacity !== clamped) {
        set({ backgroundOpacity: clamped });
      }
      await flushSave();
    },

    setFontScale: async (scale) => {
      const clamped = Math.max(0.8, Math.min(1.35, Math.round(scale * 100) / 100));
      if (get().fontScale === clamped) return;
      set({ fontScale: clamped });
      await flushSave();
    },

    setCustomTextColor: async (customTextColor) => {
      if (get().customTextColor === customTextColor) return;
      set({ customTextColor });
      await flushSave();
    },

    setAmbientEdgeGlow: async (ambientEdgeGlow) => {
      if (get().ambientEdgeGlow === ambientEdgeGlow) return;
      set({ ambientEdgeGlow });
      await flushSave();
    },

    previewAmbientEdgeIntensity: (intensity) => {
      const clamped = clampIntensity(intensity);
      if (get().ambientEdgeIntensity === clamped) return;
      set({ ambientEdgeIntensity: clamped });
      scheduleSave();
    },

    setAmbientEdgeIntensity: async (intensity) => {
      const clamped = clampIntensity(intensity);
      if (get().ambientEdgeIntensity !== clamped) {
        set({ ambientEdgeIntensity: clamped });
      }
      await flushSave();
    },

    setSyncPlayCount: async (syncPlayCount) => {
      if (get().syncPlayCount === syncPlayCount) return;
      set({ syncPlayCount });
      await flushSave();
    },

    setCrossfadeDurationSec: async (seconds) => {
      const clamped = Math.max(0, Math.min(5, Math.round(seconds * 10) / 10));
      if (get().crossfadeDurationSec === clamped) return;
      set({ crossfadeDurationSec: clamped });
      await flushSave();
    },

    setLoudnessNormalization: async (loudnessNormalization) => {
      if (get().loudnessNormalization === loudnessNormalization) return;
      set({ loudnessNormalization });
      await flushSave();
    },

    setFluidGradientBackground: async (fluidGradientBackground) => {
      if (get().fluidGradientBackground === fluidGradientBackground) return;
      set({ fluidGradientBackground });
      await flushSave();
    },

    setAuroraGlowUi: async (auroraGlowUi) => {
      if (get().auroraGlowUi === auroraGlowUi) return;
      set({ auroraGlowUi });
      await flushSave();
    },

    setHomeShelfViewMode: async (category, mode) => {
      const prev = get().homeShelfViewModes;
      if (prev[category] === mode) return;
      set({
        homeShelfViewModes: {
          ...prev,
          [category]: mode,
        },
      });
      await flushSave();
    },
  };
});

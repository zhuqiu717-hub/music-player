import { create } from 'zustand';
import { appStorage, type PersistedSettingsState } from '@/services/storage/storage';
import type { AccentToneId, ThemePaletteId } from '@/theme/palettes';
import type { PlayMode } from '@/types/player';

interface SettingsStoreState extends PersistedSettingsState {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setShowTranslation: (value: boolean) => Promise<void>;
  setShowRomanization: (value: boolean) => Promise<void>;
  toggleTranslation: () => Promise<void>;
  toggleRomanization: () => Promise<void>;
  setPlayMode: (mode: PlayMode) => Promise<void>;
  setPreferredQuality: (quality: 'standard' | 'high' | 'lossless') => Promise<void>;
  setThemePalette: (palette: ThemePaletteId) => Promise<void>;
  setAccentTone: (tone: AccentToneId) => Promise<void>;
}

function pickPersisted(state: SettingsStoreState): PersistedSettingsState {
  return {
    showTranslation: state.showTranslation,
    showRomanization: state.showRomanization,
    playMode: state.playMode,
    preferredQuality: state.preferredQuality,
    themePalette: state.themePalette,
    accentTone: state.accentTone,
  };
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  showTranslation: true,
  showRomanization: false,
  playMode: 'sequence',
  preferredQuality: 'high',
  themePalette: 'obsidian',
  accentTone: 'default',
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    const saved = await appStorage.loadSettings();
    set({ ...saved, hydrated: true });
  },

  setShowTranslation: async (value) => {
    set({ showTranslation: value });
    await appStorage.saveSettings(pickPersisted(get()));
  },

  setShowRomanization: async (value) => {
    set({ showRomanization: value });
    await appStorage.saveSettings(pickPersisted(get()));
  },

  toggleTranslation: async () => {
    await get().setShowTranslation(!get().showTranslation);
  },

  toggleRomanization: async () => {
    await get().setShowRomanization(!get().showRomanization);
  },

  setPlayMode: async (playMode) => {
    set({ playMode });
    await appStorage.saveSettings(pickPersisted(get()));
  },

  setPreferredQuality: async (preferredQuality) => {
    set({ preferredQuality });
    await appStorage.saveSettings(pickPersisted(get()));
  },

  setThemePalette: async (themePalette) => {
    set({ themePalette });
    await appStorage.saveSettings(pickPersisted(get()));
  },

  setAccentTone: async (accentTone) => {
    set({ accentTone });
    await appStorage.saveSettings(pickPersisted(get()));
  },
}));

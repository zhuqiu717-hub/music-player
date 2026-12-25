import { useEffect, useState } from 'react';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useLocalLibraryStore } from '@/store/localLibraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useWebSyncStore } from '@/store/webSyncStore';

export function useAppBootstrap(): { ready: boolean } {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await useSettingsStore.getState().hydrate();
        await useLocalLibraryStore.getState().hydrate();
        await useWebSyncStore.getState().hydrate();
        await usePluginStore.getState().hydrate();
        await useAccountVaultStore.getState().hydrate();
        await usePlayerStore.getState().hydrate();
        void useLibraryStore.getState().fetchPlaylists();
      } finally {
        if (active) {
          setReady(true);
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  return { ready };
}

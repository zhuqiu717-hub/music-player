import { useEffect, useState } from 'react';
import { requestAndroidNotificationPermission } from '@/services/audio/androidMediaNotification';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useAlbumWallStore } from '@/store/albumWallStore';
import { useCustomHeroStore } from '@/store/customHeroStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useLocalLibraryStore } from '@/store/localLibraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { useRecentPlayedStore } from '@/store/recentPlayedStore';
import { useSettingsStore } from '@/store/settingsStore';

export function useAppBootstrap(): { ready: boolean } {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function runStep(fn: () => Promise<unknown>) {
      try {
        await fn();
      } catch {
        // 单模块恢复异常不阻断其余模块初始化
      }
    }

    async function bootstrap() {
      try {
        // 无依赖存储并启动
        await Promise.all([
          runStep(() => useSettingsStore.getState().hydrate()),
          runStep(() => useLocalLibraryStore.getState().hydrate()),
          runStep(() => useCustomHeroStore.getState().hydrate()),
          runStep(() => useAlbumWallStore.getState().hydrate()),
          runStep(() => useRecentPlayedStore.getState().hydrate()),
        ]);
        await runStep(() => usePluginStore.getState().hydrate());
        await runStep(() => useAccountVaultStore.getState().hydrate());
        await runStep(() => usePlayerStore.getState().hydrate());
        void runStep(() => requestAndroidNotificationPermission());
        // 静默续签加 4.5 秒软上限，避免某一平台续签卡慢拖死其余健康平台与本地歌单加载
        void runStep(async () => {
          let softCapTimer: ReturnType<typeof setTimeout> | null = null;
          try {
            await Promise.race([
              useAccountVaultStore.getState().refreshAllDueCredentials(false),
              new Promise<void>((resolve) => {
                softCapTimer = setTimeout(resolve, 4500);
              }),
            ]);
          } finally {
            if (softCapTimer) clearTimeout(softCapTimer);
          }
          await useLibraryStore.getState().fetchPlaylists();
        });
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

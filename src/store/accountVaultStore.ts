import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { pluginManager } from '@/core/plugin/PluginManager';
import { usePluginStore } from '@/store/pluginStore';
import type { PluginAccountProfile } from '@/types/plugin';

const ACCOUNT_VAULT_STORAGE_KEY = '@tablet_music/account_vault_v1';
const REFRESH_LEAD_TIME_MS = 60 * 60 * 1000; // 距过期不足 1 小时自动触发续签

export interface PluginAccountSlot {
  pluginId: string;
  loggedIn: boolean;
  profile?: PluginAccountProfile;
  credential: Record<string, string>;
  expiresAt?: number;
  updatedAt: number;
}

interface AccountVaultState {
  slots: Record<string, PluginAccountSlot>;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  saveLoginResult: (
    pluginId: string,
    payload: {
      credential: Record<string, string>;
      profile?: PluginAccountProfile;
      expiresAt?: number;
    }
  ) => Promise<void>;
  ensureFreshCredential: (pluginId: string, force?: boolean) => Promise<boolean>;
  validateSlot: (pluginId: string) => Promise<boolean>;
  logoutSlot: (pluginId: string) => Promise<void>;
}

const refreshPromises = new Map<string, Promise<boolean>>();

async function persistSlots(slots: Record<string, PluginAccountSlot>): Promise<void> {
  try {
    await AsyncStorage.setItem(ACCOUNT_VAULT_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // 忽略本地存储写入异常
  }
}

/**
 * 多平台统一账号仓（借鉴 LGMP MultiAccountVault）：
 * - 按 pluginId 隔离持久化各音源插件的账号信息、凭证与过期时间；
 * - 登录或恢复时自动将凭证同步注入插件运行时配置；
 * - 内置按 pluginId 去重的临期自动续签防并发锁。
 */
export const useAccountVaultStore = create<AccountVaultState>((set, get) => ({
  slots: {},
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(ACCOUNT_VAULT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, PluginAccountSlot>;
        if (parsed && typeof parsed === 'object') {
          set({ slots: parsed, hydrated: true });
          // 将已登录槽位的凭证同步回插件配置
          Object.values(parsed).forEach((slot) => {
            if (slot.loggedIn && slot.credential) {
              pluginManager.setConfig(slot.pluginId, {
                ...pluginManager.getConfig(slot.pluginId),
                ...slot.credential,
              });
            }
          });
          return;
        }
      }
    } catch {
      // 忽略损坏缓存
    }
    set({ hydrated: true });
  },

  saveLoginResult: async (pluginId, payload) => {
    const slot: PluginAccountSlot = {
      pluginId,
      loggedIn: true,
      profile: payload.profile,
      credential: payload.credential,
      expiresAt: payload.expiresAt,
      updatedAt: Date.now(),
    };

    const nextSlots = { ...get().slots, [pluginId]: slot };
    set({ slots: nextSlots });
    await persistSlots(nextSlots);

    // 同步合并进 pluginStore，确保设置表单与插件运行上下文立即可用
    const mergedConfig = {
      ...pluginManager.getConfig(pluginId),
      ...payload.credential,
    };
    await usePluginStore.getState().updatePluginConfig(pluginId, mergedConfig);
  },

  ensureFreshCredential: async (pluginId, force = false) => {
    const slot = get().slots[pluginId];
    if (!slot || !slot.loggedIn) return false;

    const nearExpiry =
      typeof slot.expiresAt === 'number' &&
      slot.expiresAt > 0 &&
      Date.now() >= slot.expiresAt - REFRESH_LEAD_TIME_MS;

    if (!force && !nearExpiry) return true;

    const inFlight = refreshPromises.get(pluginId);
    if (inFlight) return inFlight;

    const task = (async () => {
      const res = await pluginManager.safeRefreshCredential(pluginId, slot.credential);
      if (res.ok && res.data && res.data.credential) {
        await get().saveLoginResult(pluginId, {
          credential: { ...slot.credential, ...res.data.credential },
          profile: slot.profile,
          expiresAt: res.data.expiresAt ?? slot.expiresAt,
        });
        return true;
      }
      return false;
    })().finally(() => {
      refreshPromises.delete(pluginId);
    });

    refreshPromises.set(pluginId, task);
    return task;
  },

  validateSlot: async (pluginId) => {
    const slot = get().slots[pluginId];
    if (!slot || !slot.loggedIn) return false;

    const res = await pluginManager.safeValidateCredential(pluginId, slot.credential);
    if (!res.ok || !res.data) return false;

    if (res.data.valid) {
      if (res.data.profile) {
        const nextSlots = {
          ...get().slots,
          [pluginId]: {
            ...slot,
            profile: res.data.profile,
            updatedAt: Date.now(),
          },
        };
        set({ slots: nextSlots });
        await persistSlots(nextSlots);
      }
      return true;
    }

    // 校验失效时尝试自动续签一次
    return get().ensureFreshCredential(pluginId, true);
  },

  logoutSlot: async (pluginId) => {
    const slot = get().slots[pluginId];
    const nextSlots = { ...get().slots };
    delete nextSlots[pluginId];
    set({ slots: nextSlots });
    await persistSlots(nextSlots);

    if (slot?.credential) {
      const currentCfg = { ...pluginManager.getConfig(pluginId) };
      Object.keys(slot.credential).forEach((k) => {
        delete currentCfg[k];
      });
      await usePluginStore.getState().updatePluginConfig(pluginId, currentCfg);
    }
  },
}));

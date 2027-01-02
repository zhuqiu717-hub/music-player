import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { pluginManager } from '@/core/plugin/PluginManager';
import { usePluginStore } from '@/store/pluginStore';
import type { PluginAccountProfile } from '@/types/plugin';

const ACCOUNT_VAULT_STORAGE_KEY = '@tablet_music/account_vault_v1';
const REFRESH_LEAD_TIME_MS = 2 * 60 * 60 * 1000; // 距过期不足 2 小时自动触发续签
const FALLBACK_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000; // 未记录 expiresAt 的历史槽位每 12 小时尝试续签一次

function hasUsableCredentialInConfig(
  pluginId: string,
  cfg?: Record<string, string>
): boolean {
  if (!cfg) return false;
  const cookie = String(cfg.cookie || '').trim();
  if (pluginId === 'qq-music-direct') {
    const hasKey =
      Boolean(String(cfg.musickey || '').trim()) ||
      /qqmusic_key=[^;\s]+/i.test(cookie) ||
      /qm_keyst=[^;\s]+/i.test(cookie);
    const hasUin =
      Boolean(String(cfg.uin || cfg.musicid || '').trim()) ||
      /(?:^|;\s*)(?:uin|qqmusic_uin)=[^;\s]+/i.test(cookie);
    return hasKey && hasUin;
  }
  if (pluginId === 'netease-music-direct') {
    return /MUSIC_U=[^;\s]+/i.test(cookie);
  }
  if (pluginId === 'kugou-music-direct') {
    return Boolean(String(cfg.userid || '').trim() && String(cfg.token || '').trim());
  }
  return Boolean(cookie);
}

export interface PluginAccountSlot {
  pluginId: string;
  loggedIn: boolean;
  profile?: PluginAccountProfile;
  credential: Record<string, string>;
  expiresAt?: number;
  updatedAt: number;
}

export type AccountValidationOutcome = 'valid' | 'expired' | 'network_error';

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
  refreshAllDueCredentials: (force?: boolean) => Promise<boolean>;
  validateSlot: (pluginId: string) => Promise<boolean>;
  validateSlotDetailed: (pluginId: string) => Promise<AccountValidationOutcome>;
  logoutSlot: (pluginId: string) => Promise<void>;
}

const REFRESH_FAILURE_COOLDOWN_MS = 15 * 60 * 1000; // 非强制续签失败后冷却 15 分钟，防止无 refresh_key 的老槽位反复撞墙
const refreshPromises = new Map<string, Promise<boolean>>();
const lastRefreshFailedAt = new Map<string, number>();
let vaultHydratePromise: Promise<void> | null = null;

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
    if (vaultHydratePromise) return vaultHydratePromise;

    vaultHydratePromise = (async () => {
      const cleanSlots: Record<string, PluginAccountSlot> = {};
      try {
        const raw = await AsyncStorage.getItem(ACCOUNT_VAULT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
              if (
                value &&
                typeof value === 'object' &&
                !Array.isArray(value) &&
                typeof (value as PluginAccountSlot).pluginId === 'string' &&
                typeof (value as PluginAccountSlot).loggedIn === 'boolean'
              ) {
                cleanSlots[key] = value as PluginAccountSlot;
              }
            }
          }
        }
      } catch {
        // 忽略损坏缓存
      }

      // 反向兜底：若 pluginStore 中保存了有效凭证而 accountVault 缺失对应槽位，自动恢复登录态
      let recoveredFromPluginConfig = false;
      const allConfigs =
        typeof pluginManager.getAllConfigs === 'function'
          ? pluginManager.getAllConfigs()
          : {};
      for (const [pluginId, cfg] of Object.entries(allConfigs)) {
        if (!cleanSlots[pluginId]?.loggedIn && hasUsableCredentialInConfig(pluginId, cfg)) {
          cleanSlots[pluginId] = {
            pluginId,
            loggedIn: true,
            credential: { ...cfg },
            updatedAt: Date.now(),
          };
          recoveredFromPluginConfig = true;
        }
      }

      set({ slots: cleanSlots, hydrated: true });

      if (recoveredFromPluginConfig) {
        void persistSlots(cleanSlots);
      }

      // 将已登录槽位的凭证同步回插件配置与 pluginStore
      let injectedAny = false;
      Object.values(cleanSlots).forEach((slot) => {
        if (slot.loggedIn && slot.credential) {
          injectedAny = true;
          pluginManager.setConfig(slot.pluginId, {
            ...pluginManager.getConfig(slot.pluginId),
            ...slot.credential,
          });
        }
      });
      if (injectedAny) {
        usePluginStore.getState().syncConfigsFromManager();
      }
    })().finally(() => {
      vaultHydratePromise = null;
    });

    return vaultHydratePromise;
  },

  saveLoginResult: async (pluginId, payload) => {
    lastRefreshFailedAt.delete(pluginId);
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
      slot.expiresAt > 0
        ? Date.now() >= slot.expiresAt - REFRESH_LEAD_TIME_MS
        : Date.now() - (slot.updatedAt || 0) >= FALLBACK_REFRESH_INTERVAL_MS;

    if (!force && !nearExpiry) return true;

    if (!force) {
      const failedAt = lastRefreshFailedAt.get(pluginId) ?? 0;
      if (failedAt > 0 && Date.now() - failedAt < REFRESH_FAILURE_COOLDOWN_MS) {
        return false;
      }
    }

    const inFlight = refreshPromises.get(pluginId);
    if (inFlight) return inFlight;

    const task = (async () => {
      const res = await pluginManager.safeRefreshCredential(pluginId, slot.credential);
      // 防止续签请求期间用户已退出登录导致死灰复燃
      const latestSlot = get().slots[pluginId];
      if (!latestSlot || !latestSlot.loggedIn) return false;
      if (res.ok && res.data && res.data.credential) {
        lastRefreshFailedAt.delete(pluginId);
        await get().saveLoginResult(pluginId, {
          credential: { ...latestSlot.credential, ...res.data.credential },
          profile: latestSlot.profile,
          expiresAt: res.data.expiresAt ?? latestSlot.expiresAt,
        });
        return true;
      }
      if (!force) {
        lastRefreshFailedAt.set(pluginId, Date.now());
      }
      return false;
    })().finally(() => {
      refreshPromises.delete(pluginId);
    });

    refreshPromises.set(pluginId, task);
    return task;
  },

  refreshAllDueCredentials: async (force = false) => {
    const loggedInIds = Object.values(get().slots)
      .filter((s) => s.loggedIn)
      .map((s) => s.pluginId);
    if (loggedInIds.length === 0) return false;
    const results = await Promise.all(
      loggedInIds.map((id) =>
        get()
          .ensureFreshCredential(id, force)
          .catch(() => false)
      )
    );
    return results.some(Boolean);
  },

  validateSlotDetailed: async (pluginId) => {
    const slot = get().slots[pluginId];
    if (!slot || !slot.loggedIn) return 'expired';

    const res = await pluginManager.safeValidateCredential(pluginId, slot.credential);
    // 校验返回后再次确认槽位未被退出，防止把已登出账号重新写回
    const latestSlot = get().slots[pluginId];
    if (!latestSlot || !latestSlot.loggedIn) return 'expired';

    if (!res.ok || !res.data) {
      return 'network_error';
    }

    if (res.data.valid) {
      if (res.data.profile) {
        const nextSlots = {
          ...get().slots,
          [pluginId]: {
            ...latestSlot,
            profile: res.data.profile,
            updatedAt: Date.now(),
          },
        };
        set({ slots: nextSlots });
        await persistSlots(nextSlots);
      }
      return 'valid';
    }

    // 校验失效时尝试自动续签一次
    const refreshed = await get().ensureFreshCredential(pluginId, true);
    return refreshed ? 'valid' : 'expired';
  },

  validateSlot: async (pluginId) => {
    const outcome = await get().validateSlotDetailed(pluginId);
    return outcome === 'valid';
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

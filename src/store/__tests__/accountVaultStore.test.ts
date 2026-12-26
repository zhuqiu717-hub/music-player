const memoryStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      memoryStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
  },
}));

const mockSafeRefreshCredential = jest.fn();
const mockSafeValidateCredential = jest.fn();
const mockUpdatePluginConfig = jest.fn(async () => {});
const mockGetConfig = jest.fn(() => ({}));

jest.mock('@/core/plugin/PluginManager', () => ({
  pluginManager: {
    getConfig: () => mockGetConfig(),
    setConfig: jest.fn(),
    safeRefreshCredential: (pluginId: string, cred: Record<string, string>) =>
      mockSafeRefreshCredential(pluginId, cred),
    safeValidateCredential: (pluginId: string, cred: Record<string, string>) =>
      mockSafeValidateCredential(pluginId, cred),
  },
}));

jest.mock('@/store/pluginStore', () => ({
  usePluginStore: {
    getState: () => ({
      updatePluginConfig: mockUpdatePluginConfig,
      syncConfigsFromManager: jest.fn(),
    }),
  },
}));

import { useAccountVaultStore } from '@/store/accountVaultStore';

describe('accountVaultStore', () => {
  beforeEach(() => {
    memoryStorage.clear();
    jest.clearAllMocks();
    useAccountVaultStore.setState({ slots: {}, hydrated: true });
  });

  it('并发强制续签时应按 pluginId 去重只触发一次网络请求', async () => {
    let resolveRefresh!: (val: unknown) => void;
    mockSafeRefreshCredential.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );

    await useAccountVaultStore.getState().saveLoginResult('qq-music-direct', {
      credential: { musickey: 'old' },
      profile: { uid: '1', nickname: 'User' },
      expiresAt: Date.now() - 1000,
    });

    const p1 = useAccountVaultStore.getState().ensureFreshCredential('qq-music-direct', true);
    const p2 = useAccountVaultStore.getState().ensureFreshCredential('qq-music-direct', true);

    expect(mockSafeRefreshCredential).toHaveBeenCalledTimes(1);

    resolveRefresh({
      ok: true,
      pluginId: 'qq-music-direct',
      data: { credential: { musickey: 'new' }, expiresAt: Date.now() + 86_400_000 },
    });

    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(useAccountVaultStore.getState().slots['qq-music-direct'].credential.musickey).toBe('new');
  });

  it('续签请求飞行期间用户退出登录后，不应将旧账号重新写回', async () => {
    let resolveRefresh!: (val: unknown) => void;
    mockSafeRefreshCredential.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );

    await useAccountVaultStore.getState().saveLoginResult('netease-music-direct', {
      credential: { cookie: 'MUSIC_U=old' },
      profile: { uid: '2', nickname: 'Cloud' },
    });

    const refreshTask = useAccountVaultStore
      .getState()
      .ensureFreshCredential('netease-music-direct', true);

    await useAccountVaultStore.getState().logoutSlot('netease-music-direct');

    resolveRefresh({
      ok: true,
      pluginId: 'netease-music-direct',
      data: { credential: { cookie: 'MUSIC_U=new' } },
    });

    expect(await refreshTask).toBe(false);
    expect(useAccountVaultStore.getState().slots['netease-music-direct']).toBeUndefined();
  });
});

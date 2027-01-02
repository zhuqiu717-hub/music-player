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
const mockGetAllConfigs = jest.fn(() => ({}));

jest.mock('@/core/plugin/PluginManager', () => ({
  pluginManager: {
    getConfig: () => mockGetConfig(),
    getAllConfigs: () => mockGetAllConfigs(),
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

  it('hydrate 时若 accountVault 缺失但 pluginConfigs 存有有效凭证，应自动反向恢复登录态', async () => {
    useAccountVaultStore.setState({ slots: {}, hydrated: false });
    mockGetAllConfigs.mockReturnValueOnce({
      'qq-music-direct': {
        uin: '123456',
        musickey: 'Q_H_L_valid_key',
      },
    });

    await useAccountVaultStore.getState().hydrate();
    const slot = useAccountVaultStore.getState().slots['qq-music-direct'];
    expect(slot?.loggedIn).toBe(true);
    expect(slot?.credential.musickey).toBe('Q_H_L_valid_key');
  });

  it('refreshAllDueCredentials 应自动续签临期账号并跳过远未过期的账号', async () => {
    mockSafeRefreshCredential.mockResolvedValue({
      ok: true,
      pluginId: 'qq-music-direct',
      data: {
        credential: { musickey: 'refreshed_key', refresh_key: 'rk_2' },
        expiresAt: Date.now() + 20 * 60 * 60 * 1000,
      },
    });

    await useAccountVaultStore.getState().saveLoginResult('qq-music-direct', {
      credential: { musickey: 'old_key', refresh_key: 'rk_1' },
      expiresAt: Date.now() + 30 * 60 * 1000, // 仅剩 30 分钟（< 2 小时提前量）
    });
    await useAccountVaultStore.getState().saveLoginResult('netease-music-direct', {
      credential: { cookie: 'MUSIC_U=fresh' },
      expiresAt: Date.now() + 5 * 24 * 60 * 60 * 1000, // 还有 5 天
    });

    const ok = await useAccountVaultStore.getState().refreshAllDueCredentials(false);
    expect(ok).toBe(true);
    expect(mockSafeRefreshCredential).toHaveBeenCalledTimes(1);
    expect(mockSafeRefreshCredential).toHaveBeenCalledWith(
      'qq-music-direct',
      expect.objectContaining({ refresh_key: 'rk_1' })
    );
    expect(useAccountVaultStore.getState().slots['qq-music-direct'].credential.musickey).toBe(
      'refreshed_key'
    );
  });

  it('非强制续签失败后应进入 15 分钟冷却期，防止历史无 refresh_key 槽位反复撞墙', async () => {
    mockSafeRefreshCredential.mockResolvedValue({
      ok: false,
      pluginId: 'qq-music-direct',
      error: '缺少 refresh_key',
    });

    await useAccountVaultStore.getState().saveLoginResult('qq-music-direct', {
      credential: { musickey: 'legacy_key' },
      expiresAt: Date.now() - 1000,
    });

    const first = await useAccountVaultStore
      .getState()
      .ensureFreshCredential('qq-music-direct', false);
    const second = await useAccountVaultStore
      .getState()
      .ensureFreshCredential('qq-music-direct', false);

    expect(first).toBe(false);
    expect(second).toBe(false);
    expect(mockSafeRefreshCredential).toHaveBeenCalledTimes(1);

    // 显式强制续签（force=true）应绕过冷却期
    await useAccountVaultStore
      .getState()
      .ensureFreshCredential('qq-music-direct', true);
    expect(mockSafeRefreshCredential).toHaveBeenCalledTimes(2);
  });
});

import { parseLyricData } from '@/core/lyricEngine';
import { createMockPlugin, MOCK_PLUGIN_ID } from '../mockPlugin';
import { PluginManager } from '../PluginManager';

describe('PluginManager & MockPlugin', () => {
  it('内置 MockPlugin 应提供 2 个歌单及覆盖中/英/日多语种的 8 首实测曲目', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createMockPlugin);

    const playlistsRes = await manager.safeGetUserPlaylists(MOCK_PLUGIN_ID);
    expect(playlistsRes.ok).toBe(true);
    expect(playlistsRes.data).toHaveLength(2);
    expect(playlistsRes.data?.map((p) => p.category)).toEqual([
      'favorite',
      'created',
    ]);

    const tracksRes = await manager.safeGetPlaylistTracks(
      MOCK_PLUGIN_ID,
      'mock-pl-favorite'
    );
    expect(tracksRes.ok).toBe(true);
    expect(tracksRes.data).toHaveLength(8);

    const lyrics = await Promise.all(
      (tracksRes.data ?? []).slice(0, 3).map(async (track) => {
        const res = await manager.safeGetLyric(track);
        expect(res.ok).toBe(true);
        return parseLyricData(res.data);
      })
    );

    // 1. 中文歌曲：仅原文
    expect(lyrics[0].mode).toBe('lyrics');
    expect(lyrics[0].hasTranslation).toBe(false);
    expect(lyrics[0].hasRomanization).toBe(false);

    // 2. 英文歌曲：原文 + 翻译
    expect(lyrics[1].mode).toBe('lyrics');
    expect(lyrics[1].hasTranslation).toBe(true);
    expect(lyrics[1].hasRomanization).toBe(false);

    // 3. 日本歌曲：原文 + 翻译 + 罗马音
    expect(lyrics[2].mode).toBe('lyrics');
    expect(lyrics[2].hasTranslation).toBe(true);
    expect(lyrics[2].hasRomanization).toBe(true);
  });

  it('应支持动态导入 JS 插件脚本并实时注入 Cookie 配置', async () => {
    const manager = new PluginManager();
    const record = manager.importFromScript(`
      module.exports = (context) => ({
        id: 'test-dynamic',
        name: 'Dynamic Source',
        version: '1.0.0',
        configSchema: [{ key: 'cookie', label: 'Cookie', type: 'password' }],
        async search(query) {
          return [{ id: '1', pluginId: 'test-dynamic', title: query, artist: 'Tester' }];
        },
        async getMediaSource() {
          return {
            url: 'https://example.com/audio.mp3',
            headers: { Cookie: context.getConfigValue('cookie') || '' },
          };
        },
        async getLyric() {
          return { isInstrumental: true };
        },
      });
    `);

    expect(record.id).toBe('test-dynamic');
    manager.setConfig('test-dynamic', { cookie: 'uin=12345; qm_keyst=abc' });

    const sourceRes = await manager.safeGetMediaSource({
      id: '1',
      pluginId: 'test-dynamic',
      title: 'Test',
      artist: 'Tester',
    });

    expect(sourceRes.ok).toBe(true);
    expect(sourceRes.data?.headers?.Cookie).toBe('uin=12345; qm_keyst=abc');
  });

  it('单插件运行异常应被隔离，不影响其它插件聚合搜索', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createMockPlugin);
    manager.importFromScript(`
      module.exports = {
        id: 'broken-plugin',
        name: 'Broken Plugin',
        version: '0.0.1',
        async search() {
          throw new Error('upstream 502');
        },
        async getMediaSource() {
          throw new Error('unreachable');
        },
        async getLyric() {
          return {};
        },
      };
    `);

    const aggregated = await manager.searchAllEnabled('不为谁');
    expect(aggregated.items).toHaveLength(1);
    expect(aggregated.items[0].title).toBe('不为谁而作的歌');
    expect(aggregated.errors).toHaveLength(1);
    expect(aggregated.errors[0].pluginId).toBe('broken-plugin');
    expect(manager.getRecord('broken-plugin')?.lastError).toContain('upstream 502');
  });

  it('并发两次调用 safeGetPlaylistTracks 应合并去重，仅触发 1 次底层插件拉取', async () => {
    const manager = new PluginManager();
    const fetchSpy = jest.fn(async () => [
      { id: 't1', pluginId: 'dedupe-src', title: 'Track 1', artist: 'Artist' },
    ]);

    manager.registerBuiltin(() => ({
      id: 'dedupe-src',
      name: 'Dedupe Source',
      version: '1.0.0',
      async search() {
        return [];
      },
      async getMediaSource() {
        return { url: 'https://example.com/1.mp3' };
      },
      async getLyric() {
        return {};
      },
      async getPlaylistTracks() {
        await new Promise((r) => setTimeout(r, 20));
        return fetchSpy();
      },
    }));

    const [r1, r2] = await Promise.all([
      manager.safeGetPlaylistTracks('dedupe-src', 'pl-100', 1),
      manager.safeGetPlaylistTracks('dedupe-src', 'pl-100', 1),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

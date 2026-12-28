import type {
  MusicPlugin,
  MusicPluginFactory,
  PluginConfigField,
  PluginRuntimeContext,
} from '@/types/plugin';

/**
 * 校验插件对象是否符合 MusicPlugin 标准协议。
 */
export function validateMusicPlugin(candidate: unknown): MusicPlugin {
  if (!candidate || typeof candidate !== 'object') {
    throw new Error('插件导出结果必须是一个对象或返回插件对象的工厂函数');
  }

  const plugin = candidate as Partial<MusicPlugin>;

  if (typeof plugin.id !== 'string' || !plugin.id.trim()) {
    throw new Error('插件缺少有效的 string 类型 id');
  }
  if (typeof plugin.name !== 'string' || !plugin.name.trim()) {
    throw new Error('插件缺少有效的 string 类型 name');
  }
  if (typeof plugin.version !== 'string' || !plugin.version.trim()) {
    throw new Error('插件缺少有效的 string 类型 version');
  }
  if (typeof plugin.search !== 'function') {
    throw new Error('插件缺少必需的方法: search(query, page?)');
  }
  if (typeof plugin.getMediaSource !== 'function') {
    throw new Error('插件缺少必需的方法: getMediaSource(item, quality?)');
  }
  if (typeof plugin.getLyric !== 'function') {
    throw new Error('插件缺少必需的方法: getLyric(item)');
  }

  const optionalMethods: Array<keyof MusicPlugin> = [
    'searchAlbums',
    'getUserPlaylists',
    'getPlaylistTracks',
    'getDailyRecommendTracks',
    'getDailySwipeTracks',
    'getDailySwipeCategories',
    'getHeartRecommendTracks',
    'getSimilarTracks',
    'toggleFavoriteTrack',
    'manipulatePlaylistTracks',
    'createUserPlaylist',
    'reportTrackPlay',
    'getComments',
    'getMvUrl',
  ];
  for (const name of optionalMethods) {
    if (plugin[name] !== undefined && typeof plugin[name] !== 'function') {
      throw new Error(`插件可选方法 ${String(name)} 必须是函数`);
    }
  }

  if (plugin.configSchema !== undefined) {
    if (!Array.isArray(plugin.configSchema)) {
      throw new Error('插件 configSchema 必须是数组');
    }
    const seenKeys = new Set<string>();
    for (const field of plugin.configSchema as PluginConfigField[]) {
      if (
        !field ||
        typeof field.key !== 'string' ||
        typeof field.label !== 'string' ||
        !['text', 'password', 'url'].includes(field.type)
      ) {
        throw new Error('插件 configSchema 中存在非法字段定义');
      }
      if (seenKeys.has(field.key)) {
        throw new Error(`插件 configSchema 中存在重复字段 key: ${field.key}`);
      }
      seenKeys.add(field.key);
    }
  }

  return plugin as MusicPlugin;
}

/**
 * 轻量预处理 ESM 默认导出语法，兼容 `export default ...` 与 CommonJS `module.exports = ...`。
 */
function normalizePluginScript(rawCode: string): string {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    throw new Error('插件脚本内容为空');
  }
  // 仅替换行首独立的 export default 语句，避免误伤注释或字符串里的字面量
  if (/^\s*export\s+default\b/m.test(trimmed)) {
    return trimmed.replace(/^\s*export\s+default\b/m, 'module.exports =');
  }
  return trimmed;
}

/**
 * 在受控函数作用域内求值插件脚本并注入运行时上下文（配置读取、fetch、隔离日志）。
 */
export function evaluatePluginScript(
  rawCode: string,
  context: PluginRuntimeContext
): MusicPlugin {
  const normalizedCode = normalizePluginScript(rawCode);
  const exportsObj: Record<string, unknown> = {};
  const moduleObj: { exports: unknown } = { exports: exportsObj };

  // 将插件包装在隔离的 IIFE 沙箱参数中，显式传入 context / module / exports / fetch
  const wrappedSource = `"use strict";\n${normalizedCode}\n;return module.exports;`;

  let factoryOrPlugin: unknown;
  try {
    // eslint-disable-next-line no-new-func
    const runner = new Function(
      'module',
      'exports',
      'context',
      'fetch',
      'console',
      wrappedSource
    );

    const sandboxConsole = {
      log: (...args: unknown[]) => context.log(...args),
      info: (...args: unknown[]) => context.log(...args),
      warn: (...args: unknown[]) => context.log('[WARN]', ...args),
      error: (...args: unknown[]) => context.log('[ERROR]', ...args),
    };

    const returned = runner(
      moduleObj,
      exportsObj,
      context,
      context.fetch,
      sandboxConsole
    );
    const hasCustomExports =
      moduleObj.exports !== exportsObj || Object.keys(exportsObj).length > 0;
    factoryOrPlugin = hasCustomExports ? moduleObj.exports : returned;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`插件脚本解析/执行失败: ${message}`);
  }

  if (typeof factoryOrPlugin === 'function') {
    const pluginInstance = (factoryOrPlugin as MusicPluginFactory)(context);
    return validateMusicPlugin(pluginInstance);
  }

  return validateMusicPlugin(factoryOrPlugin);
}

/**
 * 供设置页「粘贴脚本」快速体验或开发 QQ 音乐插件时参考的标准模板。
 */
export const SAMPLE_PLUGIN_SCRIPT = `// 标准音源插件模板：支持 module.exports = (context) => ({ ... })
module.exports = function createPlugin(context) {
  return {
    id: 'custom-qq-demo',
    name: 'QQ 音乐代理模板',
    version: '0.1.0',
    configSchema: [
      { key: 'apiBaseUrl', label: '代理 API 地址', type: 'url', placeholder: 'https://your-qqmusic-api.example.com' },
      { key: 'cookie', label: 'QQ 音乐 Cookie', type: 'password', placeholder: 'uin=...; qm_keyst=...' },
      { key: 'uin', label: 'QQ 号 / UIN', type: 'text', placeholder: '用于读取个人歌单' },
    ],
    async search(query) {
      const baseUrl = context.getConfigValue('apiBaseUrl');
      if (!baseUrl) {
        return [];
      }
      // 在此调用你的代理接口并映射为 MusicItem[]
      context.log('search', query, baseUrl);
      return [];
    },
    async getMediaSource(item) {
      const cookie = context.getConfigValue('cookie') || '';
      return {
        url: item.extra?.url || '',
        headers: cookie ? { Cookie: cookie } : undefined,
      };
    },
    async getLyric() {
      return { isInstrumental: true };
    },
    async getUserPlaylists() {
      return [];
    },
    async getPlaylistTracks() {
      return [];
    },
  };
};`;

import type {
  PluginHttpClient,
  PluginHttpRequestOptions,
  PluginHttpResponse,
} from '@/types/plugin';

const DEFAULT_TIMEOUT_MS = 12000;

/**
 * 合并两组 Cookie 字符串，自动过滤 Path/Domain/Expires 等属性段。
 */
export function mergeCookieStrings(baseCookie: string, incomingCookie: string): string {
  const jar = new Map<string, string>();
  for (const src of [baseCookie, incomingCookie]) {
    String(src || '')
      .split(/[;,]/)
      .forEach((segment) => {
        const trimmed = segment.trim();
        if (!trimmed) return;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) return;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (
          !key ||
          /^(path|domain|expires|max-age|samesite|secure|httponly|priority)$/i.test(key)
        ) {
          return;
        }
        if (val) jar.set(key, val);
      });
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * 基于 React Native 原生 fetch 的增强 HTTP 客户端：
 * - 在 Android / iOS 原生运行时天然无浏览器 CORS 限制，可直接发送自定义 Referer / Origin / User-Agent / Cookie；
 * - 统一处理超时中止、响应头小写化与 Set-Cookie 收集，供所有音源插件安全调用。
 */
export function createPluginHttpClient(
  fetchImpl: typeof fetch = fetch
): PluginHttpClient {
  return {
    async request(options: PluginHttpRequestOptions): Promise<PluginHttpResponse> {
      const method = (options.method ?? 'GET').toUpperCase();
      const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const controller =
        typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;

      try {
        const res = await fetchImpl(options.url, {
          method,
          headers: options.headers,
          body: method === 'GET' ? undefined : options.body,
          signal: controller ? controller.signal : undefined,
        });

        const headers: Record<string, string> = {};
        res.headers.forEach((value, key) => {
          headers[key.toLowerCase()] = value;
        });

        const setCookie = headers['set-cookie'] ?? '';
        const body = await res.text();

        return {
          ok: res.ok,
          status: res.status,
          body,
          headers,
          setCookie,
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.name === 'AbortError'
              ? `请求超时 (${timeoutMs}ms)`
              : err.message
            : String(err);
        return {
          ok: false,
          status: 0,
          body: '',
          headers: {},
          setCookie: '',
          error: message,
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}

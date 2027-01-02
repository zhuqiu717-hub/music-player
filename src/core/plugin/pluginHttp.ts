import { recordApiDiagnostic } from '@/services/diagnostics/apiDiagnostics';
import type {
  PluginHttpClient,
  PluginHttpRequestOptions,
  PluginHttpResponse,
} from '@/types/plugin';

const DEFAULT_TIMEOUT_MS = 8500;

export interface PluginHttpClientHooks {
  /** 注册当前请求的 AbortController，返回清理函数（用于外层超时时主动掐断底层连接） */
  onControllerCreated?: (controller: AbortController) => () => void;
}

/**
 * 将可能由多条 Set-Cookie 用逗号拼接的字符串安全拆分为单条 Cookie 数组，
 * 自动保护 `Expires=Mon, 23 Dec 2036 13:17:00 GMT` 中的星期逗号不被误切，
 * 同时兼容网易云 `body.cookie` 中使用的 `;;` 或 `\n` 分隔格式。
 */
export function splitSetCookieHeader(raw: string | string[]): string[] {
  if (Array.isArray(raw)) {
    const expanded: string[] = [];
    for (const item of raw) {
      if (item) expanded.push(...splitSetCookieHeader(item));
    }
    return expanded;
  }
  if (!raw) return [];

  const results: string[] = [];
  // 先按 ;; 或换行预拆分（网易云 body.cookie 常以 ;; 分隔）
  const preChunks = String(raw).split(/;;+|\r?\n/);

  for (const chunk of preChunks) {
    if (!chunk.trim()) continue;
    let start = 0;
    let i = 0;

    while (i < chunk.length) {
      // 检测 `; Expires=Mon, ...` 中的单个星期逗号，跳过它而不把后续 `GMT, MUSIC_U=...` 吞掉
      if (chunk[i] === ',') {
        const prefix = chunk.slice(start, i);
        const isExpiresWeekdayComma = /;\s*expires\s*=\s*(?:mon|tue|wed|thu|fri|sat|sun)\s*$/i.test(
          prefix
        );
        if (!isExpiresWeekdayComma) {
          const rest = chunk.slice(i + 1).trimStart();
          // 仅当逗号后紧跟 `key=`（非纯日期/数字）时才判定为新 Cookie 起点
          if (/^[^;,=\s]+=/.test(rest)) {
            const piece = chunk.slice(start, i).trim();
            if (piece) results.push(piece);
            start = i + 1;
          }
        }
      }
      i += 1;
    }
    const tail = chunk.slice(start).trim();
    if (tail) results.push(tail);
  }
  return results;
}

/**
 * 合并基础 Cookie 字符串与新收到的 Set-Cookie 响应头，
 * 精确保留 NMTID / MUSIC_U / __csrf 值中的特殊字符并过滤 Path/Domain/Expires 等属性段。
 */
export function mergeCookieStrings(
  baseCookie: string,
  incomingCookie: string | string[]
): string {
  const jar = new Map<string, string>();
  const attrPattern = /^(path|domain|expires|max-age|samesite|secure|httponly|priority|version)$/i;

  // 1. 先灌入已有 Cookie（标准分号分隔）
  for (const segment of String(baseCookie || '').split(';')) {
    const trimmed = segment.trim();
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && val && !attrPattern.test(key)) {
      jar.set(key, val);
    }
  }

  // 2. 再解析新收到的 Set-Cookie（每条只取第一个分号前的 key=value）
  for (const cookieLine of splitSetCookieHeader(incomingCookie)) {
    const firstPair = cookieLine.split(';')[0]?.trim() || '';
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = firstPair.slice(0, eqIdx).trim();
    const val = firstPair.slice(eqIdx + 1).trim();
    if (key && !attrPattern.test(key)) {
      if (val) jar.set(key, val);
      else jar.delete(key);
    }
  }

  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function isTransientStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

/**
 * 基于 React Native 原生 fetch 的无状态增强 HTTP 客户端（对齐和音 HarmonyProviderHttp 策略）：
 * - 使用 credentials: 'omit' 避免底层 OkHttp CookieJar 混入历史脏 Cookie；
 * - 显式透传自定义 Referer / Origin / User-Agent / Cookie，并完整保留原生 setCookies 数组交由插件层管理。
 */
export function createPluginHttpClient(
  fetchImpl: typeof fetch = fetch,
  hooks?: PluginHttpClientHooks
): PluginHttpClient {
  const executeOnce = async (
    options: PluginHttpRequestOptions
  ): Promise<PluginHttpResponse> => {
    const method = (options.method ?? 'GET').toUpperCase();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    const externalSignal = options.signal;
    const onExternalAbort = () => controller?.abort();

    if (externalSignal?.aborted) {
      return {
        ok: false,
        status: 0,
        body: '',
        headers: {},
        setCookie: '',
        setCookies: [],
        error: '请求已取消',
      };
    }

    if (externalSignal && controller) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const unregisterController =
      controller && hooks?.onControllerCreated
        ? hooks.onControllerCreated(controller)
        : null;

    const timer = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    const startedAt = Date.now();
    try {
      const res = await fetchImpl(options.url, {
        method,
        headers: options.headers,
        body: method === 'GET' ? undefined : options.body,
        credentials: 'omit',
        signal: controller ? controller.signal : undefined,
      });

      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });

      const getSetCookieFn = (
        res.headers as unknown as { getSetCookie?: () => string[] }
      )?.getSetCookie;
      const setCookieList =
        typeof getSetCookieFn === 'function'
          ? getSetCookieFn.call(res.headers)
          : [];
      const setCookies =
        setCookieList.length > 0
          ? setCookieList
          : headers['set-cookie']
            ? splitSetCookieHeader(headers['set-cookie'])
            : [];
      const setCookie =
        setCookieList.length > 0
          ? setCookieList.join(', ')
          : (headers['set-cookie'] ?? '');
      const body = await res.text();

      recordApiDiagnostic({
        url: options.url,
        method,
        status: res.status,
        ok: res.ok,
        durationMs: Date.now() - startedAt,
        error: res.ok ? undefined : `HTTP ${res.status}`,
      });
      return {
        ok: res.ok,
        status: res.status,
        body,
        headers,
        setCookie,
        setCookies,
      };
    } catch (err) {
      const errName = (err as { name?: string } | null)?.name;
      const message =
        errName === 'AbortError'
          ? externalSignal?.aborted
            ? '请求已取消'
            : `请求超时 (${timeoutMs}ms)`
          : err instanceof Error
            ? err.message
            : String(err);
      recordApiDiagnostic({
        url: options.url,
        method,
        status: 0,
        ok: false,
        durationMs: Date.now() - startedAt,
        error: message,
      });
      return {
        ok: false,
        status: 0,
        body: '',
        headers: {},
        setCookie: '',
        setCookies: [],
        error: message,
      };
    } finally {
      if (timer) clearTimeout(timer);
      if (unregisterController) unregisterController();
      if (externalSignal && controller) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  return {
    async request(options: PluginHttpRequestOptions): Promise<PluginHttpResponse> {
      const shouldRetry = options.retry !== false;
      // 最多重试 1 次（总计 2 次尝试，最坏耗时 ~17.3s，严格小于外层 20s 保护超时，彻底避免超时倒挂）
      const maxRetries = shouldRetry ? 1 : 0;
      let res = await executeOnce(options);

      for (let attempt = 0; attempt < maxRetries; attempt += 1) {
        if (options.signal?.aborted || res.ok || !isTransientStatus(res.status)) {
          break;
        }
        // 后台休眠唤醒后 OkHttp 连接池常残留半开 TCP 死连接，短退避重试可自动重建新连接
        const backoffMs = 240 + Math.floor(Math.random() * 140);
        await new Promise((r) => setTimeout(r, backoffMs));
        if (options.signal?.aborted) break;
        res = await executeOnce(options);
      }

      return res;
    },
  };
}

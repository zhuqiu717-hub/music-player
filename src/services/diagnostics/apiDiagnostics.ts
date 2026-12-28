export type DiagnosticPlatform = 'qq' | 'netease' | 'kugou' | 'other';

export interface ApiDiagnosticEntry {
  id: string;
  timestamp: number;
  platform: DiagnosticPlatform;
  method: string;
  host: string;
  path: string;
  status: number;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface PlatformDiagnosticSummary {
  platform: DiagnosticPlatform;
  total: number;
  failed: number;
  successRate: number;
  avgDurationMs: number;
  lastError?: string;
}

const MAX_ENTRIES = 80;
const entries: ApiDiagnosticEntry[] = [];
const listeners = new Set<() => void>();
let seq = 0;

function detectPlatform(host: string): DiagnosticPlatform {
  const h = host.toLowerCase();
  if (h.includes('qq.com') || h.includes('gtimg.cn') || h.includes('tencent')) return 'qq';
  if (h.includes('163.com') || h.includes('126.net')) return 'netease';
  if (h.includes('kugou.com')) return 'kugou';
  return 'other';
}

/**
 * 严格脱敏 URL：仅保留协议、域名与纯路径，彻底剥离所有 query 参数（token/cookie/musickey/sig 等）
 */
export function sanitizeDiagnosticUrl(rawUrl: string): { host: string; path: string } {
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname.replace(/\/[A-Za-z0-9_-]{32,}/g, '/<redacted>');
    return {
      host: parsed.hostname || 'unknown',
      path: cleanPath || '/',
    };
  } catch {
    const withoutQuery = String(rawUrl || '').split('?')[0] || '';
    return {
      host: 'unknown',
      path: withoutQuery.slice(0, 80) || '/',
    };
  }
}

export function sanitizeDiagnosticError(raw?: string): string | undefined {
  if (!raw) return undefined;
  return String(raw)
    .replace(/(MUSIC_U|musickey|token|cookie|__csrf|key)=[^;\s&]+/gi, '$1=<redacted>')
    .slice(0, 160);
}

export function recordApiDiagnostic(input: {
  url: string;
  method: string;
  status: number;
  ok: boolean;
  durationMs: number;
  error?: string;
}): void {
  const { host, path } = sanitizeDiagnosticUrl(input.url);
  seq += 1;
  const entry: ApiDiagnosticEntry = {
    id: `${Date.now()}_${seq}`,
    timestamp: Date.now(),
    platform: detectPlatform(host),
    method: input.method.toUpperCase(),
    host,
    path,
    status: input.status,
    ok: input.ok,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    error: sanitizeDiagnosticError(input.error),
  };

  entries.unshift(entry);
  if (entries.length > MAX_ENTRIES) {
    entries.length = MAX_ENTRIES;
  }
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

export function getApiDiagnostics(): ApiDiagnosticEntry[] {
  return [...entries];
}

export function clearApiDiagnostics(): void {
  entries.length = 0;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

export function subscribeApiDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlatformDiagnosticSummaries(): PlatformDiagnosticSummary[] {
  const platforms: DiagnosticPlatform[] = ['qq', 'netease', 'kugou'];
  return platforms.map((platform) => {
    const matched = entries.filter((e) => e.platform === platform);
    const total = matched.length;
    const failed = matched.filter((e) => !e.ok).length;
    const avgDurationMs =
      total > 0
        ? Math.round(matched.reduce((acc, item) => acc + item.durationMs, 0) / total)
        : 0;
    const lastError = matched.find((e) => !e.ok)?.error;
    return {
      platform,
      total,
      failed,
      successRate: total > 0 ? Math.round(((total - failed) / total) * 100) : 100,
      avgDurationMs,
      lastError,
    };
  });
}

export function formatSanitizedDiagnosticsReport(
  accountStatusLines: string[] = []
): string {
  const lines: string[] = [
    `Chordy7 接口诊断报告（脱敏）`,
    `生成时间: ${new Date().toISOString()}`,
  ];

  if (accountStatusLines.length > 0) {
    lines.push('', '[账号登录状态]', ...accountStatusLines);
  }

  lines.push('', '[平台接口概览]');
  for (const s of getPlatformDiagnosticSummaries()) {
    lines.push(
      `- ${s.platform.toUpperCase()}: 请求 ${s.total} 次 | 成功率 ${s.successRate}% | 平均耗时 ${s.avgDurationMs}ms${s.lastError ? ` | 最近错误: ${s.lastError}` : ''}`
    );
  }

  lines.push('', `[最近 ${Math.min(entries.length, 25)} 条请求记录]`);
  for (const item of entries.slice(0, 25)) {
    const time = new Date(item.timestamp).toTimeString().slice(0, 8);
    lines.push(
      `${time} [${item.ok ? 'OK' : 'ERR'}] ${item.method} ${item.host}${item.path} -> HTTP ${item.status} (${item.durationMs}ms)${item.error ? ` | ${item.error}` : ''}`
    );
  }

  return lines.join('\n');
}

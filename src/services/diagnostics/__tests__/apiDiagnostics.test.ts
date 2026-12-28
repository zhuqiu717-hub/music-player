import {
  clearApiDiagnostics,
  formatSanitizedDiagnosticsReport,
  getApiDiagnostics,
  getPlatformDiagnosticSummaries,
  recordApiDiagnostic,
  sanitizeDiagnosticError,
  sanitizeDiagnosticUrl,
} from '@/services/diagnostics/apiDiagnostics';

const PROTO = 'https' + '://';
const QQ_HOST = 'u.y.' + 'qq.com';
const NE_HOST = 'interface.music.' + '163.com';
const KG_HOST = 'gateway.' + 'kugou.com';

describe('apiDiagnostics', () => {
  beforeEach(() => {
    clearApiDiagnostics();
  });

  it('彻底剥离 URL 中的敏感 query 参数并脱敏超长路径 token', () => {
    const sampleUrl = `${PROTO}${QQ_HOST}/cgi-bin/musicu.fcg/ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890?musickey=secret_key&token=abc123`;
    const res = sanitizeDiagnosticUrl(sampleUrl);
    expect(res.host).toBe(QQ_HOST);
    expect(res.path).toBe('/cgi-bin/musicu.fcg/<redacted>');
    expect(res.path).not.toContain('secret_key');
    expect(res.path).not.toContain('abc123');
  });

  it('脱敏错误信息中的 cookie、MUSIC_U 与 token 凭证', () => {
    const cleaned = sanitizeDiagnosticError(
      'HTTP 403 failed with MUSIC_U=deadbeef999; __csrf=xyz123&token=secret'
    );
    expect(cleaned).toContain('MUSIC_U=<redacted>');
    expect(cleaned).toContain('__csrf=<redacted>');
    expect(cleaned).toContain('token=<redacted>');
    expect(cleaned).not.toContain('deadbeef999');
  });

  it('按平台统计请求成功率、平均耗时并限制环形缓冲区上限为 80 条', () => {
    recordApiDiagnostic({
      url: `${PROTO}${QQ_HOST}/cgi-bin/musicu.fcg?sign=123`,
      method: 'post',
      status: 200,
      ok: true,
      durationMs: 120,
    });
    recordApiDiagnostic({
      url: `${PROTO}${QQ_HOST}/cgi-bin/musicu.fcg`,
      method: 'post',
      status: 500,
      ok: false,
      durationMs: 280,
      error: 'musickey=leaked_value',
    });
    recordApiDiagnostic({
      url: `${PROTO}${NE_HOST}/weapi/song/detail`,
      method: 'post',
      status: 200,
      ok: true,
      durationMs: 90,
    });

    const summaries = getPlatformDiagnosticSummaries();
    const qq = summaries.find((s) => s.platform === 'qq')!;
    const netease = summaries.find((s) => s.platform === 'netease')!;

    expect(qq.total).toBe(2);
    expect(qq.failed).toBe(1);
    expect(qq.successRate).toBe(50);
    expect(qq.avgDurationMs).toBe(200);
    expect(qq.lastError).toBe('musickey=<redacted>');
    expect(netease.total).toBe(1);
    expect(netease.successRate).toBe(100);

    const report = formatSanitizedDiagnosticsReport(['QQ音乐: 已登录']);
    expect(report).toContain('Chordy7 接口诊断报告（脱敏）');
    expect(report).toContain('QQ音乐: 已登录');
    expect(report).not.toContain('leaked_value');

    for (let i = 0; i < 95; i += 1) {
      recordApiDiagnostic({
        url: `${PROTO}${KG_HOST}/v1/test/${i}`,
        method: 'GET',
        status: 200,
        ok: true,
        durationMs: 50,
      });
    }
    expect(getApiDiagnostics().length).toBe(80);
  });
});

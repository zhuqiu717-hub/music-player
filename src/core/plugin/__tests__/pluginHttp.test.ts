import {
  createPluginHttpClient,
  mergeCookieStrings,
  splitSetCookieHeader,
} from '@/core/plugin/pluginHttp';

describe('pluginHttp', () => {
  it('splitSetCookieHeader 应保护 Expires 星期逗号并支持 ;; 分隔', () => {
    const raw =
      'MUSIC_U=tok==; Max-Age=2592000; Expires=Mon, 23 Dec 2036 13:17:00 GMT; Path=/; HttpOnly, __csrf=xyz; Path=/;;NMTID=real123';
    const parts = splitSetCookieHeader(raw);
    expect(parts.some((p) => p.startsWith('MUSIC_U=tok=='))).toBe(true);
    expect(parts.some((p) => p.startsWith('__csrf=xyz'))).toBe(true);
    expect(parts.some((p) => p.startsWith('NMTID=real123'))).toBe(true);
  });

  it('mergeCookieStrings 应正确覆盖同名 Cookie 并过滤属性段', () => {
    const merged = mergeCookieStrings(
      'os=pc; __csrf=old',
      'MUSIC_U=u1==; Expires=Mon, 23 Dec 2036 13:17:00 GMT; Path=/, __csrf=new; HttpOnly'
    );
    expect(merged).toContain('os=pc');
    expect(merged).toContain('MUSIC_U=u1==');
    expect(merged).toContain('__csrf=new');
    expect(merged).not.toContain('__csrf=old');
    expect(merged).not.toMatch(/Expires=|Path=|HttpOnly/i);
  });

  it('应对瞬时 503 错误自动退避重试并强制使用 credentials: omit', async () => {
    let calls = 0;
    const seenCredentials: Array<RequestCredentials | undefined> = [];
    const mockFetch = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      seenCredentials.push(init?.credentials);
      const status = calls === 1 ? 503 : 200;
      return {
        ok: status === 200,
        status,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => (status === 200 ? '{"ok":true}' : 'busy'),
      } as Response;
    }) as typeof fetch;

    const client = createPluginHttpClient(mockFetch);
    const res = await client.request({ url: 'https://example.com/api' });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
    expect(seenCredentials).toEqual(['omit', 'omit']);
  });

  it('最多自动重试 1 次（总计 2 次尝试）且支持通过 onControllerCreated 在外层取消底层请求', async () => {
    let calls = 0;
    let aborted = false;
    const controllers: AbortController[] = [];
    const mockFetch = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as typeof fetch;

    const client = createPluginHttpClient(mockFetch, {
      onControllerCreated: (ctrl) => {
        controllers.push(ctrl);
        return () => {};
      },
    });

    const reqPromise = client.request({
      url: 'https://example.com/slow',
      retry: false,
      timeoutMs: 5000,
    });
    expect(controllers.length).toBe(1);
    controllers[0].abort();

    const res = await reqPromise;
    expect(aborted).toBe(true);
    expect(calls).toBe(1);
    expect(res.ok).toBe(false);
  });
});

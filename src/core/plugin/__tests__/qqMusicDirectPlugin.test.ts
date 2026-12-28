import { PluginManager } from '../PluginManager';
import type { MinimalWebSocket, WebSocketFactory } from '../qqMqttQrClient';
import {
  createQQMusicDirectPlugin,
  QQ_DAILY_30_PLAYLIST_ID,
  QQ_DIRECT_PLUGIN_ID,
} from '../qqMusicDirectPlugin';

function createMockFetchResponse(payload: unknown, status = 200): Response {
  const headers = new Headers({ 'content-type': 'application/json' });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
    json: async () => payload,
  } as Response;
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function encodeUtf8Field(str: string): Uint8Array {
  const raw = encodeUtf8(str);
  const out = new Uint8Array(2 + raw.length);
  out[0] = (raw.length >> 8) & 0xff;
  out[1] = raw.length & 0xff;
  out.set(raw, 2);
  return out;
}

function encodeVarInt(value: number): Uint8Array {
  const bytes: number[] = [];
  let x = value;
  do {
    let b = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) b |= 0x80;
    bytes.push(b);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildConnackPacket(reasonCode: number, serverReference?: string): Uint8Array {
  const propsBody = serverReference
    ? concat(new Uint8Array([0x1c]), encodeUtf8Field(serverReference))
    : new Uint8Array(0);
  const body = concat(
    new Uint8Array([0x00, reasonCode]),
    encodeVarInt(propsBody.length),
    propsBody
  );
  return concat(new Uint8Array([0x20]), encodeVarInt(body.length), body);
}

function buildSubackPacket(packetId = 1, reasonCode = 0): Uint8Array {
  const body = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff, 0x00, reasonCode]);
  return concat(new Uint8Array([0x90]), encodeVarInt(body.length), body);
}

function buildPublishPacket(topic: string, msgType: string, payloadJson: string): Uint8Array {
  const propsBody = concat(
    new Uint8Array([0x26]),
    encodeUtf8Field('type'),
    encodeUtf8Field(msgType)
  );
  const body = concat(
    encodeUtf8Field(topic),
    encodeVarInt(propsBody.length),
    propsBody,
    encodeUtf8(payloadJson)
  );
  return concat(new Uint8Array([0x30]), encodeVarInt(body.length), body);
}

describe('QQ Music Direct Plugin', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('完整走通 MQTT v5 扫码登录（含 156 重定向重试）、scanned 与 cookies 换取凭据', async () => {
    const wsUrls: string[] = [];
    let activeSocket: MinimalWebSocket | null = null;
    let attempt = 0;

    const mockWsFactory: WebSocketFactory = (url) => {
      wsUrls.push(url);
      const currentAttempt = attempt++;
      const sock: MinimalWebSocket = {
        binaryType: 'arraybuffer',
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send: (data) => {
          const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
          const packetType = (bytes[0] >> 4) & 0x0f;
          if (packetType === 1) {
            // CONNECT: 第 1 次返回 156 重定向，第 2 次返回成功
            if (currentAttempt === 0) {
              sock.onmessage?.({
                data: buildConnackPacket(156, 'node-2.qq.com:443'),
              });
            } else {
              sock.onmessage?.({ data: buildConnackPacket(0) });
            }
          } else if (packetType === 8) {
            // SUBSCRIBE -> SUBACK
            sock.onmessage?.({ data: buildSubackPacket(1, 0) });
          }
        },
        close: () => {},
      };
      activeSocket = sock;
      queueMicrotask(() => sock.onopen?.());
      return sock;
    };

    globalThis.fetch = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const method = body?.req?.method;

      if (method === 'CreateQRCode') {
        return createMockFetchResponse({
          code: 0,
          req: {
            code: 0,
            data: {
              qrcodeID: 'qr_test_123',
              qrcode: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
            },
          },
        });
      }

      if (method === 'Login') {
        return createMockFetchResponse({
          code: 0,
          req: {
            code: 0,
            data: {
              str_musicid: '12345678',
              musickey: 'Q_H_L_token_xyz',
              loginType: 6,
            },
          },
        });
      }

      if (method === 'GetLoginUserInfo') {
        return createMockFetchResponse({
          code: 0,
          req: {
            code: 0,
            data: {
              info: { nick: '测试乐迷' },
            },
          },
        });
      }

      return createMockFetchResponse({ code: 0, req: { code: 0, data: {} } });
    }) as typeof fetch;

    const manager = new PluginManager();
    const record = manager.registerBuiltin((ctx) =>
      createQQMusicDirectPlugin(ctx, { wsFactory: mockWsFactory })
    );
    expect(record.id).toBe(QQ_DIRECT_PLUGIN_ID);
    expect(record.supportsQrLogin).toBe(true);

    const startRes = await manager.safeStartQrLogin(QQ_DIRECT_PLUGIN_ID);
    expect(startRes.ok).toBe(true);
    expect(startRes.data?.qrKey).toBe('qr_test_123');
    expect(startRes.data?.qrImageBase64).toContain('data:image/png;base64,');
    expect(startRes.data?.qrUrl).toContain('qqmusic://qq.com/ui/openUrl');
    expect(wsUrls).toEqual([
      'wss://mu.y.qq.com/ws/handshake',
      'wss://mu.y.qq.com/ws/handshake/node-2.qq.com:443',
    ]);

    // 1. 初始等待
    const p1 = await manager.safePollQrLogin(QQ_DIRECT_PLUGIN_ID, 'qr_test_123');
    expect(p1.data?.status).toBe('waiting');

    // 2. 收到已扫码消息
    activeSocket!.onmessage?.({
      data: buildPublishPacket('management.qrcode_login/qr_test_123', 'scanned', '{}'),
    });
    const p2 = await manager.safePollQrLogin(QQ_DIRECT_PLUGIN_ID, 'qr_test_123');
    expect(p2.data?.status).toBe('scanned');

    // 3. 收到 cookies 推送 -> 换取正式凭据与昵称
    activeSocket!.onmessage?.({
      data: buildPublishPacket(
        'management.qrcode_login/qr_test_123',
        'cookies',
        JSON.stringify({
          cookies: {
            qqmusic_uin: { value: '12345678' },
            qqmusic_key: { value: 'temp_qr_token' },
          },
        })
      ),
    });
    const p3 = await manager.safePollQrLogin(QQ_DIRECT_PLUGIN_ID, 'qr_test_123');
    expect(p3.ok).toBe(true);
    expect(p3.data?.status).toBe('confirmed');
    expect(p3.data?.profile?.nickname).toBe('测试乐迷');
    expect(p3.data?.credential?.musicid).toBe('12345678');
    expect(p3.data?.credential?.musickey).toBe('Q_H_L_token_xyz');
  });

  it('同机切后台导致换票网络失败时应保留已收到的 cookies，切回前台重试成功而非误报二维码已过期', async () => {
    let activeSocket: MinimalWebSocket | null = null;
    const wsFactory: WebSocketFactory = () => {
      const sock: MinimalWebSocket = {
        binaryType: 'arraybuffer',
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send: (data: ArrayBuffer | Uint8Array) => {
          const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
          const packetType = (bytes[0] >> 4) & 0x0f;
          if (packetType === 1) {
            sock.onmessage?.({ data: buildConnackPacket(0) });
          } else if (packetType === 8) {
            sock.onmessage?.({ data: buildSubackPacket(1, 0) });
          }
        },
        close: () => {},
      };
      activeSocket = sock;
      queueMicrotask(() => sock.onopen?.());
      return sock;
    };

    let networkDown = true;
    globalThis.fetch = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      const method = body?.req?.method;

      if (method === 'CreateQRCode') {
        return createMockFetchResponse({
          code: 0,
          req: {
            code: 0,
            data: { qrcodeID: 'qr_bg_retry_1', qrcode: 'iVBORw0KGgoAAAANSUhEUg==' },
          },
        });
      }
      if (method === 'Login') {
        if (networkDown) {
          throw new Error('Network request failed');
        }
        return createMockFetchResponse({
          code: 0,
          req: {
            code: 0,
            data: {
              str_musicid: '99887766',
              musickey: 'Q_H_L_retry_ok',
              loginType: 6,
            },
          },
        });
      }
      if (method === 'GetLoginUserInfo') {
        return createMockFetchResponse({
          code: 0,
          req: { code: 0, data: { info: { nick: 'Wanderlust' } } },
        });
      }
      throw new Error(`Unexpected method: ${method}`);
    }) as typeof fetch;

    const manager = new PluginManager();
    manager.registerBuiltin((ctx) => createQQMusicDirectPlugin(ctx, { wsFactory }));

    const startRes = await manager.safeStartQrLogin(QQ_DIRECT_PLUGIN_ID);
    expect(startRes.ok).toBe(true);

    activeSocket!.onmessage?.({
      data: buildPublishPacket(
        'management.qrcode_login/qr_bg_retry_1',
        'cookies',
        JSON.stringify({
          cookies: {
            qqmusic_uin: { value: '99887766' },
            qqmusic_key: { value: 'temp_bg_token' },
          },
        })
      ),
    });

    // 第一次轮询：模拟 App 在后台被系统断网导致 Login 换票（含 HTTP 自动重试）全部抛错
    const firstPoll = await manager.safePollQrLogin(QQ_DIRECT_PLUGIN_ID, 'qr_bg_retry_1');
    expect(firstPoll.ok).toBe(false);

    // 第二次轮询：用户切回前台网络恢复后重试，必须复用已收到的 cookies 成功登录，而不是返回 expired
    networkDown = false;
    const secondPoll = await manager.safePollQrLogin(QQ_DIRECT_PLUGIN_ID, 'qr_bg_retry_1');
    expect(secondPoll.ok).toBe(true);
    expect(secondPoll.data?.status).toBe('confirmed');
    expect(secondPoll.data?.profile?.nickname).toBe('Wanderlust');
    expect(secondPoll.data?.credential?.musickey).toBe('Q_H_L_retry_ok');
  });

  it('未登录时安全返回空歌单；登录后支持歌单同步、搜歌、播放直链与歌词', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin((ctx) => createQQMusicDirectPlugin(ctx));

    // 未登录不报错
    const emptyPl = await manager.safeGetUserPlaylists(QQ_DIRECT_PLUGIN_ID);
    expect(emptyPl.ok).toBe(true);
    expect(emptyPl.data).toEqual([]);

    // 写入登录凭据
    manager.setConfig(QQ_DIRECT_PLUGIN_ID, {
      uin: '888888',
      musicid: '888888',
      musickey: 'key_abc',
      loginType: '6',
    });

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes('fcg_user_created_diss')) {
        return createMockFetchResponse({
          code: 0,
          data: {
            total: 1,
            disslist: [{ tid: '2001', dirid: 5, diss_name: '深夜写代码', song_cnt: 12 }],
          },
        });
      }

      if (url.includes('fcg_get_profile_homepage.fcg')) {
        return createMockFetchResponse({
          code: 0,
          data: {
            mymusic: [{ id: '1001', num0: 99 }],
          },
        });
      }

      if (url.includes('fcg_get_profile_order_asset.fcg')) {
        return createMockFetchResponse({
          code: 0,
          data: {
            totaldiss: 1,
            cdlist: [{ dissid: '3001', dissname: '华语精选', songnum: 30 }],
          },
        });
      }

      if (url.includes('fcg_query_lyric_new.fcg')) {
        return createMockFetchResponse({
          code: 0,
          lyric: '[00:01.00]I&apos;m alive',
          trans: '[00:01.00]我还活着',
        });
      }

      if (url.includes('musicu.fcg')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const method = body?.req?.method;

        if (method === 'DoSearchForQQMusicDesktop') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                body: {
                  song: {
                    list: [
                      {
                        mid: '001midA',
                        name: '七里香',
                        singer: [{ name: '周杰伦' }],
                        album: { mid: '002albA', name: '七里香' },
                        interval: 299,
                      },
                    ],
                  },
                },
              },
            },
          });
        }

        if (method === 'UrlGetVkey') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                sip: ['https://dl.stream.qqmusic.qq.com/'],
                midurlinfo: [{ purl: 'C400001midA.m4a?vkey=valid123' }],
              },
            },
          });
        }

        if (method === 'CgiGetDiss') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                cdlist: [
                  {
                    total_song_num: 1,
                    songlist: [
                      {
                        mid: '001midA',
                        name: '七里香',
                        singer: [{ name: '周杰伦' }],
                        album: { mid: '002albA', name: '七里香' },
                        interval: 299,
                      },
                    ],
                  },
                ],
              },
            },
          });
        }
      }

      return createMockFetchResponse({}, 404);
    }) as typeof fetch;

    const playlistsRes = await manager.safeGetUserPlaylists(QQ_DIRECT_PLUGIN_ID);
    expect(playlistsRes.ok).toBe(true);
    expect(playlistsRes.data?.map((p) => [p.id, p.category])).toEqual([
      ['2001', 'created'],
      ['1001', 'favorite'],
      ['3001', 'collected'],
    ]);

    const tracksRes = await manager.safeGetPlaylistTracks(QQ_DIRECT_PLUGIN_ID, '1001');
    expect(tracksRes.ok).toBe(true);
    expect(tracksRes.data?.[0].title).toBe('七里香');

    const searchRes = await manager.safeSearch(QQ_DIRECT_PLUGIN_ID, '七里香');
    expect(searchRes.ok).toBe(true);
    const track = searchRes.data![0];
    expect(track.artist).toBe('周杰伦');

    const mediaRes = await manager.safeGetMediaSource(track);
    expect(mediaRes.ok).toBe(true);
    expect(mediaRes.data?.url).toBe(
      'https://dl.stream.qqmusic.qq.com/C400001midA.m4a?vkey=valid123'
    );
    expect(mediaRes.data?.headers?.Referer).toBe('https://y.qq.com/');

    const lyricRes = await manager.safeGetLyric(track);
    expect(lyricRes.ok).toBe(true);
    expect(lyricRes.data?.original).toBe("[00:01.00]I'm alive");
    expect(lyricRes.data?.translation).toBe('[00:01.00]我还活着');
  });

  it('应优先通过 musicu GetPlayLyricInfo 获取并解码外语歌 Base64 翻译与罗马音', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin((ctx) => createQQMusicDirectPlugin(ctx));

    const b64 = (s: string) =>
      btoa(Array.from(encodeUtf8(s), (b) => String.fromCharCode(b)).join(''));
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('musicu.fcg')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body?.req?.method === 'GetPlayLyricInfo') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                lyric: b64('[00:33.58]Look at the stars'),
                trans: b64('[00:33.58]仰望天上的星星'),
                roma: b64('[00:33.58]Look at the stars'),
              },
            },
          });
        }
      }
      return createMockFetchResponse({}, 404);
    }) as typeof fetch;

    const res = await manager.safeGetLyric({
      id: '000Z74wD1h9F10',
      pluginId: QQ_DIRECT_PLUGIN_ID,
      title: 'Yellow',
      artist: 'Coldplay',
      extra: { songmid: '000Z74wD1h9F10', songid: 2156514 },
    });

    expect(res.ok).toBe(true);
    expect(res.data?.original).toBe('[00:33.58]Look at the stars');
    expect(res.data?.translation).toBe('[00:33.58]仰望天上的星星');
    expect(res.data?.romanization).toBe('[00:33.58]Look at the stars');
  });

  it('应支持 QQ 音乐日推 30 首与每日刷歌电台直连拉取', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin((ctx) => createQQMusicDirectPlugin(ctx));

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('musicu.fcg')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const method = body?.req?.method;

        if (method === 'get_recommend_feed') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                v_shelf: [
                  {
                    v_niche: [
                      {
                        v_card: [
                          {
                            title: '每日30首',
                            id: '0',
                            type: 500,
                            miscellany: { dirid: '202' },
                          },
                        ],
                      },
                    ],
                  },
                  {
                    v_niche: [
                      {
                        v_card: [
                          { id: '1001', type: 200, title: '日推曲一' },
                          { id: '1002', type: 200, title: '日推曲二' },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          });
        }

        if (method === 'CgiGetTrackInfo') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                tracks: [
                  {
                    id: 1001,
                    mid: '001dailyA',
                    name: '日推曲一',
                    singer: [{ name: '歌手甲' }],
                    album: { mid: 'albA', name: '专辑甲' },
                    interval: 210,
                  },
                  {
                    id: 1002,
                    mid: '002dailyB',
                    name: '日推曲二',
                    singer: [{ name: '歌手乙' }],
                    album: { mid: 'albB', name: '专辑乙' },
                    interval: 195,
                  },
                ],
              },
            },
          });
        }

        if (method === 'GetRadiolist') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                radio_list: [
                  {
                    id: 48,
                    title: '热门',
                    list: [
                      {
                        id: 99,
                        title: '猜你喜欢',
                        pic_url: 'http://y.gtimg.cn/radio_99.png',
                        listenNum: 46665,
                      },
                    ],
                  },
                  {
                    id: 47,
                    title: '心情',
                    list: [
                      {
                        id: 136,
                        title: '忧伤',
                        pic_url: 'http://y.gtimg.cn/radio_136.png',
                        listenNum: 12000,
                      },
                    ],
                  },
                ],
              },
            },
          });
        }

        if (method === 'AddSonglist' || method === 'DelSonglist') {
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: { dirId: body?.req?.param?.dirId },
            },
          });
        }

        if (method === 'GetRadiosonglist') {
          const reqRadioId = Number(body?.req?.param?.id ?? 99);
          return createMockFetchResponse({
            code: 0,
            req: {
              code: 0,
              data: {
                id: reqRadioId,
                tracks: [
                  {
                    id: reqRadioId === 136 ? 2002 : 2001,
                    mid: reqRadioId === 136 ? '003radioSad' : '003radioC',
                    name: reqRadioId === 136 ? '忧伤分类曲' : '刷歌电台曲',
                    singer: [{ name: '歌手丙' }],
                    album: { mid: 'albC', name: '专辑丙' },
                    interval: 230,
                  },
                ],
              },
            },
          });
        }
      }
      return createMockFetchResponse({}, 404);
    }) as typeof fetch;

    const dailyRes = await manager.safeGetPlaylistTracks(
      QQ_DIRECT_PLUGIN_ID,
      QQ_DAILY_30_PLAYLIST_ID
    );
    expect(dailyRes.ok).toBe(true);
    expect(dailyRes.data?.map((t) => t.id)).toEqual([
      '001dailyA',
      '002dailyB',
      '003radioC',
    ]);

    const catsRes = await manager.safeGetDailySwipeCategories(QQ_DIRECT_PLUGIN_ID);
    expect(catsRes.ok).toBe(true);
    expect(catsRes.data?.map((g) => g.title)).toEqual([
      '推荐模式',
      '场景',
      '心情',
      '语种',
      '流派',
      '主题',
      '年代',
      '乐器',
      '厂牌',
    ]);
    const moodGroup = catsRes.data?.find((g) => g.title === '心情');
    expect(moodGroup?.stations.find((s) => s.id === '136')).toMatchObject({
      id: '136',
      title: '忧伤',
      coverUrl: 'https://y.gtimg.cn/radio_136.png',
    });

    const swipeRes = await manager.safeGetDailySwipeTracks(
      QQ_DIRECT_PLUGIN_ID,
      true,
      '136'
    );
    expect(swipeRes.ok).toBe(true);
    expect(swipeRes.data).toHaveLength(1);
    expect(swipeRes.data?.[0].title).toBe('忧伤分类曲');

    // 未登录时写入我喜欢应给出明确提示，写入凭据后正常加入与移出
    const unauthLike = await manager.safeToggleFavoriteTrack(swipeRes.data![0], true);
    expect(unauthLike.ok).toBe(false);

    manager.setConfig(QQ_DIRECT_PLUGIN_ID, {
      uin: '888888',
      musicid: '888888',
      musickey: 'key_abc',
      loginType: '6',
    });
    const likeRes = await manager.safeToggleFavoriteTrack(swipeRes.data![0], true);
    expect(likeRes.ok).toBe(true);
    expect(likeRes.data).toBe(true);
    const unlikeRes = await manager.safeToggleFavoriteTrack(swipeRes.data![0], false);
    expect(unlikeRes.ok).toBe(true);
    expect(unlikeRes.data).toBe(false);
  });

  it('reportTrackPlay 应在 complete 阶段调用 PlayRecentlyWrite.ReportPlayRecentlyInfo 上报播放次数', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createQQMusicDirectPlugin);
    manager.setConfig(QQ_DIRECT_PLUGIN_ID, {
      uin: '888888',
      musicid: '888888',
      musickey: 'key_abc',
      loginType: '6',
    });

    const musicuRequests: Array<Record<string, any>> = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('musicu.fcg')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        musicuRequests.push(parsed.req);
        return createMockFetchResponse({
          code: 0,
          req: { code: 0, data: { ret: 0 } },
        });
      }
      return createMockFetchResponse({}, 404);
    }) as typeof fetch;

    const track = {
      id: '001mid',
      pluginId: QQ_DIRECT_PLUGIN_ID,
      title: '晴天',
      artist: '周杰伦',
      extra: { songmid: '001mid', songid: 97773 },
    };

    // start 阶段不上报，避免重复计数
    const startRes = await manager.safeReportTrackPlay(track, { stage: 'start', playedSec: 0 });
    expect(startRes.ok).toBe(true);
    expect(startRes.data).toBe(false);
    expect(musicuRequests).toHaveLength(0);

    // complete 阶段上报 listenCnt=1
    const doneRes = await manager.safeReportTrackPlay(track, {
      stage: 'complete',
      playedSec: 40,
    });
    expect(doneRes.ok).toBe(true);
    expect(doneRes.data).toBe(true);
    expect(musicuRequests).toHaveLength(1);
    expect(musicuRequests[0].module).toBe('music.musicasset.PlayRecentlyWrite');
    expect(musicuRequests[0].method).toBe('ReportPlayRecentlyInfo');
    expect(musicuRequests[0].param.data[0]).toMatchObject({
      id: '97773',
      listenCnt: 1,
      type: 2,
    });
  });
});

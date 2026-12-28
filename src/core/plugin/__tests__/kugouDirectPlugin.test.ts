import {
  createKugouDirectPlugin,
  KUGOU_DAILY_30_PLAYLIST_ID,
  KUGOU_DIRECT_PLUGIN_ID,
  signKugouParams,
} from '../kugouDirectPlugin';
import { PluginManager } from '../PluginManager';

function mockFetchResp(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

describe('Kugou Direct Plugin', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('纯 TS 酷狗 MD5 签名结果应与 Node 原生 crypto 100% 一致', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodeCrypto = require('crypto') as any;
    const secret = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA';
    const params = { b: '2', a: '1', keyword: '晴天' };
    const body = '{"hello":"kugou"}';

    const pureTs = signKugouParams(params, body, secret);
    const expected = nodeCrypto
      .createHash('md5')
      .update(`${secret}a=1b=2keyword=晴天${body}${secret}`)
      .digest('hex');
    expect(pureTs).toBe(expected);
  });

  it('应完整支持酷狗扫码登录、搜歌、播放直链、歌词、歌单、日推 30 首、加入喜欢、评论与 MV', async () => {
    const manager = new PluginManager();
    const record = manager.registerBuiltin(createKugouDirectPlugin);
    expect(record.id).toBe(KUGOU_DIRECT_PLUGIN_ID);
    expect(record.supportsQrLogin).toBe(true);

    let pollCount = 0;
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/v2/qrcode')) {
        return mockFetchResp({
          status: 1,
          error_code: 0,
          data: {
            qrcode: 'kg_qr_888',
            qrcode_img: 'data:image/png;base64,iVBORw0KGgo=',
          },
        });
      }

      if (url.includes('/v2/get_userinfo_qrcode')) {
        pollCount += 1;
        if (pollCount === 1) return mockFetchResp({ status: 1, data: { status: 1 } });
        if (pollCount === 2) return mockFetchResp({ status: 1, data: { status: 2 } });
        return mockFetchResp({
          status: 1,
          data: {
            status: 4,
            userid: '952700',
            token: 'kg_token_xyz',
            nickname: '酷狗概念乐迷',
            pic: 'http://imge.kugou.com/stdmusic/{size}/avatar.jpg',
          },
        });
      }

      if (url.includes('/v2/search/song')) {
        return mockFetchResp({
          status: 1,
          data: {
            lists: [
              {
                SongName: '<em>晴天</em>',
                SingerName: '周杰伦',
                AlbumName: '叶惠美',
                AlbumID: '966846',
                FileHash: 'B3A52A7A958BF0AED0EBFBA2E9A818B7',
                HQFileHash: '1B56126A8A03924F1DD066259C095CBC',
                MixSongID: '321654',
                MvHash: 'MVHASH001',
                Image: 'http://imge.kugou.com/stdmusic/{size}/cover.jpg',
                Duration: 269,
              },
            ],
          },
        });
      }

      if (url.includes('/v5/url')) {
        return mockFetchResp({
          priv_status: 1,
          url: ['http://fs.ios.kugou.com/play_sunny.mp3'],
        });
      }

      if (url.includes('lyrics.kugou.com/search')) {
        return mockFetchResp({
          status: 200,
          candidates: [{ id: '1001', accesskey: 'ak_01' }],
        });
      }

      if (url.includes('lyrics.kugou.com/download')) {
        const lrc = '[00:01.00]故事的小黄花';
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const b64 = (globalThis as any).Buffer.from(lrc, 'utf8').toString('base64');
        return mockFetchResp({ status: 200, content: b64 });
      }

      if (url.includes('/v7/get_all_list')) {
        return mockFetchResp({
          status: 1,
          data: {
            info: [
              {
                listid: 2,
                name: '我喜欢',
                count: 42,
                type: 0,
                global_collection_id: 'collection_3_952700_2_0',
                pic: 'http://imge.kugou.com/stdmusic/{size}/fav.jpg',
              },
              {
                listid: 18,
                name: '深夜漫游',
                count: 12,
                type: 1,
                global_collection_id: 'collection_3_952700_18_0',
                list_create_userid: '952700',
              },
              {
                listid: 88,
                name: '叶惠美',
                count: 11,
                type: 1,
                source: 2,
                musiclib_id: '966846',
                pic: 'http://imge.kugou.com/stdmusic/{size}/yhm.jpg',
              },
            ],
          },
        });
      }

      if (url.includes('/v1/search/album')) {
        return mockFetchResp({
          status: 1,
          data: {
            lists: [
              {
                albumid: '966846',
                albumname: '叶惠美',
                singer: '周杰伦',
                songcount: 11,
                publish_time: '2003-07-31',
                img: 'http://imge.kugou.com/stdmusic/{size}/yhm.jpg',
              },
            ],
          },
        });
      }

      if (url.includes('/v1/album_audio/lite')) {
        return mockFetchResp({
          status: 1,
          data: {
            songs: [
              {
                base: { audio_name: '以父之名', author_name: '周杰伦', album_id: '966846' },
                audio_info: { hash: 'AA11BB22CC33DD44EE55FF6677889900', duration: 342000 },
              },
            ],
          },
        });
      }

      if (url.includes('/v4/get_list_all_file_v3')) {
        return mockFetchResp({
          status: 1,
          data: {
            info: [
              {
                name: '周杰伦 - 晴天',
                hash: 'B3A52A7A958BF0AED0EBFBA2E9A818B7',
                album_id: '966846',
                fileid: 778899,
                timelen: 269000,
              },
            ],
          },
        });
      }

      if (url.includes('/v1/get_res_privilege/lite')) {
        return mockFetchResp({
          status: 1,
          data: [
            {
              hash: 'B3A52A7A958BF0AED0EBFBA2E9A818B7',
              trans_param: {
                union_cover: 'http://imge.kugou.com/stdmusic/{size}/hydrated.jpg',
              },
            },
          ],
        });
      }

      if (url.includes('/everyday_song_recommend')) {
        return mockFetchResp({
          status: 1,
          data: {
            song_list: [
              {
                songname: '似水流年',
                author_name: '梅艳芳',
                hash: '8D13FEEB9B99990B16F75F377569523B',
                album_name: '似水流年',
                time_length: 256,
              },
            ],
          },
        });
      }

      if (
        url.includes('/cloudlist.service/v6/add_song') ||
        url.includes('/v4/add_song') ||
        url.includes('/v4/delete_songs') ||
        url.includes('/v4/del_song')
      ) {
        return mockFetchResp({ status: 1, error_code: 0 });
      }

      if (url.includes('/r/v1/rank/newest')) {
        return mockFetchResp({
          list: [
            {
              id: 'c1',
              user_name: '老听众',
              content: '前奏一响就回到夏天',
              like: { count: 99 },
              addtime: '2026-12-26 20:00:00',
            },
          ],
        });
      }

      if (url.includes('/v2/interface/index')) {
        return mockFetchResp({
          mvdata: { sq: { downurl: 'http://fsmvpc.tx.kugou.com/sunny.mp4' } },
        });
      }

      return mockFetchResp({ status: 1 });
    }) as typeof fetch;

    // 1. 扫码登录全链路
    const startRes = await manager.safeStartQrLogin(KUGOU_DIRECT_PLUGIN_ID);
    expect(startRes.ok).toBe(true);
    expect(startRes.data?.qrImageBase64).toContain('data:image/png;base64');
    expect((await manager.safePollQrLogin(KUGOU_DIRECT_PLUGIN_ID, 'kg_qr_888')).data?.status).toBe('waiting');
    expect((await manager.safePollQrLogin(KUGOU_DIRECT_PLUGIN_ID, 'kg_qr_888')).data?.status).toBe('scanned');
    const confirmed = await manager.safePollQrLogin(KUGOU_DIRECT_PLUGIN_ID, 'kg_qr_888');
    expect(confirmed.data?.status).toBe('confirmed');
    expect(confirmed.data?.profile?.nickname).toBe('酷狗概念乐迷');

    manager.setConfig(KUGOU_DIRECT_PLUGIN_ID, confirmed.data!.credential!);

    // 2. 搜歌 + 直链 + 歌词 + 评论 + MV
    const searchRes = await manager.safeSearch(KUGOU_DIRECT_PLUGIN_ID, '晴天');
    expect(searchRes.ok).toBe(true);
    expect(searchRes.data?.[0].title).toBe('晴天');
    expect(searchRes.data?.[0].coverUrl).toBe('https://imgessl.kugou.com/stdmusic/400/cover.jpg');

    const track = searchRes.data![0];
    const mediaRes = await manager.safeGetMediaSource(track, 'high');
    expect(mediaRes.ok).toBe(true);
    expect(mediaRes.data?.url).toBe('https://fs.ios.kugou.com/play_sunny.mp3');

    const lyricRes = await manager.safeGetLyric(track);
    expect(lyricRes.ok).toBe(true);
    expect(lyricRes.data?.original).toContain('故事的小黄花');

    const cmtRes = await manager.safeGetComments(track);
    expect(cmtRes.ok).toBe(true);
    expect(cmtRes.data?.[0].content).toBe('前奏一响就回到夏天');

    const mvRes = await manager.safeGetMvUrl(track);
    expect(mvRes.ok).toBe(true);
    expect(mvRes.data).toBe('https://fsmvpc.tx.kugou.com/sunny.mp4');

    // 3. 歌单 + 收藏专辑 + 歌单曲目 + 日推 30 首 + 加入/移出喜欢
    const plRes = await manager.safeGetUserPlaylists(KUGOU_DIRECT_PLUGIN_ID);
    expect(plRes.ok).toBe(true);
    expect(plRes.data?.map((p) => p.category)).toEqual(['favorite', 'created', 'album']);

    const albSearchRes = await manager.safeSearchAlbums(KUGOU_DIRECT_PLUGIN_ID, '叶惠美');
    expect(albSearchRes.ok).toBe(true);
    expect(albSearchRes.data?.[0].id).toBe('album_966846');
    expect(albSearchRes.data?.[0].name).toBe('叶惠美');

    const albRes = await manager.safeGetPlaylistTracks(
      KUGOU_DIRECT_PLUGIN_ID,
      'album_966846'
    );
    expect(albRes.ok).toBe(true);
    expect(albRes.data?.[0].title).toBe('以父之名');

    const trRes = await manager.safeGetPlaylistTracks(KUGOU_DIRECT_PLUGIN_ID, '2');
    expect(trRes.ok).toBe(true);
    expect(trRes.data?.[0].title).toBe('晴天');
    expect(trRes.data?.[0].coverUrl).toBe('https://imgessl.kugou.com/stdmusic/400/hydrated.jpg');

    const dailyRes = await manager.safeGetPlaylistTracks(
      KUGOU_DIRECT_PLUGIN_ID,
      KUGOU_DAILY_30_PLAYLIST_ID
    );
    expect(dailyRes.ok).toBe(true);
    expect(dailyRes.data?.[0].title).toBe('似水流年');

    const likeRes = await manager.safeToggleFavoriteTrack(track, true);
    expect(likeRes.ok).toBe(true);
    expect(likeRes.data).toBe(true);

    const unlikeRes = await manager.safeToggleFavoriteTrack(trRes.data![0], false);
    expect(unlikeRes.ok).toBe(true);
    expect(unlikeRes.data).toBe(false);
  });

  it('v4/get_list_all_file_v3 返回空数据时应自动回退 global_collection_id 通道加载「我喜欢」', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createKugouDirectPlugin);
    manager.setConfig(KUGOU_DIRECT_PLUGIN_ID, {
      userid: '952700',
      token: 'kg_token_xyz',
      mid: 'test_mid_123',
      dfid: '-',
    });

    const requestedUrls: string[] = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/v7/get_all_list')) {
        return mockFetchResp({
          status: 1,
          data: {
            info: [
              {
                listid: 2,
                name: '我喜欢',
                count: 2,
                type: 0,
                global_collection_id: 'collection_3_952700_2_0',
              },
            ],
          },
        });
      }

      if (url.includes('/v4/get_list_all_file_v3')) {
        return mockFetchResp({ status: 1, data: { info: [] } });
      }

      if (url.includes('/pubsongs/v2/get_other_list_file_nofilt')) {
        return mockFetchResp({
          status: 1,
          data: {
            songs: [
              {
                name: '陈奕迅 - 富士山下',
                hash: 'AABBCCDDEEFF00112233445566778899',
                timelen: 259000,
                cover: 'http://imge.kugou.com/stdmusic/{size}/fuji.jpg',
              },
            ],
          },
        });
      }

      return mockFetchResp({ status: 1 });
    }) as typeof fetch;

    const trRes = await manager.safeGetPlaylistTracks(KUGOU_DIRECT_PLUGIN_ID, '2');
    expect(trRes.ok).toBe(true);
    expect(trRes.data).toHaveLength(1);
    expect(trRes.data?.[0].title).toBe('富士山下');
    expect(trRes.data?.[0].artist).toBe('陈奕迅');
    expect(
      requestedUrls.some(
        (u) =>
          u.includes('/pubsongs/v2/get_other_list_file_nofilt') &&
          u.includes('global_collection_id=collection_3_952700_2_0')
      )
    ).toBe(true);
  });

  it('reportTrackPlay 应在 complete 阶段调用 playhistory/v1/upload_songs 上报听歌次数', async () => {
    const manager = new PluginManager();
    manager.registerBuiltin(createKugouDirectPlugin);
    manager.setConfig(KUGOU_DIRECT_PLUGIN_ID, {
      userid: '952700',
      token: 'kg_token_xyz',
      mid: 'test_mid_123',
      dfid: '-',
    });

    const uploads: Array<{ url: string; body: Record<string, any> }> = [];
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/playhistory/v1/upload_songs')) {
        uploads.push({
          url,
          body: JSON.parse(String(init?.body || '{}')),
        });
        return mockFetchResp({ status: 1, error_code: 0 });
      }
      return mockFetchResp({ status: 1 });
    }) as typeof fetch;

    const track = {
      id: 'AABBCCDD',
      pluginId: KUGOU_DIRECT_PLUGIN_ID,
      title: '富士山下',
      artist: '陈奕迅',
      extra: { hash: 'AABBCCDD', mixSongId: '543210' },
    };

    const startRes = await manager.safeReportTrackPlay(track, { stage: 'start', playedSec: 0 });
    expect(startRes.ok).toBe(true);
    expect(startRes.data).toBe(false);
    expect(uploads).toHaveLength(0);

    const doneRes = await manager.safeReportTrackPlay(track, {
      stage: 'complete',
      playedSec: 36,
    });
    expect(doneRes.ok).toBe(true);
    expect(doneRes.data).toBe(true);
    expect(uploads).toHaveLength(1);
    expect(uploads[0].body.songs[0]).toMatchObject({
      mxid: 543210,
      op: 1,
      pc: 1,
    });
  });
});

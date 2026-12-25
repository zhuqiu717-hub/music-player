/**
 * QQ 音乐标准音源适配插件（适配 Tablet Music Player MusicPlugin 协议）
 *
 * 使用说明：
 * 1. 在「插件与设置 → 导入插件」中通过 URL 或粘贴本脚本安装；
 * 2. 在插件配置表单填写你自建的开源 QQ 音乐 API 服务地址（兼容 QQMusicApi 常见 REST 路由）、QQ 号(UIN) 与个人 Cookie；
 * 3. 本插件仅做标准接口协议映射与数据转换，不破解 VIP 限制或 DRM 加密，请仅用于本人合法账号的个人播放。
 */
module.exports = function createQQMusicPlugin(context) {
  const PLUGIN_ID = 'qq-music-adapter';

  function getBaseUrl() {
    const raw = (context.getConfigValue('apiBaseUrl') || '').trim();
    if (!raw) {
      throw new Error('请先在「插件与设置」中配置 QQ 音乐 API 服务地址 (apiBaseUrl)');
    }
    return raw.replace(/\/+$/, '');
  }

  function getAuthHeaders() {
    const cookie = (context.getConfigValue('cookie') || '').trim();
    const headers = {
      Accept: 'application/json',
    };
    if (cookie) {
      headers.Cookie = cookie;
    }
    return headers;
  }

  async function requestJson(pathWithQuery) {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}${pathWithQuery.startsWith('/') ? '' : '/'}${pathWithQuery}`;
    const res = await context.fetch(url, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`QQ 音乐网关返回 HTTP ${res.status}`);
    }
    return res.json();
  }

  function buildCoverUrl(albumMid) {
    if (!albumMid || typeof albumMid !== 'string') return undefined;
    return `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`;
  }

  function decodeHtmlEntities(input) {
    if (!input || typeof input !== 'string') return '';
    return input
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ');
  }

  // 纯 JS UTF-8 Base64 解码（兼容 Hermes / Expo Go / Web，无需依赖 Node Buffer）
  function decodeBase64Utf8(input) {
    if (!input || typeof input !== 'string') return '';
    const trimmed = input.trim();
    // 若本身已包含 LRC 时间戳，则无需 Base64 解码
    if (/\[\d{1,3}:\d{2}/.test(trimmed)) {
      return trimmed;
    }
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
      return trimmed;
    }

    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const clean = trimmed.replace(/[\r\n=]/g, '');
    const bytes = [];
    let buffer = 0;
    let bits = 0;

    for (let i = 0; i < clean.length; i += 1) {
      const idx = alphabet.indexOf(clean[i]);
      if (idx === -1) return trimmed;
      buffer = (buffer << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >> bits) & 0xff);
      }
    }

    try {
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
      }
    } catch {
      // fallback below
    }

    let encoded = '';
    for (let i = 0; i < bytes.length; i += 1) {
      encoded += `%${bytes[i].toString(16).padStart(2, '0')}`;
    }
    try {
      return decodeURIComponent(encoded);
    } catch {
      return trimmed;
    }
  }

  function normalizeLrc(raw) {
    if (!raw || typeof raw !== 'string') return undefined;
    const decoded = decodeHtmlEntities(decodeBase64Utf8(raw)).trim();
    return decoded.length > 0 ? decoded : undefined;
  }

  function formatArtists(raw) {
    if (Array.isArray(raw)) {
      return raw
        .map((s) => (typeof s === 'string' ? s : s && (s.name || s.title)))
        .filter(Boolean)
        .join(' / ');
    }
    if (typeof raw === 'string') return raw;
    return '未知歌手';
  }

  function mapRawSong(song) {
    const songmid = String(
      song.songmid || song.mid || song.songid || song.id || ''
    );
    const albummid =
      song.albummid || (song.album && (song.album.mid || song.album.pmid)) || '';
    const albumName =
      song.albumname || (song.album && (song.album.name || song.album.title)) || undefined;
    const durationSec = Number(song.interval || song.duration || 0);

    return {
      id: songmid,
      pluginId: PLUGIN_ID,
      title: decodeHtmlEntities(String(song.songname || song.name || song.title || '未知曲目')),
      artist: decodeHtmlEntities(formatArtists(song.singer || song.artist)),
      album: albumName ? decodeHtmlEntities(String(albumName)) : undefined,
      coverUrl: song.coverUrl || buildCoverUrl(albummid),
      duration: durationSec > 1000 ? durationSec : durationSec > 0 ? durationSec * 1000 : undefined,
      extra: {
        songmid,
        songid: song.songid || song.id,
        albummid,
        mediaMid: song.strMediaMid || (song.file && song.file.media_mid) || songmid,
      },
    };
  }

  function mapQualityToType(quality) {
    if (quality === 'lossless') return 'flac';
    if (quality === 'standard') return '128';
    return '320';
  }

  return {
    id: PLUGIN_ID,
    name: 'QQ 音乐（自建网关）',
    version: '1.0.0',
    configSchema: [
      {
        key: 'apiBaseUrl',
        label: 'QQ 音乐 API 网关地址',
        type: 'url',
        placeholder: 'http://192.168.1.10:3300（填你自建的 QQMusicApi 地址）',
      },
      {
        key: 'uin',
        label: 'QQ 号 / UIN',
        type: 'text',
        placeholder: '用于直读「我喜欢 / 自建 / 收藏」歌单',
      },
      {
        key: 'cookie',
        label: '个人账号 Cookie',
        type: 'password',
        placeholder: 'uin=...; qm_keyst=...（用于同步个人歌单与合法音质）',
      },
    ],

    async search(query, page = 1) {
      const keyword = (query || '').trim();
      if (!keyword) return [];

      const encoded = encodeURIComponent(keyword);
      const json = await requestJson(
        `/search?key=${encoded}&pageNo=${page}&pageSize=25&t=0`
      );

      const list =
        (json && json.data && (json.data.list || json.data.song?.list)) ||
        (json && json.response && json.response.data?.song?.list) ||
        [];

      if (!Array.isArray(list)) return [];
      return list.map(mapRawSong).filter((item) => Boolean(item.id));
    },

    async getMediaSource(item, quality = 'high') {
      const songmid = String((item.extra && item.extra.songmid) || item.id || '');
      if (!songmid) {
        throw new Error('缺少曲目 songmid，无法请求播放地址');
      }

      const type = mapQualityToType(quality);
      const json = await requestJson(
        `/song/urls?id=${encodeURIComponent(songmid)}&type=${encodeURIComponent(type)}`
      );

      let mediaUrl = '';
      if (json && typeof json.data === 'string') {
        mediaUrl = json.data;
      } else if (json && json.data && typeof json.data[songmid] === 'string') {
        mediaUrl = json.data[songmid];
      } else if (json && typeof json.url === 'string') {
        mediaUrl = json.url;
      }

      if (!mediaUrl || !/^https?:\/\//i.test(mediaUrl)) {
        throw new Error('该曲目暂未返回可播地址（可能受版权或当前账号权限限制）');
      }

      const cookie = (context.getConfigValue('cookie') || '').trim();
      return {
        url: mediaUrl,
        headers: {
          Referer: 'https://y.qq.com/',
          ...(cookie ? { Cookie: cookie } : {}),
        },
      };
    },

    async getLyric(item) {
      const songmid = String((item.extra && item.extra.songmid) || item.id || '');
      if (!songmid) return { isInstrumental: true };

      const json = await requestJson(`/lyric?songmid=${encodeURIComponent(songmid)}`);
      const payload = (json && json.data) || json || {};

      const original = normalizeLrc(payload.lyric || payload.original);
      const translation = normalizeLrc(payload.trans || payload.translation);
      const romanization = normalizeLrc(payload.roma || payload.romanization);

      if (!original) {
        return { isInstrumental: true };
      }

      return {
        original,
        translation,
        romanization,
      };
    },

    async getUserPlaylists() {
      const uin = (context.getConfigValue('uin') || '').trim();
      if (!uin) {
        throw new Error('请先在插件配置中填写 QQ 号 / UIN 以同步个人歌单');
      }

      const encodedUin = encodeURIComponent(uin);
      const [createdRes, collectedRes] = await Promise.all([
        requestJson(`/user/songlist?id=${encodedUin}`),
        requestJson(`/user/collect/songlist?id=${encodedUin}`).catch(() => ({ data: { list: [] } })),
      ]);

      const playlists = [];

      const createdList =
        (createdRes && createdRes.data && (createdRes.data.list || createdRes.data.disslist)) ||
        [];
      if (Array.isArray(createdList)) {
        for (const pl of createdList) {
          const tid = String(pl.tid || pl.dissid || pl.id || '');
          if (!tid || tid === '0') continue;
          const name = decodeHtmlEntities(String(pl.diss_name || pl.name || '未命名歌单'));
          const isFavorite =
            Number(pl.dirid) === 201 ||
            name === '我喜欢' ||
            name === '我喜欢的音乐';

          playlists.push({
            id: tid,
            pluginId: PLUGIN_ID,
            name,
            coverUrl: pl.diss_cover || pl.picurl || pl.logo || undefined,
            trackCount: Number(pl.song_cnt ?? pl.songnum ?? 0) || undefined,
            category: isFavorite ? 'favorite' : 'created',
            description: pl.desc ? decodeHtmlEntities(String(pl.desc)) : undefined,
          });
        }
      }

      const collectedList =
        (collectedRes && collectedRes.data && (collectedRes.data.list || collectedRes.data.disslist)) ||
        [];
      if (Array.isArray(collectedList)) {
        for (const pl of collectedList) {
          const tid = String(pl.dissid || pl.tid || pl.id || '');
          if (!tid || tid === '0') continue;
          playlists.push({
            id: tid,
            pluginId: PLUGIN_ID,
            name: decodeHtmlEntities(String(pl.dissname || pl.diss_name || pl.name || '收藏歌单')),
            coverUrl: pl.logo || pl.diss_cover || pl.picurl || undefined,
            trackCount: Number(pl.songnum ?? pl.song_cnt ?? 0) || undefined,
            category: 'collected',
            description: pl.nickname ? `来自 ${decodeHtmlEntities(String(pl.nickname))}` : undefined,
          });
        }
      }

      return playlists;
    },

    async getPlaylistTracks(playlistId) {
      if (!playlistId) return [];
      const json = await requestJson(`/songlist?id=${encodeURIComponent(playlistId)}`);
      const songlist =
        (json && json.data && json.data.songlist) ||
        (json && json.cdlist && json.cdlist[0] && json.cdlist[0].songlist) ||
        [];
      if (!Array.isArray(songlist)) return [];
      return songlist.map(mapRawSong).filter((item) => Boolean(item.id));
    },
  };
};

import type { MusicItem, PlaylistItem } from '@/types/plugin';
import {
  WEB_SYNC_PLUGIN_ID,
  type RawScannedPlaylist,
  type RawScannedTrack,
  type WebSyncPlatform,
  type WebSyncScanMessage,
} from './types';

/**
 * 为跨平台歌单与曲目 ID 添加平台前缀（qq: / netease:），防止不同平台的纯数字 ID 相互覆盖。
 */
export function prefixWebSyncId(platform: WebSyncPlatform, rawId: string): string {
  const cleaned = String(rawId ?? '').trim();
  if (!cleaned) return '';
  const prefix = `${platform}:`;
  return cleaned.startsWith(prefix) ? cleaned : `${prefix}${cleaned}`;
}

export function normalizeCoverUrl(url?: string): string | undefined {
  const cleaned = String(url ?? '').trim();
  if (!cleaned) return undefined;
  if (cleaned.startsWith('//')) return `https:${cleaned}`;
  if (cleaned.startsWith('http://')) return cleaned.replace(/^http:\/\//i, 'https://');
  return cleaned;
}

/**
 * 解析时长字符串（如 "03:45" / "1:02:10"）或毫秒数字为毫秒数。
 */
export function parseDurationToMs(input?: number | string): number | undefined {
  if (typeof input === 'number' && Number.isFinite(input) && input > 0) {
    return input < 1000 ? Math.round(input * 1000) : Math.round(input);
  }
  const str = String(input ?? '').trim();
  if (!str) return undefined;
  if (/^\d+$/.test(str)) {
    const n = Number(str);
    return n > 0 ? (n < 1000 ? n * 1000 : n) : undefined;
  }
  const parts = str.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  return undefined;
}

function normalizeCategory(
  name: string,
  hintCategory?: PlaylistItem['category']
): PlaylistItem['category'] {
  if (
    hintCategory === 'favorite' ||
    hintCategory === 'created' ||
    hintCategory === 'collected'
  ) {
    return hintCategory;
  }
  if (/我喜欢|喜欢的音乐|红心|favourite|favorite/i.test(name)) {
    return 'favorite';
  }
  return 'created';
}

export function normalizeRawPlaylists(
  platform: WebSyncPlatform,
  rawItems: RawScannedPlaylist[],
  pluginId: string = WEB_SYNC_PLUGIN_ID
): PlaylistItem[] {
  const seen = new Set<string>();
  const result: PlaylistItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i];
    const name = String(raw?.name ?? '').trim();
    if (!name) continue;

    const rawId = String(raw?.id ?? '').trim() || `pl-${i}-${name.slice(0, 16)}`;
    const id = prefixWebSyncId(platform, rawId);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const parsedCount =
      typeof raw?.trackCount === 'number'
        ? raw.trackCount
        : Number(String(raw?.trackCount ?? '').replace(/[^\d]/g, ''));

    result.push({
      id,
      pluginId,
      name,
      coverUrl: normalizeCoverUrl(raw?.coverUrl),
      trackCount: Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : undefined,
      category: normalizeCategory(name, raw?.category),
      description:
        String(raw?.description ?? '').trim() ||
        `来自${platform === 'qq' ? 'QQ 音乐' : '网易云音乐'}网页同步`,
    });
  }

  return result;
}

export function normalizeRawTracks(
  platform: WebSyncPlatform,
  rawItems: RawScannedTrack[],
  pluginId: string = WEB_SYNC_PLUGIN_ID
): MusicItem[] {
  const seen = new Set<string>();
  const result: MusicItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i];
    const title = String(raw?.title ?? '').trim();
    if (!title) continue;

    const artist = String(raw?.artist ?? '').trim() || '未知歌手';
    const rawId =
      String(raw?.id ?? '').trim() ||
      `tr-${normalizeMatchText(title)}-${normalizeMatchText(artist)}`;
    const id = prefixWebSyncId(platform, rawId);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    result.push({
      id,
      pluginId,
      title,
      artist,
      album: String(raw?.album ?? '').trim() || undefined,
      coverUrl: normalizeCoverUrl(raw?.coverUrl),
      duration: parseDurationToMs(raw?.duration),
      extra: {
        sourcePlatform: platform,
        rawTrackId: String(raw?.id ?? '').trim() || undefined,
        syncedFromWeb: true,
      },
    });
  }

  return result;
}

/**
 * 安全解析 WebView postMessage 回传的 JSON 数据。
 */
export function parseWebSyncMessage(rawJson: string): WebSyncScanMessage | null {
  try {
    const data = JSON.parse(rawJson) as Partial<WebSyncScanMessage>;
    if (!data || (data.platform !== 'qq' && data.platform !== 'netease')) {
      return null;
    }
    if (data.type === 'playlists' && Array.isArray(data.items)) {
      return {
        type: 'playlists',
        platform: data.platform,
        nickname: typeof data.nickname === 'string' ? data.nickname.trim() : undefined,
        items: data.items,
      };
    }
    if (data.type === 'tracks' && Array.isArray(data.items)) {
      return {
        type: 'tracks',
        platform: data.platform,
        playlistId:
          typeof data.playlistId === 'string' ? data.playlistId.trim() : undefined,
        playlistName:
          typeof data.playlistName === 'string' ? data.playlistName.trim() : undefined,
        items: data.items,
      };
    }
    if (data.type === 'error' && typeof data.message === 'string') {
      return {
        type: 'error',
        platform: data.platform,
        message: data.message,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 归一化歌曲名/歌手名，用于跨音源插件模糊打分匹配。
 */
export function normalizeMatchText(value?: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\([^)]*(live|remaster|ver\.?|version|explicit|acoustic|伴奏|纯音乐)[^)]*\)/gi, '')
    .replace(/（[^）]*(live|重制|版|伴奏|纯音乐)[^）]*）/gi, '')
    .replace(/[\s.,!?'"`·…\-_/\\()[\]{}，。！？、：「」『』（）]/g, '');
}

function splitArtistTokens(artist?: string): string[] {
  return String(artist ?? '')
    .split(/[/&,、;；]| feat\.? | ft\.? /i)
    .map((s) => normalizeMatchText(s))
    .filter(Boolean);
}

/**
 * 计算目标曲目与候选曲目之间的匹配分（0..100）。
 */
export function scoreTrackMatch(target: MusicItem, candidate: MusicItem): number {
  const tTitle = normalizeMatchText(target.title);
  const cTitle = normalizeMatchText(candidate.title);
  if (!tTitle || !cTitle) return 0;

  let score = 0;
  if (tTitle === cTitle) {
    score += 70;
  } else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) {
    score += 48;
  } else {
    return 0;
  }

  const tArtists = splitArtistTokens(target.artist);
  const cArtists = splitArtistTokens(candidate.artist);
  if (tArtists.length > 0 && cArtists.length > 0) {
    const exactOverlap = tArtists.filter((ta) => cArtists.includes(ta)).length;
    if (exactOverlap > 0) {
      score += 30;
    } else {
      const partialOverlap = tArtists.some((ta) =>
        cArtists.some((ca) => ca.includes(ta) || ta.includes(ca))
      );
      if (partialOverlap) {
        score += 18;
      }
    }
  }

  return score;
}

/**
 * 按「歌名 + 歌手」从候选曲目列表中选出最匹配的一首；低于阈值返回 null 防止误播。
 */
export function pickBestMatchedTrack(
  target: MusicItem,
  candidates: MusicItem[],
  minScore = 60
): MusicItem | null {
  let best: MusicItem | null = null;
  let bestScore = minScore - 1;

  for (const candidate of candidates) {
    const s = scoreTrackMatch(target, candidate);
    if (s > bestScore) {
      bestScore = s;
      best = candidate;
    }
  }

  return best;
}

/**
 * 生成注入 WebView 的只读歌单列表扫描脚本。
 * 仅读取当前已渲染 DOM 中的歌单标题、链接 ID、封面与曲目数，不发起私有接口请求。
 */
export function buildPlaylistScanScript(platform: WebSyncPlatform): string {
  if (platform === 'netease') {
    return `
(function () {
  function post(payload) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    } catch (e) {}
  }
  try {
    var iframe = document.getElementById('g_iframe');
    var doc = (iframe && iframe.contentDocument) ? iframe.contentDocument : document;
    var items = [];
    var seen = {};
    var nicknameEl = doc.querySelector('.m-proifo .tit, .f-ff2 .tit, .head .name');
    var nickname = nicknameEl ? (nicknameEl.textContent || '').trim() : '';

    var sections = [
      { sel: '.n-minelst .f-cb li, .n-minelst-1 .f-cb li', fallbackCat: 'created' },
      { sel: '#cBox li, .m-cvrlst li', fallbackCat: 'created' }
    ];

    function detectCategory(el, text) {
      if (/我喜欢|喜欢的音乐/.test(text)) return 'favorite';
      var container = el.closest('.n-minelst');
      if (container) {
        var head = container.querySelector('.ff1, h2');
        var headText = head ? (head.textContent || '') : '';
        if (/收藏/.test(headText)) return 'collected';
      }
      return 'created';
    }

    sections.forEach(function (sec) {
      var nodes = doc.querySelectorAll(sec.sel);
      for (var i = 0; i < nodes.length; i++) {
        var li = nodes[i];
        var link = li.querySelector('a[href*="playlist?id="]');
        if (!link) continue;
        var href = link.getAttribute('href') || '';
        var m = href.match(/id=(\\d+)/);
        var id = m ? m[1] : '';
        if (!id || seen[id]) continue;
        var titleEl = li.querySelector('.name a, .tit, .s-fc0, p.name');
        var name = (titleEl ? titleEl.textContent : link.getAttribute('title') || link.textContent || '').trim();
        if (!name) continue;
        var img = li.querySelector('img');
        var countEl = li.querySelector('.s-fc4, .num');
        var countText = countEl ? (countEl.textContent || '').replace(/[^\\d]/g, '') : '';
        seen[id] = true;
        items.push({
          id: id,
          name: name,
          coverUrl: img ? (img.getAttribute('src') || img.getAttribute('data-src') || '') : '',
          trackCount: countText ? parseInt(countText, 10) : undefined,
          category: detectCategory(li, name)
        });
      }
    });

    if (items.length === 0) {
      post({ type: 'error', platform: 'netease', message: '未在当前页面检测到歌单，请先登录并进入「我的音乐」后再扫描。' });
      return;
    }
    post({ type: 'playlists', platform: 'netease', nickname: nickname, items: items });
  } catch (err) {
    post({ type: 'error', platform: 'netease', message: '扫描失败：' + String(err && err.message || err) });
  }
})();
true;
`.trim();
  }

  // QQ 音乐
  return `
(function () {
  function post(payload) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    } catch (e) {}
  }
  try {
    var items = [];
    var seen = {};
    var nickEl = document.querySelector('.profile__name, .profile__tit_txt, .mod_profile .profile__name');
    var nickname = nickEl ? (nickEl.textContent || '').trim() : '';

    var cards = document.querySelectorAll('.playlist__item, .playlist__list li, .mod_playlist li, .js_playlist li');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var link = card.querySelector('a[href*="/playlist/"]');
      if (!link) continue;
      var href = link.getAttribute('href') || '';
      var m = href.match(/playlist\\/(\\d+)/);
      var id = m ? m[1] : '';
      if (!id || seen[id]) continue;
      var titleEl = card.querySelector('.playlist__title_txt a, .playlist__title a, .playlist__title, .js_playlist');
      var name = (titleEl ? titleEl.textContent : link.getAttribute('title') || '').trim();
      if (!name) continue;
      var img = card.querySelector('img');
      var countEl = card.querySelector('.playlist__other, .playlist__number');
      var countText = countEl ? (countEl.textContent || '').replace(/[^\\d]/g, '') : '';
      var cat = /我喜欢|喜欢/.test(name) ? 'favorite' : 'created';
      seen[id] = true;
      items.push({
        id: id,
        name: name,
        coverUrl: img ? (img.getAttribute('src') || img.getAttribute('data-src') || '') : '',
        trackCount: countText ? parseInt(countText, 10) : undefined,
        category: cat
      });
    }

    if (items.length === 0) {
      var links = document.querySelectorAll('a[href*="/playlist/"]');
      for (var j = 0; j < links.length; j++) {
        var a = links[j];
        var hm = (a.getAttribute('href') || '').match(/playlist\\/(\\d+)/);
        var pid = hm ? hm[1] : '';
        var pName = (a.getAttribute('title') || a.textContent || '').trim();
        if (!pid || !pName || seen[pid]) continue;
        seen[pid] = true;
        items.push({
          id: pid,
          name: pName,
          category: /我喜欢|喜欢/.test(pName) ? 'favorite' : 'created'
        });
      }
    }

    if (items.length === 0) {
      post({ type: 'error', platform: 'qq', message: '未在当前页面检测到歌单，请先登录 QQ 音乐并进入「我的音乐 → 我创建的歌单」后再扫描。' });
      return;
    }
    post({ type: 'playlists', platform: 'qq', nickname: nickname, items: items });
  } catch (err) {
    post({ type: 'error', platform: 'qq', message: '扫描失败：' + String(err && err.message || err) });
  }
})();
true;
`.trim();
}

/**
 * 生成注入 WebView 的只读当前歌单曲目扫描脚本。
 */
export function buildTracksScanScript(platform: WebSyncPlatform): string {
  if (platform === 'netease') {
    return `
(function () {
  function post(payload) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    } catch (e) {}
  }
  try {
    var iframe = document.getElementById('g_iframe');
    var doc = (iframe && iframe.contentDocument) ? iframe.contentDocument : document;
    var locHref = (iframe && iframe.contentWindow && iframe.contentWindow.location && iframe.contentWindow.location.href) || window.location.href || '';
    var plMatch = locHref.match(/playlist\\?id=(\\d+)/) || (window.location.hash || '').match(/id=(\\d+)/);
    var playlistId = plMatch ? plMatch[1] : 'current';
    var nameEl = doc.querySelector('.m-info .tit h2, .m-info .f-ff2, .hd .f-ff2');
    var playlistName = nameEl ? (nameEl.textContent || '').trim() : '网易云同步歌单';

    var rows = doc.querySelectorAll('.m-table tbody tr');
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      var songLink = tr.querySelector('a[href*="song?id="]');
      var sm = songLink ? (songLink.getAttribute('href') || '').match(/id=(\\d+)/) : null;
      var id = sm ? sm[1] : '';
      var bEl = tr.querySelector('.txt b, b[title]');
      var title = (bEl ? (bEl.getAttribute('title') || bEl.textContent) : (songLink ? songLink.textContent : '') || '').replace(/\\u00a0/g, ' ').trim();
      if (!title) continue;
      var tds = tr.querySelectorAll('td');
      var artistEl = tds[3] ? tds[3].querySelector('.text, span') : null;
      var albumEl = tds[4] ? tds[4].querySelector('a, .text') : null;
      var durEl = tds[2] ? tds[2].querySelector('.u-dur') : null;
      items.push({
        id: id || ('row-' + i),
        title: title,
        artist: artistEl ? (artistEl.getAttribute('title') || artistEl.textContent || '').trim() : '',
        album: albumEl ? (albumEl.getAttribute('title') || albumEl.textContent || '').trim() : '',
        duration: durEl ? (durEl.textContent || '').trim() : ''
      });
    }

    if (items.length === 0) {
      post({ type: 'error', platform: 'netease', message: '未检测到歌曲列表，请先点开一个具体的歌单页面再点击「扫描当前歌单曲目」。' });
      return;
    }
    post({ type: 'tracks', platform: 'netease', playlistId: playlistId, playlistName: playlistName, items: items });
  } catch (err) {
    post({ type: 'error', platform: 'netease', message: '扫描曲目失败：' + String(err && err.message || err) });
  }
})();
true;
`.trim();
  }

  // QQ 音乐
  return `
(function () {
  function post(payload) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    } catch (e) {}
  }
  try {
    var href = window.location.href || '';
    var plMatch = href.match(/playlist\\/(\\d+)/);
    var playlistId = plMatch ? plMatch[1] : 'current';
    var nameEl = document.querySelector('.data__name_txt, .data__name, h1');
    var playlistName = nameEl ? (nameEl.textContent || '').trim() : 'QQ 音乐同步歌单';

    var rows = document.querySelectorAll('.songlist__list li, .songlist__item');
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      var li = rows[i];
      var link = li.querySelector('.songlist__songname_txt a, a[href*="songDetail/"]');
      if (!link) continue;
      var sm = (link.getAttribute('href') || '').match(/songDetail\\/([a-zA-Z0-9]+)/);
      var id = sm ? sm[1] : (li.getAttribute('ix') || ('row-' + i));
      var title = (link.getAttribute('title') || link.textContent || '').trim();
      if (!title) continue;
      var artistEl = li.querySelector('.songlist__artist');
      var albumEl = li.querySelector('.songlist__album a, .songlist__album');
      var durEl = li.querySelector('.songlist__time');
      items.push({
        id: id,
        title: title,
        artist: artistEl ? (artistEl.textContent || '').trim() : '',
        album: albumEl ? (albumEl.textContent || '').trim() : '',
        duration: durEl ? (durEl.textContent || '').trim() : ''
      });
    }

    if (items.length === 0) {
      post({ type: 'error', platform: 'qq', message: '未检测到歌曲列表，请先点开一个具体的歌单页面再点击「扫描当前歌单曲目」。' });
      return;
    }
    post({ type: 'tracks', platform: 'qq', playlistId: playlistId, playlistName: playlistName, items: items });
  } catch (err) {
    post({ type: 'error', platform: 'qq', message: '扫描曲目失败：' + String(err && err.message || err) });
  }
})();
true;
`.trim();
}

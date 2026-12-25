import type { MusicItem } from '@/types/plugin';
import {
  buildPlaylistScanScript,
  buildTracksScanScript,
  normalizeRawPlaylists,
  normalizeRawTracks,
  parseDurationToMs,
  parseWebSyncMessage,
  pickBestMatchedTrack,
  prefixWebSyncId,
  scoreTrackMatch,
} from '../domExtractors';

describe('webSync domExtractors', () => {
  it('prefixWebSyncId 应为不同平台添加隔离前缀且保持幂等', () => {
    expect(prefixWebSyncId('qq', '12345')).toBe('qq:12345');
    expect(prefixWebSyncId('qq', 'qq:12345')).toBe('qq:12345');
    expect(prefixWebSyncId('netease', '12345')).toBe('netease:12345');
    expect(prefixWebSyncId('qq', '12345')).not.toBe(prefixWebSyncId('netease', '12345'));
  });

  it('parseDurationToMs 应兼容 mm:ss、hh:mm:ss 与数字输入', () => {
    expect(parseDurationToMs('04:26')).toBe(266000);
    expect(parseDurationToMs('1:02:03')).toBe(3723000);
    expect(parseDurationToMs(185)).toBe(185000);
    expect(parseDurationToMs(240000)).toBe(240000);
    expect(parseDurationToMs('')).toBeUndefined();
  });

  it('normalizeRawPlaylists 应自动归类 favorite、去重并规范化封面协议', () => {
    const result = normalizeRawPlaylists('netease', [
      {
        id: '100',
        name: '我喜欢的音乐',
        coverUrl: '//p1.music.126.net/cover.jpg',
        trackCount: '42首',
      },
      {
        id: '100',
        name: '重复歌单',
      },
      {
        id: '200',
        name: '夜间专注',
        coverUrl: 'http://p1.music.126.net/focus.jpg',
        category: 'collected',
      },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('netease:100');
    expect(result[0].category).toBe('favorite');
    expect(result[0].coverUrl).toBe('https://p1.music.126.net/cover.jpg');
    expect(result[0].trackCount).toBe(42);
    expect(result[1].id).toBe('netease:200');
    expect(result[1].category).toBe('collected');
    expect(result[1].coverUrl).toBe('https://p1.music.126.net/focus.jpg');
  });

  it('normalizeRawTracks 应隔离平台 ID 并自动去重与转换时长', () => {
    const tracks = normalizeRawTracks('qq', [
      {
        id: '001abc',
        title: 'Yellow',
        artist: 'Coldplay',
        album: 'Parachutes',
        duration: '04:26',
      },
      {
        id: '001abc',
        title: 'Yellow (duplicate)',
        artist: 'Coldplay',
      },
    ]);

    expect(tracks).toHaveLength(1);
    expect(tracks[0].id).toBe('qq:001abc');
    expect(tracks[0].duration).toBe(266000);
    expect(tracks[0].extra?.sourcePlatform).toBe('qq');
  });

  it('parseWebSyncMessage 应安全过滤非法载荷并识别合法消息', () => {
    expect(parseWebSyncMessage('not-json')).toBeNull();
    expect(parseWebSyncMessage(JSON.stringify({ platform: 'other', type: 'error', message: 'x' }))).toBeNull();

    const parsed = parseWebSyncMessage(
      JSON.stringify({
        type: 'playlists',
        platform: 'qq',
        nickname: 'Tester',
        items: [{ id: '88', name: '收藏' }],
      })
    );
    expect(parsed?.type).toBe('playlists');
    expect(parsed?.platform).toBe('qq');
  });

  it('pickBestMatchedTrack 应按歌名+歌手模糊打分选出最佳匹配并过滤无关曲目', () => {
    const target: MusicItem = {
      id: 'qq:yellow',
      pluginId: 'builtin-web-sync',
      title: 'Yellow (Remastered)',
      artist: 'Coldplay',
    };

    const candidates: MusicItem[] = [
      {
        id: 'local-1',
        pluginId: 'builtin-local',
        title: '小步舞曲',
        artist: '陈绮贞',
      },
      {
        id: 'local-2',
        pluginId: 'builtin-local',
        title: 'Yellow',
        artist: 'Someone Else',
      },
      {
        id: 'local-3',
        pluginId: 'builtin-local',
        title: 'Yellow',
        artist: 'Coldplay',
      },
    ];

    expect(scoreTrackMatch(target, candidates[0])).toBe(0);
    expect(pickBestMatchedTrack(target, candidates)?.id).toBe('local-3');
    expect(pickBestMatchedTrack(target, [candidates[0]])).toBeNull();
  });

  it('注入脚本应为网易云兼容 #g_iframe 并包含 postMessage 回传', () => {
    const nePlaylist = buildPlaylistScanScript('netease');
    const neTracks = buildTracksScanScript('netease');
    const qqPlaylist = buildPlaylistScanScript('qq');
    const qqTracks = buildTracksScanScript('qq');

    expect(nePlaylist).toContain('#g_iframe'.slice(1));
    expect(neTracks).toContain('g_iframe');
    expect(nePlaylist).toContain('ReactNativeWebView.postMessage');
    expect(qqPlaylist).toContain('ReactNativeWebView.postMessage');
    expect(qqTracks).toContain('songlist__list');
  });
});

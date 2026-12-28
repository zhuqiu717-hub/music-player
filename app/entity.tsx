import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { TrackRow } from '@/components/music/TrackRow';
import { pluginManager } from '@/core/plugin/PluginManager';
import { usePlayerStore } from '@/store/playerStore';
import { useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';
import { splitArtists } from '@/utils/artistParse';
import { useArtworkPalette } from '@/utils/artworkColor';

function safeDecode(raw?: string): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function EntityDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useThemeColors();
  const params = useLocalSearchParams<{
    type?: string;
    name?: string;
    artist?: string;
    pluginId?: string;
    coverUrl?: string;
    albumId?: string;
    from?: string;
  }>();

  const entityType: 'artist' | 'album' = params.type === 'album' ? 'album' : 'artist';
  const name = safeDecode(params.name);
  const artistName = safeDecode(params.artist);
  const pluginId = safeDecode(params.pluginId);
  const coverUrlParam = safeDecode(params.coverUrl);
  const albumId = safeDecode(params.albumId);
  const fromPlayer = params.from === 'player';

  const [tab, setTab] = useState<'tracks' | 'albums'>('tracks');
  const [tracks, setTracks] = useState<MusicItem[]>([]);
  const [albums, setAlbums] = useState<PlaylistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [addModalTracks, setAddModalTracks] = useState<MusicItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addTracksToQueue = usePlayerStore((s) => s.addTracksToQueue);

  const heroCover = coverUrlParam || tracks[0]?.coverUrl || albums[0]?.coverUrl;
  const palette = useArtworkPalette(heroCover);
  const albumArtists = splitArtists(artistName);

  const handleClose = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handlePlayTracks = useCallback(
    (list: MusicItem[], startIndex: number) => {
      if (list.length === 0) return;
      void playQueue(list, startIndex);
      if (fromPlayer) {
        try {
          router.dismissTo('/player');
        } catch {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/player');
          }
        }
      } else {
        router.replace('/player');
      }
    },
    [fromPlayer, playQueue, router]
  );

  const loadData = useCallback(async (isCancelled?: () => boolean) => {
    if (!name.trim()) {
      if (!isCancelled?.()) {
        setTracks([]);
        setAlbums([]);
        setLoading(false);
      }
      return;
    }
    if (!isCancelled?.()) setLoading(true);
    try {
      const enabledIds = pluginManager
        .getAllRecords()
        .filter((r) => r.enabled)
        .map((r) => r.id);
      const targetIds =
        pluginId && enabledIds.includes(pluginId)
          ? [pluginId]
          : enabledIds.length > 0
            ? enabledIds
            : [];

      if (targetIds.length === 0) {
        if (!isCancelled?.()) {
          setTracks([]);
          setAlbums([]);
        }
        return;
      }

      if (entityType === 'album') {
        let fetchedTracks: MusicItem[] = [];
        if (albumId && pluginId) {
          const directRes = await pluginManager.safeGetPlaylistTracks(pluginId, albumId);
          if (directRes.ok && directRes.data && directRes.data.length > 0) {
            fetchedTracks = directRes.data;
          }
        }
        if (isCancelled?.()) return;
        if (fetchedTracks.length === 0) {
          const query = artistName ? `${name} ${artistName}` : name;
          const results = await Promise.all(
            targetIds.map((pid) => pluginManager.safeSearch(pid, query, 1))
          );
          if (isCancelled?.()) return;
          const all = results.flatMap((r) => (r.ok && r.data ? r.data : []));
          const normAlbum = name.toLowerCase();
          const exact = all.filter(
            (t) => (t.album || '').toLowerCase().includes(normAlbum)
          );
          fetchedTracks = exact.length > 0 ? exact : all.slice(0, 30);
        }
        if (!isCancelled?.()) setTracks(fetchedTracks);
      } else {
        const [trackResults, albumResults] = await Promise.all([
          Promise.all(targetIds.map((pid) => pluginManager.safeSearch(pid, name, 1))),
          Promise.all(targetIds.map((pid) => pluginManager.safeSearchAlbums(pid, name, 1))),
        ]);
        if (isCancelled?.()) return;
        const normArtist = name.toLowerCase();
        const allTracks = trackResults.flatMap((r) => (r.ok && r.data ? r.data : []));
        const matchedTracks = allTracks.filter((t) =>
          t.artist.toLowerCase().includes(normArtist)
        );
        setTracks(matchedTracks.length > 0 ? matchedTracks : allTracks.slice(0, 30));
        setAlbums(albumResults.flatMap((r) => (r.ok && r.data ? r.data : [])).slice(0, 24));
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  }, [albumId, artistName, entityType, name, pluginId]);

  useEffect(() => {
    let cancelled = false;
    void loadData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <AmbientBackdrop
        artworkUri={heroCover}
        tintColor={palette.backdropTint}
        auraColor={palette.auraRgba}
        secondaryColor={palette.secondaryColor}
        intensity="carousel"
      />

      <View style={styles.topBar}>
        <Pressable onPress={handleClose} style={styles.backBtn} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          <Text style={styles.backText}>返回</Text>
        </Pressable>
        <Text style={styles.topBadge}>
          {entityType === 'artist' ? '歌手主页' : '专辑详情'}
        </Text>
      </View>

      <View style={styles.heroCard}>
        {heroCover ? (
          <Image source={{ uri: heroCover }} style={styles.heroCover} />
        ) : (
          <View style={[styles.heroCover, styles.heroFallback]}>
            <Ionicons
              name={entityType === 'artist' ? 'person-outline' : 'disc-outline'}
              size={38}
              color="rgba(255,255,255,0.7)"
            />
          </View>
        )}

        <View style={styles.heroInfo}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {name || '未知名称'}
          </Text>
          {entityType === 'album' && albumArtists.length > 0 ? (
            <View style={styles.artistLinksRow}>
              {albumArtists.map((singleArtist, idx) => (
                <React.Fragment key={`${singleArtist}-${idx}`}>
                  {idx > 0 ? <Text style={styles.artistSep}>/</Text> : null}
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/entity',
                        params: {
                          type: 'artist',
                          name: encodeURIComponent(singleArtist),
                          pluginId: encodeURIComponent(pluginId),
                          coverUrl: encodeURIComponent(heroCover || ''),
                          from: fromPlayer ? 'player' : undefined,
                        },
                      })
                    }
                  >
                    <Text style={styles.heroSub}>{singleArtist}</Text>
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          ) : null}

          <View style={styles.heroActions}>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
              onPress={() => handlePlayTracks(tracks, 0)}
              disabled={tracks.length === 0}
            >
              <Ionicons name="play" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>播放全部 ({tracks.length})</Text>
            </Pressable>
            <Pressable
              style={styles.ghostBtn}
              onPress={() => {
                if (tracks.length === 0) return;
                void addTracksToQueue(tracks)
                  .then((added) => {
                    showToast(
                      added > 0 ? `已将 ${added} 首加入播放队列` : '曲目均已在播放队列中'
                    );
                  })
                  .catch(() => showToast('加入队列失败，请重试'));
              }}
              disabled={tracks.length === 0}
            >
              <Ionicons name="list-outline" size={16} color="#FFFFFF" />
              <Text style={styles.ghostBtnText}>加入队列</Text>
            </Pressable>
            <Pressable
              style={styles.ghostBtn}
              onPress={() => {
                if (tracks.length > 0) setAddModalTracks(tracks.slice(0, 30));
              }}
              disabled={tracks.length === 0}
            >
              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
              <Text style={styles.ghostBtnText}>加歌单</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {entityType === 'artist' ? (
        <View style={styles.tabRow}>
          <Pressable
            style={[styles.tabBtn, tab === 'tracks' && styles.tabBtnActive]}
            onPress={() => setTab('tracks')}
          >
            <Text style={[styles.tabText, tab === 'tracks' && styles.tabTextActive]}>
              热门歌曲 ({tracks.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, tab === 'albums' && styles.tabBtnActive]}
            onPress={() => setTab('albums')}
          >
            <Text style={[styles.tabText, tab === 'albums' && styles.tabTextActive]}>
              相关专辑 ({albums.length})
            </Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={styles.loadingText}>正在加载内容...</Text>
        </View>
      ) : tab === 'albums' && entityType === 'artist' ? (
        <FlatList
          data={albums}
          keyExtractor={(item, idx) => `${item.pluginId}-${item.id}-${idx}`}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 24 },
          ]}
          renderItem={({ item }) => (
            <Pressable
              style={styles.albumRow}
              onPress={() =>
                router.push({
                  pathname: '/entity',
                  params: {
                    type: 'album',
                    name: encodeURIComponent(item.name),
                    artist: encodeURIComponent(name),
                    pluginId: encodeURIComponent(item.pluginId),
                    albumId: encodeURIComponent(item.id),
                    coverUrl: encodeURIComponent(item.coverUrl || ''),
                    from: fromPlayer ? 'player' : undefined,
                  },
                })
              }
            >
              {item.coverUrl ? (
                <Image source={{ uri: item.coverUrl }} style={styles.albumThumb} />
              ) : (
                <View style={[styles.albumThumb, styles.heroFallback]}>
                  <Ionicons name="disc-outline" size={22} color="rgba(255,255,255,0.65)" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.albumName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.albumMeta} numberOfLines={1}>
                  {item.description || `${item.trackCount ?? 0} 首`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.5)" />
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.emptyText}>暂未找到相关专辑</Text>
          }
        />
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item, idx) => `${item.pluginId}-${item.id}-${idx}`}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 24 },
          ]}
          renderItem={({ item, index }) => (
            <TrackRow
              track={item}
              index={index}
              isActive={
                currentTrack?.id === item.id &&
                currentTrack?.pluginId === item.pluginId
              }
              onPress={() => handlePlayTracks(tracks, index)}
              dark
            />
          )}
          ListEmptyComponent={
            <Text style={styles.emptyText}>暂未检索到曲目</Text>
          }
        />
      )}

      <AddToPlaylistModal
        visible={addModalTracks.length > 0}
        tracks={addModalTracks}
        onClose={() => setAddModalTracks([])}
      />

      {toastMsg ? (
        <View pointerEvents="none" style={[styles.toastWrap, { bottom: Math.max(insets.bottom, 20) + 18 }]}>
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0D16',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  backText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  topBadge: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontWeight: '600',
  },
  heroCard: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  heroCover: {
    width: 96,
    height: 96,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInfo: {
    flex: 1,
    gap: 8,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  artistLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  artistSep: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 13,
  },
  heroSub: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  ghostBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  tabText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
  },
  listContent: {
    paddingHorizontal: 16,
  },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  albumThumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  albumName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  albumMeta: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 2,
  },
  emptyText: {
    color: 'rgba(255,255,255,0.6)',
    textAlign: 'center',
    marginTop: 40,
    fontSize: 14,
  },
  toastWrap: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    zIndex: 50,
  },
  toastPill: {
    backgroundColor: 'rgba(15, 22, 34, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});

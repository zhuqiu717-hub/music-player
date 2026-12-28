import React, { useCallback, useEffect, useState } from 'react';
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
  }>();

  const entityType: 'artist' | 'album' = params.type === 'album' ? 'album' : 'artist';
  const name = safeDecode(params.name);
  const artistName = safeDecode(params.artist);
  const pluginId = safeDecode(params.pluginId);
  const coverUrlParam = safeDecode(params.coverUrl);
  const albumId = safeDecode(params.albumId);

  const [tab, setTab] = useState<'tracks' | 'albums'>('tracks');
  const [tracks, setTracks] = useState<MusicItem[]>([]);
  const [albums, setAlbums] = useState<PlaylistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [addModalTracks, setAddModalTracks] = useState<MusicItem[]>([]);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addTracksToQueue = usePlayerStore((s) => s.addTracksToQueue);

  const heroCover = coverUrlParam || tracks[0]?.coverUrl || albums[0]?.coverUrl;
  const palette = useArtworkPalette(heroCover);

  const loadData = useCallback(async () => {
    if (!name.trim()) {
      setLoading(false);
      return;
    }
    setLoading(true);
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

      if (entityType === 'album') {
        let fetchedTracks: MusicItem[] = [];
        if (albumId && pluginId) {
          const directRes = await pluginManager.safeGetPlaylistTracks(pluginId, albumId);
          if (directRes.ok && directRes.data && directRes.data.length > 0) {
            fetchedTracks = directRes.data;
          }
        }
        if (fetchedTracks.length === 0) {
          const query = artistName ? `${name} ${artistName}` : name;
          const results = await Promise.all(
            targetIds.map((pid) => pluginManager.safeSearch(pid, query, 1))
          );
          const all = results.flatMap((r) => (r.ok && r.data ? r.data : []));
          const normAlbum = name.toLowerCase();
          const exact = all.filter(
            (t) => (t.album || '').toLowerCase().includes(normAlbum)
          );
          fetchedTracks = exact.length > 0 ? exact : all.slice(0, 30);
        }
        setTracks(fetchedTracks);
      } else {
        const [trackResults, albumResults] = await Promise.all([
          Promise.all(targetIds.map((pid) => pluginManager.safeSearch(pid, name, 1))),
          Promise.all(targetIds.map((pid) => pluginManager.safeSearchAlbums(pid, name, 1))),
        ]);
        const normArtist = name.toLowerCase();
        const allTracks = trackResults.flatMap((r) => (r.ok && r.data ? r.data : []));
        const matchedTracks = allTracks.filter((t) =>
          t.artist.toLowerCase().includes(normArtist)
        );
        setTracks(matchedTracks.length > 0 ? matchedTracks : allTracks.slice(0, 30));
        setAlbums(albumResults.flatMap((r) => (r.ok && r.data ? r.data : [])).slice(0, 24));
      }
    } finally {
      setLoading(false);
    }
  }, [albumId, artistName, entityType, name, pluginId]);

  useEffect(() => {
    void loadData();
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
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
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
          {entityType === 'album' && artistName ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/entity',
                  params: {
                    type: 'artist',
                    name: encodeURIComponent(artistName),
                    pluginId: encodeURIComponent(pluginId),
                    coverUrl: encodeURIComponent(heroCover || ''),
                  },
                })
              }
            >
              <Text style={[styles.heroSubLink, { color: colors.accent }]}>
                歌手：{artistName} →
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.heroSub}>
              {tracks.length} 首曲目{albums.length > 0 ? ` · ${albums.length} 张专辑` : ''}
            </Text>
          )}

          <View style={styles.heroActions}>
            <Pressable
              disabled={tracks.length === 0}
              onPress={() => void playQueue(tracks, 0)}
              style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
            >
              <Ionicons name="play" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>播放全部</Text>
            </Pressable>
            <Pressable
              disabled={tracks.length === 0}
              onPress={() => void addTracksToQueue(tracks)}
              style={styles.secondaryBtn}
            >
              <Ionicons name="list-outline" size={16} color="#FFFFFF" />
              <Text style={styles.secondaryBtnText}>加入队列</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {entityType === 'artist' ? (
        <View style={styles.tabRow}>
          <Pressable
            onPress={() => setTab('tracks')}
            style={[
              styles.tabPill,
              tab === 'tracks' && { backgroundColor: colors.accent },
            ]}
          >
            <Text style={styles.tabText}>热门歌曲 ({tracks.length})</Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('albums')}
            style={[
              styles.tabPill,
              tab === 'albums' && { backgroundColor: colors.accent },
            ]}
          >
            <Text style={styles.tabText}>相关专辑 ({albums.length})</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : tab === 'albums' && entityType === 'artist' ? (
        <FlatList
          data={albums}
          keyExtractor={(item) => `${item.pluginId}::${item.id}`}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/entity',
                  params: {
                    type: 'album',
                    name: encodeURIComponent(item.name),
                    artist: encodeURIComponent(name),
                    pluginId: encodeURIComponent(item.pluginId),
                    coverUrl: encodeURIComponent(item.coverUrl || ''),
                    albumId: encodeURIComponent(item.id),
                  },
                })
              }
              style={styles.albumRow}
            >
              {item.coverUrl ? (
                <Image source={{ uri: item.coverUrl }} style={styles.albumThumb} />
              ) : (
                <View style={[styles.albumThumb, styles.heroFallback]} />
              )}
              <View style={styles.albumText}>
                <Text style={styles.albumName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.albumDesc} numberOfLines={1}>
                  {item.description || `${item.trackCount ?? 0} 首`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.65)" />
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item, idx) => `${item.pluginId}::${item.id}::${idx}`}
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => (
            <TrackRow
              track={item}
              index={index}
              isActive={
                currentTrack?.id === item.id && currentTrack?.pluginId === item.pluginId
              }
              onPress={() => void playQueue(tracks, index)}
              onAddToQueue={() => setAddModalTracks([item])}
            />
          )}
        />
      )}

      <AddToPlaylistModal
        visible={addModalTracks.length > 0}
        tracks={addModalTracks}
        onClose={() => setAddModalTracks([])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F1A',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  topBadge: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    fontWeight: '600',
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  heroCover: {
    width: 108,
    height: 108,
    borderRadius: 18,
  },
  heroFallback: {
    backgroundColor: 'rgba(255,255,255,0.12)',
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
    fontWeight: '800',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
  },
  heroSubLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  secondaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tabText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 120,
    gap: 4,
  },
  albumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  albumThumb: {
    width: 54,
    height: 54,
    borderRadius: 10,
  },
  albumText: {
    flex: 1,
    gap: 3,
  },
  albumName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  albumDesc: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12,
  },
});

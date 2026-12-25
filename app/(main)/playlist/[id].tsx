import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import {
  AlbumCarousel,
  type CarouselPerspective,
} from '@/components/music/AlbumCarousel';
import { TrackRow } from '@/components/music/TrackRow';
import { useResponsive } from '@/hooks/useResponsive';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

/**
 * 选歌 / 歌单详情页：
 * - 默认呈现横向 3D 专辑封面滚动（Cover Flow + 倒影 + 随焦点动态切换的氛围底色）
 * - 右上角悬浮极简胶囊可一键切换「专辑滚动态 / 精简列表态」
 */
const EMPTY_TRACKS: MusicItem[] = [];

function PlaylistTrackSeparator() {
  return <View style={styles.separator} />;
}

export default function PlaylistDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, isTablet } = useResponsive();
  const params = useLocalSearchParams<{
    id: string;
    pluginId: string;
    name?: string;
    coverUrl?: string;
    description?: string;
  }>();

  const playlistId = params.id ?? '';
  const pluginId = params.pluginId ?? '';
  const key = buildPlaylistKey(pluginId, playlistId);

  const playlists = useLibraryStore((s) => s.playlists);
  const playlistTracks = useLibraryStore((s) => s.tracksByKey[key]);
  const isLoading = useLibraryStore((s) => Boolean(s.loadingTracksMap[key]));
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addToQueue = usePlayerStore((s) => s.addToQueue);

  const [viewMode, setViewMode] = useState<'carousel' | 'list'>('carousel');
  const [perspectiveMode, setPerspectiveMode] =
    useState<CarouselPerspective>('outside');
  const [focusedTrack, setFocusedTrack] = useState<MusicItem | null>(null);
  const exitAnim = useRef(new Animated.Value(0)).current;
  const modeAnim = useRef(new Animated.Value(1)).current;
  const isBackingRef = useRef(false);

  const switchViewMode = (nextMode: 'carousel' | 'list') => {
    if (nextMode === viewMode) return;
    setViewMode(nextMode);
    modeAnim.stopAnimation();
    modeAnim.setValue(0);
    Animated.spring(modeAnim, {
      toValue: 1,
      ...originMotion.pageSpring,
    }).start();
  };

  const handleBack = () => {
    if (isBackingRef.current) return;
    isBackingRef.current = true;
    Animated.timing(exitAnim, {
      toValue: 1,
      duration: 220,
      easing: originMotion.albumExitTiming.easing,
      useNativeDriver: true,
    }).start(() => {
      router.back();
    });
  };
  const [stageSize, setStageSize] = useState({
    width: isTablet ? Math.max(360, width - theme.layout.sidebarWidth) : width,
    height: Math.max(420, height - 160),
  });

  const matchedPlaylist = useMemo(
    () => playlists.find((p) => p.id === playlistId && p.pluginId === pluginId),
    [playlists, playlistId, pluginId]
  );

  const tracks = playlistTracks ?? EMPTY_TRACKS;

  useEffect(() => {
    setFocusedTrack(null);
    if (pluginId && playlistId) {
      void fetchPlaylistTracks(pluginId, playlistId);
    }
  }, [pluginId, playlistId, fetchPlaylistTracks]);

  const handleFocusChange = useCallback((track: MusicItem) => {
    setFocusedTrack(track);
  }, []);

  const handleSelectTrack = useCallback(
    (_track: MusicItem, index: number) => {
      void playQueue(tracks, index);
      router.push('/player');
    },
    [playQueue, tracks, router]
  );

  const renderTrackItem = useCallback(
    ({ item, index }: { item: MusicItem; index: number }) => {
      const isActive =
        currentTrack?.id === item.id && currentTrack?.pluginId === item.pluginId;
      return (
        <TrackRow
          track={item}
          index={index}
          isActive={isActive}
          isPlaying={isActive && status === 'playing'}
          dark
          onPress={() => {
            void playQueue(tracks, index);
            router.push('/player');
          }}
          onAddToQueue={() => void addToQueue(item)}
        />
      );
    },
    [currentTrack?.id, currentTrack?.pluginId, status, playQueue, tracks, router, addToQueue]
  );

  const title = matchedPlaylist?.name || params.name || '歌单选曲';
  const activeArtwork =
    focusedTrack?.coverUrl ||
    tracks[0]?.coverUrl ||
    matchedPlaylist?.coverUrl ||
    params.coverUrl ||
    undefined;
  const fallbackTint =
    typeof focusedTrack?.extra?.accentTint === 'string'
      ? focusedTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(activeArtwork, fallbackTint);

  return (
    <Animated.View
      style={[
        styles.root,
        {
          opacity: exitAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [
            {
              translateY: exitAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 26],
              }),
            },
            {
              scale: exitAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 0.965],
              }),
            },
          ],
        },
      ]}
      onLayout={(e) => {
        const nextW = Math.round(e.nativeEvent.layout.width);
        const nextH = Math.round(e.nativeEvent.layout.height);
        if (nextW > 0 && nextH > 0) {
          setStageSize((prev) =>
            prev.width === nextW && prev.height === nextH
              ? prev
              : { width: nextW, height: nextH }
          );
        }
      }}
    >
      {/* 随当前滚动专辑封面自动取色并平滑变换的无边界氛围底色 */}
      <AmbientBackdrop
        artworkUri={activeArtwork}
        tintColor={artworkPalette.backdropTint}
        auraColor={artworkPalette.auraRgba}
        secondaryColor={artworkPalette.secondaryRgba}
        intensity="carousel"
      />

      {/* 顶部无边框悬浮工具条（左上返回 + 右上模式切换胶囊） */}
      <View style={[styles.topBar, { paddingTop: insets.top + theme.spacing.md }]}>
        <View style={styles.topLeft}>
          <Pressable
            style={styles.glassIconBtn}
            onPress={handleBack}
            accessibilityLabel="返回我的音乐"
          >
            <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
          </Pressable>
          <View style={styles.titleMeta}>
            <Text style={styles.playlistTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.playlistCount}>
              {tracks.length} 首曲目 ·{' '}
              {viewMode === 'carousel'
                ? perspectiveMode === 'inside'
                  ? '圆柱内环抱视角'
                  : '圆柱外环绕视角'
                : '列表模式'}
            </Text>
          </View>
        </View>

        <View style={styles.topRightCapsule}>
          <Pressable
            style={styles.capsuleAction}
            disabled={tracks.length === 0}
            onPress={() => {
              void playQueue(tracks, 0);
              router.push('/player');
            }}
            accessibilityLabel="播放全部"
          >
            <Ionicons name="play" size={16} color="#FFFFFF" />
          </Pressable>

          {viewMode === 'carousel' ? (
            <Pressable
              style={[
                styles.perspectivePill,
                perspectiveMode === 'inside' && styles.capsuleActionActive,
              ]}
              onPress={() =>
                setPerspectiveMode((prev) => (prev === 'outside' ? 'inside' : 'outside'))
              }
              accessibilityLabel="切换圆柱内外 3D 视角"
            >
              <Ionicons
                name={perspectiveMode === 'inside' ? 'eye-outline' : 'prism-outline'}
                size={15}
                color="#FFFFFF"
              />
              <Text style={styles.perspectivePillText}>
                {perspectiveMode === 'inside' ? '圆柱内' : '圆柱外'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[
              styles.capsuleAction,
              viewMode === 'carousel' && styles.capsuleActionActive,
            ]}
            onPress={() => switchViewMode('carousel')}
            accessibilityLabel="切换为专辑滚动视图"
          >
            <Ionicons name="albums-outline" size={17} color="#FFFFFF" />
          </Pressable>

          <Pressable
            style={[
              styles.capsuleAction,
              viewMode === 'list' && styles.capsuleActionActive,
            ]}
            onPress={() => switchViewMode('list')}
            accessibilityLabel="切换为列表视图"
          >
            <Ionicons name="grid-outline" size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* 主展示区：默认 3D 专辑滚动 / 一键切精简列表 */}
      {isLoading && tracks.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#FFFFFF" />
          <Text style={styles.centerText}>正在拉取歌单曲目...</Text>
        </View>
      ) : tracks.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.centerText}>该歌单暂无曲目</Text>
        </View>
      ) : viewMode === 'carousel' ? (
        <Animated.View
          style={[
            styles.carouselStage,
            {
              opacity: modeAnim,
              transform: [
                {
                  scale: modeAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.96, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <AlbumCarousel
            tracks={tracks}
            viewportWidth={stageSize.width}
            viewportHeight={stageSize.height}
            activeTrackId={currentTrack?.id}
            isPlaying={status === 'playing'}
            perspectiveMode={perspectiveMode}
            onFocusChange={handleFocusChange}
            onSelectTrack={handleSelectTrack}
          />
        </Animated.View>
      ) : (
        <Animated.View
          style={{
            flex: 1,
            opacity: modeAnim,
            transform: [
              {
                translateY: modeAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [18, 0],
                }),
              },
            ],
          }}
        >
          <FlatList
            data={tracks}
            keyExtractor={(item) => `${item.pluginId}-${item.id}`}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            refreshControl={
              <RefreshControl
                refreshing={isLoading}
                onRefresh={() => void fetchPlaylistTracks(pluginId, playlistId, true)}
                tintColor="#FFFFFF"
              />
            }
            ItemSeparatorComponent={PlaylistTrackSeparator}
            renderItem={renderTrackItem}
          />
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
    backgroundColor: theme.colors.playerBg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.md,
    zIndex: 20,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    flex: 1,
  },
  glassIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleMeta: {
    flex: 1,
    gap: 2,
  },
  playlistTitle: {
    ...theme.typography.titleMd,
    color: '#FFFFFF',
  },
  playlistCount: {
    ...theme.typography.caption,
    color: 'rgba(255, 255, 255, 0.64)',
  },
  topRightCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(15, 22, 32, 0.48)',
  },
  capsuleAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleActionActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  perspectivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  perspectivePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  carouselStage: {
    flex: 1,
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xl,
  },
  listContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xxl,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  separator: {
    height: 8,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  centerText: {
    ...theme.typography.body,
    color: 'rgba(255, 255, 255, 0.72)',
  },
});

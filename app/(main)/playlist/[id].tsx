import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { TrackSortBar } from '@/components/music/TrackSortBar';
import {
  NETEASE_DAILY_30_PLAYLIST_ID,
  NETEASE_HEART_PLAYLIST_ID,
} from '@/core/plugin/neteaseDirectPlugin';
import { QQ_DAILY_30_PLAYLIST_ID } from '@/core/plugin/qqMusicDirectPlugin';
import { useResponsive } from '@/hooks/useResponsive';
import {
  CUSTOM_HERO_PLUGIN_ID,
  flattenCustomHeroTracks,
  useCustomHeroStore,
} from '@/store/customHeroStore';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import {
  MAX_RECENT_PLAYED,
  RECENT_PLAYED_PLUGIN_ID,
  useRecentPlayedStore,
} from '@/store/recentPlayedStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';
import {
  sortTracks,
  type TrackSortDirection,
  type TrackSortMode,
} from '@/utils/trackSort';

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
  const isCustomHeroPlaylist = pluginId === CUSTOM_HERO_PLUGIN_ID;
  const isRecentPlayedPlaylist = pluginId === RECENT_PLAYED_PLUGIN_ID;
  const isLocalVirtualPlaylist = isCustomHeroPlaylist || isRecentPlayedPlaylist;
  const isDynamicRecommendPlaylist =
    playlistId === QQ_DAILY_30_PLAYLIST_ID ||
    playlistId === NETEASE_DAILY_30_PLAYLIST_ID ||
    playlistId === NETEASE_HEART_PLAYLIST_ID;
  const key = buildPlaylistKey(pluginId, playlistId);

  const playlists = useLibraryStore((s) => s.playlists);
  const playlistTracks = useLibraryStore((s) => s.tracksByKey[key]);
  const isLoading = useLibraryStore((s) =>
    isLocalVirtualPlaylist ? false : Boolean(s.loadingTracksMap[key])
  );
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const customHeroShelves = useCustomHeroStore((s) => s.shelves);
  const recentPlayedTracks = useRecentPlayedStore((s) => s.tracks);
  const clearRecentPlayed = useRecentPlayedStore((s) => s.clearAll);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addToQueue = usePlayerStore((s) => s.addToQueue);

  const [viewMode, setViewMode] = useState<'carousel' | 'list'>(
    isRecentPlayedPlaylist ? 'list' : 'carousel'
  );
  const [sortMode, setSortMode] = useState<TrackSortMode>('default');
  const [sortDirection, setSortDirection] = useState<TrackSortDirection>('asc');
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

  const matchedCustomShelf = useMemo(
    () =>
      isCustomHeroPlaylist
        ? (customHeroShelves.find((s) => s.id === playlistId) ??
          customHeroShelves[0] ??
          null)
        : null,
    [isCustomHeroPlaylist, customHeroShelves, playlistId]
  );

  const customHeroTracks = useMemo(
    () =>
      matchedCustomShelf
        ? flattenCustomHeroTracks(matchedCustomShelf.entries)
        : EMPTY_TRACKS,
    [matchedCustomShelf]
  );

  const rawTracks = isCustomHeroPlaylist
    ? customHeroTracks
    : isRecentPlayedPlaylist
      ? recentPlayedTracks
      : (playlistTracks ?? EMPTY_TRACKS);

  const tracks = useMemo(
    () => sortTracks(rawTracks, sortMode, sortDirection),
    [rawTracks, sortMode, sortDirection]
  );

  useEffect(() => {
    setFocusedTrack(null);
    setSortMode('default');
    setSortDirection('asc');
    if (isRecentPlayedPlaylist) {
      setViewMode('list');
    }
    if (!isLocalVirtualPlaylist && pluginId && playlistId) {
      void fetchPlaylistTracks(pluginId, playlistId);
    }
  }, [isLocalVirtualPlaylist, isRecentPlayedPlaylist, pluginId, playlistId, fetchPlaylistTracks]);

  const handleSortChange = useCallback(
    (nextMode: TrackSortMode, nextDir: TrackSortDirection) => {
      setSortMode(nextMode);
      setSortDirection(nextDir);
    },
    []
  );

  const handleClearRecent = useCallback(() => {
    Alert.alert('清空最近播放', '确定要清空最近播放的 50 首历史记录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => clearRecentPlayed(),
      },
    ]);
  }, [clearRecentPlayed]);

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

  const title = isRecentPlayedPlaylist
    ? params.name || '最近播放'
    : matchedCustomShelf?.name || matchedPlaylist?.name || params.name || '歌单选曲';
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

      {/* 顶部无边框悬浮工具条：平板单行展开；手机窄屏分两行防挤压打架 */}
      <View
        style={[
          styles.topBar,
          !isTablet && styles.topBarCompact,
          { paddingTop: insets.top + (isTablet ? theme.spacing.md : theme.spacing.sm) },
        ]}
      >
        <View style={styles.topPrimaryRow}>
          <View style={styles.topLeft}>
            <Pressable
              style={[styles.glassIconBtn, !isTablet && styles.glassIconBtnCompact]}
              onPress={handleBack}
              accessibilityLabel="返回我的音乐"
            >
              <Ionicons name="chevron-back" size={isTablet ? 20 : 18} color="#FFFFFF" />
            </Pressable>
            <View style={styles.titleMeta}>
              <Text
                style={[styles.playlistTitle, !isTablet && styles.playlistTitleCompact]}
                numberOfLines={1}
              >
                {title}
              </Text>
              {isTablet ? (
                <Text style={styles.playlistCount} numberOfLines={1}>
                  {isRecentPlayedPlaylist
                    ? `最近播放 ${tracks.length} / ${MAX_RECENT_PLAYED} 首`
                    : `${tracks.length} 首曲目`}{' '}
                  ·{' '}
                  {viewMode === 'carousel'
                    ? perspectiveMode === 'inside'
                      ? '圆柱内环抱视角'
                      : '圆柱外环绕视角'
                    : '列表模式'}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={[styles.topRightCapsule, !isTablet && styles.topRightCapsuleCompact]}>
            <Pressable
              style={[styles.capsuleAction, !isTablet && styles.capsuleActionCompact]}
              disabled={tracks.length === 0}
              onPress={() => {
                void playQueue(tracks, 0);
                router.push('/player');
              }}
              accessibilityLabel="播放全部"
            >
              <Ionicons name="play" size={15} color="#FFFFFF" />
            </Pressable>

            {isDynamicRecommendPlaylist ? (
              <Pressable
                style={[styles.capsuleAction, !isTablet && styles.capsuleActionCompact]}
                disabled={isLoading}
                onPress={() => void fetchPlaylistTracks(pluginId, playlistId, true)}
                accessibilityLabel="刷新推荐"
              >
                <Ionicons name="refresh" size={15} color="#FFFFFF" />
              </Pressable>
            ) : null}

            {isRecentPlayedPlaylist && tracks.length > 0 ? (
              <Pressable
                style={[styles.capsuleAction, !isTablet && styles.capsuleActionCompact]}
                onPress={handleClearRecent}
                accessibilityLabel="清空最近播放"
              >
                <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
              </Pressable>
            ) : null}

            {isTablet && viewMode === 'carousel' ? (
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
                !isTablet && styles.capsuleActionCompact,
                viewMode === 'carousel' && styles.capsuleActionActive,
              ]}
              onPress={() => switchViewMode('carousel')}
              accessibilityLabel="切换为专辑滚动视图"
            >
              <Ionicons name="albums-outline" size={16} color="#FFFFFF" />
            </Pressable>

            <Pressable
              style={[
                styles.capsuleAction,
                !isTablet && styles.capsuleActionCompact,
                viewMode === 'list' && styles.capsuleActionActive,
              ]}
              onPress={() => switchViewMode('list')}
              accessibilityLabel="切换为列表视图"
            >
              <Ionicons name="grid-outline" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {/* 手机窄屏第二行：清晰展示曲目数与圆柱内外视角切换，彻底杜绝多行折行挤压 */}
        {!isTablet ? (
          <View style={styles.compactSubRow}>
            <Text style={styles.playlistCount} numberOfLines={1}>
              {isRecentPlayedPlaylist
                ? `最近 ${tracks.length}/${MAX_RECENT_PLAYED} 首`
                : `${tracks.length} 首曲目`}{' '}
              ·{' '}
              {viewMode === 'carousel'
                ? perspectiveMode === 'inside'
                  ? '圆柱内视角'
                  : '圆柱外视角'
                : '列表模式'}
            </Text>
            {viewMode === 'carousel' ? (
              <Pressable
                style={[
                  styles.compactPerspectivePill,
                  perspectiveMode === 'inside' && styles.capsuleActionActive,
                ]}
                onPress={() =>
                  setPerspectiveMode((prev) => (prev === 'outside' ? 'inside' : 'outside'))
                }
                accessibilityLabel="切换圆柱内外 3D 视角"
              >
                <Ionicons
                  name={perspectiveMode === 'inside' ? 'eye-outline' : 'prism-outline'}
                  size={14}
                  color="#FFFFFF"
                />
                <Text style={styles.perspectivePillText}>
                  {perspectiveMode === 'inside' ? '圆柱内' : '圆柱外'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* 歌曲排序条：默认排列 / 按歌名 / 按歌手 */}
        {rawTracks.length > 1 ? (
          <View style={[styles.sortBarWrap, !isTablet && styles.sortBarWrapCompact]}>
            <TrackSortBar
              mode={sortMode}
              direction={sortDirection}
              onChange={handleSortChange}
              dark
              compact={!isTablet}
            />
          </View>
        ) : null}
      </View>

      {/* 主展示区：默认 3D 专辑滚动 / 一键切精简列表 */}
      {isLoading && tracks.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#FFFFFF" />
          <Text style={styles.centerText}>正在拉取歌单曲目...</Text>
        </View>
      ) : tracks.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.centerText}>
            {isRecentPlayedPlaylist
              ? '还没有播放记录，去播放一首喜欢的歌曲吧'
              : '该歌单暂无曲目'}
          </Text>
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
            contentContainerStyle={[
              styles.listContent,
              !isTablet && styles.listContentCompact,
            ]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            refreshControl={
              <RefreshControl
                refreshing={isLoading}
                onRefresh={() => {
                  if (!isLocalVirtualPlaylist) {
                    void fetchPlaylistTracks(pluginId, playlistId, true);
                  }
                }}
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
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.xs,
    zIndex: 20,
  },
  topBarCompact: {
    paddingHorizontal: 14,
    paddingBottom: theme.spacing.sm,
  },
  topPrimaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  compactSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 44,
    gap: theme.spacing.sm,
  },
  sortBarWrap: {
    paddingLeft: 48,
    paddingTop: 2,
  },
  sortBarWrapCompact: {
    paddingLeft: 44,
    paddingTop: 0,
  },
  compactPerspectivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 22, 32, 0.44)',
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  glassIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassIconBtnCompact: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  titleMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  playlistTitle: {
    ...theme.typography.titleMd,
    color: '#FFFFFF',
  },
  playlistTitleCompact: {
    fontSize: 17,
    lineHeight: 22,
  },
  playlistCount: {
    ...theme.typography.caption,
    color: 'rgba(255, 255, 255, 0.68)',
    flexShrink: 1,
  },
  topRightCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(15, 22, 32, 0.48)',
    flexShrink: 0,
  },
  topRightCapsuleCompact: {
    gap: 2,
    padding: 3,
  },
  capsuleAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleActionCompact: {
    width: 32,
    height: 32,
    borderRadius: 16,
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
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xxl + 24,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  listContentCompact: {
    paddingHorizontal: 14,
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

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuroraGlassOverlay } from '@/components/common/AuroraGlassSurface';
import {
  AlbumCarousel,
  type CarouselPerspective,
} from '@/components/music/AlbumCarousel';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import {
  TRACK_ROW_COMPACT_HEIGHT,
  TRACK_ROW_HEIGHT,
  TrackRow,
} from '@/components/music/TrackRow';
import {
  KUGOU_DAILY_30_PLAYLIST_ID,
  KUGOU_DIRECT_PLUGIN_ID,
} from '@/core/plugin/kugouDirectPlugin';
import {
  NETEASE_DAILY_30_PLAYLIST_ID,
  NETEASE_DIRECT_PLUGIN_ID,
  NETEASE_HEART_PLAYLIST_ID,
} from '@/core/plugin/neteaseDirectPlugin';
import {
  QQ_DAILY_30_PLAYLIST_ID,
  QQ_DIRECT_PLUGIN_ID,
} from '@/core/plugin/qqMusicDirectPlugin';
import { useResponsive } from '@/hooks/useResponsive';
import { useScrollMotionFreeze } from '@/hooks/useScrollMotionFreeze';
import {
  CUSTOM_HERO_PLUGIN_ID,
  flattenCustomHeroTracks,
  useCustomHeroStore,
} from '@/store/customHeroStore';
import {
  buildPlaylistKey,
  buildTrackFavoriteKey,
  supportsRemoteFavorite,
  useLibraryStore,
} from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import {
  MAX_RECENT_PLAYED,
  RECENT_PLAYED_PLUGIN_ID,
  useRecentPlayedStore,
} from '@/store/recentPlayedStore';
import { useUiStore } from '@/store/uiStore';
import { useSettingsStore } from '@/store/settingsStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';
import {
  sortTracks,
  type TrackSortDirection,
  type TrackSortMode,
} from '@/utils/trackSort';

let nextPlaylistUiOwnerId = 1;

/**
 * 选歌 / 歌单详情页：
 * - 默认呈现横向 3D 专辑封面滚动（Cover Flow + 倒影 + 随焦点动态切换的氛围底色）
 * - 右上角悬浮极简胶囊可一键切换「专辑滚动态 / 精简列表态」
 */
const EMPTY_TRACKS: MusicItem[] = [];
const DYNAMIC_REFRESH_TTL_MS = 30 * 60 * 1000;
const dynamicFetchedAtMap = new Map<string, { ts: number; day: string }>();

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function safeDecodeParam(raw?: string): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function PlaylistTrackSeparator() {
  return <View style={styles.separator} />;
}

export default function PlaylistDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, isTablet } = useResponsive();
  const listScrollFreeze = useScrollMotionFreeze();
  const params = useLocalSearchParams<{
    id: string;
    pluginId: string;
    name?: string;
    coverUrl?: string;
    description?: string;
  }>();

  const playlistId = safeDecodeParam(params.id);
  const pluginId = safeDecodeParam(params.pluginId);
  const isCustomHeroPlaylist = pluginId === CUSTOM_HERO_PLUGIN_ID;
  const isRecentPlayedPlaylist = pluginId === RECENT_PLAYED_PLUGIN_ID;
  const isLocalVirtualPlaylist = isCustomHeroPlaylist || isRecentPlayedPlaylist;
  const isDynamicRecommendPlaylist =
    playlistId === QQ_DAILY_30_PLAYLIST_ID ||
    playlistId === NETEASE_DAILY_30_PLAYLIST_ID ||
    playlistId === NETEASE_HEART_PLAYLIST_ID ||
    playlistId === KUGOU_DAILY_30_PLAYLIST_ID;
  const key = buildPlaylistKey(pluginId, playlistId);

  const playlists = useLibraryStore((s) => s.playlists);
  const tracksByKey = useLibraryStore((s) => s.tracksByKey);
  const favoriteOverrides = useLibraryStore((s) => s.favoriteOverrides);
  const favoriteBusyMap = useLibraryStore((s) => s.favoriteBusyMap);
  const playlistTracks = useLibraryStore((s) => s.tracksByKey[key]);
  const isLoading = useLibraryStore((s) =>
    isLocalVirtualPlaylist ? false : Boolean(s.loadingTracksMap[key])
  );
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const ensureFavoriteLoaded = useLibraryStore((s) => s.ensureFavoriteLoaded);
  const toggleTrackFavorite = useLibraryStore((s) => s.toggleTrackFavorite);
  const removeTracksFromPlaylist = useLibraryStore((s) => s.removeTracksFromPlaylist);
  const customHeroShelves = useCustomHeroStore((s) => s.shelves);
  const recentPlayedTracks = useRecentPlayedStore((s) => s.tracks);
  const clearRecentPlayed = useRecentPlayedStore((s) => s.clearAll);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.status === 'playing');
  const playQueue = usePlayerStore((s) => s.playQueue);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const addTracksToQueue = usePlayerStore((s) => s.addTracksToQueue);
  const insertNextInQueue = usePlayerStore((s) => s.insertNextInQueue);

  const [viewMode, setViewMode] = useState<'carousel' | 'list'>(
    isRecentPlayedPlaylist ? 'list' : 'carousel'
  );
  const [batchMode, setBatchMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [addModalTracks, setAddModalTracks] = useState<MusicItem[]>([]);
  const [sortMode, setSortMode] = useState<TrackSortMode>('default');
  const [sortDirection, setSortDirection] = useState<TrackSortDirection>('asc');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [sortMenuAnchor, setSortMenuAnchor] = useState<{ top: number; left: number }>({
    top: 112,
    left: 14,
  });
  const sortTriggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const sortMenuAnim = useRef(new Animated.Value(0)).current;
  const playlistUiOwnerIdRef = useRef<number>(0);
  if (playlistUiOwnerIdRef.current === 0) {
    playlistUiOwnerIdRef.current = nextPlaylistUiOwnerId++;
  }
  const syncPlaylistUi = useUiStore((s) => s.syncPlaylistUi);
  const syncPlaylistBackdrop = useUiStore((s) => s.syncPlaylistBackdrop);
  const clearPlaylistUi = useUiStore((s) => s.clearPlaylistUi);
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const [perspectiveMode, setPerspectiveMode] =
    useState<CarouselPerspective>('outside');
  const [focusedTrack, setFocusedTrack] = useState<MusicItem | null>(null);
  const [backdropTrack, setBackdropTrack] = useState<MusicItem | null>(null);
  const [locateBarOpen, setLocateBarOpen] = useState(false);
  const [locateQuery, setLocateQuery] = useState('');
  const [locateMatchCursor, setLocateMatchCursor] = useState(0);
  const [highlightedTrackKey, setHighlightedTrackKey] = useState<string | null>(null);
  const [carouselLocate, setCarouselLocate] = useState<{
    index: number;
    token: number;
  } | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const flatListRef = useRef<FlatList<MusicItem>>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitAnim = useRef(new Animated.Value(0)).current;
  const modeAnim = useRef(new Animated.Value(1)).current;
  const isBackingRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setFeedbackToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setFeedbackToast(null), 2000);
  }, []);

  useEffect(() => {
    setSortMenuOpen(false);
  }, [width, height]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const ownerId = playlistUiOwnerIdRef.current;
    syncPlaylistUi(ownerId, viewMode === 'carousel');
    return () => {
      clearPlaylistUi(ownerId);
    };
  }, [viewMode, syncPlaylistUi, clearPlaylistUi]);

  useFocusEffect(
    useCallback(() => {
      syncPlaylistUi(playlistUiOwnerIdRef.current, viewMode === 'carousel');
    }, [viewMode, syncPlaylistUi])
  );

  useEffect(() => {
    if (pluginId && supportsRemoteFavorite(pluginId)) {
      void ensureFavoriteLoaded(pluginId);
    }
  }, [pluginId, ensureFavoriteLoaded]);

  const favoriteKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const pl of playlists) {
      if (pl.category !== 'favorite') continue;
      const list = tracksByKey[buildPlaylistKey(pl.pluginId, pl.id)];
      if (!list) continue;
      for (const t of list) {
        set.add(buildTrackFavoriteKey(t));
      }
    }
    for (const [k, v] of Object.entries(favoriteOverrides)) {
      if (v) set.add(k);
      else set.delete(k);
    }
    return set;
  }, [playlists, tracksByKey, favoriteOverrides]);

  const handleToggleFavorite = useCallback(
    async (item: MusicItem) => {
      const res = await toggleTrackFavorite(item);
      if (res.message) {
        showToast(res.message);
      }
    },
    [toggleTrackFavorite, showToast]
  );

  const switchViewMode = (nextMode: 'carousel' | 'list') => {
    if (nextMode === viewMode) return;
    if (nextMode === 'carousel' && batchMode) {
      setBatchMode(false);
      setSelectedKeys(new Set());
    }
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
    setBackdropTrack(null);
    setSortMode('default');
    setSortDirection('asc');
    setSortMenuOpen(false);
    setBatchMode(false);
    setSelectedKeys(new Set());
    setLocateBarOpen(false);
    setLocateQuery('');
    setLocateMatchCursor(0);
    setHighlightedTrackKey(null);
    if (isRecentPlayedPlaylist) {
      setViewMode('list');
    }
    if (!isLocalVirtualPlaylist && pluginId && playlistId) {
      let shouldForceRefresh = false;
      if (isDynamicRecommendPlaylist) {
        const last = dynamicFetchedAtMap.get(key);
        const today = getTodayKey();
        if (
          !last ||
          last.day !== today ||
          Date.now() - last.ts >= DYNAMIC_REFRESH_TTL_MS
        ) {
          shouldForceRefresh = true;
          dynamicFetchedAtMap.set(key, { ts: Date.now(), day: today });
        }
      }
      void fetchPlaylistTracks(pluginId, playlistId, shouldForceRefresh);
    }
  }, [
    isLocalVirtualPlaylist,
    isRecentPlayedPlaylist,
    isDynamicRecommendPlaylist,
    key,
    pluginId,
    playlistId,
    fetchPlaylistTracks,
  ]);

  const currentPlayingIndex = useMemo(() => {
    if (!currentTrack) return -1;
    return tracks.findIndex(
      (t) => t.id === currentTrack.id && t.pluginId === currentTrack.pluginId
    );
  }, [tracks, currentTrack]);

  // 歌单内快速定位匹配列表：支持按歌名/歌手/专辑关键词，也支持直接输入序号（如 52 或 #52）
  const locateMatchIndices = useMemo(() => {
    const q = locateQuery.trim().toLowerCase();
    if (!q || tracks.length === 0) return [];
    const indexOnly = q.replace(/^#/, '');
    if (/^\d+$/.test(indexOnly)) {
      const targetNum = Number(indexOnly);
      if (targetNum >= 1 && targetNum <= tracks.length) {
        return [targetNum - 1];
      }
    }
    const indices: number[] = [];
    for (let i = 0; i < tracks.length; i += 1) {
      const t = tracks[i];
      if (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q))
      ) {
        indices.push(i);
      }
    }
    return indices;
  }, [locateQuery, tracks]);

  const locateTrackAtIndex = useCallback(
    (index: number, silent = false) => {
      if (index < 0 || index >= tracks.length) return;
      const target = tracks[index];
      const tKey = buildTrackFavoriteKey(target);
      setHighlightedTrackKey(tKey);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedTrackKey((prev) => (prev === tKey ? null : prev));
      }, 2400);

      if (viewMode === 'list') {
        try {
          flatListRef.current?.scrollToIndex({
            index,
            animated: true,
            viewPosition: 0.32,
          });
        } catch {
          flatListRef.current?.scrollToOffset({
            offset: Math.max(0, index * 74 - 120),
            animated: true,
          });
        }
      } else {
        setCarouselLocate({ index, token: Date.now() + Math.random() });
      }
      if (!silent) {
        showToast(`已定位至 #${index + 1} · ${target.title}`);
      }
    },
    [tracks, viewMode, showToast]
  );

  // 输入关键词变化时自动跳转到首个匹配项
  useEffect(() => {
    setLocateMatchCursor(0);
    if (locateQuery.trim() && locateMatchIndices.length > 0) {
      locateTrackAtIndex(locateMatchIndices[0], true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locateQuery]);

  const handleStepLocate = useCallback(
    (delta: 1 | -1) => {
      if (locateMatchIndices.length === 0) return;
      const nextCursor =
        (locateMatchCursor + delta + locateMatchIndices.length) %
        locateMatchIndices.length;
      setLocateMatchCursor(nextCursor);
      locateTrackAtIndex(locateMatchIndices[nextCursor]);
    },
    [locateMatchIndices, locateMatchCursor, locateTrackAtIndex]
  );

  const handleLocateCurrentPlaying = useCallback(() => {
    if (currentPlayingIndex < 0) {
      showToast('当前播放歌曲不在此歌单中');
      return;
    }
    locateTrackAtIndex(currentPlayingIndex);
  }, [currentPlayingIndex, locateTrackAtIndex, showToast]);

  const handleSortChange = useCallback(
    (nextMode: TrackSortMode, nextDir: TrackSortDirection) => {
      setSortMode(nextMode);
      setSortDirection(nextDir);
    },
    []
  );

  const openSortMenu = useCallback(() => {
    const MENU_WIDTH = 164;
    const trigger = sortTriggerRef.current;
    const showAt = (top: number, left: number) => {
      const clampedLeft = Math.max(12, Math.min(left, Math.max(12, width - MENU_WIDTH - 12)));
      setSortMenuAnchor({ top, left: clampedLeft });
      setSortMenuOpen(true);
      sortMenuAnim.stopAnimation();
      sortMenuAnim.setValue(0);
      Animated.spring(sortMenuAnim, {
        toValue: 1,
        damping: 22,
        stiffness: 340,
        mass: 0.7,
        useNativeDriver: true,
      }).start();
    };

    if (trigger && typeof trigger.measureInWindow === 'function') {
      trigger.measureInWindow((x, y, _w, h) => {
        if (h > 0) {
          showAt(y + h + 6, x);
        } else {
          showAt(insets.top + 96, isTablet ? 64 : 14);
        }
      });
    } else {
      showAt(insets.top + 96, isTablet ? 64 : 14);
    }
  }, [insets.top, isTablet, sortMenuAnim, width]);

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

  // 滑动途中不触发整页重渲染，仅在彻底停稳落定后一次性同步焦点曲目与全屏氛围背景
  const handleSettledFocusChange = useCallback((track: MusicItem) => {
    setFocusedTrack(track);
    setBackdropTrack(track);
  }, []);

  const handleSelectTrack = useCallback(
    (_track: MusicItem, index: number) => {
      void playQueue(tracks, index);
      router.push('/player');
    },
    [playQueue, tracks, router]
  );

  const toggleSelectTrack = useCallback((item: MusicItem) => {
    const tKey = buildTrackFavoriteKey(item);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(tKey)) next.delete(tKey);
      else next.add(tKey);
      return next;
    });
  }, []);

  const selectedTracks = useMemo(() => {
    if (!batchMode || selectedKeys.size === 0) return [];
    return tracks.filter((t) => selectedKeys.has(buildTrackFavoriteKey(t)));
  }, [batchMode, selectedKeys, tracks]);

  const toggleBatchMode = useCallback(() => {
    setBatchMode((prev) => {
      const next = !prev;
      if (next) {
        setViewMode('list');
      } else {
        setSelectedKeys(new Set());
      }
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    if (selectedKeys.size >= tracks.length && tracks.length > 0) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(tracks.map((t) => buildTrackFavoriteKey(t))));
    }
  }, [selectedKeys.size, tracks]);

  const handleBatchInsertNext = useCallback(() => {
    if (selectedTracks.length === 0) return;
    const batch = selectedTracks;
    setBatchMode(false);
    setSelectedKeys(new Set());
    void insertNextInQueue(batch)
      .then((added) => {
        showToast(added > 0 ? `已将 ${added} 首设为下一首播放` : '所选曲目已在当前或下一首位置');
      })
      .catch(() => {
        showToast('插入下一首失败，请重试');
      });
  }, [insertNextInQueue, selectedTracks, showToast]);

  const handleBatchAddQueue = useCallback(() => {
    if (selectedTracks.length === 0) return;
    const batch = selectedTracks;
    setBatchMode(false);
    setSelectedKeys(new Set());
    void addTracksToQueue(batch)
      .then((added) => {
        showToast(added > 0 ? `已将 ${added} 首加入播放队列` : '所选曲目均已在播放队列中');
      })
      .catch(() => {
        showToast('加入播放队列失败，请重试');
      });
  }, [addTracksToQueue, selectedTracks, showToast]);


  const canRemoveFromCurrentPlaylist = Boolean(
    matchedPlaylist && matchedPlaylist.category === 'created' && !isLocalVirtualPlaylist
  );

  const handleBatchRemove = useCallback(() => {
    if (!matchedPlaylist || selectedTracks.length === 0) return;
    Alert.alert(
      '移出歌单',
      `确定从「${matchedPlaylist.name}」移出选中的 ${selectedTracks.length} 首歌曲吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移出',
          style: 'destructive',
          onPress: () => {
            void removeTracksFromPlaylist(matchedPlaylist, selectedTracks).then((res) => {
              showToast(res.message);
              if (res.ok) {
                setBatchMode(false);
                setSelectedKeys(new Set());
              }
            });
          },
        },
      ]
    );
  }, [matchedPlaylist, removeTracksFromPlaylist, selectedTracks, showToast]);

  const renderTrackItem = useCallback(
    ({ item, index }: { item: MusicItem; index: number }) => {
      const isActive =
        currentTrack?.id === item.id && currentTrack?.pluginId === item.pluginId;
      const tKey = buildTrackFavoriteKey(item);
      const canFav = supportsRemoteFavorite(item.pluginId);
      const isSelected = batchMode && selectedKeys.has(tKey);
      const row = (
        <TrackRow
          track={item}
          index={index}
          isActive={isActive}
          isPlaying={isActive && isPlaying}
          highlighted={highlightedTrackKey === tKey || isSelected}
          dark
          isFavorite={canFav && favoriteKeySet.has(tKey)}
          favoriteBusy={Boolean(favoriteBusyMap[tKey])}
          onToggleFavorite={
            batchMode || !canFav ? undefined : () => void handleToggleFavorite(item)
          }
          onPress={() => {
            if (batchMode) {
              toggleSelectTrack(item);
              return;
            }
            void playQueue(tracks, index);
            router.push('/player');
          }}
          onAddToQueue={batchMode ? undefined : () => void addToQueue(item)}
        />
      );
      if (!batchMode) return row;
      return (
        <View style={styles.batchRowWrap}>
          <Pressable
            style={styles.batchCheckbox}
            onPress={() => toggleSelectTrack(item)}
            accessibilityLabel={isSelected ? '取消选择' : '选择歌曲'}
          >
            <Ionicons
              name={isSelected ? 'checkbox' : 'square-outline'}
              size={22}
              color={isSelected ? '#60A5FA' : 'rgba(255,255,255,0.45)'}
            />
          </Pressable>
          <View style={styles.batchRowContent}>{row}</View>
        </View>
      );
    },
    [
      batchMode,
      selectedKeys,
      toggleSelectTrack,
      currentTrack?.id,
      currentTrack?.pluginId,
      isPlaying,
      highlightedTrackKey,
      favoriteKeySet,
      favoriteBusyMap,
      handleToggleFavorite,
      playQueue,
      tracks,
      router,
      addToQueue,
    ]
  );

  const title = isRecentPlayedPlaylist
    ? params.name || '最近播放'
    : matchedCustomShelf?.name || matchedPlaylist?.name || params.name || '歌单选曲';
  const activeArtwork =
    backdropTrack?.coverUrl ||
    tracks[0]?.coverUrl ||
    matchedPlaylist?.coverUrl ||
    params.coverUrl ||
    undefined;
  const fallbackTint =
    typeof backdropTrack?.extra?.accentTint === 'string'
      ? backdropTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(activeArtwork, fallbackTint);

  // 将当前随封面变化的氛围色同步到 ResponsiveShell 全屏底层，避免平板左侧导轨与右侧页面出现色彩断层
  useLayoutEffect(() => {
    syncPlaylistBackdrop(playlistUiOwnerIdRef.current, {
      artworkUri: activeArtwork,
      tintColor: artworkPalette.backdropTint,
      auraColor: artworkPalette.auraRgba,
      secondaryColor: artworkPalette.secondaryRgba,
    });
  }, [
    activeArtwork,
    artworkPalette.backdropTint,
    artworkPalette.auraRgba,
    artworkPalette.secondaryRgba,
    syncPlaylistBackdrop,
  ]);

  useFocusEffect(
    useCallback(() => {
      syncPlaylistBackdrop(playlistUiOwnerIdRef.current, {
        artworkUri: activeArtwork,
        tintColor: artworkPalette.backdropTint,
        auraColor: artworkPalette.auraRgba,
        secondaryColor: artworkPalette.secondaryRgba,
      });
    }, [
      activeArtwork,
      artworkPalette.backdropTint,
      artworkPalette.auraRgba,
      artworkPalette.secondaryRgba,
      syncPlaylistBackdrop,
    ])
  );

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
              <Text style={styles.playlistCount} numberOfLines={1}>
                {pluginId === QQ_DIRECT_PLUGIN_ID
                  ? 'QQ 音乐 · '
                  : pluginId === NETEASE_DIRECT_PLUGIN_ID
                    ? '网易云音乐 · '
                    : pluginId === KUGOU_DIRECT_PLUGIN_ID
                      ? '酷狗音乐 · '
                      : ''}
                {isRecentPlayedPlaylist
                  ? `最近播放 ${tracks.length} / ${MAX_RECENT_PLAYED} 首`
                  : `${tracks.length} 首曲目`}
                {isTablet
                  ? ` · ${
                      viewMode === 'carousel'
                        ? perspectiveMode === 'inside'
                          ? '圆柱内环抱视角'
                          : '圆柱外环绕视角'
                        : '列表模式'
                    }`
                  : ''}
              </Text>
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

        {/* 单行轻量工具胶囊栏：将排序收进一颗菜单胶囊，列表与 3D 专辑滚动视图各只展示必要操作 */}
        {tracks.length > 0 || isDynamicRecommendPlaylist ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.toolsStripContent,
              !isTablet && styles.toolsStripContentCompact,
            ]}
          >
            {viewMode === 'carousel' ? (
              <Pressable
                style={[
                  styles.toolPill,
                  perspectiveMode === 'inside' && styles.capsuleActionActive,
                ]}
                onPress={() =>
                  setPerspectiveMode((prev) => (prev === 'outside' ? 'inside' : 'outside'))
                }
                accessibilityLabel="切换圆柱内外视角"
              >
                <Ionicons
                  name={perspectiveMode === 'inside' ? 'eye-outline' : 'prism-outline'}
                  size={13}
                  color="#FFFFFF"
                />
                <Text style={styles.toolPillText}>
                  {perspectiveMode === 'inside' ? '圆柱内' : '圆柱外'}
                </Text>
              </Pressable>
            ) : null}

            {rawTracks.length > 1 ? (
              <View ref={sortTriggerRef} collapsable={false}>
                <Pressable
                  style={[
                    styles.toolPill,
                    (sortMode !== 'default' || sortMenuOpen) && styles.capsuleActionActive,
                  ]}
                  onPress={() => {
                    if (sortMenuOpen) {
                      setSortMenuOpen(false);
                    } else {
                      openSortMenu();
                    }
                  }}
                  accessibilityLabel="选择排序方式"
                >
                  <Ionicons name="swap-vertical-outline" size={13} color="#FFFFFF" />
                  <Text style={styles.toolPillText}>
                    {sortMode === 'default'
                      ? '默认排序'
                      : sortMode === 'title'
                        ? `歌名 ${sortDirection === 'desc' ? '↓' : '↑'}`
                        : sortMode === 'artist'
                          ? `歌手 ${sortDirection === 'desc' ? '↓' : '↑'}`
                          : `专辑 ${sortDirection === 'desc' ? '↓' : '↑'}`}
                  </Text>
                  <Ionicons
                    name={sortMenuOpen ? 'chevron-up' : 'chevron-down'}
                    size={12}
                    color="rgba(255,255,255,0.72)"
                  />
                </Pressable>
              </View>
            ) : null}

            {tracks.length > 0 ? (
              <Pressable
                style={[styles.toolPill, locateBarOpen && styles.capsuleActionActive]}
                onPress={() => {
                  setLocateBarOpen((prev) => {
                    const next = !prev;
                    if (!next) setLocateQuery('');
                    return next;
                  });
                }}
                accessibilityLabel="在歌单内检索"
              >
                <Ionicons name="search-outline" size={13} color="#FFFFFF" />
                <Text style={styles.toolPillText}>检索</Text>
              </Pressable>
            ) : null}

            {viewMode === 'list' && tracks.length > 0 ? (
              <Pressable
                style={[styles.toolPill, batchMode && styles.capsuleActionActive]}
                onPress={toggleBatchMode}
                accessibilityLabel={batchMode ? '退出批量' : '批量操作'}
              >
                <Ionicons
                  name={batchMode ? 'close-outline' : 'checkbox-outline'}
                  size={13}
                  color="#FFFFFF"
                />
                <Text style={styles.toolPillText}>
                  {batchMode ? '退出' : '批量'}
                </Text>
              </Pressable>
            ) : null}

            {currentPlayingIndex >= 0 ? (
              <Pressable style={styles.toolPill} onPress={handleLocateCurrentPlaying}>
                <Ionicons name="locate-outline" size={13} color="#F472B6" />
                <Text style={styles.toolPillText}>定位</Text>
              </Pressable>
            ) : null}

            {isDynamicRecommendPlaylist ? (
              <Pressable
                style={styles.toolPill}
                disabled={isLoading}
                onPress={() => void fetchPlaylistTracks(pluginId, playlistId, true)}
              >
                <Ionicons name="refresh" size={13} color="#FFFFFF" />
                <Text style={styles.toolPillText}>刷新</Text>
              </Pressable>
            ) : null}

            {isRecentPlayedPlaylist && tracks.length > 0 ? (
              <Pressable style={styles.toolPill} onPress={handleClearRecent}>
                <Ionicons name="trash-outline" size={13} color="#FFFFFF" />
                <Text style={styles.toolPillText}>清空</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : null}

        {/* 歌单内快速定位条：支持歌名/歌手/专辑/序号即时跳转，兼顾列表与 3D 专辑滚动 */}
        {locateBarOpen && tracks.length > 0 ? (
          <View style={[styles.locatePanel, !isTablet && styles.locatePanelCompact]}>
            <View style={styles.locateInputRow}>
              <Ionicons name="search-outline" size={15} color="rgba(255,255,255,0.68)" />
              <TextInput
                style={styles.locateInput}
                value={locateQuery}
                onChangeText={setLocateQuery}
                placeholder={`定位歌单内歌曲（歌名 / 歌手 / 序号 1-${tracks.length}）`}
                placeholderTextColor="rgba(255,255,255,0.45)"
                autoFocus
                returnKeyType="search"
                onSubmitEditing={() => {
                  if (locateMatchIndices.length > 0) {
                    locateTrackAtIndex(locateMatchIndices[locateMatchCursor] ?? locateMatchIndices[0]);
                  }
                }}
              />
              {locateQuery.trim().length > 0 ? (
                <Text style={styles.locateCountText}>
                  {locateMatchIndices.length > 0
                    ? `${locateMatchCursor + 1}/${locateMatchIndices.length}`
                    : '0 匹配'}
                </Text>
              ) : null}
              {locateMatchIndices.length > 1 ? (
                <>
                  <Pressable
                    onPress={() => handleStepLocate(-1)}
                    hitSlop={6}
                    style={styles.locateStepBtn}
                    accessibilityLabel="上一处匹配"
                  >
                    <Ionicons name="chevron-up" size={15} color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    onPress={() => handleStepLocate(1)}
                    hitSlop={6}
                    style={styles.locateStepBtn}
                    accessibilityLabel="下一处匹配"
                  >
                    <Ionicons name="chevron-down" size={15} color="#FFFFFF" />
                  </Pressable>
                </>
              ) : null}
              {locateQuery.length > 0 ? (
                <Pressable onPress={() => setLocateQuery('')} hitSlop={6}>
                  <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.6)" />
                </Pressable>
              ) : null}
            </View>

            {locateMatchIndices.length > 0 ? (
              <View style={styles.locateChipsWrap}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.locateChipsContent}
                >
                  {locateMatchIndices.slice(0, 12).map((matchIdx, pos) => {
                    const matched = tracks[matchIdx];
                    const isCursor = pos === locateMatchCursor;
                    return (
                      <Pressable
                        key={`${matched.pluginId}-${matched.id}-${matchIdx}`}
                        onPress={() => {
                          setLocateMatchCursor(pos);
                          locateTrackAtIndex(matchIdx);
                        }}
                        style={[
                          styles.locateChip,
                          isCursor && styles.locateChipActive,
                        ]}
                      >
                        <Text style={styles.locateChipText} numberOfLines={1}>
                          #{matchIdx + 1} {matched.title} · {matched.artist}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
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
            isPlaying={isPlaying}
            perspectiveMode={perspectiveMode}
            locateRequest={carouselLocate}
            isFocusedFavorite={
              (focusedTrack ?? tracks[0])
                ? supportsRemoteFavorite((focusedTrack ?? tracks[0]).pluginId) &&
                  favoriteKeySet.has(buildTrackFavoriteKey(focusedTrack ?? tracks[0]))
                : false
            }
            focusedFavoriteBusy={
              (focusedTrack ?? tracks[0])
                ? Boolean(
                    favoriteBusyMap[buildTrackFavoriteKey(focusedTrack ?? tracks[0])]
                  )
                : false
            }
            onToggleFocusedFavorite={
              (focusedTrack ?? tracks[0]) &&
              supportsRemoteFavorite((focusedTrack ?? tracks[0]).pluginId)
                ? (track) => void handleToggleFavorite(track)
                : undefined
            }
            onSettledFocusChange={handleSettledFocusChange}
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
            ref={flatListRef}
            data={tracks}
            keyExtractor={(item, index) => `${item.pluginId}-${item.id}-${index}`}
            getItemLayout={(_data, index) => {
              const rowH = isTablet ? TRACK_ROW_HEIGHT : TRACK_ROW_COMPACT_HEIGHT;
              const stride = rowH + 8;
              return { length: rowH, offset: stride * index, index };
            }}
            contentContainerStyle={[
              styles.listContent,
              !isTablet && styles.listContentCompact,
              batchMode && styles.listContentBatch,
            ]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            onScrollBeginDrag={listScrollFreeze.onScrollBeginDrag}
            onScrollEndDrag={listScrollFreeze.onScrollEndDrag}
            onMomentumScrollBegin={listScrollFreeze.onMomentumScrollBegin}
            onMomentumScrollEnd={listScrollFreeze.onMomentumScrollEnd}
            onScrollToIndexFailed={(info) => {
              const approxOffset = Math.max(
                0,
                info.averageItemLength * info.index - 120
              );
              flatListRef.current?.scrollToOffset({
                offset: approxOffset,
                animated: true,
              });
              setTimeout(() => {
                flatListRef.current?.scrollToIndex({
                  index: info.index,
                  animated: true,
                  viewPosition: 0.32,
                });
              }, 140);
            }}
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

      {batchMode && viewMode === 'list' ? (
        <View
          style={[
            styles.batchBar,
            {
              bottom:
                Math.max(insets.bottom + 14, 22) +
                (currentTrack ? theme.layout.miniPlayerHeight + 12 : 0),
            },
          ]}
        >
          <AuroraGlassOverlay enabled={auroraGlowUi} variant="frost" borderRadius={18} />
          <View style={styles.batchBarHeader}>
            <Pressable style={styles.batchSelectAllBtn} onPress={handleToggleSelectAll}>
              <Ionicons
                name={
                  selectedKeys.size >= tracks.length && tracks.length > 0
                    ? 'checkbox'
                    : 'square-outline'
                }
                size={18}
                color="#60A5FA"
              />
              <Text style={styles.batchSelectAllText}>
                {selectedKeys.size >= tracks.length && tracks.length > 0
                  ? '取消全选'
                  : '全选'}
              </Text>
            </Pressable>
            <Text style={styles.batchCountText}>已选 {selectedTracks.length} 首</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.batchActionsRow}
          >
            <Pressable
              style={[
                styles.batchActionBtn,
                selectedTracks.length === 0 && styles.batchActionBtnDisabled,
              ]}
              disabled={selectedTracks.length === 0}
              onPress={handleBatchInsertNext}
            >
              <Ionicons name="play-skip-forward-outline" size={15} color="#FFFFFF" />
              <Text style={styles.batchActionText}>下一首</Text>
            </Pressable>
            <Pressable
              style={[
                styles.batchActionBtn,
                selectedTracks.length === 0 && styles.batchActionBtnDisabled,
              ]}
              disabled={selectedTracks.length === 0}
              onPress={handleBatchAddQueue}
            >
              <Ionicons name="list-outline" size={15} color="#FFFFFF" />
              <Text style={styles.batchActionText}>入队列</Text>
            </Pressable>
            <Pressable
              style={[
                styles.batchActionBtn,
                selectedTracks.length === 0 && styles.batchActionBtnDisabled,
              ]}
              disabled={selectedTracks.length === 0}
              onPress={() => setAddModalTracks(selectedTracks)}
            >
              <Ionicons name="add-circle-outline" size={15} color="#FFFFFF" />
              <Text style={styles.batchActionText}>加歌单</Text>
            </Pressable>
            {canRemoveFromCurrentPlaylist ? (
              <Pressable
                style={[
                  styles.batchActionBtn,
                  styles.batchActionDanger,
                  selectedTracks.length === 0 && styles.batchActionBtnDisabled,
                ]}
                disabled={selectedTracks.length === 0}
                onPress={handleBatchRemove}
              >
                <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
                <Text style={[styles.batchActionText, { color: '#FCA5A5' }]}>移出</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      ) : null}

      <AddToPlaylistModal
        visible={addModalTracks.length > 0}
        tracks={addModalTracks}
        onClose={(succeeded) => {
          setAddModalTracks([]);
          if (succeeded) {
            setBatchMode(false);
            setSelectedKeys(new Set());
          }
        }}
      />

      <Modal
        visible={sortMenuOpen}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={() => setSortMenuOpen(false)}
      >
        <Pressable
          style={styles.sortPopoverBackdrop}
          onPress={() => setSortMenuOpen(false)}
        >
          <Animated.View
            style={[
              styles.sortPopoverCard,
              {
                top: sortMenuAnchor.top,
                left: sortMenuAnchor.left,
                opacity: sortMenuAnim,
                transform: [
                  {
                    translateY: sortMenuAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-8, 0],
                    }),
                  },
                  {
                    scale: sortMenuAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.94, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <AuroraGlassOverlay enabled={auroraGlowUi} variant="frost" borderRadius={16} />
            {(
              [
                { mode: 'default', label: '默认排列', icon: 'list-outline' },
                { mode: 'title', label: '按歌名', icon: 'musical-note-outline' },
                { mode: 'artist', label: '按歌手', icon: 'person-outline' },
                { mode: 'album', label: '按专辑', icon: 'disc-outline' },
              ] as Array<{
                mode: TrackSortMode;
                label: string;
                icon: keyof typeof Ionicons.glyphMap;
              }>
            ).map((opt) => {
              const active = sortMode === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  style={({ pressed }) => [
                    styles.sortOptionRow,
                    active && styles.sortOptionRowActive,
                    pressed && { opacity: 0.78 },
                  ]}
                  onPress={() => {
                    if (opt.mode === 'default') {
                      handleSortChange('default', 'asc');
                      setSortMenuOpen(false);
                      return;
                    }
                    if (active) {
                      handleSortChange(
                        opt.mode,
                        sortDirection === 'asc' ? 'desc' : 'asc'
                      );
                    } else {
                      handleSortChange(opt.mode, 'asc');
                    }
                    setSortMenuOpen(false);
                  }}
                >
                  <View style={styles.sortOptionLeft}>
                    <Ionicons
                      name={opt.icon}
                      size={15}
                      color={active ? '#FFFFFF' : 'rgba(255,255,255,0.72)'}
                    />
                    <Text
                      style={[
                        styles.sortOptionLabel,
                        active && styles.sortOptionLabelActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </View>
                  {active ? (
                    <View style={styles.sortOptionRight}>
                      {opt.mode !== 'default' ? (
                        <Text style={styles.sortOptionDirText}>
                          {sortDirection === 'desc' ? '↓' : '↑'}
                        </Text>
                      ) : null}
                      <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Animated.View>
        </Pressable>
      </Modal>

      {feedbackToast ? (
        <View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            viewMode === 'carousel' && { bottom: Math.max(insets.bottom, 20) + 18 },
          ]}
        >
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{feedbackToast}</Text>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
    backgroundColor: 'transparent',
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
  locatePanel: {
    marginTop: 4,
    paddingLeft: 48,
    gap: 6,
  },
  locatePanelCompact: {
    paddingLeft: 0,
  },
  locateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15, 22, 32, 0.56)',
  },
  locateInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    paddingVertical: 0,
  },
  locateCountText: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.72)',
    fontVariant: ['tabular-nums'],
  },
  locateStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateChipsWrap: {
    height: 32,
    flexShrink: 0,
  },
  locateChipsContent: {
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  locateChip: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 22, 32, 0.48)',
    justifyContent: 'center',
    maxWidth: 220,
  },
  locateChipActive: {
    backgroundColor: 'rgba(244, 114, 182, 0.34)',
  },
  locateChipText: {
    fontSize: 12,
    color: '#FFFFFF',
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: theme.layout.miniPlayerHeight + 28,
    alignItems: 'center',
    zIndex: 40,
  },
  toastPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(12, 16, 26, 0.86)',
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  toolsStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 48,
    paddingTop: 2,
    paddingRight: 8,
  },
  toolsStripContentCompact: {
    paddingLeft: 0,
    paddingRight: 4,
    paddingTop: 3,
  },
  toolPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 22, 32, 0.46)',
  },
  toolPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  sortPopoverBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sortPopoverCard: {
    position: 'absolute',
    width: 164,
    borderRadius: 16,
    backgroundColor: 'rgba(18, 24, 36, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 5,
    gap: 2,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.38,
    shadowRadius: 18,
    elevation: 12,
  },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 11,
  },
  sortOptionRowActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  sortOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sortOptionLabel: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 13,
    fontWeight: '500',
  },
  sortOptionLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sortOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sortOptionDirText: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 12,
    fontWeight: '700',
  },
  listContentBatch: {
    paddingBottom: theme.layout.miniPlayerHeight + 168,
  },
  batchRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  batchCheckbox: {
    width: 38,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchRowContent: {
    flex: 1,
  },
  batchBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(13, 18, 30, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
    overflow: 'hidden',
    zIndex: 35,
  },
  batchBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  batchSelectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  batchSelectAllText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  batchCountText: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12,
  },
  batchActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  batchActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  batchActionDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
  },
  batchActionBtnDisabled: {
    opacity: 0.4,
  },
  batchActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});

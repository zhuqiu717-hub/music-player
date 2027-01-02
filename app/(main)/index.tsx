import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { HomeDiscoveryStrip } from '@/components/home/HomeDiscoveryStrip';
import { CustomHeroManagerModal } from '@/components/music/CustomHeroManagerModal';
import {
  HorizontalAlbumRack,
  HorizontalPlaylistRack,
} from '@/components/music/HorizontalAlbumRack';
import {
  LayeredHeroDeck,
  type HeroDeckItem,
} from '@/components/music/LayeredHeroDeck';
import { LocalImportModal } from '@/components/music/LocalImportModal';
import { PlaylistCard } from '@/components/music/PlaylistCard';
import { SleepTimerModal } from '@/components/player/SleepTimerModal';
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
import { useAccountVaultStore } from '@/store/accountVaultStore';
import {
  CUSTOM_HERO_PLUGIN_ID,
  FAVORITE_HERO_SELECTION,
  flattenCustomHeroTracks,
  useCustomHeroStore,
  type CustomHeroEntry,
} from '@/store/customHeroStore';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import {
  MAX_RECENT_PLAYED,
  RECENT_PLAYED_PLAYLIST_ID,
  RECENT_PLAYED_PLUGIN_ID,
  useRecentPlayedStore,
} from '@/store/recentPlayedStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  formatSleepCountdown,
  useSleepTimerStore,
} from '@/store/sleepTimerStore';
import { commonStyles } from '@/theme/commonStyles';
import { theme } from '@/theme/tokens';
import { scaledFont, useAppTheme } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

const CATEGORY_SECTIONS: Array<{
  key: PlaylistItem['category'];
  title: string;
  subtitle: string;
}> = [
  { key: 'favorite', title: '我喜欢', subtitle: '直读账号收藏与喜欢曲库' },
  { key: 'created', title: '自建歌单', subtitle: '按情境整理的个人精选' },
  { key: 'collected', title: '收藏歌单', subtitle: '来自外接平台的关注歌单' },
  { key: 'album', title: '收藏专辑', subtitle: '同步自三平台的已收藏专辑' },
];

const EMPTY_TRACKS: MusicItem[] = [];

export default function LibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, isTablet, isPhone } = useResponsive();
  const homeScrollFreeze = useScrollMotionFreeze();
  const { colors, fontScale } = useAppTheme();
  const [localImportVisible, setLocalImportVisible] = useState(false);
  const [customManagerVisible, setCustomManagerVisible] = useState(false);
  const [sleepModalVisible, setSleepModalVisible] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sleepTimerMode = useSleepTimerStore((s) => s.mode);
  // 仅在右上角菜单展开时订阅每秒倒计时，避免主页每秒整页重渲染
  const sleepRemainingSec = useSleepTimerStore((s) => (menuOpen ? s.remainingSec : 0));
  const [menuHovered, setMenuHovered] = useState(false);
  const [drawerCategory, setDrawerCategory] = useState<PlaylistItem['category'] | null>(null);
  const [activeMusicPlatform, setActiveMusicPlatform] = useState<
    | typeof QQ_DIRECT_PLUGIN_ID
    | typeof NETEASE_DIRECT_PLUGIN_ID
    | typeof KUGOU_DIRECT_PLUGIN_ID
  >(QQ_DIRECT_PLUGIN_ID);
  const menuAnim = useRef(new Animated.Value(0)).current;
  const drawerBackdropAnim = useRef(new Animated.Value(0)).current;
  const drawerTranslateY = useRef(new Animated.Value(480)).current;

  const openDrawer = (category: PlaylistItem['category']) => {
    setDrawerCategory(category);
    drawerBackdropAnim.stopAnimation();
    drawerTranslateY.stopAnimation();
    drawerBackdropAnim.setValue(0);
    drawerTranslateY.setValue(460);
    // 非线性加速上弹 + 低阻尼轻微越过目标位后弹性回弹落定（纯原生 UI 线程驱动）
    Animated.parallel([
      Animated.timing(drawerBackdropAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(drawerTranslateY, {
        toValue: 0,
        stiffness: 175,
        damping: 14.5,
        mass: 0.92,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const isClosingDrawerRef = useRef(false);

  const closeDrawer = (afterClose?: () => void) => {
    if (isClosingDrawerRef.current) return;
    isClosingDrawerRef.current = true;
    drawerBackdropAnim.stopAnimation();
    drawerTranslateY.stopAnimation();
    Animated.parallel([
      Animated.timing(drawerBackdropAnim, {
        toValue: 0,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(drawerTranslateY, {
        toValue: Math.max(480, Math.round(height * 0.85)),
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      isClosingDrawerRef.current = false;
      setDrawerCategory(null);
      afterClose?.();
    });
  };

  const playlists = useLibraryStore((s) => s.playlists);
  const loadingPlaylists = useLibraryStore((s) => s.loadingPlaylists);
  const loadingTracksMap = useLibraryStore((s) => s.loadingTracksMap);
  const errors = useLibraryStore((s) => s.errors);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);

  const activeHeroSelection = useCustomHeroStore((s) => s.activeSelection);
  const customShelves = useCustomHeroStore((s) => s.shelves);
  const setActiveHeroSelection = useCustomHeroStore((s) => s.setActiveSelection);
  const createCustomShelf = useCustomHeroStore((s) => s.createShelf);

  const plugins = usePluginStore((s) => s.plugins);
  const accountSlots = useAccountVaultStore((s) => s.slots);
  const recentPlayedTracks = useRecentPlayedStore((s) => s.tracks);
  const homeShelfViewModes = useSettingsStore((s) => s.homeShelfViewModes);
  const setHomeShelfViewMode = useSettingsStore((s) => s.setHomeShelfViewMode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.status === 'playing');
  const playTrack = usePlayerStore((s) => s.playTrack);
  const playQueue = usePlayerStore((s) => s.playQueue);

  // 同时登录两个及以上流媒体平台（QQ / 网易云 / 酷狗）时，在左上角展示多平台切换入口
  const isQqConnected = Boolean(
    accountSlots[QQ_DIRECT_PLUGIN_ID]?.loggedIn ||
      playlists.some((pl) => pl.pluginId === QQ_DIRECT_PLUGIN_ID)
  );
  const isNeteaseConnected = Boolean(
    accountSlots[NETEASE_DIRECT_PLUGIN_ID]?.loggedIn ||
      playlists.some((pl) => pl.pluginId === NETEASE_DIRECT_PLUGIN_ID)
  );
  const isKugouConnected = Boolean(
    accountSlots[KUGOU_DIRECT_PLUGIN_ID]?.loggedIn ||
      playlists.some((pl) => pl.pluginId === KUGOU_DIRECT_PLUGIN_ID)
  );

  const connectedPlatforms = useMemo(() => {
    const list: Array<{
      id:
        | typeof QQ_DIRECT_PLUGIN_ID
        | typeof NETEASE_DIRECT_PLUGIN_ID
        | typeof KUGOU_DIRECT_PLUGIN_ID;
      label: string;
    }> = [];
    if (isQqConnected) list.push({ id: QQ_DIRECT_PLUGIN_ID, label: 'QQ 音乐' });
    if (isNeteaseConnected) list.push({ id: NETEASE_DIRECT_PLUGIN_ID, label: '网易云音乐' });
    if (isKugouConnected) list.push({ id: KUGOU_DIRECT_PLUGIN_ID, label: '酷狗音乐' });
    return list;
  }, [isQqConnected, isNeteaseConnected, isKugouConnected]);

  const showPlatformSwitcher = connectedPlatforms.length >= 2;
  const effectivePlatform = useMemo(() => {
    if (connectedPlatforms.length === 0) return activeMusicPlatform;
    if (connectedPlatforms.some((p) => p.id === activeMusicPlatform)) {
      return activeMusicPlatform;
    }
    return connectedPlatforms[0].id;
  }, [connectedPlatforms, activeMusicPlatform]);

  const visiblePlaylists = useMemo(() => {
    if (!showPlatformSwitcher) return playlists;
    const allStreamingIds = new Set<string>([
      QQ_DIRECT_PLUGIN_ID,
      NETEASE_DIRECT_PLUGIN_ID,
      KUGOU_DIRECT_PLUGIN_ID,
    ]);
    return playlists.filter(
      (pl) => !allStreamingIds.has(pl.pluginId) || pl.pluginId === effectivePlatform
    );
  }, [playlists, showPlatformSwitcher, effectivePlatform]);

  const grouped = useMemo(() => {
    const map: Record<PlaylistItem['category'], PlaylistItem[]> = {
      favorite: [],
      created: [],
      collected: [],
      album: [],
    };
    visiblePlaylists.forEach((pl) => {
      if (map[pl.category]) {
        map[pl.category].push(pl);
      }
    });
    return map;
  }, [visiblePlaylists]);

  const activePlatformLabel = useMemo(() => {
    const found = connectedPlatforms.find((p) => p.id === effectivePlatform);
    return found?.label ?? (connectedPlatforms[0]?.label || '');
  }, [connectedPlatforms, effectivePlatform]);

  const isActivePlatformConnected = connectedPlatforms.length > 0;

  const favoritePlaylist = grouped.favorite[0];
  const isFavoriteHero = activeHeroSelection === FAVORITE_HERO_SELECTION;
  const activeCustomShelf = useMemo(
    () =>
      isFavoriteHero
        ? null
        : (customShelves.find((s) => s.id === activeHeroSelection) ??
          customShelves[0] ??
          null),
    [isFavoriteHero, customShelves, activeHeroSelection]
  );

  useEffect(() => {
    if (favoritePlaylist) {
      void fetchPlaylistTracks(favoritePlaylist.pluginId, favoritePlaylist.id);
    }
  }, [favoritePlaylist, fetchPlaylistTracks]);

  // 精确订阅当前「我喜欢」歌单键，避免浏览其它歌单拉曲时误触发整个主页重渲染
  const favoritePlaylistKey = favoritePlaylist
    ? buildPlaylistKey(favoritePlaylist.pluginId, favoritePlaylist.id)
    : null;
  const favoriteTracks = useLibraryStore((s) =>
    favoritePlaylistKey ? (s.tracksByKey[favoritePlaylistKey] ?? EMPTY_TRACKS) : EMPTY_TRACKS
  );

  const activeCustomEntries = activeCustomShelf?.entries ?? [];
  const customFlatTracks = useMemo(
    () => flattenCustomHeroTracks(activeCustomEntries),
    [activeCustomEntries]
  );

  const heroItems = useMemo<HeroDeckItem[]>(() => {
    if (!isFavoriteHero) {
      return activeCustomEntries.map((entry) => ({
        key: entry.entryId,
        kind: entry.kind,
        title: entry.title,
        subtitle: entry.subtitle,
        coverUrl: entry.coverUrl,
        trackCount: entry.tracks.length,
        primaryTrack: entry.primaryTrack,
        tracks: entry.tracks,
      }));
    }

    return favoriteTracks.map((track) => ({
      key: `${track.pluginId}::${track.id}`,
      kind: 'track',
      title: track.title,
      subtitle: track.artist,
      coverUrl: track.coverUrl,
      primaryTrack: track,
      tracks: [track],
    }));
  }, [isFavoriteHero, activeCustomEntries, favoriteTracks]);

  const heroLoading = useMemo(() => {
    if (!isFavoriteHero) return false;
    if (!favoritePlaylist) return loadingPlaylists;
    return Boolean(
      loadingTracksMap[buildPlaylistKey(favoritePlaylist.pluginId, favoritePlaylist.id)]
    );
  }, [isFavoriteHero, favoritePlaylist, loadingPlaylists, loadingTracksMap]);

  const canBrowseHeroCarousel = useMemo(() => {
    if (!isFavoriteHero) return customFlatTracks.length > 0;
    return Boolean(favoritePlaylist);
  }, [isFavoriteHero, customFlatTracks.length, favoritePlaylist]);

  const pluginNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    plugins.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [plugins]);

  const useTwoColumns = isTablet && width >= 840;

  const openMenu = () => {
    setMenuOpen(true);
    menuAnim.setValue(0);
    Animated.spring(menuAnim, {
      toValue: 1,
      stiffness: 290,
      damping: 24,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  };

  const closeMenu = (afterClose?: () => void) => {
    Animated.timing(menuAnim, {
      toValue: 0,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setMenuOpen(false);
      afterClose?.();
    });
  };

  const openPlaylist = (playlist: PlaylistItem) => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: playlist.id,
        pluginId: playlist.pluginId,
        name: playlist.name,
        coverUrl: playlist.coverUrl ?? '',
        description: playlist.description ?? '',
      },
    });
  };

  const showQqDiscoveryStrip = useMemo(() => {
    const qqPluginEnabled = plugins.some(
      (p) => p.id === QQ_DIRECT_PLUGIN_ID && p.enabled
    );
    if (!qqPluginEnabled) return false;
    if (showPlatformSwitcher) {
      return effectivePlatform === QQ_DIRECT_PLUGIN_ID;
    }
    if ((isNeteaseConnected || isKugouConnected) && !isQqConnected) return false;
    return true;
  }, [
    plugins,
    showPlatformSwitcher,
    effectivePlatform,
    isNeteaseConnected,
    isKugouConnected,
    isQqConnected,
  ]);

  const showNeteaseDiscoveryStrip = useMemo(() => {
    const neteasePluginEnabled = plugins.some(
      (p) => p.id === NETEASE_DIRECT_PLUGIN_ID && p.enabled
    );
    if (!neteasePluginEnabled) return false;
    if (showPlatformSwitcher) {
      return effectivePlatform === NETEASE_DIRECT_PLUGIN_ID;
    }
    if (isKugouConnected && !isNeteaseConnected) return false;
    return isNeteaseConnected || !showQqDiscoveryStrip;
  }, [
    plugins,
    showPlatformSwitcher,
    effectivePlatform,
    isNeteaseConnected,
    isKugouConnected,
    showQqDiscoveryStrip,
  ]);

  const showKugouDiscoveryStrip = useMemo(() => {
    const kugouPluginEnabled = plugins.some(
      (p) => p.id === KUGOU_DIRECT_PLUGIN_ID && p.enabled
    );
    if (!kugouPluginEnabled || !isKugouConnected) return false;
    if (showPlatformSwitcher) {
      return effectivePlatform === KUGOU_DIRECT_PLUGIN_ID;
    }
    return true;
  }, [plugins, isKugouConnected, showPlatformSwitcher, effectivePlatform]);

  const todayDateLabel = useMemo(() => {
    const now = new Date();
    return `${now.getMonth() + 1}月${now.getDate()}日`;
  }, []);

  const openQqDaily30 = () => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: QQ_DAILY_30_PLAYLIST_ID,
        pluginId: QQ_DIRECT_PLUGIN_ID,
        name: `每日推荐 30 首 · ${todayDateLabel}`,
        coverUrl: favoritePlaylist?.coverUrl ?? '',
        description: 'QQ 音乐个性化每日推荐 30 首精选曲目',
      },
    });
  };

  const openNeteaseDaily30 = () => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: NETEASE_DAILY_30_PLAYLIST_ID,
        pluginId: NETEASE_DIRECT_PLUGIN_ID,
        name: `网易云每日 30 首 · ${todayDateLabel}`,
        coverUrl: favoritePlaylist?.coverUrl ?? '',
        description: '网易云音乐个性化每日推荐 30 首精选曲目',
      },
    });
  };

  const openNeteaseHeartRecommend = () => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: NETEASE_HEART_PLAYLIST_ID,
        pluginId: NETEASE_DIRECT_PLUGIN_ID,
        name: '红心推荐 · 心动模式',
        coverUrl: favoritePlaylist?.coverUrl ?? '',
        description: '基于你红心喜欢的音乐实时生成的心动推荐',
      },
    });
  };

  const openKugouDaily30 = () => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: KUGOU_DAILY_30_PLAYLIST_ID,
        pluginId: KUGOU_DIRECT_PLUGIN_ID,
        name: `酷狗每日 30 首 · ${todayDateLabel}`,
        coverUrl: favoritePlaylist?.coverUrl ?? '',
        description: '酷狗音乐个性化每日推荐 30 首精选曲目',
      },
    });
  };

  const openRecentPlayed = () => {
    router.push({
      pathname: '/playlist/[id]',
      params: {
        id: RECENT_PLAYED_PLAYLIST_ID,
        pluginId: RECENT_PLAYED_PLUGIN_ID,
        name: '最近播放',
        coverUrl: recentPlayedTracks[0]?.coverUrl ?? '',
        description: `自动记录最近播放的 ${MAX_RECENT_PLAYED} 首歌曲`,
      },
    });
  };

  const menuActions: Array<{
    key: string;
    label: string;
    hint?: string;
    icon?: keyof typeof Ionicons.glyphMap;
    dotColor?: string;
    onPress: () => void;
  }> = [
    ...(showKugouDiscoveryStrip
      ? [
          {
            key: 'kugou-daily-30',
            label: '酷狗每日 30 首',
            hint: '个性化日推',
            icon: 'sparkles-outline' as const,
            onPress: () => closeMenu(() => openKugouDaily30()),
          },
          {
            key: 'kugou-daily-swipe',
            label: '酷狗每日刷歌',
            hint: '推荐电台',
            icon: 'radio-outline' as const,
            onPress: () =>
              closeMenu(() =>
                router.push({
                  pathname: '/daily-swipe',
                  params: { pluginId: KUGOU_DIRECT_PLUGIN_ID, mode: 'swipe' },
                })
              ),
          },
        ]
      : showNeteaseDiscoveryStrip
        ? [
          {
            key: 'netease-daily-30',
            label: '网易云每日 30 首',
            hint: '个性化日推',
            icon: 'sparkles-outline' as const,
            onPress: () => closeMenu(() => openNeteaseDaily30()),
          },
          {
            key: 'netease-daily-swipe',
            label: '网易云日推刷歌',
            hint: '私人漫游',
            icon: 'radio-outline' as const,
            onPress: () =>
              closeMenu(() =>
                router.push({
                  pathname: '/daily-swipe',
                  params: { pluginId: NETEASE_DIRECT_PLUGIN_ID, mode: 'swipe' },
                })
              ),
          },
          {
            key: 'netease-heart-recommend',
            label: '红心推荐',
            hint: '心动模式',
            icon: 'heart-outline' as const,
            onPress: () => closeMenu(() => openNeteaseHeartRecommend()),
          },
        ]
      : [
          {
            key: 'qq-daily-30',
            label: '每日推荐 30 首',
            hint: 'QQ 音乐日推',
            icon: 'sparkles-outline' as const,
            onPress: () => closeMenu(() => openQqDaily30()),
          },
          {
            key: 'qq-daily-swipe',
            label: '每日刷歌',
            hint: '猜你喜欢电台',
            icon: 'radio-outline' as const,
            onPress: () => closeMenu(() => router.push('/daily-swipe')),
          },
        ]),
    {
      key: 'sleep-timer',
      label: '睡眠定时',
      hint:
        sleepTimerMode === 'countdown'
          ? formatSleepCountdown(sleepRemainingSec)
          : sleepTimerMode === 'end_of_track'
            ? '播完当前曲'
            : '未开启',
      icon: sleepTimerMode !== 'off' ? 'moon' : 'moon-outline',
      onPress: () => closeMenu(() => setSleepModalVisible(true)),
    },
    {
      key: 'recent-played',
      label: '最近播放',
      hint: `${recentPlayedTracks.length}/${MAX_RECENT_PLAYED} 首`,
      icon: 'time-outline',
      onPress: () => closeMenu(() => openRecentPlayed()),
    },
    {
      key: 'album-wall',
      label: '动态专辑墙',
      hint: '51 张精选',
      icon: 'grid-outline',
      onPress: () => closeMenu(() => router.push('/album-wall')),
    },
    {
      key: 'import',
      label: '导入本地音乐',
      icon: 'folder-open-outline',
      onPress: () => closeMenu(() => setLocalImportVisible(true)),
    },
    {
      key: 'search',
      label: '搜索音乐',
      icon: 'search-outline',
      onPress: () => closeMenu(() => router.push('/search')),
    },
    {
      key: 'sync',
      label: '同步歌单',
      icon: 'refresh-outline',
      onPress: () => closeMenu(() => void fetchPlaylists()),
    },
  ];

  return (
    <ScrollView
      style={commonStyles.screenContainer}
      contentContainerStyle={[
        styles.scrollContent,
        !isTablet && styles.scrollContentCompact,
      ]}
      showsVerticalScrollIndicator={false}
      onScrollBeginDrag={homeScrollFreeze.onScrollBeginDrag}
      onScrollEndDrag={homeScrollFreeze.onScrollEndDrag}
      onMomentumScrollBegin={homeScrollFreeze.onMomentumScrollBegin}
      onMomentumScrollEnd={homeScrollFreeze.onMomentumScrollEnd}
      refreshControl={
        <RefreshControl
          refreshing={loadingPlaylists}
          onRefresh={() => void fetchPlaylists()}
          tintColor={colors.accent}
        />
      }
    >
      {isTablet ? (
        <View style={styles.pageHeader}>
          <View style={styles.titleBlock}>
            {showPlatformSwitcher ? (
              <View
                style={[
                  styles.platformSwitcher,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                {connectedPlatforms.map((item) => {
                  const active = effectivePlatform === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setActiveMusicPlatform(item.id)}
                      style={[
                        styles.platformTab,
                        active && { backgroundColor: colors.accent },
                      ]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.platformTabText,
                          {
                            color: active
                              ? colors.accentForeground
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.pageTitleRow}>
              <Text
                style={[
                  styles.pageTitleEn,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(30, fontScale),
                    lineHeight: scaledFont(38, fontScale),
                  },
                ]}
              >
                MUSIC
              </Text>
            </View>
          </View>

          <View style={styles.headerRightActions}>
            <Pressable
              onPress={() => router.push('/album-wall')}
              accessibilityLabel="打开动态专辑墙"
              style={({ pressed }) => [
                styles.menuTrigger,
                pressed && {
                  backgroundColor: colors.accentSoft,
                },
                pressed && styles.menuTriggerPressed,
              ]}
            >
              <Ionicons
                name="grid-outline"
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onHoverIn={() => setMenuHovered(true)}
              onHoverOut={() => setMenuHovered(false)}
              onPress={() => (menuOpen ? closeMenu() : openMenu())}
              accessibilityLabel="更多功能"
              style={({ pressed }) => [
                styles.menuTrigger,
                (menuOpen || menuHovered || pressed) && {
                  backgroundColor: colors.accentSoft,
                },
                pressed && styles.menuTriggerPressed,
              ]}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={22}
                color={menuOpen || menuHovered ? colors.accent : colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="我的与账号登录"
              style={({ pressed }) => [
                styles.mineEntryPill,
                {
                  backgroundColor:
                    connectedPlatforms.length === 0
                      ? colors.accentSoft
                      : colors.surfaceMuted,
                },
                pressed && styles.menuTriggerPressed,
              ]}
            >
              <Ionicons
                name="person-circle-outline"
                size={18}
                color={
                  connectedPlatforms.length === 0
                    ? colors.accent
                    : colors.textPrimary
                }
              />
              <Text
                style={[
                  styles.mineEntryText,
                  {
                    color:
                      connectedPlatforms.length === 0
                        ? colors.accent
                        : colors.textPrimary,
                  },
                ]}
              >
                我的
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        /* 手机端极简顶部：去掉多余英文与说明副标题，平台切换与「我的」顶行对齐、标题与功能图标二行齐平 */
        <View style={styles.phoneHeaderWrap}>
          {showPlatformSwitcher ? (
            <View style={styles.phoneHeaderTopRow}>
              <View
                style={[
                  styles.platformSwitcher,
                  styles.platformSwitcherCompact,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                {connectedPlatforms.map((item) => {
                  const active = effectivePlatform === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setActiveMusicPlatform(item.id)}
                      style={[
                        styles.platformTab,
                        active && { backgroundColor: colors.accent },
                      ]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.platformTabText,
                          {
                            color: active
                              ? colors.accentForeground
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => router.push('/settings')}
                accessibilityLabel="我的与账号登录"
                style={({ pressed }) => [
                  styles.mineEntryPill,
                  {
                    backgroundColor:
                      connectedPlatforms.length === 0
                        ? colors.accentSoft
                        : colors.surfaceMuted,
                  },
                  pressed && styles.menuTriggerPressed,
                ]}
              >
                <Ionicons
                  name="person-circle-outline"
                  size={17}
                  color={
                    connectedPlatforms.length === 0
                      ? colors.accent
                      : colors.textPrimary
                  }
                />
                <Text
                  style={[
                    styles.mineEntryText,
                    {
                      color:
                        connectedPlatforms.length === 0
                          ? colors.accent
                          : colors.textPrimary,
                    },
                  ]}
                >
                  我的
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.phoneHeaderMainRow}>
            <Text
              style={[
                styles.pageTitleEn,
                {
                  color: colors.textPrimary,
                  fontSize: scaledFont(27, fontScale),
                  lineHeight: scaledFont(34, fontScale),
                },
              ]}
              numberOfLines={1}
            >
              MUSIC
            </Text>

            <View style={styles.headerSubActions}>
              <Pressable
                onPress={() => router.push('/album-wall')}
                accessibilityLabel="打开动态专辑墙"
                style={({ pressed }) => [
                  styles.menuTriggerCompact,
                  pressed && {
                    backgroundColor: colors.accentSoft,
                  },
                  pressed && styles.menuTriggerPressed,
                ]}
              >
                <Ionicons
                  name="grid-outline"
                  size={19}
                  color={colors.textSecondary}
                />
              </Pressable>

              <Pressable
                onHoverIn={() => setMenuHovered(true)}
                onHoverOut={() => setMenuHovered(false)}
                onPress={() => (menuOpen ? closeMenu() : openMenu())}
                accessibilityLabel="更多功能"
                style={({ pressed }) => [
                  styles.menuTriggerCompact,
                  (menuOpen || menuHovered || pressed) && {
                    backgroundColor: colors.accentSoft,
                  },
                  pressed && styles.menuTriggerPressed,
                ]}
              >
                <Ionicons
                  name="ellipsis-horizontal"
                  size={20}
                  color={menuOpen || menuHovered ? colors.accent : colors.textSecondary}
                />
              </Pressable>

              {!showPlatformSwitcher ? (
                <Pressable
                  onPress={() => router.push('/settings')}
                  accessibilityLabel="我的与账号登录"
                  style={({ pressed }) => [
                    styles.mineEntryPill,
                    {
                      backgroundColor:
                        connectedPlatforms.length === 0
                          ? colors.accentSoft
                          : colors.surfaceMuted,
                    },
                    pressed && styles.menuTriggerPressed,
                  ]}
                >
                  <Ionicons
                    name="person-circle-outline"
                    size={17}
                    color={
                      connectedPlatforms.length === 0
                        ? colors.accent
                        : colors.textPrimary
                    }
                  />
                  <Text
                    style={[
                      styles.mineEntryText,
                      {
                        color:
                          connectedPlatforms.length === 0
                            ? colors.accent
                            : colors.textPrimary,
                      },
                    ]}
                  >
                    我的
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      )}

      {errors.length > 0 ? (
        <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}>
          <Ionicons name="warning-outline" size={16} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>
            部分音源同步异常：{errors.map((e) => `${e.pluginId}(${e.error})`).join('；')}
          </Text>
        </View>
      ) : null}

      <LayeredHeroDeck
        activeSelection={activeHeroSelection}
        shelves={customShelves}
        items={heroItems}
        loading={heroLoading}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        isWide={useTwoColumns}
        isPhone={isPhone}
        canBrowseCarousel={canBrowseHeroCarousel}
        canCreateShelf={customShelves.length < 12}
        isPlatformConnected={isActivePlatformConnected}
        activePlatformLabel={activePlatformLabel}
        onSelectMode={(nextSel) => void setActiveHeroSelection(nextSel)}
        onCreateShelf={() => void createCustomShelf()}
        onSelectItem={(item) => {
          if (item.kind === 'album' && item.tracks.length > 1) {
            void playQueue(item.tracks, 0);
            router.push('/player');
            return;
          }
          const contextQueue: MusicItem[] = isFavoriteHero
            ? favoriteTracks
            : customFlatTracks;
          void playTrack(
            item.primaryTrack,
            contextQueue.length > 0 ? contextQueue : item.tracks
          );
          router.push('/player');
        }}
        onOpenPlayer={() => router.push('/player')}
        onOpenBrowseCarousel={() => {
          if (!isFavoriteHero && activeCustomShelf) {
            router.push({
              pathname: '/playlist/[id]',
              params: {
                id: activeCustomShelf.id,
                pluginId: CUSTOM_HERO_PLUGIN_ID,
                name: activeCustomShelf.name,
                coverUrl: activeCustomShelf.entries[0]?.coverUrl ?? '',
              },
            });
            return;
          }
          if (favoritePlaylist) openPlaylist(favoritePlaylist);
        }}
        onOpenCustomManager={() => setCustomManagerVisible(true)}
        onOpenSettings={() => router.push('/settings')}
        onRefreshFavorite={() => {
          void (async () => {
            await fetchPlaylists();
            const latestFav = useLibraryStore
              .getState()
              .playlists.find(
                (p) =>
                  p.category === 'favorite' &&
                  (!showPlatformSwitcher || p.pluginId === effectivePlatform)
              );
            if (latestFav) {
              await fetchPlaylistTracks(latestFav.pluginId, latestFav.id, true);
            }
          })();
        }}
      />

      <HomeDiscoveryStrip
        showQq={showQqDiscoveryStrip}
        showNetease={showNeteaseDiscoveryStrip}
        showKugou={showKugouDiscoveryStrip}
        isTablet={isTablet}
        todayDateLabel={todayDateLabel}
        onOpenQqDaily30={openQqDaily30}
        onOpenQqDailySwipe={() => router.push('/daily-swipe')}
        onOpenNeteaseDaily30={openNeteaseDaily30}
        onOpenNeteaseDailySwipe={() =>
          router.push({
            pathname: '/daily-swipe',
            params: { pluginId: NETEASE_DIRECT_PLUGIN_ID, mode: 'swipe' },
          })
        }
        onOpenNeteaseHeart={openNeteaseHeartRecommend}
        onOpenNeteaseHeartSwipe={() =>
          router.push({
            pathname: '/daily-swipe',
            params: { pluginId: NETEASE_DIRECT_PLUGIN_ID, mode: 'heart' },
          })
        }
        onOpenKugouDaily30={openKugouDaily30}
        onOpenKugouDailySwipe={() =>
          router.push({
            pathname: '/daily-swipe',
            params: { pluginId: KUGOU_DIRECT_PLUGIN_ID, mode: 'swipe' },
          })
        }
      />

      {/* 横放可滑动飞出 3D 专辑堆 #1：最近播放（带一键横滑开关，可切换轻量列表） */}
      {recentPlayedTracks.length > 0 ? (
        <View style={styles.sectionBlock}>
          {homeShelfViewModes.recent === 'rack' ? (
            <HorizontalAlbumRack
              title="最近播放"
              enLabel="RECENT"
              tracks={recentPlayedTracks}
              totalCount={recentPlayedTracks.length}
              primaryCtaLabel="立即播放"
              secondaryCtaLabel="3D 选歌"
              headerExtra={
                <Pressable
                  onPress={() => void setHomeShelfViewMode('recent', 'grid')}
                  style={({ pressed }) => [
                    styles.rackSwitchPill,
                    { backgroundColor: colors.accentSoft },
                    pressed && { opacity: 0.8 },
                  ]}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: true }}
                  accessibilityLabel="关闭最近播放横向滑动专辑面"
                >
                  <Ionicons name="layers-outline" size={12} color={colors.accent} />
                  <Text style={[styles.rackSwitchLabel, { color: colors.accent }]}>
                    横滑
                  </Text>
                  <View
                    style={[
                      styles.rackSwitchTrack,
                      { backgroundColor: colors.accent },
                    ]}
                  >
                    <View style={[styles.rackSwitchThumb, styles.rackSwitchThumbOn]} />
                  </View>
                </Pressable>
              }
              onPlayTrack={(idx) => {
                void playQueue(recentPlayedTracks, idx);
                router.push('/player');
              }}
              onOpenAll={openRecentPlayed}
            />
          ) : (
            <>
              <View style={commonStyles.sectionHeader}>
                <View style={styles.sectionTitleInlineRow}>
                  <Text
                    style={[
                      commonStyles.sectionTitle,
                      {
                        color: colors.textPrimary,
                        fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                        lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                      },
                    ]}
                  >
                    最近播放
                  </Text>
                  <View
                    style={[
                      styles.inlineCountPill,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={[
                        styles.inlineCountText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {recentPlayedTracks.length} 首
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.sectionTitleEn,
                      {
                        color: colors.textPrimary,
                        fontSize: scaledFont(16, fontScale),
                        lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                      },
                    ]}
                  >
                    RECENT
                  </Text>
                </View>

                <View style={styles.sectionHeaderRightRow}>
                  <Pressable
                    onPress={() => void setHomeShelfViewMode('recent', 'rack')}
                    style={({ pressed }) => [
                      styles.rackSwitchPill,
                      { backgroundColor: colors.surfaceMuted },
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: false }}
                    accessibilityLabel="开启最近播放横向滑动专辑面"
                  >
                    <Ionicons
                      name="layers-outline"
                      size={12}
                      color={colors.textMuted}
                    />
                    <Text
                      style={[styles.rackSwitchLabel, { color: colors.textSecondary }]}
                    >
                      横滑
                    </Text>
                    <View
                      style={[
                        styles.rackSwitchTrack,
                        { backgroundColor: 'rgba(148, 163, 184, 0.36)' },
                      ]}
                    >
                      <View style={styles.rackSwitchThumb} />
                    </View>
                  </Pressable>
                  <Pressable
                    onPress={openRecentPlayed}
                    style={[
                      styles.compactAllBtn,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={[
                        styles.compactAllText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      全部
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={13}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </View>

              <View
                style={[
                  styles.recentCompactCard,
                  {
                    backgroundColor: colors.isDark
                      ? 'rgba(16, 21, 34, 0.56)'
                      : 'rgba(255, 255, 255, 0.68)',
                  },
                ]}
              >
                {recentPlayedTracks.slice(0, 4).map((track, idx) => (
                  <Pressable
                    key={`recent-compact-${track.pluginId}-${track.id}-${idx}`}
                    onPress={() => {
                      void playQueue(recentPlayedTracks, idx);
                      router.push('/player');
                    }}
                    style={({ pressed }) => [
                      styles.recentCompactRow,
                      pressed && { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <CoverArtwork
                      uri={track.coverUrl}
                      size={40}
                      borderRadius={8}
                      dark={colors.isDark}
                    />
                    <View style={styles.recentCompactMeta}>
                      <Text
                        style={[
                          styles.recentCompactTitle,
                          {
                            color: colors.textPrimary,
                            fontSize: scaledFont(13.5, fontScale),
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {track.title}
                      </Text>
                      <Text
                        style={[
                          styles.recentCompactSub,
                          {
                            color: colors.textMuted,
                            fontSize: scaledFont(11.5, fontScale),
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {track.artist}
                      </Text>
                    </View>
                    <Ionicons
                      name="play-circle-outline"
                      size={20}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      ) : null}

      {visiblePlaylists.length === 0 && !loadingPlaylists ? (
        <View style={[commonStyles.emptyState, styles.emptyStateFlat]}>
          <Ionicons name="albums-outline" size={34} color={colors.textMuted} />
          <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
            暂无可展示的歌单
          </Text>
          <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
            请前往「插件与设置」扫码登录 QQ 音乐、网易云音乐或酷狗音乐，或通过右上角菜单导入本地音乐
          </Text>
        </View>
      ) : (
        <>
          {/* 横放可滑动飞出 3D 专辑堆 #2：我喜欢（带一键横滑开关，可切换轻量歌单卡片） */}
          {grouped.favorite.length > 0 ? (
            homeShelfViewModes.favorite === 'rack' && favoriteTracks.length > 0 ? (
              <View style={styles.sectionBlock}>
                <HorizontalAlbumRack
                  title="我喜欢"
                  enLabel="FAVORITES"
                  tracks={favoriteTracks}
                  totalCount={favoritePlaylist?.trackCount ?? favoriteTracks.length}
                  primaryCtaLabel="立即播放"
                  secondaryCtaLabel="3D 选歌"
                  headerExtra={
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('favorite', 'grid')}
                      style={({ pressed }) => [
                        styles.rackSwitchPill,
                        { backgroundColor: colors.accentSoft },
                        pressed && { opacity: 0.8 },
                      ]}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: true }}
                      accessibilityLabel="关闭我喜欢横向滑动专辑面"
                    >
                      <Ionicons name="layers-outline" size={12} color={colors.accent} />
                      <Text style={[styles.rackSwitchLabel, { color: colors.accent }]}>
                        横滑
                      </Text>
                      <View
                        style={[
                          styles.rackSwitchTrack,
                          { backgroundColor: colors.accent },
                        ]}
                      >
                        <View
                          style={[styles.rackSwitchThumb, styles.rackSwitchThumbOn]}
                        />
                      </View>
                    </Pressable>
                  }
                  onPlayTrack={(idx) => {
                    void playQueue(favoriteTracks, idx);
                    router.push('/player');
                  }}
                  onOpenAll={
                    favoritePlaylist ? () => openPlaylist(favoritePlaylist) : undefined
                  }
                />
              </View>
            ) : (
              <View style={styles.sectionBlock}>
                <View style={commonStyles.sectionHeader}>
                  <View style={styles.sectionTitleInlineRow}>
                    <Text
                      style={[
                        commonStyles.sectionTitle,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      我喜欢
                    </Text>
                    <Text
                      style={[
                        styles.sectionTitleEn,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(18, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      FAVORITES
                    </Text>
                  </View>
                  <View style={styles.sectionHeaderRightRow}>
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('favorite', 'rack')}
                      style={({ pressed }) => [
                        styles.rackSwitchPill,
                        { backgroundColor: colors.surfaceMuted },
                        pressed && { opacity: 0.8 },
                      ]}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: false }}
                      accessibilityLabel="开启我喜欢横向滑动专辑面"
                    >
                      <Ionicons
                        name="layers-outline"
                        size={12}
                        color={colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.rackSwitchLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        横滑
                      </Text>
                      <View
                        style={[
                          styles.rackSwitchTrack,
                          { backgroundColor: 'rgba(148, 163, 184, 0.36)' },
                        ]}
                      >
                        <View style={styles.rackSwitchThumb} />
                      </View>
                    </Pressable>
                    <Text style={[styles.countText, { color: colors.textMuted }]}>
                      {grouped.favorite.length}
                    </Text>
                  </View>
                </View>

                <View style={styles.grid}>
                  {grouped.favorite.map((playlist) => {
                    const fallbackCover =
                      playlist.coverUrl ||
                      favoriteTracks.find((t) => Boolean(t.coverUrl))?.coverUrl;
                    const resolvedPlaylist = fallbackCover
                      ? { ...playlist, coverUrl: fallbackCover }
                      : playlist;
                    return (
                      <View
                        key={`${playlist.pluginId}-${playlist.id}`}
                        style={styles.gridItemFull}
                      >
                        <PlaylistCard
                          playlist={resolvedPlaylist}
                          pluginName={pluginNameMap[playlist.pluginId]}
                          compact={!isTablet}
                          onPress={() => openPlaylist(resolvedPlaylist)}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            )
          ) : null}

          {/* 自建歌单区：支持【网格 / 3D 唱片堆】一键切换并持久化记住 */}
          {grouped.created.length > 0 ? (
            <View style={styles.sectionBlock}>
              {homeShelfViewModes.created === 'rack' ? (
                <HorizontalPlaylistRack
                  title="自建歌单"
                  enLabel="PLAYLISTS"
                  playlists={grouped.created}
                  unitLabel="个"
                  headerExtra={
                    <View
                      style={[
                        styles.viewToggleGroup,
                        { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <Pressable
                        onPress={() => void setHomeShelfViewMode('created', 'grid')}
                        style={styles.viewToggleBtn}
                        accessibilityLabel="切换为网格视图"
                      >
                        <Ionicons name="grid-outline" size={13} color={colors.textMuted} />
                      </Pressable>
                      <Pressable
                        onPress={() => void setHomeShelfViewMode('created', 'rack')}
                        style={[
                          styles.viewToggleBtn,
                          { backgroundColor: colors.accent },
                        ]}
                        accessibilityLabel="3D 唱片堆视图"
                      >
                        <Ionicons
                          name="layers-outline"
                          size={13}
                          color={colors.accentForeground}
                        />
                      </Pressable>
                    </View>
                  }
                  onOpenPlaylist={openPlaylist}
                  onOpenAll={() => openDrawer('created')}
                />
              ) : (
                <>
                  <View style={commonStyles.sectionHeader}>
                    <View style={styles.sectionTitleInlineRow}>
                      <Text
                        style={[
                          commonStyles.sectionTitle,
                          {
                            color: colors.textPrimary,
                            fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                            lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                          },
                        ]}
                      >
                        自建歌单
                      </Text>
                      <Text
                        style={[
                          styles.sectionTitleEn,
                          {
                            color: colors.textPrimary,
                            fontSize: scaledFont(18, fontScale),
                            lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                          },
                        ]}
                      >
                        PLAYLISTS
                      </Text>
                    </View>
                    <View style={styles.sectionHeaderRightRow}>
                      <View
                        style={[
                          styles.viewToggleGroup,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('created', 'grid')}
                          style={[
                            styles.viewToggleBtn,
                            { backgroundColor: colors.accent },
                          ]}
                          accessibilityLabel="网格视图"
                        >
                          <Ionicons
                            name="grid-outline"
                            size={13}
                            color={colors.accentForeground}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('created', 'rack')}
                          style={styles.viewToggleBtn}
                          accessibilityLabel="切换为 3D 唱片堆视图"
                        >
                          <Ionicons
                            name="layers-outline"
                            size={13}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>
                      {grouped.created.length > 4 ? (
                        <Pressable
                          onPress={() => openDrawer('created')}
                          style={styles.expandAllBtn}
                        >
                          <Text style={[styles.expandAllText, { color: colors.accent }]}>
                            全部 {grouped.created.length}
                          </Text>
                          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                        </Pressable>
                      ) : (
                        <Text style={[styles.countText, { color: colors.textMuted }]}>
                          {grouped.created.length}
                        </Text>
                      )}
                    </View>
                  </View>

                  <View style={[styles.grid, useTwoColumns && styles.gridTwoCol]}>
                    {grouped.created.slice(0, 4).map((playlist) => (
                      <View
                        key={`${playlist.pluginId}-${playlist.id}`}
                        style={useTwoColumns ? styles.gridItemHalf : styles.gridItemFull}
                      >
                        <PlaylistCard
                          playlist={playlist}
                          pluginName={pluginNameMap[playlist.pluginId]}
                          compact={!isTablet}
                          onPress={() => openPlaylist(playlist)}
                        />
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
          ) : null}

          {/* 「收藏歌单」：支持【网格 / 3D 唱片堆】一键切换并持久化记住 */}
          <View style={styles.sectionBlock}>
            {homeShelfViewModes.collected === 'rack' && grouped.collected.length > 0 ? (
              <HorizontalPlaylistRack
                title="收藏歌单"
                enLabel="COLLECTED"
                playlists={grouped.collected}
                unitLabel="个"
                headerExtra={
                  <View
                    style={[
                      styles.viewToggleGroup,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('collected', 'grid')}
                      style={styles.viewToggleBtn}
                      accessibilityLabel="切换为收纳夹视图"
                    >
                      <Ionicons name="grid-outline" size={13} color={colors.textMuted} />
                    </Pressable>
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('collected', 'rack')}
                      style={[
                        styles.viewToggleBtn,
                        { backgroundColor: colors.accent },
                      ]}
                      accessibilityLabel="3D 唱片堆视图"
                    >
                      <Ionicons
                        name="layers-outline"
                        size={13}
                        color={colors.accentForeground}
                      />
                    </Pressable>
                  </View>
                }
                onOpenPlaylist={openPlaylist}
                onOpenAll={() => openDrawer('collected')}
              />
            ) : (
              <>
                <View style={commonStyles.sectionHeader}>
                  <View style={styles.sectionTitleInlineRow}>
                    <Text
                      style={[
                        commonStyles.sectionTitle,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      收藏歌单
                    </Text>
                    <Text
                      style={[
                        styles.sectionTitleEn,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(18, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      COLLECTED
                    </Text>
                  </View>
                  <View style={styles.sectionHeaderRightRow}>
                    {grouped.collected.length > 0 ? (
                      <View
                        style={[
                          styles.viewToggleGroup,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('collected', 'grid')}
                          style={[
                            styles.viewToggleBtn,
                            { backgroundColor: colors.accent },
                          ]}
                          accessibilityLabel="收纳夹视图"
                        >
                          <Ionicons
                            name="grid-outline"
                            size={13}
                            color={colors.accentForeground}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('collected', 'rack')}
                          style={styles.viewToggleBtn}
                          accessibilityLabel="切换为 3D 唱片堆视图"
                        >
                          <Ionicons
                            name="layers-outline"
                            size={13}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>
                    ) : null}
                    <Text style={[styles.countText, { color: colors.textMuted }]}>
                      {grouped.collected.length}
                    </Text>
                  </View>
                </View>

                {(() => {
                  const items = grouped.collected;
                  const previewCovers = items
                    .map((p) => p.coverUrl)
                    .filter(Boolean)
                    .slice(0, 4) as string[];
                  const previewNames = items
                    .slice(0, 4)
                    .map((p) => p.name)
                    .join(' · ');

                  return (
                    <Pressable
                      onPress={() => openDrawer('collected')}
                      style={({ pressed }) => [
                        styles.framelessFolderRow,
                        pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
                      ]}
                    >
                      <View style={styles.folderMosaic}>
                        {previewCovers.length > 0 ? (
                          <View style={styles.mosaicGrid}>
                            {[0, 1, 2, 3].map((slotIdx) => (
                              <CoverArtwork
                                key={slotIdx}
                                uri={previewCovers[slotIdx] || previewCovers[0]}
                                size={36}
                                borderRadius={6}
                                dark={colors.isDark}
                              />
                            ))}
                          </View>
                        ) : (
                          <View
                            style={[
                              styles.folderIconFallback,
                              { backgroundColor: colors.accentSoft },
                            ]}
                          >
                            <Ionicons name="albums-outline" size={28} color={colors.accent} />
                          </View>
                        )}
                      </View>

                      <View style={styles.folderMeta}>
                        <View style={styles.folderTitleRow}>
                          <Text style={[styles.folderTitle, { color: colors.textPrimary }]}>
                            收藏歌单收纳夹
                          </Text>
                          <Text style={[styles.folderCountInline, { color: colors.accent }]}>
                            {items.length} 个歌单
                          </Text>
                        </View>
                        <Text
                          style={[styles.folderPreview, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {previewNames || '登录 QQ 音乐、网易云音乐或酷狗音乐后将自动同步收藏歌单'}
                        </Text>
                      </View>

                      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                    </Pressable>
                  );
                })()}
              </>
            )}
          </View>

          {/* 「收藏专辑」：支持【网格 / 3D 唱片堆】一键切换并持久化记住 */}
          <View style={styles.sectionBlock}>
            {homeShelfViewModes.album === 'rack' && grouped.album.length > 0 ? (
              <HorizontalPlaylistRack
                title="收藏专辑"
                enLabel="ALBUMS"
                playlists={grouped.album}
                unitLabel="张"
                headerExtra={
                  <View
                    style={[
                      styles.viewToggleGroup,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('album', 'grid')}
                      style={styles.viewToggleBtn}
                      accessibilityLabel="切换为收纳夹视图"
                    >
                      <Ionicons name="grid-outline" size={13} color={colors.textMuted} />
                    </Pressable>
                    <Pressable
                      onPress={() => void setHomeShelfViewMode('album', 'rack')}
                      style={[
                        styles.viewToggleBtn,
                        { backgroundColor: colors.accent },
                      ]}
                      accessibilityLabel="3D 唱片堆视图"
                    >
                      <Ionicons
                        name="layers-outline"
                        size={13}
                        color={colors.accentForeground}
                      />
                    </Pressable>
                  </View>
                }
                onOpenPlaylist={openPlaylist}
                onOpenAll={() => openDrawer('album')}
              />
            ) : (
              <>
                <View style={commonStyles.sectionHeader}>
                  <View style={styles.sectionTitleInlineRow}>
                    <Text
                      style={[
                        commonStyles.sectionTitle,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      收藏专辑
                    </Text>
                    <Text
                      style={[
                        styles.sectionTitleEn,
                        {
                          color: colors.textPrimary,
                          fontSize: scaledFont(18, fontScale),
                          lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
                        },
                      ]}
                    >
                      ALBUMS
                    </Text>
                  </View>
                  <View style={styles.sectionHeaderRightRow}>
                    {grouped.album.length > 0 ? (
                      <View
                        style={[
                          styles.viewToggleGroup,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('album', 'grid')}
                          style={[
                            styles.viewToggleBtn,
                            { backgroundColor: colors.accent },
                          ]}
                          accessibilityLabel="收纳夹视图"
                        >
                          <Ionicons
                            name="grid-outline"
                            size={13}
                            color={colors.accentForeground}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => void setHomeShelfViewMode('album', 'rack')}
                          style={styles.viewToggleBtn}
                          accessibilityLabel="切换为 3D 唱片堆视图"
                        >
                          <Ionicons
                            name="layers-outline"
                            size={13}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>
                    ) : null}
                    <Text style={[styles.countText, { color: colors.textMuted }]}>
                      {grouped.album.length}
                    </Text>
                  </View>
                </View>

                {(() => {
                  const items = grouped.album;
                  const previewCovers = items
                    .map((p) => p.coverUrl)
                    .filter(Boolean)
                    .slice(0, 4) as string[];
                  const previewNames = items
                    .slice(0, 4)
                    .map((p) => p.name)
                    .join(' · ');

                  return (
                    <Pressable
                      onPress={() => openDrawer('album')}
                      style={({ pressed }) => [
                        styles.framelessFolderRow,
                        pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
                      ]}
                    >
                      <View style={styles.folderMosaic}>
                        {previewCovers.length > 0 ? (
                          <View style={styles.mosaicGrid}>
                            {[0, 1, 2, 3].map((slotIdx) => (
                              <CoverArtwork
                                key={slotIdx}
                                uri={previewCovers[slotIdx] || previewCovers[0]}
                                size={36}
                                borderRadius={6}
                                dark={colors.isDark}
                              />
                            ))}
                          </View>
                        ) : (
                          <View
                            style={[
                              styles.folderIconFallback,
                              { backgroundColor: colors.accentSoft },
                            ]}
                          >
                            <Ionicons name="disc-outline" size={28} color={colors.accent} />
                          </View>
                        )}
                      </View>

                      <View style={styles.folderMeta}>
                        <View style={styles.folderTitleRow}>
                          <Text style={[styles.folderTitle, { color: colors.textPrimary }]}>
                            收藏专辑收纳夹
                          </Text>
                          <Text style={[styles.folderCountInline, { color: colors.accent }]}>
                            {items.length} 张专辑
                          </Text>
                        </View>
                        <Text
                          style={[styles.folderPreview, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {previewNames || '登录 QQ 音乐、网易云音乐或酷狗音乐后将自动同步收藏专辑'}
                        </Text>
                      </View>

                      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                    </Pressable>
                  );
                })()}
              </>
            )}
          </View>
        </>
      )}

      {/* 歌单分类收纳页：纯原生驱动弹簧过冲回弹动画 + 虚拟化 FlatList */}
      <Modal
        visible={drawerCategory !== null}
        transparent
        animationType="none"
        onRequestClose={() => closeDrawer()}
      >
        <Animated.View
          style={[styles.drawerBackdrop, { opacity: drawerBackdropAnim }]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeDrawer()}
          />
          <Animated.View
            style={[
              styles.drawerSheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: colors.specularEdge,
                paddingBottom: insets.bottom + theme.spacing.lg,
                transform: [{ translateY: drawerTranslateY }],
              },
            ]}
          >
            <View style={styles.drawerHandle} />
            <View style={styles.drawerHeader}>
              <View>
                <Text style={[styles.drawerTitle, { color: colors.textPrimary }]}>
                  {CATEGORY_SECTIONS.find((s) => s.key === drawerCategory)?.title ?? '歌单收纳'}
                </Text>
                <Text style={[styles.drawerSub, { color: colors.textMuted }]}>
                  共 {drawerCategory ? grouped[drawerCategory].length : 0}{' '}
                  {drawerCategory === 'album' ? '张专辑' : '个歌单'}
                </Text>
              </View>
              <Pressable
                onPress={() => closeDrawer()}
                hitSlop={10}
                style={[styles.drawerCloseBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            {drawerCategory && grouped[drawerCategory].length > 0 ? (
              <FlatList
                data={grouped[drawerCategory]}
                keyExtractor={(item) => `${item.pluginId}-${item.id}`}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.drawerListContent}
                initialNumToRender={10}
                maxToRenderPerBatch={10}
                windowSize={7}
                removeClippedSubviews
                renderItem={({ item }) => (
                  <PlaylistCard
                    playlist={item}
                    pluginName={pluginNameMap[item.pluginId]}
                    compact={!isTablet}
                    onPress={() => {
                      closeDrawer(() => openPlaylist(item));
                    }}
                  />
                )}
              />
            ) : (
              <View style={styles.emptySectionFlat}>
                <Text style={[styles.emptySectionText, { color: colors.textMuted }]}>
                  该收纳夹暂无内容，登录 QQ 音乐、网易云音乐或酷狗音乐后将自动同步
                </Text>
              </View>
            )}
          </Animated.View>
        </Animated.View>
      </Modal>

      {/* 右上角收纳弹出框 */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="none"
        onRequestClose={() => closeMenu()}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => closeMenu()}>
          <Animated.View
            style={[
              styles.menuPopover,
              {
                top: insets.top + (isTablet ? 68 : showPlatformSwitcher ? 96 : 60),
                right: insets.right + (isTablet ? theme.spacing.xl : 16),
                backgroundColor: colors.surfaceElevated,
                opacity: menuAnim,
                transform: [
                  {
                    translateY: menuAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-10, 0],
                    }),
                  },
                  {
                    scale: menuAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.92, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            {menuActions.map((action) => (
              <Pressable
                key={action.key}
                onPress={action.onPress}
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: colors.accentSoft },
                ]}
              >
                <View style={styles.menuRowLeft}>
                  {action.dotColor ? (
                    <View
                      style={[
                        styles.menuColorDot,
                        { backgroundColor: action.dotColor },
                      ]}
                    />
                  ) : action.icon ? (
                    <Ionicons
                      name={action.icon}
                      size={18}
                      color={colors.textSecondary}
                    />
                  ) : null}
                  <Text style={[styles.menuRowLabel, { color: colors.textPrimary }]}>
                    {action.label}
                  </Text>
                </View>
                {action.hint ? (
                  <Text style={[styles.menuRowHint, { color: colors.textMuted }]}>
                    {action.hint}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </Animated.View>
        </Pressable>
      </Modal>

      {sleepModalVisible ? (
        <SleepTimerModal
          visible
          onClose={() => setSleepModalVisible(false)}
        />
      ) : null}

      {customManagerVisible ? (
        <CustomHeroManagerModal
          visible
          shelfId={activeCustomShelf?.id ?? customShelves[0]?.id ?? null}
          playlists={playlists}
          onClose={() => setCustomManagerVisible(false)}
          onPlayEntry={(entry: CustomHeroEntry) => {
            if (entry.kind === 'album' && entry.tracks.length > 1) {
              void playQueue(entry.tracks, 0);
            } else {
              void playTrack(
                entry.primaryTrack,
                customFlatTracks.length > 0 ? customFlatTracks : entry.tracks
              );
            }
            router.push('/player');
          }}
          onOpenLocalImport={() => setLocalImportVisible(true)}
        />
      ) : null}

      {localImportVisible ? (
        <LocalImportModal
          visible
          onClose={() => setLocalImportVisible(false)}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xxl + 12,
    gap: theme.spacing.xl,
    maxWidth: theme.layout.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  scrollContentCompact: {
    paddingHorizontal: 16,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  phoneHeaderWrap: {
    gap: 10,
  },
  phoneHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  phoneHeaderMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  platformSwitcherCompact: {
    marginBottom: 0,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  pageTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 10,
  },
  pageTitle: {
    ...theme.typography.display,
  },
  pageTitleEn: {
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 38,
    letterSpacing: 1.2,
  },
  pageSubtitle: {
    ...theme.typography.caption,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerRightActionsCompact: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 6,
  },
  headerSubActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  menuTrigger: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTriggerCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mineEntryPill: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mineEntryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  menuTriggerPressed: {
    transform: [{ scale: 0.94 }],
  },
  menuBackdrop: {
    flex: 1,
  },
  menuPopover: {
    position: 'absolute',
    minWidth: 210,
    borderRadius: theme.radius.lg,
    paddingVertical: 8,
    paddingHorizontal: 6,
    gap: 2,
    ...theme.shadows.float,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
  },
  menuRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  menuColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginHorizontal: 3,
  },
  menuRowLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  menuRowHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
  },
  errorText: {
    flex: 1,
    ...theme.typography.caption,
  },
  emptyStateFlat: {
    paddingVertical: theme.spacing.xxl,
  },
  sectionBlock: {
    gap: theme.spacing.xs,
  },
  sectionTitleInlineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  sectionTitleEn: {
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: theme.spacing.md,
  },
  sectionSubtitle: {
    ...theme.typography.caption,
  },
  countText: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
  },
  grid: {
    gap: theme.spacing.xs,
  },
  gridTwoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.md,
  },
  gridItemFull: {
    width: '100%',
  },
  gridItemHalf: {
    width: '48.8%',
  },
  emptySectionFlat: {
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xs,
  },
  emptySectionText: {
    ...theme.typography.caption,
  },
  framelessFolderRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
  },
  folderCountInline: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  folderMosaic: {
    width: 76,
    height: 76,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
  },
  mosaicGrid: {
    width: 76,
    height: 76,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  folderIconFallback: {
    width: 76,
    height: 76,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderMeta: {
    flex: 1,
    gap: 6,
  },
  folderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  folderTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  folderBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  folderBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  folderPreview: {
    ...theme.typography.caption,
  },
  expandAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  expandAllText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sectionHeaderRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: theme.radius.pill,
    gap: 2,
  },
  viewToggleBtn: {
    width: 26,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 14, 0.56)',
    justifyContent: 'flex-end',
  },
  drawerSheet: {
    maxHeight: '82%',
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  drawerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.36)',
    alignSelf: 'center',
    marginBottom: 4,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  drawerSub: {
    ...theme.typography.caption,
    marginTop: 2,
  },
  drawerCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerListContent: {
    gap: theme.spacing.xs,
    paddingBottom: theme.spacing.lg,
  },
  platformSwitcher: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    padding: 3,
    borderRadius: theme.radius.pill,
    marginBottom: 8,
    gap: 2,
  },
  platformTab: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  platformTabText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  rackSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  rackSwitchLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rackSwitchTrack: {
    width: 24,
    height: 14,
    borderRadius: 7,
    padding: 2,
    justifyContent: 'center',
  },
  rackSwitchThumb: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
  },
  rackSwitchThumbOn: {
    alignSelf: 'flex-end',
  },
  inlineCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  inlineCountText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  compactAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  compactAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  recentCompactCard: {
    borderRadius: 18,
    padding: 8,
    gap: 4,
  },
  recentCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
  },
  recentCompactMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  recentCompactTitle: {
    fontWeight: '600',
  },
  recentCompactSub: {
    fontWeight: '500',
  },
});

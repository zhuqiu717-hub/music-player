import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { LayeredHeroDeck } from '@/components/music/LayeredHeroDeck';
import { LocalImportModal } from '@/components/music/LocalImportModal';
import { PlaylistCard } from '@/components/music/PlaylistCard';
import { useResponsive } from '@/hooks/useResponsive';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { commonStyles } from '@/theme/commonStyles';
import { THEME_PALETTES } from '@/theme/palettes';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PlaylistItem } from '@/types/plugin';

const CATEGORY_SECTIONS: Array<{
  key: PlaylistItem['category'];
  title: string;
  subtitle: string;
}> = [
  { key: 'favorite', title: '我喜欢', subtitle: '直读账号收藏与测试曲库' },
  { key: 'created', title: '自建歌单', subtitle: '按情境整理的个人精选' },
  { key: 'collected', title: '收藏歌单', subtitle: '来自外接平台的关注歌单' },
];

export default function LibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, isTablet } = useResponsive();
  const { paletteId, colors, setThemePalette } = useAppTheme();
  const [localImportVisible, setLocalImportVisible] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuHovered, setMenuHovered] = useState(false);
  const menuAnim = useRef(new Animated.Value(0)).current;

  const playlists = useLibraryStore((s) => s.playlists);
  const tracksByKey = useLibraryStore((s) => s.tracksByKey);
  const loadingPlaylists = useLibraryStore((s) => s.loadingPlaylists);
  const errors = useLibraryStore((s) => s.errors);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);

  const plugins = usePluginStore((s) => s.plugins);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const primaryPlaylist = playlists[0];
  useEffect(() => {
    if (primaryPlaylist) {
      void fetchPlaylistTracks(primaryPlaylist.pluginId, primaryPlaylist.id);
    }
  }, [primaryPlaylist, fetchPlaylistTracks]);

  const featuredTracks = useMemo(() => {
    if (!primaryPlaylist) return [];
    return tracksByKey[buildPlaylistKey(primaryPlaylist.pluginId, primaryPlaylist.id)] ?? [];
  }, [primaryPlaylist, tracksByKey]);

  const pluginNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    plugins.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [plugins]);

  const grouped = useMemo(() => {
    const map: Record<PlaylistItem['category'], PlaylistItem[]> = {
      favorite: [],
      created: [],
      collected: [],
    };
    playlists.forEach((pl) => {
      if (map[pl.category]) {
        map[pl.category].push(pl);
      }
    });
    return map;
  }, [playlists]);

  const useTwoColumns = isTablet && width >= 840;
  const activePaletteMeta = THEME_PALETTES.find((p) => p.id === paletteId);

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

  const cyclePalette = () => {
    const idx = THEME_PALETTES.findIndex((p) => p.id === paletteId);
    const next = THEME_PALETTES[(idx + 1) % THEME_PALETTES.length];
    void setThemePalette(next.id);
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

  const menuActions: Array<{
    key: string;
    label: string;
    hint?: string;
    icon?: keyof typeof Ionicons.glyphMap;
    dotColor?: string;
    onPress: () => void;
  }> = [
    {
      key: 'import',
      label: '导入本地音乐',
      icon: 'folder-open-outline',
      onPress: () => closeMenu(() => setLocalImportVisible(true)),
    },
    {
      key: 'theme',
      label: '切换主题',
      hint: activePaletteMeta?.name,
      dotColor: colors.accent,
      onPress: () => {
        cyclePalette();
      },
    },
    {
      key: 'search',
      label: '搜索音乐',
      icon: 'search-outline',
      onPress: () => closeMenu(() => router.replace('/search')),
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
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={loadingPlaylists}
          onRefresh={() => void fetchPlaylists()}
          tintColor={colors.accent}
        />
      }
    >
      <View style={styles.pageHeader}>
        <View style={styles.titleBlock}>
          <View style={styles.pageTitleRow}>
            <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
              我的音乐
            </Text>
            <Text style={[styles.pageTitleEn, { color: colors.textPrimary }]}>
              MUSIC
            </Text>
          </View>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
            直读已启用音源插件 · 下拉刷新同步歌单
          </Text>
        </View>

        {/* 右上角单个收纳触发按钮：点击弹出 4 项功能收纳框 */}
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
      </View>

      {errors.length > 0 ? (
        <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}>
          <Ionicons name="warning-outline" size={16} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>
            部分音源同步异常：{errors.map((e) => `${e.pluginId}(${e.error})`).join('；')}
          </Text>
        </View>
      ) : null}

      {featuredTracks.length > 0 ? (
        <LayeredHeroDeck
          featuredTracks={featuredTracks}
          currentTrack={currentTrack}
          isPlaying={status === 'playing'}
          isWide={useTwoColumns}
          onPlayTrack={(track) => {
            void playTrack(track, featuredTracks);
            router.push('/player');
          }}
          onOpenPlayer={() => router.push('/player')}
          onOpenFeaturedPlaylist={() => {
            if (primaryPlaylist) openPlaylist(primaryPlaylist);
          }}
        />
      ) : null}

      {playlists.length === 0 && !loadingPlaylists ? (
        <View style={[commonStyles.emptyState, styles.emptyStateFlat]}>
          <Ionicons name="albums-outline" size={34} color={colors.textMuted} />
          <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
            暂无可展示的歌单
          </Text>
          <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
            请前往「插件与设置」确认已启用至少一个支持歌单直读的音源插件
          </Text>
        </View>
      ) : (
        CATEGORY_SECTIONS.map((section) => {
          const items = grouped[section.key];
          if (items.length === 0 && section.key !== 'collected') return null;

          // 「我喜欢」或仅 1 项时始终整行连贯铺满右侧全宽，避免只占半屏
          const forceFullRow = section.key === 'favorite' || items.length <= 1;
          const useGridTwoCol = useTwoColumns && !forceFullRow;

          return (
            <View key={section.key} style={styles.sectionBlock}>
              <View style={commonStyles.sectionHeader}>
                <View style={styles.sectionTitleGroup}>
                  <Text style={[commonStyles.sectionTitle, { color: colors.textPrimary }]}>
                    {section.title}
                  </Text>
                  <Text style={[styles.sectionSubtitle, { color: colors.textMuted }]}>
                    {section.subtitle}
                  </Text>
                </View>
                <Text style={[styles.countText, { color: colors.textMuted }]}>
                  {items.length}
                </Text>
              </View>

              {items.length === 0 ? (
                <View style={styles.emptySectionFlat}>
                  <Text style={[styles.emptySectionText, { color: colors.textMuted }]}>
                    当前启用插件暂未返回「{section.title}」，接入 QQ 音乐等外部插件后将自动呈现
                  </Text>
                </View>
              ) : (
                <View style={[styles.grid, useGridTwoCol && styles.gridTwoCol]}>
                  {items.map((playlist) => (
                    <View
                      key={`${playlist.pluginId}-${playlist.id}`}
                      style={useGridTwoCol ? styles.gridItemHalf : styles.gridItemFull}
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
              )}
            </View>
          );
        })
      )}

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
                top: insets.top + 68,
                right: insets.right + theme.spacing.xl,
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

      <LocalImportModal
        visible={localImportVisible}
        onClose={() => setLocalImportVisible(false)}
      />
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
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  titleBlock: {
    gap: 3,
  },
  pageTitleRow: {
    flexDirection: 'row',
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
  menuTrigger: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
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
});

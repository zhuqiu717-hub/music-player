import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FramelessButton } from '@/components/common/FramelessButton';
import { PlaylistCard } from '@/components/music/PlaylistCard';
import {
  TRACK_ROW_COMPACT_HEIGHT,
  TRACK_ROW_HEIGHT,
  TrackRow,
} from '@/components/music/TrackRow';
import { TrackSortBar } from '@/components/music/TrackSortBar';
import { KUGOU_DIRECT_PLUGIN_ID } from '@/core/plugin/kugouDirectPlugin';
import { NETEASE_DIRECT_PLUGIN_ID } from '@/core/plugin/neteaseDirectPlugin';
import { pluginManager } from '@/core/plugin/PluginManager';
import { QQ_DIRECT_PLUGIN_ID } from '@/core/plugin/qqMusicDirectPlugin';
import { useResponsive } from '@/hooks/useResponsive';
import { useScrollMotionFreeze } from '@/hooks/useScrollMotionFreeze';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import {
  buildPlaylistKey,
  buildTrackFavoriteKey,
  supportsRemoteFavorite,
  useLibraryStore,
} from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { commonStyles } from '@/theme/commonStyles';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

const STREAMING_PLUGIN_IDS = new Set<string>([
  QQ_DIRECT_PLUGIN_ID,
  NETEASE_DIRECT_PLUGIN_ID,
  KUGOU_DIRECT_PLUGIN_ID,
]);
import {
  sortTracks,
  type TrackSortDirection,
  type TrackSortMode,
} from '@/utils/trackSort';

const QUICK_KEYWORDS = [
  'Yellow',
  'Young',
  '晴天',
  '卢广仲',
  'Memories...Do Not Open',
];

function SearchListSeparator() {
  return <View style={styles.separator} />;
}

export default function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { isTablet } = useResponsive();
  const listScrollFreeze = useScrollMotionFreeze();
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const searchSeqRef = useRef(0);
  const plugins = usePluginStore((s) => s.plugins);
  const syncFromManager = usePluginStore((s) => s.syncFromManager);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.status === 'playing');
  const playTrack = usePlayerStore((s) => s.playTrack);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const playlists = useLibraryStore((s) => s.playlists);
  const tracksByKey = useLibraryStore((s) => s.tracksByKey);
  const favoriteOverrides = useLibraryStore((s) => s.favoriteOverrides);
  const favoriteBusyMap = useLibraryStore((s) => s.favoriteBusyMap);
  const toggleTrackFavorite = useLibraryStore((s) => s.toggleTrackFavorite);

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
      if (!res.ok && res.message) {
        Alert.alert('收藏失败', res.message);
      }
    },
    [toggleTrackFavorite]
  );

  const accountSlots = useAccountVaultStore((s) => s.slots);

  const connectedStreamingSet = useMemo(() => {
    const set = new Set<string>();
    for (const id of STREAMING_PLUGIN_IDS) {
      if (accountSlots[id]?.loggedIn || playlists.some((pl) => pl.pluginId === id)) {
        set.add(id);
      }
    }
    return set;
  }, [accountSlots, playlists]);

  const enabledPlugins = useMemo(
    () => plugins.filter((p) => p.enabled),
    [plugins]
  );

  // 聚合搜索默认只检索「已登录的流媒体平台 + 本地曲库/自定义插件」，避免未登录平台（如未登录网易云）混入结果点播放报错；
  // 若尚未登录任何流媒体平台，则保留全部已启用音源方便首次试用检索。
  const aggregatePluginIds = useMemo(() => {
    const hasLoggedInStreaming = connectedStreamingSet.size > 0;
    const filtered = enabledPlugins.filter((p) => {
      if (!STREAMING_PLUGIN_IDS.has(p.id)) return true;
      return !hasLoggedInStreaming || connectedStreamingSet.has(p.id);
    });
    return filtered.sort((a, b) => {
      const aConn = connectedStreamingSet.has(a.id) ? 0 : 1;
      const bConn = connectedStreamingSet.has(b.id) ? 0 : 1;
      return aConn - bConn;
    }).map((p) => p.id);
  }, [enabledPlugins, connectedStreamingSet]);

  const orderedFilterPlugins = useMemo(() => {
    return [...enabledPlugins].sort((a, b) => {
      const rank = (id: string) => {
        if (connectedStreamingSet.has(id)) return 0;
        if (!STREAMING_PLUGIN_IDS.has(id)) return 1;
        return 2;
      };
      return rank(a.id) - rank(b.id);
    });
  }, [enabledPlugins, connectedStreamingSet]);

  const pluginNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    plugins.forEach((p) => {
      if (p.id === QQ_DIRECT_PLUGIN_ID) map[p.id] = 'QQ 音乐';
      else if (p.id === NETEASE_DIRECT_PLUGIN_ID) map[p.id] = '网易云音乐';
      else if (p.id === KUGOU_DIRECT_PLUGIN_ID) map[p.id] = '酷狗音乐';
      else map[p.id] = p.name;
    });
    return map;
  }, [plugins]);

  const [selectedPluginId, setSelectedPluginId] = useState<string>('all');
  const [searchMode, setSearchMode] = useState<'song' | 'album'>('song');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MusicItem[]>([]);
  const [albumResults, setAlbumResults] = useState<PlaylistItem[]>([]);
  const [sortMode, setSortMode] = useState<TrackSortMode>('default');
  const [sortDirection, setSortDirection] = useState<TrackSortDirection>('asc');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchErrors, setSearchErrors] = useState<Array<{ pluginId: string; error: string }>>([]);
  const lastAppliedParamRef = useRef<string | null>(null);

  const sortedResults = useMemo(
    () => sortTracks(results, sortMode, sortDirection),
    [results, sortMode, sortDirection]
  );

  const handleSortChange = useCallback(
    (nextMode: TrackSortMode, nextDir: TrackSortDirection) => {
      setSortMode(nextMode);
      setSortDirection(nextDir);
    },
    []
  );

  const runSearch = async (
    keyword = query,
    targetPlugin = selectedPluginId,
    targetMode: 'song' | 'album' = searchMode
  ) => {
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setHasSearched(true);
    setSearchErrors([]);

    if (targetMode === 'album') {
      if (targetPlugin === 'all') {
        const { items, errors } = await pluginManager.searchAllEnabledAlbums(
          keyword,
          1,
          aggregatePluginIds
        );
        syncFromManager();
        if (seq !== searchSeqRef.current) return;
        setAlbumResults(items);
        setSearchErrors(errors);
      } else {
        const res = await pluginManager.safeSearchAlbums(targetPlugin, keyword);
        syncFromManager();
        if (seq !== searchSeqRef.current) return;
        setAlbumResults(res.ok && res.data ? res.data : []);
        setSearchErrors(
          res.ok || !res.error ? [] : [{ pluginId: targetPlugin, error: res.error }]
        );
      }
      setSearching(false);
      return;
    }

    if (targetPlugin === 'all') {
      const { items, errors } = await pluginManager.searchAllEnabled(
        keyword,
        1,
        aggregatePluginIds
      );
      syncFromManager();
      if (seq !== searchSeqRef.current) return;
      setResults(items);
      setSearchErrors(errors);
    } else {
      const res = await pluginManager.safeSearch(targetPlugin, keyword);
      syncFromManager();
      if (seq !== searchSeqRef.current) return;
      setResults(res.ok && res.data ? res.data : []);
      setSearchErrors(
        res.ok || !res.error ? [] : [{ pluginId: targetPlugin, error: res.error }]
      );
    }

    setSearching(false);
  };

  const openAlbumPlaylist = useCallback(
    (album: PlaylistItem) => {
      router.push({
        pathname: '/playlist/[id]',
        params: {
          id: album.id,
          pluginId: album.pluginId,
          name: album.name,
          coverUrl: album.coverUrl ?? '',
          description: album.description ?? '',
        },
      });
    },
    [router]
  );

  const renderAlbumItem = useCallback(
    ({ item }: { item: PlaylistItem }) => (
      <PlaylistCard
        playlist={item}
        pluginName={pluginNameMap[item.pluginId] ?? item.pluginId}
        compact={!isTablet}
        onPress={() => openAlbumPlaylist(item)}
      />
    ),
    [pluginNameMap, isTablet, openAlbumPlaylist]
  );

  useEffect(() => {
    const incoming = typeof params.q === 'string' ? params.q.trim() : '';
    if (!incoming || incoming === lastAppliedParamRef.current) return;
    lastAppliedParamRef.current = incoming;
    setQuery(incoming);
    void runSearch(incoming, selectedPluginId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  const renderSearchItem = useCallback(
    ({ item, index }: { item: MusicItem; index: number }) => {
      const isActive =
        currentTrack?.id === item.id && currentTrack?.pluginId === item.pluginId;
      const tKey = buildTrackFavoriteKey(item);
      const canFav = supportsRemoteFavorite(item.pluginId);
      return (
        <TrackRow
          track={item}
          index={index}
          isActive={isActive}
          isPlaying={isActive && isPlaying}
          pluginLabel={pluginNameMap[item.pluginId] ?? item.pluginId}
          isFavorite={canFav && favoriteKeySet.has(tKey)}
          favoriteBusy={Boolean(favoriteBusyMap[tKey])}
          onToggleFavorite={canFav ? () => void handleToggleFavorite(item) : undefined}
          onPress={() => {
            void playTrack(item, sortedResults);
            router.push('/player');
          }}
          onAddToQueue={() => void addToQueue(item)}
        />
      );
    },
    [
      currentTrack?.id,
      currentTrack?.pluginId,
      isPlaying,
      pluginNameMap,
      favoriteKeySet,
      favoriteBusyMap,
      handleToggleFavorite,
      playTrack,
      sortedResults,
      router,
      addToQueue,
    ]
  );

  return (
    <View style={commonStyles.screenContainer}>
      <View style={[styles.topPanel, !isTablet && styles.topPanelCompact]}>
        <View>
          <Text
            style={[
              styles.pageTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(theme.typography.display.fontSize, fontScale),
              },
            ]}
          >
            搜索音源
          </Text>
          <Text
            style={[
              styles.pageSubtitle,
              {
                color: colors.textMuted,
                fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
              },
            ]}
          >
            支持单插件精准检索或跨插件聚合搜歌
          </Text>
        </View>

        {/* 搜索类型切换：单曲 / 专辑 */}
        <View style={styles.modeSwitchRow}>
          <FramelessButton
            label="单曲"
            icon="musical-notes-outline"
            size="sm"
            active={searchMode === 'song'}
            onPress={() => {
              if (searchMode === 'song') return;
              setSearchMode('song');
              if (query.trim()) void runSearch(query, selectedPluginId, 'song');
            }}
          />
          <FramelessButton
            label="专辑"
            icon="disc-outline"
            size="sm"
            active={searchMode === 'album'}
            onPress={() => {
              if (searchMode === 'album') return;
              setSearchMode('album');
              if (query.trim()) void runSearch(query, selectedPluginId, 'album');
            }}
          />
        </View>

        {/* 无框静息、选中显色：与左侧导航栏同一套视觉语言 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <FramelessButton
            label={
              connectedStreamingSet.size > 0
                ? `已登录聚合 (${aggregatePluginIds.length})`
                : `聚合搜索 (${aggregatePluginIds.length})`
            }
            active={selectedPluginId === 'all'}
            onPress={() => {
              setSelectedPluginId('all');
              if (hasSearched) void runSearch(query, 'all', searchMode);
            }}
          />

          {orderedFilterPlugins.map((plugin) => {
            const unloggedStreaming =
              STREAMING_PLUGIN_IDS.has(plugin.id) &&
              !connectedStreamingSet.has(plugin.id);
            const displayLabel = unloggedStreaming
              ? `${pluginNameMap[plugin.id] ?? plugin.name} (未登录)`
              : (pluginNameMap[plugin.id] ?? plugin.name);
            return (
              <FramelessButton
                key={plugin.id}
                label={displayLabel}
                active={selectedPluginId === plugin.id}
                onPress={() => {
                  setSelectedPluginId(plugin.id);
                  if (hasSearched) void runSearch(query, plugin.id, searchMode);
                }}
              />
            );
          })}
        </ScrollView>

        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.surface },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.textPrimary }]}
            value={query}
            onChangeText={setQuery}
            placeholder={
              searchMode === 'album'
                ? '输入专辑名或歌手名搜索专辑...'
                : '输入歌名、歌手或专辑名搜索...'
            }
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            onSubmitEditing={() => void runSearch(query, selectedPluginId, searchMode)}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
          <FramelessButton
            label="搜索"
            active
            onPress={() => void runSearch(query, selectedPluginId, searchMode)}
          />
        </View>

        <View style={styles.quickRow}>
          <Text style={[styles.quickLabel, { color: colors.textMuted }]}>
            快速试搜
          </Text>
          {QUICK_KEYWORDS.map((kw) => (
            <FramelessButton
              key={kw}
              label={kw}
              size="sm"
              active={query.trim().toLowerCase() === kw.toLowerCase()}
              onPress={() => {
                setQuery(kw);
                void runSearch(kw, selectedPluginId, searchMode);
              }}
            />
          ))}
        </View>

        {searchErrors.length > 0 ? (
          <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>
              部分插件异常（已隔离）：
              {searchErrors.map((e) => `${e.pluginId}: ${e.error}`).join('；')}
            </Text>
          </View>
        ) : null}

        {searchMode === 'song' && results.length > 0 ? (
          <TrackSortBar
            mode={sortMode}
            direction={sortDirection}
            onChange={handleSortChange}
            compact={!isTablet}
            rightText={`共 ${sortedResults.length} 首`}
          />
        ) : searchMode === 'album' && albumResults.length > 0 ? (
          <Text style={[styles.albumCountText, { color: colors.textMuted }]}>
            共找到 {albumResults.length} 张专辑 · 点击进入查看全部曲目
          </Text>
        ) : null}
      </View>

      {searchMode === 'album' ? (
        <FlatList
          key="album-search-list"
          data={albumResults}
          keyExtractor={(item) => `${item.pluginId}-${item.id}`}
          contentContainerStyle={[
            styles.listContent,
            !isTablet && styles.listContentCompact,
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          ItemSeparatorComponent={SearchListSeparator}
          ListEmptyComponent={
            searching ? (
              <View style={commonStyles.emptyState}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  正在向音源插件检索专辑...
                </Text>
              </View>
            ) : hasSearched ? (
              <View style={commonStyles.emptyState}>
                <Ionicons name="disc-outline" size={32} color={colors.textMuted} />
                <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
                  未找到匹配专辑
                </Text>
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  换个专辑名或歌手名试试
                </Text>
              </View>
            ) : (
              <View style={commonStyles.emptyState}>
                <Ionicons name="disc-outline" size={30} color={colors.textMuted} />
                <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
                  跨平台搜索专辑
                </Text>
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  支持 QQ 音乐、网易云音乐与酷狗音乐专辑检索，点开即播整张专辑
                </Text>
              </View>
            )
          }
          renderItem={renderAlbumItem}
        />
      ) : (
        <FlatList
          key="song-search-list"
          data={sortedResults}
          keyExtractor={(item) => `${item.pluginId}-${item.id}`}
          getItemLayout={(_data, index) => {
            const rowH = isTablet ? TRACK_ROW_HEIGHT : TRACK_ROW_COMPACT_HEIGHT;
            const stride = rowH + 4;
            return { length: rowH, offset: stride * index, index };
          }}
          contentContainerStyle={[
            styles.listContent,
            !isTablet && styles.listContentCompact,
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
          ItemSeparatorComponent={SearchListSeparator}
          ListEmptyComponent={
            searching ? (
              <View style={commonStyles.emptyState}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  正在向音源插件查询...
                </Text>
              </View>
            ) : hasSearched ? (
              <View style={commonStyles.emptyState}>
                <Ionicons name="search-outline" size={32} color={colors.textMuted} />
                <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
                  未找到匹配曲目
                </Text>
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  换个关键词试试，或点击上方快速试搜
                </Text>
              </View>
            ) : (
              <View style={commonStyles.emptyState}>
                <Ionicons name="sparkles-outline" size={30} color={colors.textMuted} />
                <Text style={[commonStyles.emptyTitle, { color: colors.textSecondary }]}>
                  无边界跨插件搜歌
                </Text>
                <Text style={[commonStyles.emptySubtitle, { color: colors.textMuted }]}>
                  输入歌名、歌手或专辑名，即可跨已启用音源一键检索
                </Text>
              </View>
            )
          }
          renderItem={renderSearchItem}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topPanel: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.md,
    maxWidth: theme.layout.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  topPanelCompact: {
    paddingHorizontal: 16,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  pageTitle: {
    ...theme.typography.display,
  },
  pageSubtitle: {
    ...theme.typography.caption,
    marginTop: 2,
  },
  filterRow: {
    gap: 4,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  albumCountText: {
    ...theme.typography.caption,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingLeft: theme.spacing.lg,
    paddingRight: 8,
    height: 50,
    borderRadius: theme.radius.lg,
    ...theme.shadows.soft,
  },
  searchInput: {
    flex: 1,
    ...theme.typography.body,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  quickLabel: {
    ...theme.typography.micro,
    marginRight: 4,
  },
  errorBanner: {
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
  },
  errorText: {
    ...theme.typography.caption,
  },
  listContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xxl,
    maxWidth: theme.layout.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  listContentCompact: {
    paddingHorizontal: 16,
  },
  separator: {
    height: 4,
  },
});

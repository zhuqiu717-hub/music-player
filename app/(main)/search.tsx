import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { TrackRow } from '@/components/music/TrackRow';
import { TrackSortBar } from '@/components/music/TrackSortBar';
import { pluginManager } from '@/core/plugin/PluginManager';
import { useResponsive } from '@/hooks/useResponsive';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { commonStyles } from '@/theme/commonStyles';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem } from '@/types/plugin';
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
  const { colors } = useThemeColors();
  const fontScale = useFontScale();
  const searchSeqRef = useRef(0);
  const plugins = usePluginStore((s) => s.plugins);
  const syncFromManager = usePluginStore((s) => s.syncFromManager);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const addToQueue = usePlayerStore((s) => s.addToQueue);

  const enabledPlugins = useMemo(
    () => plugins.filter((p) => p.enabled),
    [plugins]
  );

  const pluginNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    plugins.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [plugins]);

  const [selectedPluginId, setSelectedPluginId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MusicItem[]>([]);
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

  const runSearch = async (keyword = query, targetPlugin = selectedPluginId) => {
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setHasSearched(true);
    setSearchErrors([]);

    if (targetPlugin === 'all') {
      const { items, errors } = await pluginManager.searchAllEnabled(keyword);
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
      return (
        <TrackRow
          track={item}
          index={index}
          isActive={isActive}
          isPlaying={isActive && status === 'playing'}
          pluginLabel={pluginNameMap[item.pluginId] ?? item.pluginId}
          onPress={() => {
            void playTrack(item, sortedResults);
            router.push('/player');
          }}
          onAddToQueue={() => void addToQueue(item)}
        />
      );
    },
    [currentTrack?.id, currentTrack?.pluginId, status, pluginNameMap, playTrack, sortedResults, router, addToQueue]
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

        {/* 无框静息、选中显色：与左侧导航栏同一套视觉语言 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <FramelessButton
            label={`聚合搜索 (${enabledPlugins.length})`}
            active={selectedPluginId === 'all'}
            onPress={() => {
              setSelectedPluginId('all');
              if (hasSearched) void runSearch(query, 'all');
            }}
          />

          {enabledPlugins.map((plugin) => (
            <FramelessButton
              key={plugin.id}
              label={plugin.name}
              active={selectedPluginId === plugin.id}
              onPress={() => {
                setSelectedPluginId(plugin.id);
                if (hasSearched) void runSearch(query, plugin.id);
              }}
            />
          ))}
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
            placeholder="输入歌名、歌手或专辑名搜索..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            onSubmitEditing={() => void runSearch()}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
          <FramelessButton
            label="搜索"
            active
            onPress={() => void runSearch()}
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
                void runSearch(kw, selectedPluginId);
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

        {results.length > 0 ? (
          <TrackSortBar
            mode={sortMode}
            direction={sortDirection}
            onChange={handleSortChange}
            compact={!isTablet}
            rightText={`共 ${sortedResults.length} 首`}
          />
        ) : null}
      </View>

      <FlatList
        data={sortedResults}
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import { TrackSortBar } from '@/components/music/TrackSortBar';
import { pluginManager } from '@/core/plugin/PluginManager';
import {
  buildCustomAlbumEntryId,
  buildCustomTrackEntryId,
  groupTracksIntoAlbums,
  useCustomHeroStore,
  type AlbumCandidate,
  type CustomHeroEntry,
} from '@/store/customHeroStore';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePluginStore } from '@/store/pluginStore';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';
import {
  sortTracks,
  type TrackSortDirection,
  type TrackSortMode,
} from '@/utils/trackSort';

type ManagerTab = 'selected' | 'playlists' | 'search';
type PickerViewKind = 'albums' | 'tracks';

interface CustomHeroManagerModalProps {
  visible: boolean;
  shelfId: string | null;
  playlists: PlaylistItem[];
  onClose: () => void;
  onPlayEntry: (entry: CustomHeroEntry) => void;
  onOpenLocalImport?: () => void;
}

const EMPTY_ENTRIES: CustomHeroEntry[] = [];

export function CustomHeroManagerModal({
  visible,
  shelfId,
  playlists,
  onClose,
  onPlayEntry,
  onOpenLocalImport,
}: CustomHeroManagerModalProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useThemeColors();
  const fontScale = useFontScale();

  const shelves = useCustomHeroStore((s) => s.shelves);
  const renameShelf = useCustomHeroStore((s) => s.renameShelf);
  const deleteShelf = useCustomHeroStore((s) => s.deleteShelf);
  const addTrack = useCustomHeroStore((s) => s.addTrack);
  const addTracksBatch = useCustomHeroStore((s) => s.addTracksBatch);
  const addAlbum = useCustomHeroStore((s) => s.addAlbum);
  const addAlbumsBatch = useCustomHeroStore((s) => s.addAlbumsBatch);
  const removeEntry = useCustomHeroStore((s) => s.removeEntry);
  const removeEntriesBatch = useCustomHeroStore((s) => s.removeEntriesBatch);
  const moveEntry = useCustomHeroStore((s) => s.moveEntry);
  const clearEntries = useCustomHeroStore((s) => s.clearEntries);

  const activeShelf = useMemo(
    () => shelves.find((s) => s.id === shelfId) ?? shelves[0] ?? null,
    [shelves, shelfId]
  );
  const targetShelfId = activeShelf?.id ?? '';
  const entries = activeShelf?.entries ?? EMPTY_ENTRIES;
  const canDeleteShelf = shelves.length > 1;

  const tracksByKey = useLibraryStore((s) => s.tracksByKey);
  const loadingTracksMap = useLibraryStore((s) => s.loadingTracksMap);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const syncFromManager = usePluginStore((s) => s.syncFromManager);

  const [activeTab, setActiveTab] = useState<ManagerTab>('selected');
  const [playlistViewKind, setPlaylistViewKind] = useState<PickerViewKind>('albums');
  const [searchViewKind, setSearchViewKind] = useState<PickerViewKind>('albums');
  const [selectedPlaylistKey, setSelectedPlaylistKey] = useState<string | null>(null);
  const [playlistSortMode, setPlaylistSortMode] = useState<TrackSortMode>('default');
  const [playlistSortDir, setPlaylistSortDir] = useState<TrackSortDirection>('asc');
  const [searchSortMode, setSearchSortMode] = useState<TrackSortMode>('default');
  const [searchSortDir, setSearchSortDir] = useState<TrackSortDirection>('asc');

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MusicItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const searchSeqRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastText(null);
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setEditingName(false);
      return;
    }
    setDraftName(activeShelf?.name ?? '');
    if (entries.length === 0) {
      setActiveTab(playlists.length > 0 ? 'playlists' : 'search');
    } else {
      setActiveTab('selected');
    }
  }, [visible, targetShelfId]);

  useEffect(() => {
    if (!visible || playlists.length === 0) return;
    const valid =
      selectedPlaylistKey &&
      playlists.some((pl) => buildPlaylistKey(pl.pluginId, pl.id) === selectedPlaylistKey);
    if (!valid) {
      setSelectedPlaylistKey(buildPlaylistKey(playlists[0].pluginId, playlists[0].id));
    }
  }, [visible, playlists, selectedPlaylistKey]);

  const activePlaylist = useMemo(() => {
    if (!selectedPlaylistKey) return playlists[0] ?? null;
    return (
      playlists.find((pl) => buildPlaylistKey(pl.pluginId, pl.id) === selectedPlaylistKey) ??
      playlists[0] ??
      null
    );
  }, [playlists, selectedPlaylistKey]);

  useEffect(() => {
    if (!visible || activeTab !== 'playlists' || !activePlaylist) return;
    void fetchPlaylistTracks(activePlaylist.pluginId, activePlaylist.id);
  }, [visible, activeTab, activePlaylist, fetchPlaylistTracks]);

  const activePlaylistTracks = useMemo(() => {
    if (!activePlaylist) return [];
    return tracksByKey[buildPlaylistKey(activePlaylist.pluginId, activePlaylist.id)] ?? [];
  }, [activePlaylist, tracksByKey]);

  const activePlaylistLoading = useMemo(() => {
    if (!activePlaylist) return false;
    return Boolean(loadingTracksMap[buildPlaylistKey(activePlaylist.pluginId, activePlaylist.id)]);
  }, [activePlaylist, loadingTracksMap]);

  const playlistAlbums = useMemo(
    () => groupTracksIntoAlbums(activePlaylistTracks),
    [activePlaylistTracks]
  );

  const searchAlbums = useMemo(
    () => groupTracksIntoAlbums(searchResults),
    [searchResults]
  );

  const sortedPlaylistTracks = useMemo(
    () => sortTracks(activePlaylistTracks, playlistSortMode, playlistSortDir),
    [activePlaylistTracks, playlistSortMode, playlistSortDir]
  );

  const sortedSearchResults = useMemo(
    () => sortTracks(searchResults, searchSortMode, searchSortDir),
    [searchResults, searchSortMode, searchSortDir]
  );

  const addedIdSet = useMemo(
    () => new Set(entries.map((e) => e.entryId)),
    [entries]
  );

  const handleSaveName = async () => {
    if (!targetShelfId) return;
    const trimmed = draftName.trim();
    if (trimmed) {
      await renameShelf(targetShelfId, trimmed);
      showToast(`已重命名为「${trimmed}」`);
    }
    setEditingName(false);
  };

  const handleDeleteCurrentShelf = async () => {
    if (!targetShelfId || !canDeleteShelf) return;
    await deleteShelf(targetShelfId);
    onClose();
  };

  const handleSearch = async () => {
    const keyword = searchQuery.trim();
    if (!keyword) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setHasSearched(true);
    const { items } = await pluginManager.searchAllEnabled(keyword);
    syncFromManager();
    if (seq !== searchSeqRef.current) return;
    setSearchResults(items);
    setSearching(false);
  };

  const toggleTrack = async (track: MusicItem) => {
    if (!targetShelfId) return;
    const id = buildCustomTrackEntryId(track);
    if (addedIdSet.has(id)) {
      await removeEntry(targetShelfId, id);
      showToast(`已移除单曲《${track.title}》`);
    } else {
      await addTrack(targetShelfId, track);
      showToast(`已添加到「${activeShelf?.name ?? '自定义'}」：《${track.title}》`);
    }
  };

  const toggleAlbum = async (album: AlbumCandidate) => {
    if (!targetShelfId) return;
    if (addedIdSet.has(album.entryId)) {
      await removeEntry(targetShelfId, album.entryId);
      showToast(`已移除专辑《${album.albumName}》`);
    } else {
      await addAlbum(targetShelfId, {
        pluginId: album.pluginId,
        albumName: album.albumName,
        artist: album.artist,
        coverUrl: album.coverUrl,
        tracks: album.tracks,
      });
      showToast(`已添加专辑《${album.albumName}》（${album.tracks.length} 首）`);
    }
  };

  const wholePlaylistEntryIds = useMemo(() => {
    if (playlistViewKind === 'albums') {
      return playlistAlbums.map((a) => a.entryId);
    }
    return activePlaylistTracks.map((t) => buildCustomTrackEntryId(t));
  }, [playlistViewKind, playlistAlbums, activePlaylistTracks]);

  const isWholePlaylistAdded = useMemo(() => {
    if (wholePlaylistEntryIds.length === 0) return false;
    return wholePlaylistEntryIds.every((id) => addedIdSet.has(id));
  }, [wholePlaylistEntryIds, addedIdSet]);

  const handleAddWholePlaylistAsAlbum = async () => {
    if (!targetShelfId || !activePlaylist || activePlaylistTracks.length === 0) return;

    if (isWholePlaylistAdded) {
      await removeEntriesBatch(targetShelfId, wholePlaylistEntryIds);
      showToast(`已从分组移除歌单《${activePlaylist.name}》的全部内容`);
      return;
    }

    // 按当前模式分别拆分为独立专辑封面或独立单曲写入，不再将整张歌单错误合并成 1 个专辑封面
    if (playlistViewKind === 'albums') {
      const count = await addAlbumsBatch(targetShelfId, playlistAlbums);
      showToast(
        count > 0
          ? `已加入《${activePlaylist.name}》内 ${count} 张独立专辑封面`
          : `歌单《${activePlaylist.name}》的专辑已全部在分组中`
      );
    } else {
      const count = await addTracksBatch(targetShelfId, activePlaylistTracks);
      showToast(
        count > 0
          ? `已加入《${activePlaylist.name}》内 ${count} 首单曲`
          : `歌单《${activePlaylist.name}》的歌曲已全部在分组中`
      );
    }
  };

  const renderAlbumRow = ({ item }: { item: AlbumCandidate }) => {
    const isAdded = addedIdSet.has(item.entryId);
    return (
      <View style={styles.listRow}>
        <View style={styles.coverWrap}>
          <CoverArtwork
            uri={item.coverUrl}
            size={50}
            borderRadius={theme.radius.sm}
            dark={colors.isDark}
          />
          <View style={[styles.albumBadge, { backgroundColor: colors.accent }]}>
            <Ionicons name="disc-outline" size={10} color={colors.accentForeground} />
          </View>
        </View>
        <View style={styles.rowMeta}>
          <Text
            style={[
              styles.rowTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(14, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {item.albumName}
          </Text>
          <Text
            style={[styles.rowSub, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {item.artist} · 专辑 {item.tracks.length} 首
          </Text>
        </View>
        <FramelessButton
          label={isAdded ? '已添加' : '添加专辑'}
          icon={isAdded ? 'checkmark-circle' : 'add-circle-outline'}
          size="sm"
          active={isAdded}
          onPress={() => void toggleAlbum(item)}
        />
      </View>
    );
  };

  const renderTrackRow = ({ item }: { item: MusicItem }) => {
    const id = buildCustomTrackEntryId(item);
    const isAdded = addedIdSet.has(id);
    return (
      <View style={styles.listRow}>
        <CoverArtwork
          uri={item.coverUrl}
          size={46}
          borderRadius={theme.radius.sm}
          dark={colors.isDark}
        />
        <View style={styles.rowMeta}>
          <Text
            style={[
              styles.rowTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(14, fontScale),
              },
            ]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <Text
            style={[styles.rowSub, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {item.artist}
            {item.album ? ` · ${item.album}` : ''}
          </Text>
        </View>
        <FramelessButton
          label={isAdded ? '已添加' : '添加单曲'}
          icon={isAdded ? 'checkmark-circle' : 'add-circle-outline'}
          size="sm"
          active={isAdded}
          onPress={() => void toggleTrack(item)}
        />
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.modalBg,
              borderColor: colors.specularEdge,
              paddingBottom: Math.max(insets.bottom, theme.spacing.md) + theme.spacing.sm,
            },
          ]}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerMeta}>
              {editingName ? (
                <View style={styles.renameRow}>
                  <TextInput
                    style={[
                      styles.renameInput,
                      {
                        color: colors.textPrimary,
                        backgroundColor: colors.surface,
                      },
                    ]}
                    value={draftName}
                    onChangeText={setDraftName}
                    maxLength={16}
                    autoFocus
                    placeholder="输入自定义分组名称"
                    placeholderTextColor={colors.textMuted}
                    returnKeyType="done"
                    onSubmitEditing={() => void handleSaveName()}
                  />
                  <FramelessButton
                    label="保存"
                    size="sm"
                    active
                    onPress={() => void handleSaveName()}
                  />
                  <FramelessButton
                    label="取消"
                    size="sm"
                    onPress={() => {
                      setDraftName(activeShelf?.name ?? '');
                      setEditingName(false);
                    }}
                  />
                </View>
              ) : (
                <View style={styles.titleRow}>
                  <Text
                    style={[
                      styles.title,
                      {
                        color: colors.textPrimary,
                        fontSize: scaledFont(20, fontScale),
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {activeShelf?.name ?? '自定义精选'}
                  </Text>
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      setDraftName(activeShelf?.name ?? '');
                      setEditingName(true);
                    }}
                    style={styles.headerIconBtn}
                    accessibilityLabel="重命名分组"
                  >
                    <Ionicons
                      name="pencil-outline"
                      size={16}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                  {canDeleteShelf ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() => void handleDeleteCurrentShelf()}
                      style={styles.headerIconBtn}
                      accessibilityLabel="删除该分组"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={colors.danger}
                      />
                    </Pressable>
                  ) : null}
                </View>
              )}
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                自由往该分组放入单曲或整张专辑，前 4–5 项将展示在首页封面画廊
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.tabRow}>
            {(
              [
                { key: 'selected', label: `已添加 (${entries.length})`, icon: 'layers-outline' },
                { key: 'playlists', label: '从歌单挑选', icon: 'albums-outline' },
                { key: 'search', label: '搜索歌曲/专辑', icon: 'search-outline' },
              ] as const
            ).map((tab) => (
              <FramelessButton
                key={tab.key}
                label={tab.label}
                icon={tab.icon}
                size="sm"
                active={activeTab === tab.key}
                onPress={() => setActiveTab(tab.key)}
              />
            ))}
          </View>

          {toastText ? (
            <View style={[styles.toastBar, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="checkmark-circle-outline" size={15} color={colors.accent} />
              <Text style={[styles.toastText, { color: colors.accent }]} numberOfLines={1}>
                {toastText}
              </Text>
            </View>
          ) : null}

          {activeTab === 'selected' ? (
            <View style={styles.tabBody}>
              {entries.length > 0 ? (
                <>
                  <View style={styles.subToolbar}>
                    <Text style={[styles.subHint, { color: colors.textMuted }]}>
                      调整顺序可自由指定该分组首页封面墙展示哪几张专辑
                    </Text>
                    <FramelessButton
                      label="清空本组"
                      icon="trash-outline"
                      size="sm"
                      onPress={() => {
                        if (!targetShelfId) return;
                        void clearEntries(targetShelfId);
                        showToast(`已清空「${activeShelf?.name ?? '自定义'}」`);
                      }}
                    />
                  </View>

                  <FlatList
                    data={entries}
                    keyExtractor={(item) => item.entryId}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.listContent}
                    renderItem={({ item, index }) => {
                      const inHeroSpotlight = index < 5;
                      return (
                        <View style={styles.listRow}>
                          <Pressable
                            onPress={() => {
                              onPlayEntry(item);
                              onClose();
                            }}
                            style={styles.selectedLead}
                          >
                            <View style={styles.coverWrap}>
                              <CoverArtwork
                                uri={item.coverUrl}
                                size={48}
                                borderRadius={theme.radius.sm}
                                dark={colors.isDark}
                              />
                              {item.kind === 'album' ? (
                                <View
                                  style={[
                                    styles.albumBadge,
                                    { backgroundColor: colors.accent },
                                  ]}
                                >
                                  <Ionicons
                                    name="disc-outline"
                                    size={10}
                                    color={colors.accentForeground}
                                  />
                                </View>
                              ) : null}
                            </View>
                            <View style={styles.rowMeta}>
                              <View style={styles.titleLine}>
                                <Text
                                  style={[
                                    styles.rowTitle,
                                    { color: colors.textPrimary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {item.title}
                                </Text>
                                {inHeroSpotlight ? (
                                  <Text
                                    style={[
                                      styles.spotlightTag,
                                      {
                                        color: colors.accent,
                                        backgroundColor: colors.accentSoft,
                                      },
                                    ]}
                                  >
                                    封面 #{index + 1}
                                  </Text>
                                ) : null}
                              </View>
                              <Text
                                style={[styles.rowSub, { color: colors.textMuted }]}
                                numberOfLines={1}
                              >
                                {item.kind === 'album' ? '专辑 · ' : '单曲 · '}
                                {item.subtitle}
                              </Text>
                            </View>
                          </Pressable>

                          <View style={styles.rowActions}>
                            {index > 0 ? (
                              <Pressable
                                hitSlop={8}
                                onPress={() =>
                                  void moveEntry(targetShelfId, item.entryId, 'up')
                                }
                                style={styles.iconAction}
                                accessibilityLabel="上移"
                              >
                                <Ionicons
                                  name="arrow-up-outline"
                                  size={16}
                                  color={colors.textSecondary}
                                />
                              </Pressable>
                            ) : null}
                            {index > 1 ? (
                              <Pressable
                                hitSlop={8}
                                onPress={() =>
                                  void moveEntry(targetShelfId, item.entryId, 'top')
                                }
                                style={styles.iconAction}
                                accessibilityLabel="置顶"
                              >
                                <Ionicons
                                  name="push-outline"
                                  size={16}
                                  color={colors.accent}
                                />
                              </Pressable>
                            ) : null}
                            <Pressable
                              hitSlop={8}
                              onPress={() =>
                                void removeEntry(targetShelfId, item.entryId)
                              }
                              style={styles.iconAction}
                              accessibilityLabel="移除"
                            >
                              <Ionicons
                                name="close-circle-outline"
                                size={18}
                                color={colors.danger}
                              />
                            </Pressable>
                          </View>
                        </View>
                      );
                    }}
                  />
                </>
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="disc-outline" size={34} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                    「{activeShelf?.name ?? '自定义'}」还没有歌曲或专辑
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                    可以从已同步歌单中按专辑/单曲挑选，或直接搜索任意音源歌曲添加
                  </Text>
                  <View style={styles.emptyActions}>
                    {playlists.length > 0 ? (
                      <FramelessButton
                        label="从歌单挑选"
                        icon="albums-outline"
                        active
                        onPress={() => setActiveTab('playlists')}
                      />
                    ) : null}
                    <FramelessButton
                      label="搜索歌曲 / 专辑"
                      icon="search-outline"
                      active={playlists.length === 0}
                      onPress={() => setActiveTab('search')}
                    />
                  </View>
                </View>
              )}
            </View>
          ) : null}

          {activeTab === 'playlists' ? (
            <View style={styles.tabBody}>
              {playlists.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="albums-outline" size={32} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                    暂无可挑选的歌单
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                    请先在「设置」中扫码登录 QQ 音乐 / 网易云音乐，或先导入本地音频文件
                  </Text>
                  <View style={styles.emptyActions}>
                    <FramelessButton
                      label="去搜索添加"
                      icon="search-outline"
                      active
                      onPress={() => setActiveTab('search')}
                    />
                    {onOpenLocalImport ? (
                      <FramelessButton
                        label="导入本地音乐"
                        icon="folder-open-outline"
                        onPress={() => {
                          onClose();
                          onOpenLocalImport();
                        }}
                      />
                    ) : null}
                  </View>
                </View>
              ) : (
                <>
                  <View style={styles.chipScrollWrap}>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.chipScroll}
                      contentContainerStyle={styles.chipScrollContent}
                    >
                      {playlists.map((pl) => {
                        const plKey = buildPlaylistKey(pl.pluginId, pl.id);
                        const isSelected =
                          activePlaylist &&
                          buildPlaylistKey(activePlaylist.pluginId, activePlaylist.id) === plKey;
                        return (
                          <FramelessButton
                            key={plKey}
                            label={pl.name}
                            size="sm"
                            active={Boolean(isSelected)}
                            onPress={() => setSelectedPlaylistKey(plKey)}
                          />
                        );
                      })}
                    </ScrollView>
                  </View>

                  <View style={styles.subToolbar}>
                    <View style={styles.viewToggleRow}>
                      <FramelessButton
                        label={`按专辑 (${playlistAlbums.length})`}
                        icon="disc-outline"
                        size="sm"
                        active={playlistViewKind === 'albums'}
                        onPress={() => setPlaylistViewKind('albums')}
                      />
                      <FramelessButton
                        label={`按单曲 (${activePlaylistTracks.length})`}
                        icon="musical-note-outline"
                        size="sm"
                        active={playlistViewKind === 'tracks'}
                        onPress={() => setPlaylistViewKind('tracks')}
                      />
                    </View>

                    {activePlaylistTracks.length > 0 ? (
                      <FramelessButton
                        label={
                          isWholePlaylistAdded
                            ? '移出整单'
                            : playlistViewKind === 'albums'
                              ? '整单按专辑加入'
                              : '整单全部加入'
                        }
                        icon={isWholePlaylistAdded ? 'checkmark-circle' : 'add-outline'}
                        size="sm"
                        active={isWholePlaylistAdded}
                        onPress={() => void handleAddWholePlaylistAsAlbum()}
                      />
                    ) : null}
                  </View>

                  {activePlaylistLoading && activePlaylistTracks.length === 0 ? (
                    <View style={styles.loadingBox}>
                      <ActivityIndicator color={colors.accent} />
                      <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                        正在加载歌单曲目…
                      </Text>
                    </View>
                  ) : playlistViewKind === 'albums' ? (
                    <FlatList
                      data={playlistAlbums}
                      keyExtractor={(item) => item.entryId}
                      renderItem={renderAlbumRow}
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={styles.listContent}
                      ListEmptyComponent={
                        <View style={styles.loadingBox}>
                          <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                            当前歌单暂无曲目
                          </Text>
                        </View>
                      }
                    />
                  ) : (
                    <>
                      {activePlaylistTracks.length > 1 ? (
                        <View style={styles.modalSortWrap}>
                          <TrackSortBar
                            mode={playlistSortMode}
                            direction={playlistSortDir}
                            onChange={(m, d) => {
                              setPlaylistSortMode(m);
                              setPlaylistSortDir(d);
                            }}
                            compact
                          />
                        </View>
                      ) : null}
                      <FlatList
                        data={sortedPlaylistTracks}
                        keyExtractor={(item) => `${item.pluginId}::${item.id}`}
                        renderItem={renderTrackRow}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.listContent}
                        ListEmptyComponent={
                          <View style={styles.loadingBox}>
                            <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                              当前歌单暂无曲目
                            </Text>
                          </View>
                        }
                      />
                    </>
                  )}
                </>
              )}
            </View>
          ) : null}

          {activeTab === 'search' ? (
            <View style={styles.tabBody}>
              <View style={[styles.searchBar, { backgroundColor: colors.surface }]}>
                <Ionicons name="search-outline" size={17} color={colors.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="搜索歌名、歌手或专辑名..."
                  placeholderTextColor={colors.textMuted}
                  returnKeyType="search"
                  onSubmitEditing={() => void handleSearch()}
                />
                {searchQuery.length > 0 ? (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                  </Pressable>
                ) : null}
                <FramelessButton
                  label="搜索"
                  size="sm"
                  active
                  onPress={() => void handleSearch()}
                />
              </View>

              {searchResults.length > 0 ? (
                <View style={styles.subToolbar}>
                  <View style={styles.viewToggleRow}>
                    <FramelessButton
                      label={`按专辑 (${searchAlbums.length})`}
                      icon="disc-outline"
                      size="sm"
                      active={searchViewKind === 'albums'}
                      onPress={() => setSearchViewKind('albums')}
                    />
                    <FramelessButton
                      label={`按单曲 (${searchResults.length})`}
                      icon="musical-note-outline"
                      size="sm"
                      active={searchViewKind === 'tracks'}
                      onPress={() => setSearchViewKind('tracks')}
                    />
                  </View>
                </View>
              ) : null}

              {searching ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                    正在跨音源搜索…
                  </Text>
                </View>
              ) : searchResults.length > 0 ? (
                searchViewKind === 'albums' ? (
                  <FlatList
                    data={searchAlbums}
                    keyExtractor={(item) => item.entryId}
                    renderItem={renderAlbumRow}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.listContent}
                  />
                ) : (
                  <>
                    {searchResults.length > 1 ? (
                      <View style={styles.modalSortWrap}>
                        <TrackSortBar
                          mode={searchSortMode}
                          direction={searchSortDir}
                          onChange={(m, d) => {
                            setSearchSortMode(m);
                            setSearchSortDir(d);
                          }}
                          compact
                        />
                      </View>
                    ) : null}
                    <FlatList
                      data={sortedSearchResults}
                      keyExtractor={(item) => `${item.pluginId}::${item.id}`}
                      renderItem={renderTrackRow}
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={styles.listContent}
                    />
                  </>
                )
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="musical-notes-outline" size={32} color={colors.textMuted} />
                  <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                    {hasSearched ? '未找到匹配歌曲或专辑' : '输入关键词搜索音乐与专辑'}
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                    支持直接从已启用的 QQ 音乐、网易云音乐和本地曲库搜索并添加
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          {onOpenLocalImport ? (
            <View style={styles.footerRow}>
              <Text style={[styles.footerHint, { color: colors.textMuted }]}>
                想放本机音频文件？
              </Text>
              <FramelessButton
                label="导入本地音乐"
                icon="folder-open-outline"
                size="sm"
                onPress={() => {
                  onClose();
                  onOpenLocalImport();
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 14, 0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '84%',
    maxHeight: 740,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.36)',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  headerMeta: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerIconBtn: {
    padding: 4,
  },
  renameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  renameInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.sm,
  },
  title: {
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  subtitle: {
    ...theme.typography.caption,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.md,
  },
  toastText: {
    ...theme.typography.caption,
    fontWeight: '600',
    flex: 1,
  },
  tabBody: {
    flex: 1,
    gap: theme.spacing.sm,
  },
  chipScrollWrap: {
    height: 42,
    flexShrink: 0,
    justifyContent: 'center',
  },
  chipScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipScrollContent: {
    gap: 6,
    alignItems: 'center',
    paddingVertical: 2,
  },
  subToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  viewToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  subHint: {
    ...theme.typography.micro,
    flex: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 5,
    borderRadius: theme.radius.md,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  listContent: {
    gap: 6,
    paddingBottom: theme.spacing.md,
  },
  modalSortWrap: {
    paddingVertical: 4,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  selectedLead: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  coverWrap: {
    position: 'relative',
  },
  albumBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowTitle: {
    fontWeight: '600',
    flexShrink: 1,
  },
  rowSub: {
    ...theme.typography.micro,
  },
  spotlightTag: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconAction: {
    padding: 4,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: theme.spacing.lg,
  },
  emptyTitle: {
    ...theme.typography.titleSm,
    textAlign: 'center',
  },
  emptySub: {
    ...theme.typography.caption,
    textAlign: 'center',
  },
  emptyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  footerHint: {
    ...theme.typography.micro,
  },
});

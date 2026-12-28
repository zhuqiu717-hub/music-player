import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { AlbumWallMarquee } from '@/components/wall/AlbumWallMarquee';
import type { AlbumWallItem } from '@/data/albumWallCovers';
import { useResponsive } from '@/hooks/useResponsive';
import {
  arrangeAlbumWallItems,
  buildAlbumWallItems,
  useAlbumWallStore,
  type AlbumWallSortMode,
} from '@/store/albumWallStore';
import {
  CUSTOM_HERO_PLUGIN_ID,
  flattenCustomHeroTracks,
  useCustomHeroStore,
} from '@/store/customHeroStore';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePluginStore } from '@/store/pluginStore';
import { useRecentPlayedStore } from '@/store/recentPlayedStore';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';

const SPEED_MODES = [
  { key: 'slow', label: '漫游', multiplier: 0.55 },
  { key: 'normal', label: '标准', multiplier: 1.0 },
  { key: 'fast', label: '流光', multiplier: 1.65 },
] as const;

interface ImportCandidate {
  key: string;
  name: string;
  pluginId: string;
  playlistId: string;
  sourceLabel: string;
  coverUrl?: string;
  trackCount?: number;
  directTracks?: MusicItem[];
}

function shuffleCovers(list: AlbumWallItem[]): AlbumWallItem[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/**
 * 独立全屏「动态专辑墙」欣赏页：
 * - 多行交错相邻反向无缝滚动，纯原生动画驱动；
 * - 支持自己导入任意已同步歌单（QQ 音乐 / 网易云 / 本地曲库 / 首页自定义分组），可仅看导入歌单或与内置 51 张混排；
 * - 支持暂停/续接、3 档流速切换、平铺 / 电影微倾切换、一键洗牌与纯净屏保模式；
 * - 点击任意封面定格放大精赏：歌单导入封面支持直接起播，内置精选封面支持一键搜听。
 */
export default function AlbumWallScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, isTablet } = useResponsive();

  const includeBuiltin = useAlbumWallStore((s) => s.includeBuiltin);
  const importedPlaylists = useAlbumWallStore((s) => s.importedPlaylists);
  const pinnedIds = useAlbumWallStore((s) => s.pinnedIds);
  const sortMode = useAlbumWallStore((s) => s.sortMode);
  const hydrateWall = useAlbumWallStore((s) => s.hydrate);
  const setIncludeBuiltin = useAlbumWallStore((s) => s.setIncludeBuiltin);
  const setSortMode = useAlbumWallStore((s) => s.setSortMode);
  const togglePinCover = useAlbumWallStore((s) => s.togglePinCover);
  const importPlaylistTracks = useAlbumWallStore((s) => s.importPlaylistTracks);
  const removeImportedPlaylist = useAlbumWallStore((s) => s.removeImportedPlaylist);
  const resetToBuiltin = useAlbumWallStore((s) => s.resetToBuiltin);

  const playlists = useLibraryStore((s) => s.playlists);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const customShelves = useCustomHeroStore((s) => s.shelves);
  const plugins = usePluginStore((s) => s.plugins);
  const recentTracks = useRecentPlayedStore((s) => s.tracks);
  const playTrack = usePlayerStore((s) => s.playTrack);

  useEffect(() => {
    void hydrateWall();
  }, [hydrateWall]);

  const baseCovers = useMemo(
    () =>
      arrangeAlbumWallItems(
        buildAlbumWallItems(importedPlaylists, includeBuiltin),
        { sortMode, pinnedIds, recentTracks }
      ),
    [importedPlaylists, includeBuiltin, sortMode, pinnedIds, recentTracks]
  );

  const [shuffleSeed, setShuffleSeed] = useState(0);
  const covers = useMemo(
    () => (shuffleSeed === 0 ? baseCovers : shuffleCovers(baseCovers)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseCovers, shuffleSeed]
  );

  const handleCycleSortMode = useCallback(() => {
    const order: AlbumWallSortMode[] = ['classic', 'recent', 'color'];
    const next = order[(order.indexOf(sortMode) + 1) % order.length];
    setShuffleSeed(0);
    void setSortMode(next);
  }, [sortMode, setSortMode]);

  const handleLongPressAlbum = useCallback(
    (item: AlbumWallItem) => {
      const isPinned = pinnedIds.includes(item.id);
      const coverUri =
        item.source && typeof item.source === 'object' && 'uri' in item.source
          ? String(item.source.uri)
          : '';
      Alert.alert(item.title, `${item.artist} · 快捷操作`, [
        {
          text: isPinned ? '取消置顶' : '置顶到封面墙首排',
          onPress: () => void togglePinCover(item.id),
        },
        {
          text: '查看专辑详情',
          onPress: () =>
            router.push({
              pathname: '/entity',
              params: {
                type: 'album',
                name: encodeURIComponent(item.title),
                artist: encodeURIComponent(item.artist),
                pluginId: encodeURIComponent(item.track?.pluginId || ''),
                coverUrl: encodeURIComponent(coverUri),
              },
            }),
        },
        ...(item.track
          ? [
              {
                text: '立即播放',
                onPress: () => {
                  void playTrack(item.track!);
                  router.replace('/player');
                },
              },
            ]
          : []),
        { text: '取消', style: 'cancel' },
      ]);
    },
    [pinnedIds, togglePinCover, router, playTrack]
  );

  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [tilted, setTilted] = useState(false);
  const [pureMode, setPureMode] = useState(false);
  const [focusedAlbum, setFocusedAlbum] = useState<AlbumWallItem | null>(null);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [importHint, setImportHint] = useState<string | null>(null);

  const hudOpacity = useRef(new Animated.Value(1)).current;
  const currentSpeed = SPEED_MODES[speedIdx] ?? SPEED_MODES[1];

  const pluginNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    plugins.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [plugins]);

  const importedMap = useMemo(() => {
    const map = new Map<string, number>();
    importedPlaylists.forEach((p) => map.set(p.key, p.covers.length));
    return map;
  }, [importedPlaylists]);

  const importCandidates = useMemo<ImportCandidate[]>(() => {
    const list: ImportCandidate[] = [];

    // 1. 首页自定义分组（有歌曲即可一键导入）
    for (const shelf of customShelves) {
      const flat = flattenCustomHeroTracks(shelf.entries);
      if (flat.length === 0) continue;
      list.push({
        key: buildPlaylistKey(CUSTOM_HERO_PLUGIN_ID, shelf.id),
        name: shelf.name,
        pluginId: CUSTOM_HERO_PLUGIN_ID,
        playlistId: shelf.id,
        sourceLabel: '首页自定义分组',
        coverUrl: shelf.entries[0]?.coverUrl,
        trackCount: flat.length,
        directTracks: flat,
      });
    }

    // 2. 已同步的各音源平台歌单 & 本地曲库
    for (const pl of playlists) {
      list.push({
        key: buildPlaylistKey(pl.pluginId, pl.id),
        name: pl.name,
        pluginId: pl.pluginId,
        playlistId: pl.id,
        sourceLabel: pluginNameMap[pl.pluginId] || pl.pluginId,
        coverUrl: pl.coverUrl,
        trackCount: pl.trackCount,
      });
    }

    return list;
  }, [customShelves, playlists, pluginNameMap]);

  const togglePureMode = useCallback(
    (nextPure?: boolean) => {
      setPureMode((prev) => {
        const target = typeof nextPure === 'boolean' ? nextPure : !prev;
        hudOpacity.stopAnimation();
        Animated.timing(hudOpacity, {
          toValue: target ? 0 : 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
        return target;
      });
    },
    [hudOpacity]
  );

  const handleSelectAlbum = useCallback(
    (item: AlbumWallItem) => {
      if (pureMode) {
        togglePureMode(false);
        return;
      }
      setFocusedAlbum(item);
    },
    [pureMode, togglePureMode]
  );

  const handlePlayAlbum = useCallback(
    (album: AlbumWallItem) => {
      if (!album.track) return;
      const queue = covers
        .map((c) => c.track)
        .filter((t): t is MusicItem => Boolean(t));
      setFocusedAlbum(null);
      void playTrack(album.track, queue.length > 0 ? queue : [album.track]);
      router.replace('/player');
    },
    [covers, playTrack, router]
  );

  const handleSearchAlbum = useCallback(
    (album: AlbumWallItem) => {
      setFocusedAlbum(null);
      router.replace({
        pathname: '/search',
        params: { q: album.searchQuery },
      });
    },
    [router]
  );

  const handleToggleCandidate = useCallback(
    async (candidate: ImportCandidate) => {
      if (importingKey) return;
      setImportHint(null);

      if (importedMap.has(candidate.key)) {
        await removeImportedPlaylist(candidate.key);
        setImportHint(`已移除「${candidate.name}」`);
        return;
      }

      setImportingKey(candidate.key);
      try {
        const tracks = candidate.directTracks
          ? candidate.directTracks
          : await fetchPlaylistTracks(candidate.pluginId, candidate.playlistId);

        const count = await importPlaylistTracks({
          key: candidate.key,
          name: candidate.name,
          pluginId: candidate.pluginId,
          playlistId: candidate.playlistId,
          tracks,
        });

        if (count > 0) {
          setShuffleSeed(0);
          setImportHint(`已导入「${candidate.name}」共 ${count} 张去重专辑封面`);
        } else {
          setImportHint(`「${candidate.name}」暂无可用高清封面`);
        }
      } catch {
        setImportHint(`拉取「${candidate.name}」曲目失败，请检查网络连接`);
      } finally {
        setImportingKey(null);
      }
    },
    [importingKey, importedMap, removeImportedPlaylist, fetchPlaylistTracks, importPlaylistTracks]
  );

  const isCompactLandscape = width > height && height < 520;

  const spotlightSize = useMemo(() => {
    if (isCompactLandscape) {
      return Math.round(Math.min(200, Math.max(132, height - 136)));
    }
    return Math.round(
      Math.min(340, Math.max(180, Math.min(width * 0.66, height * 0.42)))
    );
  }, [isCompactLandscape, width, height]);

  const subtitleText = useMemo(() => {
    if (importedPlaylists.length === 0) {
      return `${covers.length} 张内置精选 · 相邻行反向流动 · 点封面精赏`;
    }
    const label =
      importedPlaylists.length === 1
        ? `「${importedPlaylists[0].name}」`
        : `${importedPlaylists.length} 个已导入歌单`;
    const suffix = includeBuiltin ? ' + 内置混排' : '';
    return `${label}${suffix} · ${covers.length} 张封面`;
  }, [importedPlaylists, includeBuiltin, covers.length]);

  const modalPaused = focusedAlbum !== null || importModalVisible;

  return (
    <View style={styles.root}>
      <StatusBar style="light" hidden={pureMode} />

      {/* 全屏多行交错反向滚动专辑墙 */}
      <AlbumWallMarquee
        covers={covers}
        viewportWidth={width}
        viewportHeight={height}
        speedMultiplier={currentSpeed.multiplier}
        tilted={tilted}
        paused={paused || modalPaused}
        onSelectItem={handleSelectAlbum}
        onLongPressItem={handleLongPressAlbum}
      />

      {/* 顶部/底部柔和暗角，提升悬浮控制条可读性 */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(7, 9, 15, 0.72)', 'rgba(7, 9, 15, 0.0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.topVignette, { height: insets.top + 88 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(7, 9, 15, 0.0)', 'rgba(7, 9, 15, 0.76)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.bottomVignette, { height: insets.bottom + 88 }]}
      />

      {/* 顶部悬浮极简导航栏 */}
      <Animated.View
        pointerEvents={pureMode ? 'none' : 'box-none'}
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 12,
            paddingLeft: Math.max(insets.left, 0) + (isTablet ? 24 : 14),
            paddingRight: Math.max(insets.right, 0) + (isTablet ? 24 : 14),
            opacity: hudOpacity,
          },
        ]}
      >
        <View style={styles.topLeft}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.glassCircleBtn,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="返回"
          >
            <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.screenTitle} numberOfLines={1}>
              动态专辑墙
            </Text>
            <Text style={styles.screenSubtitle} numberOfLines={1}>
              {subtitleText}
            </Text>
          </View>
        </View>

        <View style={styles.topRightRow}>
          <Pressable
            onPress={() => {
              setImportHint(null);
              setImportModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.glassPillBtn,
              importedPlaylists.length > 0 && styles.glassPillBtnAccent,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="导入歌单到专辑墙"
          >
            <Ionicons name="albums-outline" size={16} color="#FFFFFF" />
            <Text style={styles.pillText}>
              {importedPlaylists.length > 0
                ? `歌单 (${importedPlaylists.length})`
                : '导入歌单'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => togglePureMode(true)}
            style={({ pressed }) => [
              styles.glassCircleBtn,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="纯净屏保模式"
          >
            <Ionicons name="expand-outline" size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      </Animated.View>

      {/* 底部悬浮极简控制胶囊 */}
      <Animated.View
        pointerEvents={pureMode ? 'none' : 'box-none'}
        style={[
          styles.bottomDockWrap,
          {
            paddingBottom: Math.max(insets.bottom, 16) + 8,
            opacity: hudOpacity,
          },
        ]}
      >
        <View style={styles.controlDock}>
          <Pressable
            onPress={() => setPaused((p) => !p)}
            style={({ pressed }) => [
              styles.dockBtn,
              paused && styles.dockBtnActive,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel={paused ? '继续滚动' : '暂停滚动'}
          >
            <Ionicons
              name={paused ? 'play' : 'pause'}
              size={16}
              color="#FFFFFF"
            />
            <Text style={styles.dockBtnText}>{paused ? '继续' : '暂停'}</Text>
          </Pressable>

          <Pressable
            onPress={() => setSpeedIdx((i) => (i + 1) % SPEED_MODES.length)}
            style={({ pressed }) => [
              styles.dockBtn,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="切换滚动速度"
          >
            <Ionicons name="speedometer-outline" size={16} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>{currentSpeed.label}</Text>
          </Pressable>

          <Pressable
            onPress={() => setTilted((t) => !t)}
            style={({ pressed }) => [
              styles.dockBtn,
              tilted && styles.dockBtnActive,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="切换平铺与微倾视效"
          >
            <Ionicons name="layers-outline" size={16} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>{tilted ? '微倾' : '平铺'}</Text>
          </Pressable>

          <Pressable
            onPress={handleCycleSortMode}
            style={({ pressed }) => [
              styles.dockBtn,
              sortMode !== 'classic' && styles.dockBtnActive,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="切换专辑墙智能排布"
          >
            <Ionicons name="color-palette-outline" size={16} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>
              {sortMode === 'recent' ? '常听' : sortMode === 'color' ? '色系' : '经典'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShuffleSeed((s) => s + 1)}
            style={({ pressed }) => [
              styles.dockBtn,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="随机洗牌排序"
          >
            <Ionicons name="shuffle-outline" size={16} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>洗牌</Text>
          </Pressable>
        </View>
      </Animated.View>

      {/* 导入歌单到专辑墙弹窗 */}
      <Modal
        visible={importModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setImportModalVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setImportModalVisible(false)}
          />
          <View
            style={[
              styles.importSheet,
              isCompactLandscape && styles.importSheetCompact,
              {
                paddingBottom: Math.max(insets.bottom, 12) + 10,
              },
            ]}
          >
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitleWrap}>
                <Text style={styles.sheetTitle}>导入歌单到专辑墙</Text>
                <Text style={styles.sheetSub}>
                  可多选已同步歌单或自定义分组，自动去重提取高清专辑封面
                </Text>
              </View>
              <Pressable
                onPress={() => setImportModalVisible(false)}
                hitSlop={10}
                style={styles.sheetCloseBtn}
              >
                <Ionicons name="close" size={18} color="rgba(255,255,255,0.78)" />
              </Pressable>
            </View>

            {/* 混排开关 + 恢复内置按钮 */}
            {importedPlaylists.length > 0 ? (
              <View style={styles.sheetOptionsBar}>
                <View style={styles.mixSwitchRow}>
                  <Text style={styles.mixSwitchLabel}>与内置 51 张精选混排</Text>
                  <Switch
                    value={includeBuiltin}
                    onValueChange={(val) => void setIncludeBuiltin(val)}
                    trackColor={{
                      false: 'rgba(255,255,255,0.16)',
                      true: '#8B9DF8',
                    }}
                  />
                </View>

                <Pressable
                  onPress={() => {
                    void resetToBuiltin();
                    setShuffleSeed(0);
                    setImportHint('已恢复默认内置 51 张精选封面');
                  }}
                  style={({ pressed }) => [
                    styles.resetBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Ionicons name="refresh-outline" size={14} color="rgba(255,255,255,0.82)" />
                  <Text style={styles.resetBtnText}>恢复默认</Text>
                </Pressable>
              </View>
            ) : null}

            {importHint ? (
              <View style={styles.hintBanner}>
                <Ionicons name="checkmark-circle-outline" size={15} color="#A7C080" />
                <Text style={styles.hintBannerText} numberOfLines={1}>
                  {importHint}
                </Text>
              </View>
            ) : null}

            {importCandidates.length > 0 ? (
              <FlatList
                data={importCandidates}
                keyExtractor={(item) => item.key}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.candidateList}
                renderItem={({ item }) => {
                  const importedCount = importedMap.get(item.key);
                  const isImported = importedCount !== undefined;
                  const isBusy = importingKey === item.key;

                  return (
                    <Pressable
                      disabled={Boolean(importingKey)}
                      onPress={() => void handleToggleCandidate(item)}
                      style={({ pressed }) => [
                        styles.candidateRow,
                        isImported && styles.candidateRowActive,
                        pressed && { opacity: 0.84 },
                      ]}
                    >
                      <CoverArtwork
                        uri={item.coverUrl}
                        size={48}
                        borderRadius={10}
                        dark
                      />
                      <View style={styles.candidateMeta}>
                        <Text style={styles.candidateName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.candidateSub} numberOfLines={1}>
                          {item.sourceLabel}
                          {item.trackCount ? ` · ${item.trackCount} 首` : ''}
                          {isImported ? ` · 已导入 ${importedCount} 张封面` : ''}
                        </Text>
                      </View>

                      {isBusy ? (
                        <ActivityIndicator size="small" color="#8B9DF8" />
                      ) : (
                        <View
                          style={[
                            styles.candidateBadge,
                            isImported && styles.candidateBadgeActive,
                          ]}
                        >
                          <Ionicons
                            name={isImported ? 'checkmark' : 'add'}
                            size={15}
                            color={isImported ? '#0B0E14' : '#FFFFFF'}
                          />
                          <Text
                            style={[
                              styles.candidateBadgeText,
                              isImported && styles.candidateBadgeTextActive,
                            ]}
                          >
                            {isImported ? '已导入' : '导入'}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                }}
              />
            ) : (
              <View style={styles.emptyCandidates}>
                <Ionicons
                  name="albums-outline"
                  size={34}
                  color="rgba(255,255,255,0.42)"
                />
                <Text style={styles.emptyCandidatesTitle}>暂无可导入的歌单</Text>
                <Text style={styles.emptyCandidatesSub}>
                  请先在「设置」中扫码登录 QQ 音乐 / 网易云音乐，或导入本地音乐后再来勾选
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* 点击封面弹出的「专辑精赏浮层」 */}
      <Modal
        visible={focusedAlbum !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFocusedAlbum(null)}
      >
        <View
          style={[
            styles.modalBackdrop,
            isCompactLandscape && styles.modalBackdropCompact,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setFocusedAlbum(null)}
          />
          {focusedAlbum ? (
            <View
              style={[
                styles.spotlightCard,
                isCompactLandscape && styles.spotlightCardLandscape,
              ]}
            >
              <LinearGradient
                colors={[
                  `${focusedAlbum.accentColor}44`,
                  'rgba(14, 17, 26, 0.94)',
                ]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />

              <Image
                source={focusedAlbum.source}
                resizeMode="cover"
                style={[
                  styles.spotlightCover,
                  { width: spotlightSize, height: spotlightSize },
                ]}
              />

              <View
                style={[
                  styles.spotlightRightCol,
                  isCompactLandscape && styles.spotlightRightColLandscape,
                ]}
              >
                <View
                  style={[
                    styles.spotlightMeta,
                    isCompactLandscape && styles.spotlightMetaLandscape,
                  ]}
                >
                  <Text
                    style={[
                      styles.spotlightTitle,
                      isCompactLandscape && styles.spotlightTitleLandscape,
                    ]}
                    numberOfLines={2}
                  >
                    {focusedAlbum.title}
                  </Text>
                  <Text
                    style={[
                      styles.spotlightArtist,
                      isCompactLandscape && styles.spotlightArtistLandscape,
                    ]}
                    numberOfLines={1}
                  >
                    {focusedAlbum.artist}
                  </Text>
                </View>

                <View
                  style={[
                    styles.spotlightActions,
                    isCompactLandscape && styles.spotlightActionsLandscape,
                  ]}
                >
                  {focusedAlbum.track ? (
                    <Pressable
                      onPress={() => handlePlayAlbum(focusedAlbum)}
                      style={({ pressed }) => [
                        styles.spotlightPrimaryBtn,
                        { backgroundColor: focusedAlbum.accentColor },
                        pressed && styles.btnPressed,
                      ]}
                    >
                      <Ionicons name="play" size={16} color="#0B0E14" />
                      <Text style={styles.spotlightPrimaryText}>立即播放</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => handleSearchAlbum(focusedAlbum)}
                      style={({ pressed }) => [
                        styles.spotlightPrimaryBtn,
                        { backgroundColor: focusedAlbum.accentColor },
                        pressed && styles.btnPressed,
                      ]}
                    >
                      <Ionicons name="search" size={16} color="#0B0E14" />
                      <Text style={styles.spotlightPrimaryText}>去搜听这张专辑</Text>
                    </Pressable>
                  )}

                  <Pressable
                    onPress={() => setFocusedAlbum(null)}
                    style={({ pressed }) => [
                      styles.spotlightGhostBtn,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <Text style={styles.spotlightGhostText}>继续欣赏</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07090F',
    position: 'relative',
    overflow: 'hidden',
  },
  topVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  bottomVignette: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 20,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  glassCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 20, 32, 0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 20, 32, 0.66)',
  },
  glassPillBtnAccent: {
    backgroundColor: 'rgba(116, 134, 245, 0.56)',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  screenTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  screenSubtitle: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 12,
    fontWeight: '500',
  },
  bottomDockWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  controlDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(13, 17, 28, 0.80)',
    ...theme.shadows.float,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
  },
  dockBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  dockBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  btnPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.96 }],
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 12, 0.66)',
    justifyContent: 'flex-end',
  },
  importSheet: {
    height: '76%',
    maxHeight: 680,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: '#121622',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 22,
    paddingTop: 10,
    gap: 12,
  },
  importSheetCompact: {
    height: '88%',
    paddingHorizontal: 18,
    gap: 8,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetTitleWrap: {
    flex: 1,
    gap: 3,
  },
  sheetTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
  },
  sheetSub: {
    color: 'rgba(255, 255, 255, 0.60)',
    fontSize: 12,
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  mixSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mixSwitchLabel: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 13,
    fontWeight: '600',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  resetBtnText: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 12,
    fontWeight: '600',
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(167, 192, 128, 0.14)',
  },
  hintBannerText: {
    color: '#A7C080',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  candidateList: {
    gap: 8,
    paddingBottom: 12,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  candidateRowActive: {
    backgroundColor: 'rgba(139, 157, 248, 0.16)',
  },
  candidateMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  candidateName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  candidateSub: {
    color: 'rgba(255, 255, 255, 0.58)',
    fontSize: 12,
  },
  candidateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  candidateBadgeActive: {
    backgroundColor: '#A7C080',
  },
  candidateBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  candidateBadgeTextActive: {
    color: '#0B0E14',
  },
  emptyCandidates: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyCandidatesTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emptyCandidatesSub: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontSize: 13,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 12, 0.74)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalBackdropCompact: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  spotlightCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    gap: 18,
    overflow: 'hidden',
    backgroundColor: '#0F131E',
    ...theme.shadows.artwork,
  },
  spotlightCardLandscape: {
    flexDirection: 'row',
    maxWidth: 560,
    padding: 18,
    gap: 20,
    borderRadius: 24,
  },
  spotlightCover: {
    borderRadius: 18,
  },
  spotlightRightCol: {
    width: '100%',
    alignItems: 'center',
    gap: 16,
  },
  spotlightRightColLandscape: {
    flex: 1,
    width: undefined,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 14,
    minWidth: 0,
  },
  spotlightMeta: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  spotlightMetaLandscape: {
    alignItems: 'flex-start',
    paddingHorizontal: 0,
  },
  spotlightTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  spotlightTitleLandscape: {
    fontSize: 19,
    textAlign: 'left',
  },
  spotlightArtist: {
    color: 'rgba(255, 255, 255, 0.74)',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
  spotlightArtistLandscape: {
    fontSize: 13,
    textAlign: 'left',
  },
  spotlightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
    width: '100%',
  },
  spotlightActionsLandscape: {
    justifyContent: 'flex-start',
    gap: 8,
  },
  spotlightPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
  },
  spotlightPrimaryText: {
    color: '#0B0E14',
    fontSize: 14,
    fontWeight: '700',
  },
  spotlightGhostBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  spotlightGhostText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { AuroraGlassOverlay } from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { AlbumWallMarquee } from '@/components/wall/AlbumWallMarquee';
import {
  WALL_COVER_SIZE_MODES,
  WALL_SPEED_MODES,
  getWallCoverSizeMode,
  type WallCoverSizeKey,
} from '@/components/wall/albumWallLayout';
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

const ARRANGE_MODES: ReadonlyArray<{
  key: AlbumWallSortMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'classic', label: '精选', icon: 'sparkles-outline' },
  { key: 'recent', label: '最近常听', icon: 'time-outline' },
  { key: 'color', label: '色系渐变', icon: 'color-palette-outline' },
];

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
 * - 全出血多行交错对流专辑墙，支持【平铺】与【微倾（3D 倾斜）】平滑过渡切换；
 * - 恒定像素速度（漫游 4.5s/张、标准 2.8s/张、流光 1.7s/张）与单行采样上限；
 * - 顶部支持三种排布模式（精选 / 最近常听 / 主色系光谱渐变）及纯净屏保模式；
 * - 底部居中极光玻璃控制胶囊（无 1px 边框）；点击精赏、长按回缩弹出快捷菜单。
 */
export default function AlbumWallScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, isTablet } = useResponsive();

  const includeBuiltin = useAlbumWallStore((s) => s.includeBuiltin);
  const importedPlaylists = useAlbumWallStore((s) => s.importedPlaylists);
  const pinnedIds = useAlbumWallStore((s) => s.pinnedIds);
  const sortMode = useAlbumWallStore((s) => s.sortMode);
  const coverSize = useAlbumWallStore((s) => s.coverSize);
  const hydrateWall = useAlbumWallStore((s) => s.hydrate);
  const setIncludeBuiltin = useAlbumWallStore((s) => s.setIncludeBuiltin);
  const setSortMode = useAlbumWallStore((s) => s.setSortMode);
  const setCoverSize = useAlbumWallStore((s) => s.setCoverSize);
  const togglePinCover = useAlbumWallStore((s) => s.togglePinCover);
  const importPlaylistTracks = useAlbumWallStore((s) => s.importPlaylistTracks);
  const removeImportedPlaylist = useAlbumWallStore((s) => s.removeImportedPlaylist);
  const resetToBuiltin = useAlbumWallStore((s) => s.resetToBuiltin);

  const playlists = useLibraryStore((s) => s.playlists);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const customShelves = useCustomHeroStore((s) => s.shelves);
  const plugins = usePluginStore((s) => s.plugins);
  const recentTracks = useRecentPlayedStore((s) => s.tracks);
  const playQueue = usePlayerStore((s) => s.playQueue);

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

  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [tilted, setTilted] = useState(false);
  const [pureMode, setPureMode] = useState(false);
  const [sizePickerVisible, setSizePickerVisible] = useState(false);
  const [focusedAlbum, setFocusedAlbum] = useState<AlbumWallItem | null>(null);
  const [quickActionAlbum, setQuickActionAlbum] = useState<AlbumWallItem | null>(null);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [importHint, setImportHint] = useState<string | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const hudOpacity = useRef(new Animated.Value(1)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentSpeed = WALL_SPEED_MODES[speedIdx] ?? WALL_SPEED_MODES[1];
  const currentSizeMode = getWallCoverSizeMode(coverSize);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastText(null), 2000);
  }, []);

  const handleSelectSortMode = useCallback(
    (next: AlbumWallSortMode) => {
      setShuffleSeed(0);
      void setSortMode(next);
    },
    [setSortMode]
  );

  const handleSelectCoverSize = useCallback(
    (nextSize: WallCoverSizeKey) => {
      void setCoverSize(nextSize);
    },
    [setCoverSize]
  );

  const handleShuffle = useCallback(() => {
    if (sortMode === 'color') {
      void setSortMode('classic');
    }
    setShuffleSeed((s) => s + 1);
  }, [sortMode, setSortMode]);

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
        if (target) {
          setSizePickerVisible(false);
        }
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
      setSizePickerVisible(false);
      setFocusedAlbum(item);
    },
    [pureMode, togglePureMode]
  );

  const handleLongPressAlbum = useCallback(
    (item: AlbumWallItem) => {
      if (pureMode) {
        togglePureMode(false);
        return;
      }
      setSizePickerVisible(false);
      setFocusedAlbum(null);
      setQuickActionAlbum(item);
    },
    [pureMode, togglePureMode]
  );

  const handleReplaceQueueAndPlay = useCallback(
    (album: AlbumWallItem) => {
      setQuickActionAlbum(null);
      setFocusedAlbum(null);
      if (album.track) {
        const queue = covers
          .map((c) => c.track)
          .filter((t): t is MusicItem => Boolean(t));
        const targetQueue = queue.length > 0 ? queue : [album.track];
        const startIdx = Math.max(
          0,
          targetQueue.findIndex(
            (t) =>
              t.id === album.track!.id && t.pluginId === album.track!.pluginId
          )
        );
        void playQueue(targetQueue, startIdx);
        router.replace('/player');
        return;
      }
      router.replace({
        pathname: '/search',
        params: { q: album.searchQuery },
      });
    },
    [covers, playQueue, router]
  );

  const handleOpenAlbumDetail = useCallback(
    (album: AlbumWallItem) => {
      const coverUri =
        album.source && typeof album.source === 'object' && 'uri' in album.source
          ? String(album.source.uri)
          : '';
      setQuickActionAlbum(null);
      setFocusedAlbum(null);
      router.push({
        pathname: '/entity',
        params: {
          type: 'album',
          name: encodeURIComponent(album.title),
          artist: encodeURIComponent(album.artist),
          pluginId: encodeURIComponent(album.track?.pluginId || ''),
          coverUrl: encodeURIComponent(coverUri),
        },
      });
    },
    [router]
  );

  const handleTogglePin = useCallback(
    (album: AlbumWallItem) => {
      const wasPinned = pinnedIds.includes(album.id);
      setQuickActionAlbum(null);
      void togglePinCover(album.id);
      showToast(wasPinned ? '已取消置顶' : `已置顶「${album.title}」到首排`);
    },
    [pinnedIds, togglePinCover, showToast]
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
    [
      importingKey,
      importedMap,
      removeImportedPlaylist,
      fetchPlaylistTracks,
      importPlaylistTracks,
    ]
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
    if (sortMode === 'recent') {
      return `最近常听优先 · ${covers.length} 张封面 · 长按快捷操作`;
    }
    if (sortMode === 'color') {
      return `主色系光谱渐变 · ${covers.length} 张封面 · 长按快捷操作`;
    }
    if (importedPlaylists.length === 0) {
      return `${covers.length} 张内置精选 · 相邻行反向流动 · 长按快捷操作`;
    }
    const label =
      importedPlaylists.length === 1
        ? `「${importedPlaylists[0].name}」`
        : `${importedPlaylists.length} 个已导入歌单`;
    const suffix = includeBuiltin ? ' + 内置混排' : '';
    return `${label}${suffix} · ${covers.length} 张封面`;
  }, [sortMode, importedPlaylists, includeBuiltin, covers.length]);

  const modalPaused =
    focusedAlbum !== null || quickActionAlbum !== null || importModalVisible;
  const quickActionPinned = quickActionAlbum
    ? pinnedIds.includes(quickActionAlbum.id)
    : false;

  return (
    <View style={styles.root}>
      <StatusBar style="light" hidden={pureMode} />

      {/* 全出血多行交错反向滚动专辑墙 */}
      <AlbumWallMarquee
        covers={covers}
        viewportWidth={width}
        viewportHeight={height}
        secPerCard={currentSpeed.secPerCard}
        coverSize={coverSize}
        sequentialSlice={sortMode === 'color'}
        tilted={tilted}
        paused={paused || modalPaused}
        onSelectItem={handleSelectAlbum}
        onLongPressItem={handleLongPressAlbum}
      />

      {/* 纯净屏保模式全屏拦截层：轻点任意位置立即退出 */}
      {pureMode ? (
        <Pressable
          style={styles.pureExitLayer}
          onPress={() => togglePureMode(false)}
          accessibilityLabel="退出纯净屏保模式"
        />
      ) : null}

      {/* 顶部 / 底部渐变暗角（约 96dp 高，压住边缘衬托悬浮 HUD，pointerEvents="none"） */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(6, 10, 20, 0.62)', 'rgba(6, 10, 20, 0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.topVignette, { height: insets.top + 96 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(6, 10, 20, 0)', 'rgba(6, 10, 20, 0.62)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.bottomVignette, { height: insets.bottom + 96 }]}
      />

      {/* 顶部悬浮极简导航栏 + 三种排布模式切换 */}
      <Animated.View
        pointerEvents={pureMode ? 'none' : 'box-none'}
        style={[
          styles.topBarWrap,
          {
            paddingTop: insets.top + 10,
            paddingLeft: Math.max(insets.left, 0) + (isTablet ? 24 : 14),
            paddingRight: Math.max(insets.right, 0) + (isTablet ? 24 : 14),
            opacity: hudOpacity,
          },
        ]}
      >
        <View style={styles.topPrimaryRow}>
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
            {isTablet ? (
              <View style={styles.arrangeSwitcher}>
                <AuroraGlassOverlay enabled variant="frost" borderRadius={999} subtle />
                {ARRANGE_MODES.map((mode) => {
                  const active = sortMode === mode.key;
                  return (
                    <Pressable
                      key={mode.key}
                      onPress={() => handleSelectSortMode(mode.key)}
                      style={({ pressed }) => [
                        styles.arrangePill,
                        active && styles.arrangePillActive,
                        pressed && styles.btnPressed,
                      ]}
                    >
                      <Ionicons
                        name={mode.icon}
                        size={13}
                        color={active ? '#FFFFFF' : 'rgba(255,255,255,0.74)'}
                      />
                      <Text
                        style={[
                          styles.arrangePillText,
                          active && styles.arrangePillTextActive,
                        ]}
                      >
                        {mode.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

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
        </View>

        {/* 手机端第二行居中展示三种排布模式，避免挤压标题栏 */}
        {!isTablet ? (
          <View style={styles.compactArrangeRow} pointerEvents="box-none">
            <View style={styles.arrangeSwitcher}>
              <AuroraGlassOverlay enabled variant="frost" borderRadius={999} subtle />
              {ARRANGE_MODES.map((mode) => {
                const active = sortMode === mode.key;
                return (
                  <Pressable
                    key={mode.key}
                    onPress={() => handleSelectSortMode(mode.key)}
                    style={({ pressed }) => [
                      styles.arrangePill,
                      active && styles.arrangePillActive,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <Ionicons
                      name={mode.icon}
                      size={13}
                      color={active ? '#FFFFFF' : 'rgba(255,255,255,0.74)'}
                    />
                    <Text
                      style={[
                        styles.arrangePillText,
                        active && styles.arrangePillTextActive,
                      ]}
                    >
                      {mode.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </Animated.View>

      {/* 轻量反馈提示 */}
      {toastText && !pureMode ? (
        <View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            { bottom: Math.max(insets.bottom, 16) + 74 },
          ]}
        >
          <View style={styles.toastPill}>
            <Text style={styles.toastText} numberOfLines={1}>
              {toastText}
            </Text>
          </View>
        </View>
      ) : null}

      {/* 底部居中悬浮极光玻璃控制胶囊（无 1px 边框）+ 可展开封面大小浮条 */}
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
        {sizePickerVisible && !pureMode ? (
          <View style={styles.sizePickerPill}>
            <AuroraGlassOverlay enabled variant="frost" borderRadius={999} />
            <Text style={styles.sizePickerLabel}>封面大小</Text>
            <View style={styles.sizePickerRow}>
              {WALL_COVER_SIZE_MODES.map((mode) => {
                const active = coverSize === mode.key;
                return (
                  <Pressable
                    key={mode.key}
                    onPress={() => handleSelectCoverSize(mode.key)}
                    style={({ pressed }) => [
                      styles.sizeChip,
                      active && styles.sizeChipActive,
                      pressed && styles.btnPressed,
                    ]}
                    accessibilityLabel={`封面大小：${mode.label}`}
                  >
                    <Text
                      style={[
                        styles.sizeChipText,
                        active && styles.sizeChipTextActive,
                      ]}
                    >
                      {mode.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.controlDock}>
          <AuroraGlassOverlay enabled variant="frost" borderRadius={999} />

          <Pressable
            onPress={() => setPaused((p) => !p)}
            style={({ pressed }) => [
              styles.dockBtn,
              !isTablet && styles.dockBtnCompact,
              paused && styles.dockBtnActive,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel={paused ? '继续滚动' : '暂停滚动'}
          >
            <Ionicons
              name={paused ? 'play' : 'pause'}
              size={15}
              color="#FFFFFF"
            />
            <Text style={styles.dockBtnText}>{paused ? '继续' : '暂停'}</Text>
          </Pressable>

          <Pressable
            onPress={() => setSpeedIdx((i) => (i + 1) % WALL_SPEED_MODES.length)}
            style={({ pressed }) => [
              styles.dockBtn,
              !isTablet && styles.dockBtnCompact,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="切换滚动速度"
          >
            <Ionicons name="speedometer-outline" size={15} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>{currentSpeed.label}</Text>
          </Pressable>

          <Pressable
            onPress={() => setSizePickerVisible((v) => !v)}
            style={({ pressed }) => [
              styles.dockBtn,
              !isTablet && styles.dockBtnCompact,
              (sizePickerVisible || coverSize !== 'md') && styles.dockBtnActive,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel={`调整封面大小，当前${currentSizeMode.label}`}
          >
            <Ionicons name="grid-outline" size={14} color="#FFFFFF" />
            <Text style={styles.dockBtnText}>{currentSizeMode.label}</Text>
          </Pressable>

          {/* 视角双态高亮切换：「平铺」/「微倾」 */}
          <View style={styles.viewModeSegment}>
            <Pressable
              onPress={() => setTilted(false)}
              style={({ pressed }) => [
                styles.viewModeChip,
                !tilted && styles.viewModeChipActive,
                pressed && styles.btnPressed,
              ]}
              accessibilityLabel="平铺视角"
            >
              <Text
                style={[
                  styles.viewModeChipText,
                  !tilted && styles.viewModeChipTextActive,
                ]}
              >
                平铺
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTilted(true)}
              style={({ pressed }) => [
                styles.viewModeChip,
                tilted && styles.viewModeChipActive,
                pressed && styles.btnPressed,
              ]}
              accessibilityLabel="微倾 3D 视角"
            >
              <Text
                style={[
                  styles.viewModeChipText,
                  tilted && styles.viewModeChipTextActive,
                ]}
              >
                微倾
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleShuffle}
            style={({ pressed }) => [
              styles.dockBtn,
              !isTablet && styles.dockBtnCompact,
              pressed && styles.btnPressed,
            ]}
            accessibilityLabel="随机洗牌排序"
          >
            <Ionicons name="shuffle-outline" size={15} color="#FFFFFF" />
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

      {/* 长按封面弹出的极光玻璃快捷菜单 */}
      <Modal
        visible={quickActionAlbum !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQuickActionAlbum(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setQuickActionAlbum(null)}
          />
          {quickActionAlbum ? (
            <View style={styles.quickMenuCard}>
              <AuroraGlassOverlay
                enabled
                variant="frost"
                borderRadius={24}
                accentGlowColor={`${quickActionAlbum.accentColor}44`}
              />

              <View style={styles.quickMenuHead}>
                <Image
                  source={quickActionAlbum.source}
                  resizeMode="cover"
                  style={styles.quickMenuThumb}
                />
                <View style={styles.quickMenuMeta}>
                  <Text style={styles.quickMenuTitle} numberOfLines={1}>
                    {quickActionAlbum.title}
                  </Text>
                  <Text style={styles.quickMenuArtist} numberOfLines={1}>
                    {quickActionAlbum.artist}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setQuickActionAlbum(null)}
                  hitSlop={10}
                  style={styles.sheetCloseBtn}
                >
                  <Ionicons name="close" size={18} color="rgba(255,255,255,0.78)" />
                </Pressable>
              </View>

              <View style={styles.quickMenuActions}>
                <Pressable
                  onPress={() => handleReplaceQueueAndPlay(quickActionAlbum)}
                  style={({ pressed }) => [
                    styles.quickActionBtn,
                    styles.quickActionBtnPrimary,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Ionicons name="list-outline" size={18} color="#FFFFFF" />
                  <View style={styles.quickActionTextCol}>
                    <Text style={styles.quickActionTitle}>
                      {quickActionAlbum.track
                        ? '替换当前播放队列并播放'
                        : '全网搜听这张专辑'}
                    </Text>
                    <Text style={styles.quickActionSub} numberOfLines={1}>
                      {quickActionAlbum.track
                        ? '以当前专辑墙曲目替换播放队列并立即起播'
                        : '快速检索该专辑曲目并开始播放'}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => handleTogglePin(quickActionAlbum)}
                  style={({ pressed }) => [
                    styles.quickActionBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Ionicons
                    name={quickActionPinned ? 'pin' : 'pin-outline'}
                    size={18}
                    color="#FFFFFF"
                  />
                  <View style={styles.quickActionTextCol}>
                    <Text style={styles.quickActionTitle}>
                      {quickActionPinned ? '取消置顶' : '置顶到封面墙首排'}
                    </Text>
                    <Text style={styles.quickActionSub} numberOfLines={1}>
                      {quickActionPinned
                        ? '恢复该封面在专辑墙中的默认排位'
                        : '优先固定在专辑墙前排循环展示'}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => handleOpenAlbumDetail(quickActionAlbum)}
                  style={({ pressed }) => [
                    styles.quickActionBtn,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Ionicons name="disc-outline" size={18} color="#FFFFFF" />
                  <View style={styles.quickActionTextCol}>
                    <Text style={styles.quickActionTitle}>查看专辑详情</Text>
                    <Text style={styles.quickActionSub} numberOfLines={1}>
                      浏览该专辑完整曲目列表与发行信息
                    </Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ) : null}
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
                  <Pressable
                    onPress={() => handleReplaceQueueAndPlay(focusedAlbum)}
                    style={({ pressed }) => [
                      styles.spotlightPrimaryBtn,
                      { backgroundColor: focusedAlbum.accentColor },
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <Ionicons
                      name={focusedAlbum.track ? 'play' : 'search'}
                      size={16}
                      color="#0B0E14"
                    />
                    <Text style={styles.spotlightPrimaryText}>
                      {focusedAlbum.track ? '立即播放' : '去搜听这张专辑'}
                    </Text>
                  </Pressable>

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
    backgroundColor: '#060A14',
    position: 'relative',
    overflow: 'hidden',
  },
  pureExitLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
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
  topBarWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    gap: 10,
    zIndex: 20,
  },
  topPrimaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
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
  compactArrangeRow: {
    alignItems: 'center',
  },
  arrangeSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(12, 16, 28, 0.68)',
    overflow: 'hidden',
  },
  arrangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  arrangePillActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
  },
  arrangePillText: {
    color: 'rgba(255, 255, 255, 0.74)',
    fontSize: 12,
    fontWeight: '600',
  },
  arrangePillTextActive: {
    color: '#FFFFFF',
  },
  glassCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(12, 16, 28, 0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 19,
    backgroundColor: 'rgba(12, 16, 28, 0.66)',
  },
  glassPillBtnAccent: {
    backgroundColor: 'rgba(116, 134, 245, 0.56)',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  screenTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  screenSubtitle: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 11.5,
    fontWeight: '500',
  },
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 25,
  },
  toastPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(12, 16, 28, 0.86)',
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  bottomDockWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 10,
    zIndex: 20,
  },
  sizePickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingLeft: 13,
    paddingRight: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(12, 16, 28, 0.80)',
    overflow: 'hidden',
    ...theme.shadows.float,
  },
  sizePickerLabel: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 12,
    fontWeight: '600',
  },
  sizePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 2,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  sizeChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  sizeChipActive: {
    backgroundColor: 'rgba(139, 157, 248, 0.82)',
  },
  sizeChipText: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontSize: 12,
    fontWeight: '600',
  },
  sizeChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  controlDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(12, 16, 28, 0.76)',
    overflow: 'hidden',
    ...theme.shadows.float,
  },
  dockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
  },
  dockBtnCompact: {
    paddingHorizontal: 8,
  },
  dockBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
  },
  dockBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  viewModeSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  viewModeChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  viewModeChipActive: {
    backgroundColor: 'rgba(139, 157, 248, 0.78)',
  },
  viewModeChipText: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 12.5,
    fontWeight: '600',
  },
  viewModeChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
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
    backgroundColor: 'rgba(4, 6, 12, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalBackdropCompact: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  quickMenuCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 18,
    gap: 14,
    backgroundColor: 'rgba(14, 18, 30, 0.94)',
    overflow: 'hidden',
    ...theme.shadows.artwork,
  },
  quickMenuHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  quickMenuThumb: {
    width: 52,
    height: 52,
    borderRadius: 11,
    backgroundColor: '#171C2B',
  },
  quickMenuMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  quickMenuTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  quickMenuArtist: {
    color: 'rgba(255, 255, 255, 0.66)',
    fontSize: 13,
    fontWeight: '500',
  },
  quickMenuActions: {
    gap: 8,
  },
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  quickActionBtnPrimary: {
    backgroundColor: 'rgba(116, 134, 245, 0.42)',
  },
  quickActionTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  quickActionTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  quickActionSub: {
    color: 'rgba(255, 255, 255, 0.64)',
    fontSize: 11.5,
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

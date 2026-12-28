import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { AnimatedAlbumDeck } from '@/components/player/AnimatedAlbumDeck';
import { CommentsModal } from '@/components/player/CommentsModal';
import { LyricView } from '@/components/player/LyricView';
import { MvPlayerModal } from '@/components/player/MvPlayerModal';
import { ProgressSlider } from '@/components/player/ProgressSlider';
import { QueueModal } from '@/components/player/QueueModal';
import { SleepTimerModal } from '@/components/player/SleepTimerModal';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { useResponsive } from '@/hooks/useResponsive';
import { setKeepScreenOn } from '@/services/audio/androidMediaNotification';
import {
  buildPlaylistKey,
  buildTrackFavoriteKey,
  supportsRemoteFavorite,
  useLibraryStore,
} from '@/store/libraryStore';
import { buildCacheTrackKey, useOfflineCacheStore } from '@/store/offlineCacheStore';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSleepTimerStore } from '@/store/sleepTimerStore';
import { originMotion } from '@/theme/motion';
import { playerOverlayProgress } from '@/theme/playerTransition';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { PlayMode } from '@/types/player';
import { useArtworkPalette } from '@/utils/artworkColor';

function getPlayModeMeta(mode: PlayMode): {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
} {
  switch (mode) {
    case 'loop':
      return { icon: 'repeat', label: '单曲循环' };
    case 'shuffle':
      return { icon: 'shuffle', label: '随机播放' };
    default:
      return { icon: 'reorder-three-outline', label: '顺序播放' };
  }
}

/**
 * 全屏沉浸播放页（OriginOS 物理滑动转场 + 切歌封面左出下浮 + 纯音乐统一右侧留白）：
 * - 切歌时：旧专辑封面左移渐隐，新专辑封面从其下方伴随弹簧阻尼自然浮现
 * - 纯音乐：保持与常规歌曲一致的左侧封面与右侧标题结构，右侧歌词区自然留白不显示歌词
 * - 进入/返回主界面：OriginOS 物理弹簧上滑展开、下滑轻缩放收起，支持顶部手柄下拉跟手打断返回
 */
export default function FullScreenPlayer() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isAppActive = useIsAppActive();
  const { width, height, isPlayerSplitLayout } = useResponsive();
  const fontScale = useFontScale();
  const [queueVisible, setQueueVisible] = useState(false);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [mvVisible, setMvVisible] = useState(false);
  const [sleepTimerVisible, setSleepTimerVisible] = useState(false);
  const [addPlaylistVisible, setAddPlaylistVisible] = useState(false);
  const [cleanMode, setCleanMode] = useState(false);
  const sleepTimerMode = useSleepTimerStore((s) => s.mode);
  const downloadTrack = useOfflineCacheStore((s) => s.downloadTrack);
  const preferredQuality = useSettingsStore((s) => s.preferredQuality);
  const isCurrentCached = useOfflineCacheStore((s) =>
    currentTrack ? Boolean(s.entries[buildCacheTrackKey(currentTrack)]) : false
  );
  const [modeToast, setModeToast] = useState<string | null>(null);
  const [toastIcon, setToastIcon] = useState<keyof typeof Ionicons.glyphMap | null>(null);
  const modeToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chromeOpacity = useRef(new Animated.Value(1)).current;
  const cleanCoverAnim = useRef(new Animated.Value(0)).current;

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  // 移除 positionMs/durationMs 订阅，交由 ProgressSlider 与 LyricView 内部零重绘管理
  const playMode = usePlayerStore((s) => s.playMode);
  const parsedLyric = usePlayerStore((s) => s.parsedLyric);
  const lyricLoading = usePlayerStore((s) => s.lyricLoading);
  const errorMessage = usePlayerStore((s) => s.errorMessage);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const cyclePlayMode = usePlayerStore((s) => s.cyclePlayMode);
  const clearError = usePlayerStore((s) => s.clearError);

  const ensureFavoriteLoaded = useLibraryStore((s) => s.ensureFavoriteLoaded);
  const toggleTrackFavorite = useLibraryStore((s) => s.toggleTrackFavorite);

  const currentFavoriteBusy = useLibraryStore((s) =>
    currentTrack ? Boolean(s.favoriteBusyMap[buildTrackFavoriteKey(currentTrack)]) : false
  );
  const isCurrentFavorited = useLibraryStore((s) => {
    if (!currentTrack) return false;
    const tKey = buildTrackFavoriteKey(currentTrack);
    if (typeof s.favoriteOverrides[tKey] === 'boolean') {
      return s.favoriteOverrides[tKey];
    }
    const fav = s.playlists.find(
      (p) => p.pluginId === currentTrack.pluginId && p.category === 'favorite'
    );
    if (!fav) return false;
    const list = s.tracksByKey[buildPlaylistKey(fav.pluginId, fav.id)];
    if (!list) return false;
    return list.some(
      (t) => t.id === currentTrack.id && t.pluginId === currentTrack.pluginId
    );
  });

  const showPlayerToast = useCallback(
    (text: string, icon?: keyof typeof Ionicons.glyphMap) => {
      setModeToast(text);
      setToastIcon(icon ?? null);
      if (modeToastTimerRef.current) clearTimeout(modeToastTimerRef.current);
      modeToastTimerRef.current = setTimeout(() => {
        setModeToast(null);
        setToastIcon(null);
      }, 1800);
    },
    []
  );

  useEffect(() => {
    if (currentTrack?.pluginId) {
      void ensureFavoriteLoaded(currentTrack.pluginId);
    }
  }, [currentTrack?.pluginId, ensureFavoriteLoaded]);

  const canFavoriteCurrent = Boolean(
    currentTrack && supportsRemoteFavorite(currentTrack.pluginId)
  );

  const handleToggleCurrentFavorite = useCallback(async () => {
    if (!currentTrack || !canFavoriteCurrent) return;
    const res = await toggleTrackFavorite(currentTrack);
    if (res.message) {
      showPlayerToast(
        res.message,
        res.ok ? (res.liked ? 'heart' : 'heart-outline') : 'alert-circle-outline'
      );
    }
  }, [currentTrack, canFavoriteCurrent, toggleTrackFavorite, showPlayerToast]);

  const showTranslation = useSettingsStore((s) => s.showTranslation);
  const showRomanization = useSettingsStore((s) => s.showRomanization);
  const toggleTranslation = useSettingsStore((s) => s.toggleTranslation);
  const toggleRomanization = useSettingsStore((s) => s.toggleRomanization);

  const handleSeek = useCallback((ms: number) => {
    void seekTo(ms);
  }, [seekTo]);
  const handleToggleTranslation = useCallback(() => {
    void toggleTranslation();
  }, [toggleTranslation]);
  const handleToggleRomanization = useCallback(() => {
    void toggleRomanization();
  }, [toggleRomanization]);
  const handleCloseQueue = useCallback(() => setQueueVisible(false), []);
  const handleCloseComments = useCallback(() => setCommentsVisible(false), []);
  const handleCloseMv = useCallback(() => setMvVisible(false), []);

  const handleCyclePlayMode = useCallback(() => {
    const order: PlayMode[] = ['sequence', 'loop', 'shuffle'];
    const nextMode = order[(order.indexOf(playMode) + 1) % order.length];
    const nextLabel = getPlayModeMeta(nextMode).label;
    void cyclePlayMode();
    showPlayerToast(nextLabel);
  }, [playMode, cyclePlayMode, showPlayerToast]);

  const shouldKeepScreenOn =
    isAppActive &&
    Boolean(currentTrack) &&
    (status === 'playing' ||
      status === 'loading' ||
      status === 'buffering' ||
      mvVisible);

  useEffect(() => {
    setKeepScreenOn(shouldKeepScreenOn);
  }, [shouldKeepScreenOn]);

  useEffect(() => {
    return () => {
      setKeepScreenOn(false);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (modeToastTimerRef.current) clearTimeout(modeToastTimerRef.current);
    };
  }, []);

  const handleOpenMv = useCallback(() => {
    if (!currentTrack) return;
    // 打开应用内 MV 时自动暂停当前音乐，避免双音轨重叠
    if (status === 'playing') {
      void togglePlayPause();
    }
    setMvVisible(true);
  }, [currentTrack, status, togglePlayPause]);

  // 与主界面共享同一条物理进度值（0 = 收起回到主界面，1 = 全屏展开）
  const isDismissingRef = useRef(false);

  // 切歌时曲目标题与歌手微错峰淡入
  const metaAnim = useRef(new Animated.Value(1)).current;
  const currentTrackKey = currentTrack
    ? `${currentTrack.pluginId}::${currentTrack.id}`
    : 'none';

  useEffect(() => {
    playerOverlayProgress.stopAnimation();
    playerOverlayProgress.setValue(0);
    Animated.timing(playerOverlayProgress, {
      toValue: 1,
      duration: 500,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();

    return () => {
      playerOverlayProgress.stopAnimation();
      playerOverlayProgress.setValue(0);
    };
  }, []);

  const toggleCleanMode = useCallback(() => {
    setCleanMode((prev) => {
      const next = !prev;
      chromeOpacity.stopAnimation();
      cleanCoverAnim.stopAnimation();
      if (next) {
        // 进入纯净模式：UI 柔缓淡出，专辑封面错峰 60ms 后缓慢舒展放大并沉降回视觉正中
        Animated.parallel([
          Animated.timing(chromeOpacity, {
            toValue: 0,
            duration: 420,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(60),
            Animated.timing(cleanCoverAnim, {
              toValue: 1,
              duration: 900,
              easing: Easing.bezier(0.16, 1, 0.3, 1),
              useNativeDriver: true,
            }),
          ]),
        ]).start();
      } else {
        // 退出纯净模式：封面柔顺归位，UI 同步淡回
        Animated.parallel([
          Animated.timing(chromeOpacity, {
            toValue: 1,
            duration: 380,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.timing(cleanCoverAnim, {
            toValue: 0,
            duration: 580,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
        ]).start();
      }
      return next;
    });
  }, [chromeOpacity, cleanCoverAnim]);

  useEffect(() => {
    metaAnim.stopAnimation();
    metaAnim.setValue(0);
    Animated.sequence([
      Animated.delay(originMotion.staggerMs),
      Animated.spring(metaAnim, {
        toValue: 1,
        ...originMotion.pageSpring,
      }),
    ]).start();
  }, [currentTrackKey, metaAnim]);

  const dismissPlayer = useCallback(() => {
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;

    // 播放页下滑与底层主界面上浮聚焦由同一条 playerOverlayProgress 同步完成
    Animated.timing(playerOverlayProgress, {
      toValue: 0,
      duration: 460,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start(() => {
      router.back();
    });
  }, [router]);

  // 顶部手柄区支持跟手下拉收起：下拉每一像素都同步驱动底层主界面浮现与聚焦
  const handlePanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy >= 0) {
            const dragRange = Math.max(240, height * 0.42);
            const nextProgress = Math.max(0, Math.min(1, 1 - gesture.dy / dragRange));
            playerOverlayProgress.setValue(nextProgress);
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 82 || gesture.vy > 0.7) {
            dismissPlayer();
          } else {
            Animated.spring(playerOverlayProgress, {
              toValue: 1,
              ...originMotion.pageSpring,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(playerOverlayProgress, {
            toValue: 1,
            ...originMotion.pageSpring,
          }).start();
        },
      }),
    [height, dismissPlayer]
  );

  const isPlaying = status === 'playing';
  const isBusy = status === 'loading' || status === 'buffering';
  const isInstrumental = !lyricLoading && parsedLyric.mode === 'instrumental';
  const modeMeta = getPlayModeMeta(playMode);
  const fallbackTint =
    typeof currentTrack?.extra?.accentTint === 'string'
      ? currentTrack.extra.accentTint
      : undefined;
  const artworkPalette = useArtworkPalette(currentTrack?.coverUrl, fallbackTint);

  // 矮屏横屏（如手机横屏 height < 560dp）启用紧凑高度预算，防止封面把进度条与播放控制挤出屏幕；
  // 平板大屏收束至 250–390dp 黄金比例，为四周与纯净模式放大预留充足留白，避免放大顶到屏幕边缘。
  const isCompactLandscape = isPlayerSplitLayout && height < 560;
  const splitCoverSize = useMemo(() => {
    if (isCompactLandscape) {
      const verticalChrome =
        Math.max(insets.top, 6) + Math.max(insets.bottom, 8) + 28;
      const availableH = Math.max(210, height - verticalChrome);
      // 预留紧凑进度条 (~44dp) + 紧凑播放控制行 (~44dp) + 间距 (~18dp) = 106dp
      return Math.round(
        Math.max(124, Math.min(236, width * 0.32, availableH - 106))
      );
    }
    return Math.round(
      Math.min(390, Math.max(250, Math.min(width * 0.34, height * 0.5)))
    );
  }, [isCompactLandscape, insets.top, insets.bottom, height, width]);

  const splitLeftWidth = isCompactLandscape
    ? Math.max(splitCoverSize, Math.min(300, Math.round(width * 0.37)))
    : Math.max(splitCoverSize, Math.min(340, Math.round(width * 0.34)));

  const portraitCoverSize = Math.round(
    Math.min(340, Math.max(220, Math.min(width * 0.72, height * 0.42)))
  );

  const splitCleanTargetScale = useMemo(() => {
    if (isCompactLandscape) {
      return Number(
        Math.min(1.32, Math.max(1.12, (height * 0.76) / Math.max(1, splitCoverSize))).toFixed(3)
      );
    }
    return Number(
      Math.min(1.1, Math.max(1.05, (height * 0.58) / Math.max(1, splitCoverSize))).toFixed(3)
    );
  }, [isCompactLandscape, height, splitCoverSize]);

  // 平板纯净模式放大时略向内侧（右）平移，抵消左边缘外扩，确保永不顶边
  const splitCleanShiftX = isCompactLandscape
    ? 0
    : Math.round(splitCoverSize * (splitCleanTargetScale - 1) * 0.36);
  const splitCleanShiftY = isCompactLandscape ? 36 : 34;

  const overlayAnims = useMemo(
    () => ({
      sheetTranslateY: playerOverlayProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [Math.min(130, Math.round(height * 0.16)), 0],
      }),
      sheetScale: playerOverlayProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.97, 1],
      }),
      sheetOpacity: playerOverlayProgress.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.84, 1],
      }),
      metaTranslateY: metaAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [12, 0],
      }),
      splitCoverScale: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, splitCleanTargetScale],
      }),
      splitCoverShiftX: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, splitCleanShiftX],
      }),
      splitCoverShiftY: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, splitCleanShiftY],
      }),
      portraitInstrumentalScale: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.15],
      }),
      portraitInstrumentalShiftY: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 20],
      }),
      portraitCompactScale: cleanCoverAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.08],
      }),
    }),
    [height, metaAnim, cleanCoverAnim, splitCleanTargetScale, splitCleanShiftX, splitCleanShiftY]
  );

  const controlsBlock = (
    <Animated.View
      pointerEvents={cleanMode ? 'none' : 'auto'}
      style={[
        styles.controlsSection,
        isCompactLandscape && styles.controlsSectionCompact,
        { opacity: chromeOpacity },
      ]}
    >
      <ProgressSlider
        accentColor={artworkPalette.glowColor}
        onSeek={handleSeek}
        disabled={!currentTrack}
      />

      {/* 喜欢 / 评论 / MV 交互条：置于进度条与播放键之间，不遮挡顶部歌名 */}
      <View
        style={[
          styles.trackActionsRow,
          isCompactLandscape && styles.trackActionsRowCompact,
        ]}
      >
        {canFavoriteCurrent ? (
          <Pressable
            disabled={currentFavoriteBusy}
            style={({ pressed }) => [
              styles.trackActionBtn,
              isCompactLandscape && styles.trackActionBtnCompact,
              pressed && styles.trackActionBtnPressed,
              currentFavoriteBusy && { opacity: 0.45 },
            ]}
            onPress={() => void handleToggleCurrentFavorite()}
            accessibilityLabel={isCurrentFavorited ? '取消收藏' : '收藏到我喜欢'}
          >
            <Ionicons
              name={isCurrentFavorited ? 'heart' : 'heart-outline'}
              size={isCompactLandscape ? 18 : 20}
              color={isCurrentFavorited ? '#F472B6' : 'rgba(255,255,255,0.82)'}
            />
          </Pressable>
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.trackActionBtn,
            isCompactLandscape && styles.trackActionBtnCompact,
            pressed && styles.trackActionBtnPressed,
          ]}
          disabled={!currentTrack}
          onPress={() => setCommentsVisible(true)}
          accessibilityLabel="打开评论区"
        >
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={isCompactLandscape ? 17 : 19}
            color="rgba(255,255,255,0.82)"
          />
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.trackActionBtn,
            isCompactLandscape && styles.trackActionBtnCompact,
            pressed && styles.trackActionBtnPressed,
          ]}
          disabled={!currentTrack}
          onPress={() => void handleOpenMv()}
          accessibilityLabel="观看 MV"
        >
          <Ionicons
            name="videocam-outline"
            size={isCompactLandscape ? 18 : 20}
            color="rgba(255,255,255,0.82)"
          />
        </Pressable>
      </View>

      <View style={styles.transportRow}>
        <Pressable
          style={[
            styles.secondaryControl,
            isCompactLandscape && styles.secondaryControlCompact,
            playMode !== 'sequence' && styles.activeModeControl,
          ]}
          onPress={handleCyclePlayMode}
          accessibilityLabel={modeMeta.label}
        >
          <View style={styles.modeIconWrap}>
            <Ionicons
              name={modeMeta.icon}
              size={isCompactLandscape ? 19 : 21}
              color={
                playMode === 'sequence'
                  ? 'rgba(255, 255, 255, 0.50)'
                  : '#FFFFFF'
              }
            />
            {playMode === 'loop' ? (
              <View style={styles.loopOneBadge}>
                <Text style={styles.loopOneText}>1</Text>
              </View>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          style={[
            styles.secondaryControl,
            isCompactLandscape && styles.secondaryControlCompact,
          ]}
          disabled={!currentTrack}
          onPress={() => void previous()}
          accessibilityLabel="上一首"
        >
          <Ionicons
            name="play-skip-back"
            size={isCompactLandscape ? 21 : 26}
            color="#FFFFFF"
          />
        </Pressable>

        <Pressable
          style={[
            styles.applePlayBtn,
            isCompactLandscape && styles.applePlayBtnCompact,
          ]}
          disabled={!currentTrack}
          onPress={() => void togglePlayPause()}
          accessibilityLabel={isPlaying ? '暂停' : '播放'}
        >
          {isBusy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={isCompactLandscape ? 30 : 40}
              color="#FFFFFF"
            />
          )}
        </Pressable>

        <Pressable
          style={[
            styles.secondaryControl,
            isCompactLandscape && styles.secondaryControlCompact,
          ]}
          disabled={!currentTrack}
          onPress={() => void next()}
          accessibilityLabel="下一首"
        >
          <Ionicons
            name="play-skip-forward"
            size={isCompactLandscape ? 21 : 26}
            color="#FFFFFF"
          />
        </Pressable>

        <Pressable
          style={[
            styles.secondaryControl,
            isCompactLandscape && styles.secondaryControlCompact,
          ]}
          onPress={() => setQueueVisible(true)}
          accessibilityLabel="打开播放队列"
        >
          <Ionicons
            name="list-outline"
            size={isCompactLandscape ? 19 : 22}
            color="rgba(255, 255, 255, 0.72)"
          />
        </Pressable>
      </View>
    </Animated.View>
  );

  return (
    <View style={styles.modalBackdrop}>
      <StatusBar style="light" />

      <Animated.View
        style={[
          styles.sheetRoot,
          {
            opacity: overlayAnims.sheetOpacity,
            transform: [
              { translateY: overlayAnims.sheetTranslateY },
              { scale: overlayAnims.sheetScale },
            ],
          },
        ]}
      >
        {/* 整屏统一无边界高饱和流体氛围画布（切歌 880ms 交叉淡变 + 极端专辑主色/撞色光晕） */}
        <AmbientBackdrop
          artworkUri={currentTrack?.coverUrl}
          tintColor={artworkPalette.backdropTint}
          auraColor={artworkPalette.auraRgba}
          secondaryColor={artworkPalette.secondaryRgba}
          intensity="player"
        />

        {/* 轻触空白区域平滑切换「纯净画框模式」（仅留封面 + 歌名 + 歌词） */}
        <Pressable
          style={[
            styles.innerContainer,
            {
              paddingTop: isCompactLandscape
                ? Math.max(insets.top, 6) + 2
                : insets.top + theme.spacing.md,
              paddingBottom: isCompactLandscape
                ? Math.max(insets.bottom, 8)
                : Math.max(insets.bottom, theme.spacing.lg),
              paddingLeft: Math.max(insets.left, 0) + (isCompactLandscape ? 16 : theme.spacing.xl),
              paddingRight: Math.max(insets.right, 0) + (isCompactLandscape ? 16 : theme.spacing.xl),
            },
          ]}
          onPress={toggleCleanMode}
        >
          {/* 顶部跟手下拉收起区（点按或向下轻滑即可伴随联动动效退回主界面） */}
          <Animated.View
            pointerEvents={cleanMode ? 'none' : 'auto'}
            style={[
              styles.topHandleRow,
              isCompactLandscape && styles.topHandleRowCompact,
              { opacity: chromeOpacity },
            ]}
            {...handlePanResponder.panHandlers}
          >
            <Pressable
              style={[
                styles.backHit,
                isCompactLandscape && styles.backHitCompact,
              ]}
              onPress={dismissPlayer}
              accessibilityLabel="收起播放页"
            >
              <View style={styles.handlePill} />
            </Pressable>
          </Animated.View>

          {errorMessage ? (
            <View style={styles.errorToast}>
              <Text style={styles.errorToastText} numberOfLines={2}>
                {errorMessage}
              </Text>
              <Pressable onPress={clearError} hitSlop={8}>
                <Ionicons name="close" size={16} color="#FCA5A5" />
              </Pressable>
            </View>
          ) : null}

          {!currentTrack ? (
            <View style={styles.emptyWrap}>
              <CoverArtwork size={180} borderRadius={theme.radius.lg} dark />
              <Text style={styles.emptyTitle}>当前没有正在播放的曲目</Text>
              <Text style={styles.emptySubtitle}>
                返回「我的音乐」或歌单专辑滚动页点击任意封面开始播放
              </Text>
              <Pressable style={styles.returnPill} onPress={dismissPlayer}>
                <Text style={styles.returnPillText}>返回选曲</Text>
              </Pressable>
            </View>
          ) : isPlayerSplitLayout ? (
            /* 横屏/平板统一无边框布局：纯音乐与有词曲位置完全一致，纯音乐时右侧仅不显示歌词 */
            <View
              style={[
                styles.splitStage,
                isCompactLandscape && styles.splitStageCompact,
              ]}
            >
              <View
                style={[
                  styles.leftStage,
                  isCompactLandscape && styles.leftStageCompact,
                  { width: splitLeftWidth },
                ]}
              >
                <Animated.View
                  style={{
                    transform: [
                      { translateX: overlayAnims.splitCoverShiftX },
                      { translateY: overlayAnims.splitCoverShiftY },
                      { scale: overlayAnims.splitCoverScale },
                    ],
                  }}
                >
                  <AnimatedAlbumDeck
                    track={currentTrack}
                    size={splitCoverSize}
                    isPlaying={isPlaying}
                    borderRadius={isCompactLandscape ? 16 : 22}
                  />
                </Animated.View>
                {controlsBlock}
              </View>

              <View
                style={[
                  styles.rightStage,
                  isCompactLandscape && styles.rightStageCompact,
                ]}
              >
                <Animated.View
                  style={[
                    styles.rightHeaderRow,
                    {
                      opacity: metaAnim,
                      transform: [{ translateY: overlayAnims.metaTranslateY }],
                    },
                  ]}
                >
                  <View style={styles.rightTitleGroup}>
                    <Text
                      style={[
                        styles.rightTitle,
                        isCompactLandscape && styles.rightTitleCompact,
                        {
                          fontSize: scaledFont(
                            isCompactLandscape ? 19 : 26,
                            fontScale
                          ),
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {currentTrack.title}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap' }}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/entity',
                            params: {
                              type: 'artist',
                              name: encodeURIComponent(currentTrack.artist),
                              pluginId: encodeURIComponent(currentTrack.pluginId),
                              coverUrl: encodeURIComponent(currentTrack.coverUrl || ''),
                            },
                          })
                        }
                      >
                        <Text
                          style={[
                            styles.rightArtist,
                            isCompactLandscape && styles.rightArtistCompact,
                            {
                              fontSize: scaledFont(
                                isCompactLandscape ? 12 : 14,
                                fontScale
                              ),
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {currentTrack.artist}
                        </Text>
                      </Pressable>
                      {currentTrack.album ? (
                        <Pressable
                          style={{ flexShrink: 1 }}
                          onPress={() =>
                            router.push({
                              pathname: '/entity',
                              params: {
                                type: 'album',
                                name: encodeURIComponent(currentTrack.album || ''),
                                artist: encodeURIComponent(currentTrack.artist),
                                pluginId: encodeURIComponent(currentTrack.pluginId),
                                coverUrl: encodeURIComponent(currentTrack.coverUrl || ''),
                              },
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.rightArtist,
                              isCompactLandscape && styles.rightArtistCompact,
                              {
                                fontSize: scaledFont(
                                  isCompactLandscape ? 12 : 14,
                                  fontScale
                                ),
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {` · ${currentTrack.album}`}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>

                  <Animated.View
                    pointerEvents={cleanMode ? 'none' : 'auto'}
                    style={[styles.rightActions, { opacity: chromeOpacity }]}
                  >
                    <Pressable
                      style={[
                        styles.ghostIconBtn,
                        isCompactLandscape && styles.ghostIconBtnCompact,
                      ]}
                      onPress={() => setAddPlaylistVisible(true)}
                      accessibilityLabel="加入自建歌单"
                    >
                      <Ionicons
                        name="add-circle-outline"
                        size={isCompactLandscape ? 17 : 20}
                        color="rgba(255,255,255,0.84)"
                      />
                    </Pressable>
                    <Pressable
                      style={[
                        styles.ghostIconBtn,
                        isCompactLandscape && styles.ghostIconBtnCompact,
                      ]}
                      onPress={() => {
                        if (!currentTrack) return;
                        void downloadTrack(currentTrack, preferredQuality).then((ok) => {
                          showPlayerToast(
                            ok ? '已离线缓存当前曲目' : '离线缓存失败',
                            ok ? 'checkmark-circle-outline' : 'alert-circle-outline'
                          );
                        });
                      }}
                      accessibilityLabel="离线缓存当前曲目"
                    >
                      <Ionicons
                        name={isCurrentCached ? 'checkmark-circle' : 'cloud-download-outline'}
                        size={isCompactLandscape ? 17 : 20}
                        color={isCurrentCached ? '#4ADE80' : 'rgba(255,255,255,0.84)'}
                      />
                    </Pressable>
                    <Pressable
                      style={[
                        styles.ghostIconBtn,
                        isCompactLandscape && styles.ghostIconBtnCompact,
                      ]}
                      onPress={() => setSleepTimerVisible(true)}
                      accessibilityLabel="睡眠定时器"
                    >
                      <Ionicons
                        name={sleepTimerMode !== 'off' ? 'moon' : 'moon-outline'}
                        size={isCompactLandscape ? 16 : 19}
                        color={sleepTimerMode !== 'off' ? '#FBBF24' : 'rgba(255,255,255,0.84)'}
                      />
                    </Pressable>
                    <Pressable
                      style={[
                        styles.ghostIconBtn,
                        isCompactLandscape && styles.ghostIconBtnCompact,
                      ]}
                      onPress={() => setQueueVisible(true)}
                      accessibilityLabel="查看队列"
                    >
                      <Ionicons
                        name="list"
                        size={isCompactLandscape ? 17 : 20}
                        color="rgba(255,255,255,0.84)"
                      />
                    </Pressable>
                    <Pressable
                      style={[
                        styles.ghostIconBtn,
                        isCompactLandscape && styles.ghostIconBtnCompact,
                      ]}
                      onPress={dismissPlayer}
                      accessibilityLabel="返回主界面"
                    >
                      <Ionicons
                        name="chevron-down"
                        size={isCompactLandscape ? 18 : 21}
                        color="rgba(255,255,255,0.84)"
                      />
                    </Pressable>
                  </Animated.View>
                </Animated.View>

                {/* 有词曲展示 60fps 逐字扫光 + 准星定位歌词；无歌词时统一居中展示“闭上眼睛去欣赏吧” */}
                {isInstrumental ? (
                  <View style={styles.instrumentalQuietArea}>
                    <Text
                      style={[
                        styles.noLyricText,
                        {
                          fontSize: scaledFont(
                            isCompactLandscape ? 16 : 20,
                            fontScale
                          ),
                        },
                      ]}
                    >
                      闭上眼睛去欣赏吧
                    </Text>
                  </View>
                ) : (
                  <LyricView
                    parsedLyric={parsedLyric}
                    isPlaying={isPlaying}
                    accentColor={artworkPalette.glowColor}
                    loading={lyricLoading}
                    compact={isCompactLandscape}
                    showTranslation={showTranslation}
                    showRomanization={showRomanization}
                    onToggleTranslation={handleToggleTranslation}
                    onToggleRomanization={handleToggleRomanization}
                    onSeekTo={handleSeek}
                  />
                )}
              </View>
            </View>
          ) : (
            /* 竖屏/小窗统一布局：无歌词与有歌词保持完全一致的结构，无歌词时中部居中提示“闭上眼睛去欣赏吧” */
            <View style={styles.portraitBody}>
              <View style={styles.portraitHeader}>
                <Animated.View
                  style={{
                    transform: [{ scale: overlayAnims.portraitCompactScale }],
                  }}
                >
                  <AnimatedAlbumDeck
                    track={currentTrack}
                    size={68}
                    isPlaying={isPlaying}
                    borderRadius={12}
                  />
                </Animated.View>
                <Animated.View
                  style={[
                    styles.portraitMeta,
                    {
                      opacity: metaAnim,
                      transform: [{ translateY: overlayAnims.metaTranslateY }],
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.portraitTitle,
                      { fontSize: scaledFont(18, fontScale) },
                    ]}
                    numberOfLines={1}
                  >
                    {currentTrack.title}
                  </Text>
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/entity',
                        params: {
                          type: 'artist',
                          name: encodeURIComponent(currentTrack.artist),
                          pluginId: encodeURIComponent(currentTrack.pluginId),
                          coverUrl: encodeURIComponent(currentTrack.coverUrl || ''),
                        },
                      })
                    }
                  >
                    <Text
                      style={[
                        styles.rightArtist,
                        { fontSize: scaledFont(13, fontScale) },
                      ]}
                      numberOfLines={1}
                    >
                      {currentTrack.artist}
                      {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                    </Text>
                  </Pressable>
                </Animated.View>
                <Animated.View
                  pointerEvents={cleanMode ? 'none' : 'auto'}
                  style={[styles.rightActions, { opacity: chromeOpacity }]}
                >
                  <Pressable
                    style={styles.ghostIconBtn}
                    onPress={() => setAddPlaylistVisible(true)}
                    accessibilityLabel="加入自建歌单"
                  >
                    <Ionicons name="add-circle-outline" size={20} color="rgba(255,255,255,0.88)" />
                  </Pressable>
                  <Pressable
                    style={styles.ghostIconBtn}
                    onPress={() => setSleepTimerVisible(true)}
                    accessibilityLabel="睡眠定时器"
                  >
                    <Ionicons
                      name={sleepTimerMode !== 'off' ? 'moon' : 'moon-outline'}
                      size={19}
                      color={sleepTimerMode !== 'off' ? '#FBBF24' : 'rgba(255,255,255,0.88)'}
                    />
                  </Pressable>
                  <Pressable
                    style={styles.ghostIconBtn}
                    onPress={dismissPlayer}
                    accessibilityLabel="收起播放页"
                  >
                    <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
                  </Pressable>
                </Animated.View>
              </View>

              {isInstrumental ? (
                <View style={styles.portraitNoLyricArea}>
                  <Text
                    style={[
                      styles.noLyricText,
                      { fontSize: scaledFont(16, fontScale) },
                    ]}
                  >
                    闭上眼睛去欣赏吧
                  </Text>
                </View>
              ) : (
                <View style={styles.portraitLyricArea}>
                  <LyricView
                    parsedLyric={parsedLyric}
                    isPlaying={isPlaying}
                    accentColor={artworkPalette.glowColor}
                    loading={lyricLoading}
                    compact
                    showTranslation={showTranslation}
                    showRomanization={showRomanization}
                    onToggleTranslation={handleToggleTranslation}
                    onToggleRomanization={handleToggleRomanization}
                    onSeekTo={handleSeek}
                  />
                </View>
              )}

              {controlsBlock}
            </View>
          )}
        </Pressable>
      </Animated.View>

      {modeToast ? (
        <View pointerEvents="none" style={styles.modeToastWrap}>
          <View style={styles.modeToastPill}>
            <Ionicons
              name={toastIcon ?? modeMeta.icon}
              size={14}
              color={toastIcon === 'heart' ? '#F472B6' : '#FFFFFF'}
            />
            <Text style={styles.modeToastText}>{modeToast}</Text>
          </View>
        </View>
      ) : null}

      {queueVisible ? (
        <QueueModal visible onClose={handleCloseQueue} />
      ) : null}
      {commentsVisible ? (
        <CommentsModal
          visible
          track={currentTrack}
          onClose={handleCloseComments}
        />
      ) : null}
      {mvVisible ? (
        <MvPlayerModal
          visible
          track={currentTrack}
          onClose={handleCloseMv}
        />
      ) : null}
      <SleepTimerModal
        visible={sleepTimerVisible}
        onClose={() => setSleepTimerVisible(false)}
      />
      <AddToPlaylistModal
        visible={addPlaylistVisible && Boolean(currentTrack)}
        tracks={currentTrack ? [currentTrack] : []}
        onClose={() => setAddPlaylistVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sheetRoot: {
    flex: 1,
    backgroundColor: theme.colors.playerBg,
    position: 'relative',
    overflow: 'hidden',
  },
  innerContainer: {
    flex: 1,
  },
  topHandleRow: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 32,
    marginBottom: theme.spacing.sm,
  },
  topHandleRowCompact: {
    height: 18,
    marginBottom: 4,
  },
  backHit: {
    paddingHorizontal: 44,
    paddingVertical: 12,
  },
  backHitCompact: {
    paddingHorizontal: 36,
    paddingVertical: 5,
  },
  handlePill: {
    width: 48,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  errorToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: 'rgba(220, 38, 38, 0.28)',
    marginBottom: theme.spacing.sm,
    alignSelf: 'center',
    maxWidth: 540,
  },
  errorToastText: {
    flex: 1,
    ...theme.typography.caption,
    color: '#FECACA',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  emptyTitle: {
    ...theme.typography.titleMd,
    color: '#FFFFFF',
  },
  emptySubtitle: {
    ...theme.typography.body,
    color: 'rgba(255, 255, 255, 0.56)',
    textAlign: 'center',
    maxWidth: 360,
  },
  returnPill: {
    marginTop: theme.spacing.sm,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  returnPillText: {
    ...theme.typography.caption,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  splitStage: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 44,
    maxWidth: 1320,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  splitStageCompact: {
    gap: 24,
    paddingHorizontal: 4,
  },
  leftStage: {
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  leftStageCompact: {
    gap: 6,
  },
  rightStage: {
    flex: 1,
    height: '86%',
    justifyContent: 'flex-start',
    gap: theme.spacing.md,
  },
  rightStageCompact: {
    height: '100%',
    gap: theme.spacing.xs,
  },
  rightHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  rightTitleGroup: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rightTitle: {
    fontSize: 23,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#FFFFFF',
  },
  rightTitleCompact: {
    lineHeight: 24,
  },
  rightArtist: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  rightArtistCompact: {
    lineHeight: 17,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ghostIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostIconBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  instrumentalQuietArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  portraitBody: {
    flex: 1,
    gap: theme.spacing.md,
    justifyContent: 'space-between',
  },
  portraitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  portraitMeta: {
    flex: 1,
    gap: 3,
  },
  portraitTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  portraitInstrumentalMeta: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  portraitNoLyricArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
  },
  noLyricText: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontWeight: '500',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  portraitLyricArea: {
    flex: 1,
  },
  controlsSection: {
    width: '100%',
    gap: theme.spacing.sm,
  },
  controlsSectionCompact: {
    gap: 2,
  },
  trackActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 2,
  },
  trackActionsRowCompact: {
    paddingVertical: 0,
  },
  trackActionBtn: {
    width: 44,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackActionBtnCompact: {
    width: 36,
    height: 28,
    borderRadius: 14,
  },
  trackActionBtnPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.xs,
  },
  secondaryControl: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryControlCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  activeModeControl: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  modeIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 24,
  },
  loopOneBadge: {
    position: 'absolute',
    right: -3,
    top: -3,
    minWidth: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  loopOneText: {
    color: '#0B0E14',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
  modeToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 56,
    alignItems: 'center',
    zIndex: 90,
  },
  modeToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(12, 16, 26, 0.78)',
  },
  modeToastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  primaryPlayBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.float,
  },
  applePlayBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  applePlayBtnCompact: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
});

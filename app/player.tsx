import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Easing as ReanimatedEasing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import { getGlowTextStyle } from '@/components/common/AuroraGlassSurface';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { AnimatedAlbumDeck } from '@/components/player/AnimatedAlbumDeck';
import { CommentsModal } from '@/components/player/CommentsModal';
import { LyricView } from '@/components/player/LyricView';
import { MvPlayerModal } from '@/components/player/MvPlayerModal';
import { ProgressSlider } from '@/components/player/ProgressSlider';
import { QueueModal } from '@/components/player/QueueModal';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { useResponsive } from '@/hooks/useResponsive';
import { setKeepScreenOn } from '@/services/audio/androidMediaNotification';
import {
  buildPlaylistKey,
  buildTrackFavoriteKey,
  supportsRemoteFavorite,
  useLibraryStore,
} from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { PlayMode } from '@/types/player';
import type { MusicItem } from '@/types/plugin';
import { splitArtists } from '@/utils/artistParse';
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

interface ArtistAlbumLinksProps {
  artist: string;
  album?: string;
  pluginId: string;
  coverUrl?: string;
  fontSize: number;
  textStyle: object;
  onPressEntity: (params: Record<string, string>) => void;
}

const ArtistAlbumLinks = React.memo(function ArtistAlbumLinks({
  artist,
  album,
  pluginId,
  coverUrl,
  fontSize,
  textStyle,
  onPressEntity,
}: ArtistAlbumLinksProps) {
  const artists = useMemo(() => splitArtists(artist), [artist]);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ alignItems: 'center', flexDirection: 'row' }}
    >
      {artists.map((singleArtist, idx) => (
        <React.Fragment key={`${singleArtist}-${idx}`}>
          {idx > 0 ? (
            <Text style={[textStyle, { fontSize }]} numberOfLines={1}>
              {' / '}
            </Text>
          ) : null}
          <Pressable
            onPress={() =>
              onPressEntity({
                type: 'artist',
                name: encodeURIComponent(singleArtist),
                pluginId: encodeURIComponent(pluginId),
                coverUrl: encodeURIComponent(coverUrl || ''),
                from: 'player',
              })
            }
          >
            <Text style={[textStyle, { fontSize }]} numberOfLines={1}>
              {singleArtist}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
      {album ? (
        <Pressable
          onPress={() =>
            onPressEntity({
              type: 'album',
              name: encodeURIComponent(album),
              artist: encodeURIComponent(artist),
              pluginId: encodeURIComponent(pluginId),
              coverUrl: encodeURIComponent(coverUrl || ''),
              from: 'player',
            })
          }
        >
          <Text style={[textStyle, { fontSize }]} numberOfLines={1}>
            {` · ${album}`}
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
});

interface FavoriteHeartButtonProps {
  track: MusicItem | null;
  compact: boolean;
  onToast: (text: string, icon?: keyof typeof Ionicons.glyphMap) => void;
}

/**
 * 独立收藏心形按钮：将 useLibraryStore 的 playlists/tracksByKey/favoriteOverrides 订阅隔离在按钮内部，
 * 避免打开播放页异步同步收藏状态时触发全屏播放器（封面、流体背景、歌词）整页重渲染。
 */
const FavoriteHeartButton = React.memo(function FavoriteHeartButton({
  track,
  compact,
  onToast,
}: FavoriteHeartButtonProps) {
  const ensureFavoriteLoaded = useLibraryStore((s) => s.ensureFavoriteLoaded);
  const toggleTrackFavorite = useLibraryStore((s) => s.toggleTrackFavorite);
  const canFavorite = Boolean(track && supportsRemoteFavorite(track.pluginId));

  const busy = useLibraryStore((s) =>
    track ? Boolean(s.favoriteBusyMap[buildTrackFavoriteKey(track)]) : false
  );
  const isFavorited = useLibraryStore((s) => {
    if (!track) return false;
    const tKey = buildTrackFavoriteKey(track);
    if (typeof s.favoriteOverrides[tKey] === 'boolean') {
      return s.favoriteOverrides[tKey];
    }
    const fav = s.playlists.find(
      (p) => p.pluginId === track.pluginId && p.category === 'favorite'
    );
    if (!fav) return false;
    const list = s.tracksByKey[buildPlaylistKey(fav.pluginId, fav.id)];
    if (!list) return false;
    return list.some((t) => t.id === track.id && t.pluginId === track.pluginId);
  });

  useEffect(() => {
    if (track?.pluginId && canFavorite) {
      void ensureFavoriteLoaded(track.pluginId);
    }
  }, [track?.pluginId, canFavorite, ensureFavoriteLoaded]);

  const handlePress = useCallback(async () => {
    if (!track || !canFavorite) return;
    const res = await toggleTrackFavorite(track);
    if (res.message) {
      onToast(
        res.message,
        res.ok ? (res.liked ? 'heart' : 'heart-outline') : 'alert-circle-outline'
      );
    }
  }, [track, canFavorite, toggleTrackFavorite, onToast]);

  if (!canFavorite) return null;

  return (
    <Pressable
      disabled={busy}
      style={({ pressed }) => [
        styles.trackActionBtn,
        compact && styles.trackActionBtnCompact,
        pressed && styles.trackActionBtnPressed,
        busy && { opacity: 0.45 },
      ]}
      onPress={() => void handlePress()}
      accessibilityLabel={isFavorited ? '取消收藏' : '收藏到我喜欢'}
    >
      <Ionicons
        name={isFavorited ? 'heart' : 'heart-outline'}
        size={compact ? 18 : 20}
        color={isFavorited ? '#F472B6' : 'rgba(255,255,255,0.82)'}
      />
    </Pressable>
  );
});

/**
 * 全屏沉浸播放页（Reanimated UI 线程转场 + 切歌封面左出下浮 + 纯音乐统一右侧留白）：
 * - 切歌时：旧专辑封面左移渐隐，新专辑封面从其下方伴随弹簧阻尼自然浮现
 * - 纯音乐：保持与常规歌曲一致的左侧封面与右侧标题结构，右侧歌词区自然留白不显示歌词
 * - 进入/返回主界面：Reanimated 共享动画驱动上滑展开、下滑收起，顶部手柄由 Gesture.Pan() 纯 UI 线程跟手驱动
 */
export default function FullScreenPlayer() {
  const router = useRouter();
  const isScreenFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const isAppActive = useIsAppActive();
  const { width, height, isPlayerSplitLayout } = useResponsive();
  const fontScale = useFontScale();
  const [queueVisible, setQueueVisible] = useState(false);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [mvVisible, setMvVisible] = useState(false);
  const [addPlaylistVisible, setAddPlaylistVisible] = useState(false);
  const [cleanMode, setCleanMode] = useState(false);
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

  const showTranslation = useSettingsStore((s) => s.showTranslation);
  const showRomanization = useSettingsStore((s) => s.showRomanization);
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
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

  const [transitionSettled, setTransitionSettled] = useState(false);

  // 转场落定后再切换常亮 Window Flag，避免首帧动画期间触发 Android Surface 重建掉帧
  useEffect(() => {
    if (!transitionSettled) return;
    setKeepScreenOn(shouldKeepScreenOn);
  }, [transitionSettled, shouldKeepScreenOn]);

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

  // Reanimated UI 线程转场进度（0 = 收起回到主界面，1 = 全屏展开）
  const sheetProgress = useSharedValue(0);
  const isDismissingRef = useRef(false);
  const hasNavigatedBackRef = useRef(false);
  const dismissFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 切歌时曲目标题与歌手微错峰淡入
  const metaAnim = useRef(new Animated.Value(1)).current;
  const currentTrackKey = currentTrack
    ? `${currentTrack.pluginId}::${currentTrack.id}`
    : 'none';

  useEffect(() => {
    let mounted = true;
    const markSettled = () => {
      if (mounted && !isDismissingRef.current) {
        setTransitionSettled(true);
      }
    };
    sheetProgress.value = 0;
    sheetProgress.value = withTiming(
      1,
      {
        duration: 360,
        easing: ReanimatedEasing.bezier(0.22, 1, 0.36, 1),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(markSettled);
        }
      }
    );
    const settleFallback = setTimeout(markSettled, 420);

    return () => {
      mounted = false;
      clearTimeout(settleFallback);
      if (dismissFallbackTimerRef.current) {
        clearTimeout(dismissFallbackTimerRef.current);
        dismissFallbackTimerRef.current = null;
      }
    };
  }, [sheetProgress]);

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

  const finishDismiss = useCallback(() => {
    if (hasNavigatedBackRef.current) return;
    hasNavigatedBackRef.current = true;
    if (dismissFallbackTimerRef.current) {
      clearTimeout(dismissFallbackTimerRef.current);
      dismissFallbackTimerRef.current = null;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const dismissPlayer = useCallback(() => {
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;
    setTransitionSettled(false);

    sheetProgress.value = withTiming(
      0,
      {
        duration: 280,
        easing: ReanimatedEasing.bezier(0.22, 1, 0.36, 1),
      },
      () => {
        scheduleOnRN(finishDismiss);
      }
    );
    dismissFallbackTimerRef.current = setTimeout(finishDismiss, 340);
  }, [finishDismiss, sheetProgress]);

  const handleOpenEntity = useCallback(
    (params: Record<string, string>) => {
      router.push({ pathname: '/entity', params });
    },
    [router]
  );

  // 顶部手柄区使用 Reanimated + Gesture.Pan() 纯 UI 线程跟手下拉收起，零 JS 桥接开销
  const dragRange = Math.max(240, height * 0.42);
  const dismissPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!cleanMode)
        .activeOffsetY([8, 999])
        .failOffsetX([-16, 16])
        .onUpdate((e) => {
          'worklet';
          if (e.translationY >= 0) {
            const nextProgress = Math.max(
              0,
              Math.min(1, 1 - e.translationY / dragRange)
            );
            sheetProgress.value = nextProgress;
          }
        })
        .onEnd((e) => {
          'worklet';
          if (e.translationY > 82 || e.velocityY > 700) {
            scheduleOnRN(dismissPlayer);
          } else {
            sheetProgress.value = withSpring(1, {
              stiffness: 220,
              damping: 26,
              mass: 0.9,
            });
          }
        })
        .onFinalize((_e, success) => {
          'worklet';
          if (!success && sheetProgress.value > 0 && sheetProgress.value < 1) {
            sheetProgress.value = withSpring(1, {
              stiffness: 220,
              damping: 26,
              mass: 0.9,
            });
          }
        }),
    [cleanMode, dragRange, dismissPlayer, sheetProgress]
  );

  const isPlaying = status === 'playing';
  const isBusy = status === 'loading' || status === 'buffering';
  const isInstrumental = !lyricLoading && parsedLyric.mode === 'instrumental';
  const modeMeta = getPlayModeMeta(playMode);
  // 连续快切多首歌曲时保持上一首背景色与底图不变，仅在最终曲目停留 220ms 后一次性取色换背景
  const [settledBackdropCover, setSettledBackdropCover] = useState<string | undefined>(
    () => currentTrack?.coverUrl
  );
  const [settledBackdropTint, setSettledBackdropTint] = useState<string | undefined>(
    () =>
      typeof currentTrack?.extra?.accentTint === 'string'
        ? currentTrack.extra.accentTint
        : undefined
  );
  const currentCoverUrl = currentTrack?.coverUrl;
  const currentFallbackTint =
    typeof currentTrack?.extra?.accentTint === 'string'
      ? currentTrack.extra.accentTint
      : undefined;

  useEffect(() => {
    if (!currentCoverUrl) {
      setSettledBackdropCover(undefined);
      setSettledBackdropTint(currentFallbackTint);
      return;
    }
    if (!settledBackdropCover) {
      setSettledBackdropCover(currentCoverUrl);
      setSettledBackdropTint(currentFallbackTint);
      return;
    }
    if (
      currentCoverUrl === settledBackdropCover &&
      currentFallbackTint === settledBackdropTint
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setSettledBackdropCover(currentCoverUrl);
      setSettledBackdropTint(currentFallbackTint);
    }, 220);
    return () => clearTimeout(timer);
  }, [currentCoverUrl, currentFallbackTint, settledBackdropCover, settledBackdropTint]);

  const artworkPalette = useArtworkPalette(settledBackdropCover, settledBackdropTint, {
    deferMs: transitionSettled ? 0 : 440,
  });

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

  const enterOffsetY = Math.min(130, Math.round(height * 0.16));
  const sheetAnimatedStyle = useAnimatedStyle(() => {
    const p = sheetProgress.value;
    return {
      opacity: interpolate(p, [0, 0.35, 1], [0, 0.86, 1]),
      transform: [
        { translateY: interpolate(p, [0, 1], [enterOffsetY, 0]) },
        { scale: interpolate(p, [0, 1], [0.97, 1]) },
      ],
    };
  }, [enterOffsetY]);

  const overlayAnims = useMemo(
    () => ({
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
    [metaAnim, cleanCoverAnim, splitCleanTargetScale, splitCleanShiftX, splitCleanShiftY]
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
        <FavoriteHeartButton
          track={currentTrack}
          compact={isCompactLandscape}
          onToast={showPlayerToast}
        />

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

      <Reanimated.View style={[styles.sheetRoot, sheetAnimatedStyle]}>
        {/* 整屏统一无边界高饱和流体氛围画布（转场期首帧轻量化，落定后无缝淡入模糊与流体光幕；连切歌防抖不闪屏） */}
        <AmbientBackdrop
          artworkUri={settledBackdropCover}
          tintColor={artworkPalette.backdropTint}
          auraColor={artworkPalette.auraRgba}
          secondaryColor={artworkPalette.secondaryRgba}
          intensity="player"
          deferHeavyEffects={!transitionSettled}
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
          {/* 顶部跟手下拉收起区（点按或向下轻滑由 Reanimated UI 线程跟手驱动退回主界面） */}
          <GestureDetector gesture={dismissPanGesture}>
            <Animated.View
              pointerEvents={cleanMode ? 'none' : 'auto'}
              style={[
                styles.topHandleRow,
                isCompactLandscape && styles.topHandleRowCompact,
                { opacity: chromeOpacity },
              ]}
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
          </GestureDetector>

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
                        getGlowTextStyle(auroraGlowUi, { intensity: 'medium' }),
                      ]}
                      numberOfLines={1}
                    >
                      {currentTrack.title}
                    </Text>
                    <ArtistAlbumLinks
                      artist={currentTrack.artist}
                      album={currentTrack.album}
                      pluginId={currentTrack.pluginId}
                      coverUrl={currentTrack.coverUrl}
                      fontSize={scaledFont(isCompactLandscape ? 12 : 14, fontScale)}
                      textStyle={
                        isCompactLandscape
                          ? [styles.rightArtist, styles.rightArtistCompact]
                          : styles.rightArtist
                      }
                      onPressEntity={handleOpenEntity}
                    />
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
                    isScreenFocused={isScreenFocused}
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
                      getGlowTextStyle(auroraGlowUi, { intensity: 'medium' }),
                    ]}
                    numberOfLines={1}
                  >
                    {currentTrack.title}
                  </Text>
                  <ArtistAlbumLinks
                    artist={currentTrack.artist}
                    album={currentTrack.album}
                    pluginId={currentTrack.pluginId}
                    coverUrl={currentTrack.coverUrl}
                    fontSize={scaledFont(13, fontScale)}
                    textStyle={styles.rightArtist}
                    onPressEntity={handleOpenEntity}
                  />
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
                    isScreenFocused={isScreenFocused}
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
      </Reanimated.View>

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

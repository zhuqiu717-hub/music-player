import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackdrop } from '@/components/common/AmbientBackdrop';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { MiniLiveEqualizer } from '@/components/music/MiniLiveEqualizer';
import { SpotlightRollingLyrics } from '@/components/music/SpotlightRollingLyrics';
import { KUGOU_DIRECT_PLUGIN_ID } from '@/core/plugin/kugouDirectPlugin';
import { NETEASE_DIRECT_PLUGIN_ID } from '@/core/plugin/neteaseDirectPlugin';
import { pluginManager } from '@/core/plugin/PluginManager';
import {
  QQ_DEFAULT_RADIO_ID,
  QQ_DIRECT_PLUGIN_ID,
} from '@/core/plugin/qqMusicDirectPlugin';
import { useIsAppActive } from '@/hooks/useIsAppActive';
import { useResponsive } from '@/hooks/useResponsive';
import { setKeepScreenOn } from '@/services/audio/androidMediaNotification';
import { buildPlaylistKey, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import {
  buildFeedbackTrackKey,
  useRecommendationFeedbackStore,
} from '@/store/recommendationFeedbackStore';
import { originMotion } from '@/theme/motion';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type {
  MusicItem,
  RadioCategoryGroup,
  RadioStationItem,
} from '@/types/plugin';
import { useArtworkPalette } from '@/utils/artworkColor';

const QQ_SWIPE_STATS_STORAGE_KEY = '@tablet_music/qq_daily_swipe_stats_v1';
const NETEASE_SWIPE_STATS_STORAGE_KEY = '@tablet_music/netease_daily_swipe_stats_v1';
const KUGOU_SWIPE_STATS_STORAGE_KEY = '@tablet_music/kugou_daily_swipe_stats_v1';

// 手机端 QQ 音乐推歌顶部快捷模式栏（一键直达常用场景与曲风，点「全部分类」展开 9 大分类百余电台）
const QQ_MOBILE_QUICK_STATIONS: RadioStationItem[] = [
  { id: '99', title: '猜你喜欢', groupName: '推荐模式' },
  { id: '101', title: '随心听', groupName: '推荐模式' },
  { id: '199', title: '热歌', groupName: '推荐模式' },
  { id: '126', title: '新歌', groupName: '推荐模式' },
  { id: '127', title: '经典怀旧', groupName: '推荐模式' },
  { id: '217', title: '治愈', groupName: '心情' },
  { id: '368', title: '睡前', groupName: '场景' },
  { id: '347', title: '车载', groupName: '场景' },
  { id: '100', title: '跑步', groupName: '场景' },
  { id: '119', title: '粤语', groupName: '语种' },
  { id: '444', title: '欧美流行', groupName: '流派' },
];

const EMPTY_FAVORITE_TRACKS: MusicItem[] = [];

interface DailySwipeStats {
  date: string;
  trackIds: string[];
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function DailySwipeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    pluginId?: string;
    mode?: string;
    stationId?: string;
    stationTitle?: string;
  }>();
  const insets = useSafeAreaInsets();
  const isAppActive = useIsAppActive();
  const fontScale = useFontScale();
  const { width, height, isTablet } = useResponsive();

  const sourcePluginId =
    params.pluginId === NETEASE_DIRECT_PLUGIN_ID
      ? NETEASE_DIRECT_PLUGIN_ID
      : params.pluginId === KUGOU_DIRECT_PLUGIN_ID
        ? KUGOU_DIRECT_PLUGIN_ID
        : QQ_DIRECT_PLUGIN_ID;
  const isNetease = sourcePluginId === NETEASE_DIRECT_PLUGIN_ID;
  const isKugou = sourcePluginId === KUGOU_DIRECT_PLUGIN_ID;
  const isHeartMode = isNetease && params.mode === 'heart';
  const supportsCategories = sourcePluginId === QQ_DIRECT_PLUGIN_ID;

  const [radioGroups, setRadioGroups] = useState<RadioCategoryGroup[]>([]);
  const [activeStationId, setActiveStationId] = useState<string>(
    params.stationId?.trim() || QQ_DEFAULT_RADIO_ID
  );
  const [activeStationTitle, setActiveStationTitle] = useState<string>(
    params.stationTitle?.trim() || '猜你喜欢'
  );
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);

  const statsStorageKey = isNetease
    ? NETEASE_SWIPE_STATS_STORAGE_KEY
    : isKugou
      ? KUGOU_SWIPE_STATS_STORAGE_KEY
      : QQ_SWIPE_STATS_STORAGE_KEY;
  const headerBadgeTitle = isHeartMode
    ? '网易云音乐 · 红心推荐'
    : isNetease
      ? '网易云音乐 · 日推漫游'
      : isKugou
        ? '酷狗音乐 · 每日刷歌'
        : `QQ 音乐 · ${activeStationTitle}`;
  const loadingTitle = isHeartMode
    ? '正在开启网易云红心心动模式…'
    : isNetease
      ? '正在开启网易云日推漫游电台…'
      : isKugou
        ? '正在开启酷狗每日刷歌电台…'
        : `正在开启「${activeStationTitle}」刷歌电台…`;
  const loadingSubtitle = isHeartMode
    ? '根据你的红心收藏实时编排心动推荐曲目流'
    : isNetease
      ? '根据你的网易云口味实时拉取私人漫游与日推曲目'
      : isKugou
        ? '根据酷狗每日推荐曲库为你随机编排刷歌流'
        : '正在实时拉取该分类下的精选曲目流';

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const status = usePlayerStore((s) => s.status);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);

  const platformFavoritePlaylist = useLibraryStore(
    (s) =>
      s.playlists.find(
        (p) => p.pluginId === sourcePluginId && p.category === 'favorite'
      ) ?? null
  );
  const favoritePlaylistKey = platformFavoritePlaylist
    ? buildPlaylistKey(
        platformFavoritePlaylist.pluginId,
        platformFavoritePlaylist.id
      )
    : null;
  const favoriteTracks = useLibraryStore((s) =>
    favoritePlaylistKey
      ? (s.tracksByKey[favoritePlaylistKey] ?? EMPTY_FAVORITE_TRACKS)
      : EMPTY_FAVORITE_TRACKS
  );
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);
  const applyLocalFavoriteToggle = useLibraryStore(
    (s) => s.applyLocalFavoriteToggle
  );
  const hydrateFeedback = useRecommendationFeedbackStore((s) => s.hydrate);
  const recordDislike = useRecommendationFeedbackStore((s) => s.recordDislike);
  const recordQuickSkip = useRecommendationFeedbackStore((s) => s.recordQuickSkip);
  const recordPositiveSeed = useRecommendationFeedbackStore(
    (s) => s.recordPositiveSeed
  );

  useEffect(() => {
    void hydrateFeedback();
  }, [hydrateFeedback]);

  useEffect(() => {
    if (platformFavoritePlaylist) {
      void fetchPlaylistTracks(
        platformFavoritePlaylist.pluginId,
        platformFavoritePlaylist.id
      );
    }
  }, [platformFavoritePlaylist, fetchPlaylistTracks]);

  const favoriteKeySet = useMemo(
    () => new Set(favoriteTracks.map((t) => `${t.pluginId}::${t.id}`)),
    [favoriteTracks]
  );

  const [optimisticLikedMap, setOptimisticLikedMap] = useState<
    Record<string, boolean>
  >({});
  const [likingBusy, setLikingBusy] = useState(false);

  const [tracks, setTracks] = useState<MusicItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [brushedIds, setBrushedIds] = useState<string[]>([]);
  const [toastText, setToastText] = useState<string | null>(null);

  const tracksRef = useRef<MusicItem[]>([]);
  tracksRef.current = tracks;
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;
  const loadingMoreRef = useRef(false);
  const loadSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const brushedPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackStartedAtRef = useRef<number>(0);
  const pendingAutoAdvanceRef = useRef(false);
  const brushedIdsRef = useRef<string[]>([]);
  brushedIdsRef.current = brushedIds;
  const favoriteTracksRef = useRef<MusicItem[]>([]);
  favoriteTracksRef.current = favoriteTracks;

  const cardTranslateY = useRef(new Animated.Value(0)).current;
  const cardOpacity = useRef(new Animated.Value(1)).current;
  const coverBreathScale = useRef(new Animated.Value(1)).current;

  const activeTrack = tracks[activeIndex] ?? null;
  const isActivePlaying = Boolean(
    activeTrack &&
      currentTrack &&
      currentTrack.id === activeTrack.id &&
      currentTrack.pluginId === activeTrack.pluginId &&
      status === 'playing'
  );
  const isActiveBuffering = Boolean(
    activeTrack &&
      currentTrack &&
      currentTrack.id === activeTrack.id &&
      currentTrack.pluginId === activeTrack.pluginId &&
      (status === 'loading' || status === 'buffering')
  );

  // 连续快速刷歌跳过期间保持上一首背景色不变，仅在某首歌停留超过 260ms 落定后再提取背景色
  const [settledBackdropCover, setSettledBackdropCover] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    const nextCover = activeTrack?.coverUrl;
    if (!nextCover) return;
    if (!settledBackdropCover) {
      setSettledBackdropCover(nextCover);
      return;
    }
    if (nextCover === settledBackdropCover) return;
    const timer = setTimeout(() => {
      setSettledBackdropCover(nextCover);
    }, 260);
    return () => clearTimeout(timer);
  }, [activeTrack?.coverUrl, settledBackdropCover]);

  const palette = useArtworkPalette(settledBackdropCover);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastText(null);
    }, 1800);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (brushedPersistTimerRef.current) {
        clearTimeout(brushedPersistTimerRef.current);
        brushedPersistTimerRef.current = null;
      }
      setKeepScreenOn(false);
    };
  }, []);

  useEffect(() => {
    setKeepScreenOn(isAppActive && (isActivePlaying || isActiveBuffering));
  }, [isAppActive, isActivePlaying, isActiveBuffering]);

  useEffect(() => {
    Animated.spring(coverBreathScale, {
      toValue: isActivePlaying ? 1 : 0.94,
      ...originMotion.playBreathSpring,
    }).start();
  }, [isActivePlaying, coverBreathScale]);

  // 读取今日已刷曲目计数
  useEffect(() => {
    let mounted = true;
    setBrushedIds([]);
    void AsyncStorage.getItem(statsStorageKey)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as Partial<DailySwipeStats>;
        if (parsed?.date === getTodayDateKey() && Array.isArray(parsed.trackIds)) {
          setBrushedIds(
            parsed.trackIds.filter((id): id is string => typeof id === 'string')
          );
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [statsStorageKey]);

  const recordBrushedTrack = useCallback(
    (track: MusicItem) => {
      const key = `${track.pluginId}::${track.id}`;
      setBrushedIds((prev) => {
        if (prev.includes(key)) return prev;
        const next = prev.length >= 500 ? [...prev.slice(-499), key] : [...prev, key];
        if (brushedPersistTimerRef.current) {
          clearTimeout(brushedPersistTimerRef.current);
        }
        brushedPersistTimerRef.current = setTimeout(() => {
          brushedPersistTimerRef.current = null;
          const payload: DailySwipeStats = {
            date: getTodayDateKey(),
            trackIds: next,
          };
          void AsyncStorage.setItem(
            statsStorageKey,
            JSON.stringify(payload)
          ).catch(() => {});
        }, 600);
        return next;
      });
    },
    [statsStorageKey]
  );

  const startPlayingTrackAt = useCallback(
    (list: MusicItem[], idx: number) => {
      const target = list[idx];
      if (!target) return;
      trackStartedAtRef.current = Date.now();
      recordBrushedTrack(target);
      void playTrack(target, list);
    },
    [playTrack, recordBrushedTrack]
  );

  // 加载 QQ 音乐官方刷歌电台分类列表（热门 / 主题 / 心情 / 场景 / 曲风 / 语言 / 人群 / 乐器 / 陪你听 / 厂牌）
  useEffect(() => {
    if (!supportsCategories) return;
    let mounted = true;
    void pluginManager
      .safeGetDailySwipeCategories(QQ_DIRECT_PLUGIN_ID)
      .then((res) => {
        if (!mounted || !res.ok || !res.data || res.data.length === 0) return;
        setRadioGroups(res.data);
        const owner = res.data.find((g) =>
          g.stations.some((st) => st.id === activeStationId)
        );
        setActiveGroupId((prev) => prev || owner?.id || res.data![0].id);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [supportsCategories, activeStationId]);

  const activeRadioGroup = useMemo(() => {
    if (radioGroups.length === 0) return null;
    return (
      radioGroups.find((g) => g.id === activeGroupId) ?? radioGroups[0] ?? null
    );
  }, [radioGroups, activeGroupId]);

  const totalStationCount = useMemo(
    () => radioGroups.reduce((sum, g) => sum + g.stations.length, 0),
    [radioGroups]
  );

  const loadBatch = useCallback(
    async (reset: boolean, overrideStationId?: string) => {
      const targetStationId = overrideStationId ?? activeStationId;
      const seq = reset ? ++loadSeqRef.current : loadSeqRef.current;

      if (reset) {
        setLoading(true);
        setErrorText(null);
        loadingMoreRef.current = false;
        setLoadingMore(false);
      } else {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        const fbState = useRecommendationFeedbackStore.getState();
        const swipeContext = {
          positiveSeedTracks: [
            ...fbState.positiveSeeds.filter((s) => s.pluginId === sourcePluginId),
            ...favoriteTracksRef.current.slice(0, 6),
          ].slice(0, 12),
          dislikedTrackIds: fbState.dislikedTrackKeys,
          recentTrackIds: brushedIdsRef.current.slice(-120),
        };
        const res = isHeartMode
          ? await pluginManager.safeGetHeartRecommendTracks(sourcePluginId)
          : await pluginManager.safeGetDailySwipeTracks(
              sourcePluginId,
              reset,
              supportsCategories ? targetStationId : undefined,
              swipeContext
            );
        if (seq !== loadSeqRef.current) return;
        if (!res.ok || !res.data || res.data.length === 0) {
          if (reset) {
            setErrorText(
              res.error ||
                (isHeartMode
                  ? '暂时无法获取网易云红心推荐，请检查网络或重新登录网易云音乐'
                  : isNetease
                    ? '暂时无法获取网易云日推漫游，请检查网络或重新登录网易云音乐'
                    : '暂时无法获取该分类电台歌曲，请换一个分类或稍后重试')
            );
          }
          return;
        }

        const recentSet = new Set(brushedIdsRef.current);
        const rankedData = fbState.filterAndRankTracks(res.data, recentSet);
        const usableData = rankedData.length > 0 ? rankedData : res.data;

        if (reset) {
          pendingAutoAdvanceRef.current = false;
          const freshList = usableData;
          setTracks(freshList);
          setActiveIndex(0);
          startPlayingTrackAt(freshList, 0);
        } else {
          const prevList = tracksRef.current;
          const seen = new Set(prevList.map((t) => `${t.pluginId}::${t.id}`));
          let uniqueNew = usableData.filter(
            (t) => !seen.has(`${t.pluginId}::${t.id}`)
          );

          // 若本次续拉恰巧全被去重过滤（例如老电台返回重叠批），自动补拉一次避免停滞不刷新
          if (uniqueNew.length === 0 && !isHeartMode) {
            const retryRes = await pluginManager.safeGetDailySwipeTracks(
              sourcePluginId,
              true,
              supportsCategories ? targetStationId : undefined,
              swipeContext
            );
            if (seq === loadSeqRef.current && retryRes.ok && retryRes.data) {
              const retryRanked = fbState.filterAndRankTracks(
                retryRes.data,
                recentSet
              );
              const retryPool = retryRanked.length > 0 ? retryRanked : retryRes.data;
              uniqueNew = retryPool.filter(
                (t) => !seen.has(`${t.pluginId}::${t.id}`)
              );
            }
          }

          if (seq !== loadSeqRef.current) return;

          if (uniqueNew.length > 0) {
            const combined = [...prevList, ...uniqueNew];
            let trimCount = 0;
            if (combined.length > 160 && activeIndexRef.current > 40) {
              trimCount = activeIndexRef.current - 20;
            }
            const nextList = trimCount > 0 ? combined.slice(trimCount) : combined;
            setTracks(nextList);
            if (trimCount > 0 && !pendingAutoAdvanceRef.current) {
              const adjustedIdx = Math.max(0, activeIndexRef.current - trimCount);
              activeIndexRef.current = adjustedIdx;
              setActiveIndex(adjustedIdx);
            }

            // 同步扩展播放队列，确保自动播完当前批最后一首时无缝衔接新刷出的推荐歌曲
            const playerState = usePlayerStore.getState();
            const playingNow = playerState.currentTrack;
            if (
              playingNow &&
              prevList.some(
                (t) => t.id === playingNow.id && t.pluginId === playingNow.pluginId
              )
            ) {
              const newPlayIdx = nextList.findIndex(
                (t) => t.id === playingNow.id && t.pluginId === playingNow.pluginId
              );
              if (newPlayIdx >= 0) {
                usePlayerStore.setState({
                  queue: nextList,
                  currentIndex: newPlayIdx,
                });
              }
            }

            if (pendingAutoAdvanceRef.current) {
              pendingAutoAdvanceRef.current = false;
              const nextIdx = Math.max(0, nextList.length - uniqueNew.length);
              activeIndexRef.current = nextIdx;
              setActiveIndex(nextIdx);
              startPlayingTrackAt(nextList, nextIdx);
            }
          } else if (pendingAutoAdvanceRef.current) {
            pendingAutoAdvanceRef.current = false;
            showToast('暂无更多新推荐，已为你重新换一批');
            void loadBatch(true, targetStationId);
          }
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        if (reset) {
          setErrorText(err instanceof Error ? err.message : '加载每日刷歌失败');
        }
      } finally {
        if (seq === loadSeqRef.current) {
          if (reset) {
            setLoading(false);
          } else {
            loadingMoreRef.current = false;
            setLoadingMore(false);
          }
        }
      }
    },
    [
      activeStationId,
      isHeartMode,
      isNetease,
      sourcePluginId,
      startPlayingTrackAt,
      supportsCategories,
    ]
  );

  const handleSelectStation = useCallback(
    (station: RadioStationItem, groupId?: string) => {
      setCategoryModalVisible(false);
      if (groupId) setActiveGroupId(groupId);
      if (station.id === activeStationId) {
        showToast(`正在刷「${station.title}」· 为你换一批`);
        void loadBatch(true, station.id);
        return;
      }
      setActiveStationId(station.id);
      setActiveStationTitle(station.title);
      showToast(`已切换至「${station.title}」电台`);
    },
    [activeStationId, loadBatch, showToast]
  );

  useEffect(() => {
    void loadBatch(true);
  }, [loadBatch]);

  // 接近列表尾部时自动预载下一批推荐，保证连续刷歌与自动连播不断流
  useEffect(() => {
    if (
      !loading &&
      !loadingMore &&
      tracks.length > 0 &&
      activeIndex >= tracks.length - 5
    ) {
      void loadBatch(false);
    }
  }, [loading, loadingMore, tracks.length, activeIndex, loadBatch]);

  // 当播放队列自然播完切到下一首时，刷歌界面同步跟随当前曲目
  useEffect(() => {
    if (!currentTrack || tracks.length === 0) return;
    const foundIdx = tracks.findIndex(
      (t) => t.id === currentTrack.id && t.pluginId === currentTrack.pluginId
    );
    if (foundIdx >= 0 && foundIdx !== activeIndex) {
      setActiveIndex(foundIdx);
      recordBrushedTrack(tracks[foundIdx]);
      if (foundIdx >= tracks.length - 4) {
        void loadBatch(false);
      }
    }
  }, [currentTrack, tracks, activeIndex, recordBrushedTrack, loadBatch]);

  const transitionToIndex = useCallback(
    (nextIndex: number, direction: 'next' | 'prev') => {
      const list = tracksRef.current;
      if (list.length === 0) return;
      const clamped = Math.max(0, Math.min(list.length - 1, nextIndex));
      if (clamped === activeIndexRef.current) {
        Animated.spring(cardTranslateY, {
          toValue: 0,
          stiffness: 240,
          damping: 22,
          useNativeDriver: true,
        }).start();
        return;
      }

      const exitY = direction === 'next' ? -56 : 56;
      const enterY = direction === 'next' ? 46 : -46;

      Animated.parallel([
        Animated.timing(cardTranslateY, {
          toValue: exitY,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 0,
          duration: 140,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setActiveIndex(clamped);
        startPlayingTrackAt(list, clamped);
        if (clamped >= list.length - 4) {
          void loadBatch(false);
        }

        cardTranslateY.setValue(enterY);
        Animated.parallel([
          Animated.spring(cardTranslateY, {
            toValue: 0,
            stiffness: 220,
            damping: 22,
            mass: 0.9,
            useNativeDriver: true,
          }),
          Animated.timing(cardOpacity, {
            toValue: 1,
            duration: 210,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      });
    },
    [cardTranslateY, cardOpacity, startPlayingTrackAt, loadBatch]
  );

  const handleNextSwipe = useCallback(() => {
    const list = tracksRef.current;
    const idx = activeIndexRef.current;
    const prevTrack = list[idx];
    if (prevTrack && trackStartedAtRef.current > 0) {
      const listenedMs = Date.now() - trackStartedAtRef.current;
      if (listenedMs < 6000) {
        recordQuickSkip(prevTrack);
      } else if (listenedMs >= 25000) {
        recordPositiveSeed(prevTrack);
      }
    }
    if (idx + 1 < list.length) {
      transitionToIndex(idx + 1, 'next');
    } else if (!loadingMoreRef.current) {
      pendingAutoAdvanceRef.current = true;
      showToast('正在加载下一批推荐歌曲…');
      void loadBatch(false);
    } else {
      pendingAutoAdvanceRef.current = true;
    }
  }, [transitionToIndex, loadBatch, showToast, recordQuickSkip, recordPositiveSeed]);

  const handleDislikeTrack = useCallback(() => {
    const list = tracksRef.current;
    const idx = activeIndexRef.current;
    const target = list[idx];
    if (!target) return;

    recordDislike(target);
    showToast(`已标记不喜欢，减少推荐「${target.artist}」相关歌曲`);

    const targetKey = buildFeedbackTrackKey(target);
    const fbState = useRecommendationFeedbackStore.getState();
    const playedPrefix = list.slice(0, idx);
    const upcomingRaw = list.slice(idx + 1).filter(
      (item) => buildFeedbackTrackKey(item) !== targetKey
    );
    const upcomingFiltered = fbState.filterAndRankTracks(upcomingRaw);
    const nextList = [...playedPrefix, ...upcomingFiltered];

    setTracks(nextList);
    if (idx < nextList.length) {
      setActiveIndex(idx);
      startPlayingTrackAt(nextList, idx);
      if (idx >= nextList.length - 4) {
        void loadBatch(false);
      }
    } else if (nextList.length > 0) {
      const lastIdx = nextList.length - 1;
      setActiveIndex(lastIdx);
      startPlayingTrackAt(nextList, lastIdx);
      void loadBatch(false);
    } else {
      void loadBatch(true);
    }
  }, [recordDislike, showToast, startPlayingTrackAt, loadBatch]);

  const handlePrevSwipe = useCallback(() => {
    const idx = activeIndexRef.current;
    if (idx > 0) {
      transitionToIndex(idx - 1, 'prev');
    } else {
      showToast('已经是当前第一首刷到的歌曲');
      Animated.spring(cardTranslateY, {
        toValue: 0,
        stiffness: 240,
        damping: 22,
        useNativeDriver: true,
      }).start();
    }
  }, [transitionToIndex, showToast, cardTranslateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          tracksRef.current.length > 0 &&
          Math.abs(g.dy) > 14 &&
          Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onPanResponderMove: (_, g) => {
          cardTranslateY.setValue(Math.max(-130, Math.min(130, g.dy * 0.55)));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy < -55 || g.vy < -0.42) {
            handleNextSwipe();
          } else if (g.dy > 55 || g.vy > 0.42) {
            handlePrevSwipe();
          } else {
            Animated.spring(cardTranslateY, {
              toValue: 0,
              stiffness: 240,
              damping: 22,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(cardTranslateY, {
            toValue: 0,
            stiffness: 240,
            damping: 22,
            useNativeDriver: true,
          }).start();
        },
      }),
    [cardTranslateY, handleNextSwipe, handlePrevSwipe]
  );

  const isFavoriteTrack = useMemo(() => {
    if (!activeTrack) return false;
    const trackKey = `${activeTrack.pluginId}::${activeTrack.id}`;
    if (typeof optimisticLikedMap[trackKey] === 'boolean') {
      return optimisticLikedMap[trackKey];
    }
    return favoriteKeySet.has(trackKey);
  }, [activeTrack, optimisticLikedMap, favoriteKeySet]);

  const handleToggleFavorite = useCallback(async () => {
    if (!activeTrack || likingBusy) return;
    const nextLiked = !isFavoriteTrack;
    const trackKey = `${activeTrack.pluginId}::${activeTrack.id}`;
    setLikingBusy(true);
    try {
      const res = await pluginManager.safeToggleFavoriteTrack(
        activeTrack,
        nextLiked
      );
      if (!res.ok) {
        showToast(res.error || '写入「我喜欢」失败，请确认账号已登录');
        return;
      }
      setOptimisticLikedMap((prev) => ({ ...prev, [trackKey]: nextLiked }));
      applyLocalFavoriteToggle(activeTrack.pluginId, activeTrack, nextLiked);
      if (nextLiked) {
        recordPositiveSeed(activeTrack);
        // 手机端正向即时反馈：点红心后异步拉取相似歌曲穿插到后续刷歌队列中
        void pluginManager.safeGetSimilarTracks(activeTrack).then((simRes) => {
          if (!isMountedRef.current) return;
          if (!simRes.ok || !simRes.data || simRes.data.length === 0) return;
          const fb = useRecommendationFeedbackStore.getState();
          const rankedSim = fb.filterAndRankTracks(simRes.data).slice(0, 3);
          if (rankedSim.length === 0) return;
          setTracks((prev) => {
            const seen = new Set(prev.map((t) => `${t.pluginId}::${t.id}`));
            const fresh = rankedSim.filter((t) => !seen.has(`${t.pluginId}::${t.id}`));
            if (fresh.length === 0) return prev;
            const insertAt = Math.min(prev.length, activeIndexRef.current + 2);
            return [...prev.slice(0, insertAt), ...fresh, ...prev.slice(insertAt)];
          });
        });
      }
      const platformName = isNetease
        ? '网易云「我喜欢的音乐」'
        : isKugou
          ? '酷狗音乐「我喜欢」'
          : 'QQ 音乐「我喜欢」';
      showToast(
        nextLiked ? `已加入${platformName}` : `已从${platformName}移出`
      );
    } finally {
      setLikingBusy(false);
    }
  }, [
    activeTrack,
    likingBusy,
    isFavoriteTrack,
    applyLocalFavoriteToggle,
    recordPositiveSeed,
    isNetease,
    isKugou,
    showToast,
  ]);

  const handleTogglePlay = useCallback(() => {
    if (!activeTrack) return;
    if (
      currentTrack &&
      currentTrack.id === activeTrack.id &&
      currentTrack.pluginId === activeTrack.pluginId
    ) {
      void togglePlayPause();
    } else {
      startPlayingTrackAt(tracks, activeIndex);
    }
  }, [activeTrack, currentTrack, togglePlayPause, startPlayingTrackAt, tracks, activeIndex]);

  const isLandscape = width > height;
  const isCompactLandscape = isLandscape && height < 540;
  const coverSize = isCompactLandscape
    ? Math.round(Math.min(200, Math.max(132, height - 128)))
    : isLandscape
      ? Math.round(Math.min(340, Math.max(220, height * 0.5)))
      : Math.round(Math.min(300, Math.max(210, width * 0.64)));

  return (
    <View style={styles.root}>
      <AmbientBackdrop
        artworkUri={settledBackdropCover}
        tintColor={palette.backdropTint}
        auraColor={palette.auraRgba}
        secondaryColor={palette.secondaryRgba}
        intensity="player"
      />

      {/* 顶部栏：返回 + QQ 音乐每日刷歌徽章 + 今日已刷计数 + 换一批 */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: Math.max(insets.top + 8, 16),
            paddingHorizontal: Math.max(insets.left + 16, 20),
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.topIconBtn,
            pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
          ]}
          accessibilityLabel="返回"
        >
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </Pressable>

        <Pressable
          disabled={!supportsCategories}
          onPress={() => {
            if (supportsCategories) setCategoryModalVisible(true);
          }}
          style={styles.topCenter}
        >
          <View style={styles.badgeRow}>
            <MiniLiveEqualizer
              isPlaying={isActivePlaying}
              paused={!isAppActive}
              color={palette.glowColor}
            />
            <Text style={styles.badgeText} numberOfLines={1}>
              {headerBadgeTitle}
            </Text>
            {supportsCategories ? (
              <Ionicons
                name="chevron-down"
                size={14}
                color="rgba(255,255,255,0.72)"
              />
            ) : null}
          </View>
          <Text style={styles.counterText}>
            今日已刷 {brushedIds.length} 首
            {tracks.length > 0 ? ` · 当前第 ${activeIndex + 1} 首` : ''}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            showToast('正在为你切换全新一批推荐…');
            void loadBatch(true);
          }}
          style={({ pressed }) => [
            styles.topRefreshBtn,
            pressed && { opacity: 0.78, transform: [{ scale: 0.95 }] },
          ]}
          accessibilityLabel="换一批"
        >
          <Ionicons name="refresh" size={16} color="#FFFFFF" />
          <Text style={styles.topRefreshText}>换一批</Text>
        </Pressable>
      </View>

      {/* 手机端 QQ 音乐推歌快捷分类条（固定高度 flexShrink:0 防 Android 压缩） */}
      {supportsCategories ? (
        <View
          style={[
            styles.quickCatBarWrap,
            { paddingHorizontal: Math.max(insets.left + 16, 20) },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickCatBarContent}
          >
            {QQ_MOBILE_QUICK_STATIONS.map((station) => {
              const selected = activeStationId === station.id;
              return (
                <Pressable
                  key={station.id}
                  onPress={() => handleSelectStation(station)}
                  style={[
                    styles.quickCatPill,
                    selected && styles.quickCatPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickCatPillText,
                      selected && styles.quickCatPillTextActive,
                    ]}
                  >
                    {station.title}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => setCategoryModalVisible(true)}
              style={styles.quickCatAllBtn}
            >
              <Ionicons name="apps-outline" size={13} color="#FFFFFF" />
              <Text style={styles.quickCatPillText}>全部</Text>
            </Pressable>
          </ScrollView>
        </View>
      ) : null}

      {/* 主刷歌舞台（支持上下手势滑动刷歌） */}
      <View
        style={[
          styles.stageContainer,
          {
            paddingBottom: Math.max(insets.bottom + 14, 20),
            paddingHorizontal: Math.max(insets.left + 20, 24),
          },
        ]}
        {...panResponder.panHandlers}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.stateTitle}>{loadingTitle}</Text>
            <Text style={styles.stateSub}>{loadingSubtitle}</Text>
          </View>
        ) : errorText || !activeTrack ? (
          <View style={styles.centerState}>
            <Ionicons name="radio-outline" size={44} color="rgba(255,255,255,0.68)" />
            <Text style={styles.stateTitle}>{errorText || '暂无可刷曲目'}</Text>
            <Pressable
              onPress={() => void loadBatch(true)}
              style={styles.retryBtn}
            >
              <Ionicons name="refresh" size={16} color="#0A0E16" />
              <Text style={styles.retryBtnText}>重新加载</Text>
            </Pressable>
          </View>
        ) : (
          <Animated.View
            renderToHardwareTextureAndroid
            style={[
              styles.swipeCard,
              isLandscape && styles.swipeCardLandscape,
              {
                opacity: cardOpacity,
                transform: [{ translateY: cardTranslateY }],
              },
            ]}
          >
            {/* 左侧 / 上方：超大呼吸专辑封面 */}
            <View style={styles.artworkColumn}>
              <Animated.View style={{ transform: [{ scale: coverBreathScale }] }}>
                <Pressable
                  onPress={() => router.push('/player')}
                  style={theme.shadows.artwork}
                >
                  <CoverArtwork
                    uri={activeTrack.coverUrl}
                    size={coverSize}
                    borderRadius={26}
                    dark
                  />
                </Pressable>
              </Animated.View>
            </View>

            {/* 右侧 / 下方：曲目信息 + 滚动歌词预览 + 刷歌控制栏 */}
            <View
              style={[
                styles.infoColumn,
                isLandscape && styles.infoColumnLandscape,
              ]}
            >
              <View
                style={[
                  styles.metaBlock,
                  isLandscape && styles.metaBlockLeft,
                ]}
              >
                <Text
                  style={[
                    styles.trackTitle,
                    isLandscape && styles.textLeft,
                    { fontSize: scaledFont(isCompactLandscape ? 21 : 26, fontScale) },
                  ]}
                  numberOfLines={2}
                >
                  {activeTrack.title}
                </Text>
                <Text
                  style={[
                    styles.trackSubtitle,
                    isLandscape && styles.textLeft,
                    { fontSize: scaledFont(isCompactLandscape ? 13 : 15, fontScale) },
                  ]}
                  numberOfLines={1}
                >
                  {activeTrack.artist}
                  {activeTrack.album ? ` · ${activeTrack.album}` : ''}
                </Text>
              </View>

              {/* 实时滚动歌词窗口 */}
              {!isCompactLandscape ? (
                <View style={styles.lyricPreviewWrap}>
                  <SpotlightRollingLyrics
                    isPlaying={isActivePlaying}
                    paused={!isAppActive}
                    accentColor={palette.glowColor}
                    textColor="#FFFFFF"
                    subtextColor="rgba(255, 255, 255, 0.7)"
                  />
                </View>
              ) : null}

              {/* 刷歌主操作栏 */}
              <View
                style={[
                  styles.controlsRow,
                  isLandscape && styles.controlsRowLeft,
                ]}
              >
                <Pressable
                  onPress={handlePrevSwipe}
                  style={({ pressed }) => [
                    styles.circleBtn,
                    pressed && { opacity: 0.72, transform: [{ scale: 0.92 }] },
                  ]}
                  accessibilityLabel="上一首"
                >
                  <Ionicons name="chevron-up" size={22} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  onPress={handleTogglePlay}
                  style={({ pressed }) => [
                    styles.playMainBtn,
                    pressed && { opacity: 0.86, transform: [{ scale: 0.94 }] },
                  ]}
                  accessibilityLabel={isActivePlaying ? '暂停' : '播放'}
                >
                  {isActiveBuffering ? (
                    <ActivityIndicator size="small" color="#0C101A" />
                  ) : (
                    <Ionicons
                      name={isActivePlaying ? 'pause' : 'play'}
                      size={26}
                      color="#0C101A"
                      style={!isActivePlaying ? { marginLeft: 3 } : undefined}
                    />
                  )}
                </Pressable>

                <Pressable
                  onPress={handleNextSwipe}
                  style={({ pressed }) => [
                    styles.nextSwipeBtn,
                    pressed && { opacity: 0.82, transform: [{ scale: 0.95 }] },
                  ]}
                  accessibilityLabel="刷下一首"
                >
                  <LinearGradient
                    colors={[palette.glowColor, palette.secondaryColor]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={styles.nextSwipeText}>刷下一首</Text>
                  <Ionicons name="chevron-down" size={18} color="#0A0E16" />
                </Pressable>
              </View>

              {/* 次级快捷操作：加入喜欢（直连平台我喜欢歌单）+ 全部分类 + 完整播放页 */}
              <View
                style={[
                  styles.quickActionsRow,
                  isLandscape && styles.quickActionsRowLeft,
                ]}
              >
                <Pressable
                  disabled={likingBusy}
                  onPress={() => void handleToggleFavorite()}
                  style={({ pressed }) => [
                    styles.quickPill,
                    isFavoriteTrack && styles.quickPillActive,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons
                    name={isFavoriteTrack ? 'heart' : 'heart-outline'}
                    size={16}
                    color={isFavoriteTrack ? '#F472B6' : '#FFFFFF'}
                  />
                  <Text style={styles.quickPillText}>
                    {isFavoriteTrack ? '已加入喜欢' : '加入喜欢'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleDislikeTrack}
                  style={({ pressed }) => [
                    styles.quickPill,
                    pressed && { opacity: 0.8 },
                  ]}
                  accessibilityLabel="不喜欢此歌曲并减少相关推荐"
                >
                  <Ionicons
                    name="thumbs-down-outline"
                    size={15}
                    color="rgba(255,255,255,0.86)"
                  />
                  <Text style={styles.quickPillText}>不喜欢</Text>
                </Pressable>

                {supportsCategories && radioGroups.length > 0 ? (
                  <Pressable
                    onPress={() => setCategoryModalVisible(true)}
                    style={({ pressed }) => [
                      styles.quickPill,
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Ionicons name="apps-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.quickPillText}>全部分类</Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => router.push('/player')}
                  style={({ pressed }) => [
                    styles.quickPill,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name="expand-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.quickPillText}>完整播放页</Text>
                </Pressable>
              </View>

              {!isCompactLandscape ? (
                <View style={styles.swipeHintRow}>
                  <Ionicons
                    name="swap-vertical-outline"
                    size={13}
                    color="rgba(255,255,255,0.52)"
                  />
                  <Text style={styles.swipeHintText}>
                    上滑刷下一首 · 下滑回看上一首
                    {loadingMore ? ' · 正在预载下一批…' : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </Animated.View>
        )}
      </View>

      {/* QQ 音乐刷歌全部分类弹窗 */}
      <Modal
        visible={categoryModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryModalVisible(false)}
      >
        <Pressable
          style={[
            styles.catModalBackdrop,
            { paddingBottom: Math.max(insets.bottom + 12, 20) },
          ]}
          onPress={() => setCategoryModalVisible(false)}
        >
          <Pressable
            style={[
              styles.catModalSheet,
              isLandscape && styles.catModalSheetWide,
              {
                height: Math.round(
                  Math.min(
                    isLandscape ? height * 0.86 : height * 0.74,
                    isLandscape ? 540 : 640
                  )
                ),
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.catModalHeader}>
              <View>
                <Text style={styles.catModalTitle}>QQ 音乐刷歌电台分类</Text>
                <Text style={styles.catModalSub}>
                  {radioGroups.length} 大分类 · 共 {totalStationCount} 个官方电台，点选即切流
                </Text>
              </View>
              <Pressable
                onPress={() => setCategoryModalVisible(false)}
                hitSlop={10}
                style={styles.catModalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* 分组 Tab：锁定独立固定高度容器（flexShrink: 0），杜绝横屏/竖屏/平板下被列表压扁截断文字 */}
            <View style={styles.catGroupTabBarWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.catGroupTabScroll}
                contentContainerStyle={styles.catGroupTabRow}
              >
                {radioGroups.map((group) => {
                  const selected = group.id === activeRadioGroup?.id;
                  return (
                    <Pressable
                      key={group.id}
                      onPress={() => setActiveGroupId(group.id)}
                      style={[
                        styles.catGroupTab,
                        selected && styles.catGroupTabActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.catGroupTabText,
                          selected && styles.catGroupTabTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {group.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* 当前分组下的全部电台卡片网格 */}
            <ScrollView
              style={styles.catStationsScroll}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.catStationsGrid}
            >
              {(activeRadioGroup?.stations ?? []).map((station) => {
                const active = station.id === activeStationId;
                const cardWidthPct = isLandscape
                  ? '23.5%'
                  : isTablet
                    ? '31.5%'
                    : '47.8%';
                return (
                  <Pressable
                    key={station.id}
                    onPress={() =>
                      handleSelectStation(station, activeRadioGroup?.id)
                    }
                    style={({ pressed }) => [
                      styles.catStationCard,
                      { width: cardWidthPct },
                      active && styles.catStationCardActive,
                      pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                    ]}
                  >
                    <CoverArtwork
                      uri={station.coverUrl}
                      size={44}
                      borderRadius={12}
                      dark
                    />
                    <View style={styles.catStationMeta}>
                      <Text
                        style={[
                          styles.catStationTitle,
                          active && styles.catStationTitleActive,
                        ]}
                        numberOfLines={1}
                      >
                        {station.title}
                      </Text>
                      <Text style={styles.catStationSub} numberOfLines={1}>
                        {active ? '正在刷' : activeRadioGroup?.title ?? '电台'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {toastText ? (
        <View
          pointerEvents="none"
          style={[styles.toastWrap, { top: Math.max(insets.top + 66, 74) }]}
        >
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{toastText}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07090F',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    zIndex: 20,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  counterText: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  topRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  topRefreshText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  stageContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 28,
  },
  stateTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  stateSub: {
    color: 'rgba(255,255,255,0.66)',
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: theme.radius.pill,
    backgroundColor: '#FFFFFF',
  },
  retryBtnText: {
    color: '#0A0E16',
    fontSize: 14,
    fontWeight: '700',
  },
  swipeCard: {
    width: '100%',
    maxWidth: 940,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
  },
  swipeCardLandscape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
  },
  artworkColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoColumn: {
    width: '100%',
    maxWidth: 460,
    alignItems: 'center',
    gap: 16,
  },
  infoColumnLandscape: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 14,
  },
  metaBlock: {
    width: '100%',
    alignItems: 'center',
    gap: 5,
  },
  metaBlockLeft: {
    alignItems: 'flex-start',
  },
  trackTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  trackSubtitle: {
    color: 'rgba(255,255,255,0.74)',
    fontWeight: '500',
    textAlign: 'center',
  },
  textLeft: {
    textAlign: 'left',
  },
  lyricPreviewWrap: {
    width: '100%',
    minHeight: 74,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: 'rgba(10, 14, 24, 0.34)',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 2,
  },
  controlsRowLeft: {
    justifyContent: 'flex-start',
  },
  circleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playMainBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.float,
  },
  nextSwipeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    overflow: 'hidden',
    ...theme.shadows.float,
  },
  nextSwipeText: {
    color: '#0A0E16',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  quickActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  quickActionsRowLeft: {
    justifyContent: 'flex-start',
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  quickPillActive: {
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
  },
  quickPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  swipeHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  swipeHintText: {
    color: 'rgba(255,255,255,0.52)',
    fontSize: 11,
    fontWeight: '500',
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 60,
  },
  toastPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(10, 14, 24, 0.84)',
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  categoryStripWrap: {
    marginTop: 10,
    marginBottom: 4,
    zIndex: 18,
  },
  categoryStripWrapCompact: {
    marginTop: 6,
    marginBottom: 2,
  },
  categoryStripContent: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 16,
  },
  allCategoriesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
  },
  allCategoriesBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  stationChip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stationChipActive: {
    backgroundColor: '#FFFFFF',
  },
  stationChipText: {
    color: 'rgba(255, 255, 255, 0.84)',
    fontSize: 12,
    fontWeight: '600',
  },
  stationChipTextActive: {
    color: '#0A0E16',
    fontWeight: '800',
  },
  catModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  catModalSheet: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '80%',
    borderRadius: 24,
    backgroundColor: 'rgba(16, 20, 32, 0.96)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingTop: 18,
    paddingBottom: 16,
    overflow: 'hidden',
  },
  catModalSheetWide: {
    maxWidth: 780,
    maxHeight: '86%',
  },
  catModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexShrink: 0,
  },
  catModalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  catModalSub: {
    color: 'rgba(255, 255, 255, 0.62)',
    fontSize: 12,
    marginTop: 2,
  },
  catModalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catGroupTabBarWrap: {
    height: 44,
    flexShrink: 0,
    justifyContent: 'center',
    marginBottom: 10,
  },
  catGroupTabScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  catGroupTabRow: {
    paddingHorizontal: 20,
    gap: 8,
    alignItems: 'center',
  },
  catGroupTab: {
    height: 36,
    paddingHorizontal: 15,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catGroupTabActive: {
    backgroundColor: '#FFFFFF',
  },
  catGroupTabText: {
    color: 'rgba(255, 255, 255, 0.84)',
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '600',
    includeFontPadding: false,
  },
  catGroupTabTextActive: {
    color: '#0A0E16',
    fontWeight: '800',
  },
  catStationsScroll: {
    flex: 1,
    minHeight: 0,
  },
  catStationsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  catStationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  catStationCardActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  catStationMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  catStationTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  catStationTitleActive: {
    color: '#FFFFFF',
  },
  catStationSub: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontSize: 11,
    fontWeight: '500',
  },
  quickCatBarWrap: {
    height: 38,
    flexShrink: 0,
    justifyContent: 'center',
    zIndex: 12,
  },
  quickCatBarContent: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  quickCatPill: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCatPillActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  quickCatPillText: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 12.5,
    fontWeight: '600',
  },
  quickCatPillTextActive: {
    color: '#0B101B',
    fontWeight: '700',
  },
  quickCatAllBtn: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
});

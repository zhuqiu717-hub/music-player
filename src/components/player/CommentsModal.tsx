import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pluginManager } from '@/core/plugin/PluginManager';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import type { MusicItem, TrackComment } from '@/types/plugin';
import { sortComments, type CommentSortMode } from '@/utils/commentSort';

interface CommentsModalProps {
  visible: boolean;
  track: MusicItem | null;
  onClose: () => void;
}

/**
 * 歌曲评论区弹窗（支持 QQ 音乐 / 网易云直连热评与最新评论 + 弹性回弹弹出动效）。
 */
export const CommentsModal = React.memo(function CommentsModal({
  visible,
  track,
  onClose,
}: CommentsModalProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const fontScale = useFontScale();
  const [comments, setComments] = useState<TrackComment[]>([]);
  const [sortMode, setSortMode] = useState<CommentSortMode>('hot');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const slideDist = Math.max(480, Math.round(windowHeight * 0.85));
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(slideDist)).current;
  const listRef = useRef<FlatList<TrackComment>>(null);
  const closingRef = useRef(false);

  const sortedComments = useMemo(
    () => sortComments(comments, sortMode),
    [comments, sortMode]
  );

  const handleSelectSort = (nextMode: CommentSortMode) => {
    if (nextMode === sortMode) return;
    setSortMode(nextMode);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const trackId = track?.id ?? '';
  const trackPluginId = track?.pluginId ?? '';

  useEffect(() => {
    if (!visible || !track) return;
    closingRef.current = false;

    backdropAnim.stopAnimation();
    sheetY.stopAnimation();
    backdropAnim.setValue(0);
    sheetY.setValue(slideDist);

    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(sheetY, {
        toValue: 0,
        stiffness: 175,
        damping: 14.5,
        mass: 0.92,
        useNativeDriver: true,
      }),
    ]).start();

    let alive = true;
    setLoading(true);
    setErrorText(null);
    setComments([]);

    void pluginManager.safeGetComments(track).then((res) => {
      if (!alive) return;
      setLoading(false);
      if (res.ok && res.data) {
        setComments(res.data);
      } else {
        setErrorText(res.error || '当前曲目暂不支持评论区');
      }
    });

    return () => {
      alive = false;
    };
  }, [visible, trackId, trackPluginId, reloadTick, slideDist, backdropAnim, sheetY]);

  const handleClose = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetY, {
        toValue: slideDist,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      closingRef.current = false;
      onClose();
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <Animated.View
          style={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom, theme.spacing.xl),
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text
                style={[styles.title, { fontSize: scaledFont(18, fontScale) }]}
                numberOfLines={1}
              >
                评论区 · {track?.title ?? ''}
              </Text>
              <Text
                style={[styles.subtitle, { fontSize: scaledFont(12, fontScale) }]}
                numberOfLines={1}
              >
                {track?.artist ?? ''}
              </Text>
            </View>
            <Pressable onPress={handleClose} style={styles.closeBtn} hitSlop={8}>
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.8)" />
            </Pressable>
          </View>

          {!loading && comments.length > 0 ? (
            <View style={styles.sortRow}>
              <Text style={styles.sortCountText}>共 {comments.length} 条评论</Text>
              <View style={styles.sortSegment}>
                <Pressable
                  onPress={() => handleSelectSort('hot')}
                  style={[
                    styles.sortChip,
                    sortMode === 'hot' && styles.sortChipActive,
                  ]}
                  accessibilityLabel="按热度排序"
                >
                  <Ionicons
                    name="flame-outline"
                    size={13}
                    color={sortMode === 'hot' ? '#FFFFFF' : 'rgba(255,255,255,0.56)'}
                  />
                  <Text
                    style={[
                      styles.sortChipText,
                      sortMode === 'hot' && styles.sortChipTextActive,
                    ]}
                  >
                    按热度
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleSelectSort('time')}
                  style={[
                    styles.sortChip,
                    sortMode === 'time' && styles.sortChipActive,
                  ]}
                  accessibilityLabel="按时间排序"
                >
                  <Ionicons
                    name="time-outline"
                    size={13}
                    color={sortMode === 'time' ? '#FFFFFF' : 'rgba(255,255,255,0.56)'}
                  />
                  <Text
                    style={[
                      styles.sortChipText,
                      sortMode === 'time' && styles.sortChipTextActive,
                    ]}
                  >
                    按时间
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#FFFFFF" />
              <Text style={styles.hintText}>正在加载精彩评论…</Text>
            </View>
          ) : errorText ? (
            <View style={styles.centerBox}>
              <Text style={styles.hintText}>{errorText}</Text>
              <Pressable
                style={styles.retryBtn}
                onPress={() => setReloadTick((v) => v + 1)}
              >
                <Text style={styles.retryBtnText}>重试</Text>
              </Pressable>
            </View>
          ) : comments.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={30}
                color="rgba(255,255,255,0.36)"
              />
              <Text style={styles.hintText}>暂无评论或该音源未开放评论接口</Text>
            </View>
          ) : (
            <FlatList
              ref={listRef}
              data={sortedComments}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              initialNumToRender={10}
              windowSize={5}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <View style={styles.commentRow}>
                  {item.avatarUrl ? (
                    <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Ionicons name="person" size={14} color="rgba(255,255,255,0.6)" />
                    </View>
                  )}
                  <View style={styles.commentBody}>
                    <View style={styles.commentTop}>
                      <View style={styles.authorWrap}>
                        <Text style={styles.author} numberOfLines={1}>
                          {item.author}
                        </Text>
                        {item.isHot ? (
                          <View style={styles.hotBadge}>
                            <Text style={styles.hotBadgeText}>热评</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.likeWrap}>
                        <Ionicons
                          name="thumbs-up-outline"
                          size={12}
                          color="rgba(255,255,255,0.52)"
                        />
                        <Text style={styles.likeText}>{item.likedCount}</Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.content,
                        {
                          fontSize: scaledFont(14, fontScale),
                          lineHeight: scaledFont(21, fontScale),
                        },
                      ]}
                    >
                      {item.content}
                    </Text>
                    {item.timeText ? (
                      <Text style={styles.timeText}>{item.timeText}</Text>
                    ) : null}
                  </View>
                </View>
              )}
            />
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 10, 18, 0.62)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '78%',
    backgroundColor: '#131722',
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.24)',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.56)',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  sortCountText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.52)',
    fontVariant: ['tabular-nums'],
  },
  sortSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sortChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  sortChipActive: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.58)',
  },
  sortChipTextActive: {
    color: '#FFFFFF',
  },
  centerBox: {
    paddingVertical: 54,
    alignItems: 'center',
    gap: 10,
  },
  hintText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.56)',
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  listContent: {
    gap: 16,
    paddingBottom: 20,
  },
  commentRow: {
    flexDirection: 'row',
    gap: 12,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  avatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentBody: {
    flex: 1,
    gap: 4,
  },
  commentTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  authorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  author: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.82)',
  },
  hotBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(250, 45, 72, 0.22)',
  },
  hotBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FB7185',
  },
  likeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  likeText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.52)',
    fontVariant: ['tabular-nums'],
  },
  content: {
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.92)',
  },
  timeText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.38)',
  },
});

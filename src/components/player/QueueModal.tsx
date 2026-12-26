import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrackSortBar } from '@/components/music/TrackSortBar';
import { usePlayerStore } from '@/store/playerStore';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale } from '@/theme/useAppTheme';
import {
  sortIndexedTracks,
  type IndexedTrack,
  type TrackSortDirection,
  type TrackSortMode,
} from '@/utils/trackSort';

interface QueueModalProps {
  visible: boolean;
  onClose: () => void;
}

export const QueueModal = React.memo(function QueueModal({
  visible,
  onClose,
}: QueueModalProps) {
  const insets = useSafeAreaInsets();
  const fontScale = useFontScale();
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const playMode = usePlayerStore((s) => s.playMode);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const cyclePlayMode = usePlayerStore((s) => s.cyclePlayMode);

  const [sortMode, setSortMode] = useState<TrackSortMode>('default');
  const [sortDirection, setSortDirection] = useState<TrackSortDirection>('asc');

  const sortedQueue = useMemo(
    () => sortIndexedTracks(queue, sortMode, sortDirection),
    [queue, sortMode, sortDirection]
  );

  const handleSortChange = useCallback(
    (nextMode: TrackSortMode, nextDir: TrackSortDirection) => {
      setSortMode(nextMode);
      setSortDirection(nextDir);
    },
    []
  );

  const modeLabel =
    playMode === 'loop'
      ? '单曲循环'
      : playMode === 'shuffle'
        ? '随机播放'
        : '顺序播放';
  const modeIcon: keyof typeof Ionicons.glyphMap =
    playMode === 'loop'
      ? 'repeat'
      : playMode === 'shuffle'
        ? 'shuffle'
        : 'reorder-three-outline';

  const renderItem = useCallback(
    ({ item: entry }: { item: IndexedTrack }) => {
      const { item, originalIndex } = entry;
      const active = originalIndex === currentIndex;
      return (
        <Pressable
          style={[styles.row, active && styles.rowActive]}
          onPress={() => {
            void playQueue(queue, originalIndex);
            onClose();
          }}
        >
          <View style={styles.rowMeta}>
            <Text
              style={[
                styles.trackTitle,
                { fontSize: scaledFont(theme.typography.body.fontSize, fontScale) },
                active && styles.trackTitleActive,
              ]}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <Text
              style={[
                styles.trackArtist,
                { fontSize: scaledFont(theme.typography.caption.fontSize, fontScale) },
              ]}
              numberOfLines={1}
            >
              {item.artist}
            </Text>
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void removeFromQueue(originalIndex);
            }}
            hitSlop={8}
            style={styles.removeBtn}
          >
            <Ionicons
              name="trash-outline"
              size={18}
              color={theme.colors.playerTextMuted}
            />
          </Pressable>
        </Pressable>
      );
    },
    [currentIndex, fontScale, onClose, playQueue, queue, removeFromQueue]
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={[
          styles.backdrop,
          { paddingBottom: Math.max(insets.bottom, theme.spacing.xl) },
        ]}
        onPress={onClose}
      >
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text
              style={[
                styles.headerTitle,
                { fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale) },
              ]}
            >
              当前播放队列 ({queue.length})
            </Text>
            <View style={styles.headerRight}>
              <Pressable
                style={[
                  styles.modeChip,
                  playMode !== 'sequence' && styles.modeChipActive,
                ]}
                onPress={() => void cyclePlayMode()}
                accessibilityLabel={`切换播放模式，当前${modeLabel}`}
              >
                <Ionicons name={modeIcon} size={14} color="#FFFFFF" />
                <Text style={styles.modeChipText}>{modeLabel}</Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={8}>
                <Ionicons
                  name="close"
                  size={22}
                  color={theme.colors.playerTextSecondary}
                />
              </Pressable>
            </View>
          </View>

          {queue.length > 1 ? (
            <View style={styles.sortWrap}>
              <TrackSortBar
                mode={sortMode}
                direction={sortDirection}
                onChange={handleSortChange}
                dark
                compact
              />
            </View>
          ) : null}

          <FlatList
            data={sortedQueue}
            keyExtractor={(entry) =>
              `${entry.item.pluginId}-${entry.item.id}-${entry.originalIndex}`
            }
            initialNumToRender={14}
            windowSize={5}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <Text style={styles.emptyText}>播放队列为空</Text>
            }
            renderItem={renderItem}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '75%',
    borderRadius: theme.radius.xl,
    backgroundColor: 'rgba(15, 19, 30, 0.95)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.playerBorder,
  },
  headerTitle: {
    ...theme.typography.titleSm,
    color: theme.colors.playerTextPrimary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  modeChipActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  modeChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  sortWrap: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.playerBorder,
  },
  listContent: {
    padding: theme.spacing.sm,
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  rowActive: {
    backgroundColor: theme.colors.playerAccentSoft,
  },
  rowMeta: {
    flex: 1,
    gap: 2,
  },
  trackTitle: {
    ...theme.typography.body,
    color: theme.colors.playerTextPrimary,
    fontWeight: '500',
  },
  trackTitleActive: {
    color: theme.colors.playerAccent,
    fontWeight: '700',
  },
  trackArtist: {
    ...theme.typography.caption,
    color: theme.colors.playerTextMuted,
  },
  removeBtn: {
    padding: 6,
  },
  emptyText: {
    ...theme.typography.body,
    color: theme.colors.playerTextMuted,
    textAlign: 'center',
    paddingVertical: theme.spacing.xl,
  },
});

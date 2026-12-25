import React from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePlayerStore } from '@/store/playerStore';
import { theme } from '@/theme/tokens';

interface QueueModalProps {
  visible: boolean;
  onClose: () => void;
}

export function QueueModal({ visible, onClose }: QueueModalProps) {
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>当前播放队列 ({queue.length})</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons
                name="close"
                size={22}
                color={theme.colors.playerTextSecondary}
              />
            </Pressable>
          </View>

          <FlatList
            data={queue}
            keyExtractor={(item, index) => `${item.pluginId}-${item.id}-${index}`}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <Text style={styles.emptyText}>播放队列为空</Text>
            }
            renderItem={({ item, index }) => {
              const active = index === currentIndex;
              return (
                <Pressable
                  style={[styles.row, active && styles.rowActive]}
                  onPress={() => {
                    void playQueue(queue, index);
                    onClose();
                  }}
                >
                  <View style={styles.rowMeta}>
                    <Text
                      style={[styles.trackTitle, active && styles.trackTitleActive]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={styles.trackArtist} numberOfLines={1}>
                      {item.artist}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void removeFromQueue(index);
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
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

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
    backgroundColor: theme.colors.playerSurface,
    borderWidth: 1,
    borderColor: theme.colors.playerBorder,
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

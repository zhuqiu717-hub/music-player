import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { CoverArtwork } from '@/components/common/CoverArtwork';
import { FramelessButton } from '@/components/common/FramelessButton';
import {
  pickAndImportLocalFiles,
  pickLyricForLocalTrack,
} from '@/services/localImportService';
import { useLibraryStore } from '@/store/libraryStore';
import {
  LOCAL_PLAYLIST_ID,
  LOCAL_PLUGIN_ID,
  useLocalLibraryStore,
} from '@/store/localLibraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface LocalImportModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * 无边框本地音频与 .lrc 歌词导入弹窗：
 * - 支持一次多选音频（MP3/FLAC/WAV/M4A）+ 同名 .lrc / .trans.lrc / .roma.lrc / 封面图自动配对
 * - 也支持给单首曲目单独补配 .lrc 歌词并即时播放
 */
export function LocalImportModal({ visible, onClose }: LocalImportModalProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const entries = useLocalLibraryStore((s) => s.entries);
  const removeTrack = useLocalLibraryStore((s) => s.removeTrack);
  const clearAll = useLocalLibraryStore((s) => s.clearAll);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);
  const fetchPlaylistTracks = useLibraryStore((s) => s.fetchPlaylistTracks);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleBatchPick = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const summary = await pickAndImportLocalFiles();
      if (!summary.cancelled) {
        const parts: string[] = [];
        if (summary.addedAudioCount > 0) parts.push(`导入 ${summary.addedAudioCount} 首音频`);
        if (summary.matchedLyricCount > 0) parts.push(`配对 ${summary.matchedLyricCount} 份歌词`);
        if (summary.matchedCoverCount > 0) parts.push(`配对 ${summary.matchedCoverCount} 张封面`);
        setNotice(
          parts.length > 0
            ? `已完成：${parts.join('，')}`
            : '未识别到音频或同名 .lrc 歌词文件'
        );
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAttachLyric = async (trackId: string) => {
    setBusy(true);
    try {
      const res = await pickLyricForLocalTrack(trackId);
      if (res.message) setNotice(res.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (trackId: string) => {
    await removeTrack(trackId);
    await fetchPlaylists();
    await fetchPlaylistTracks(LOCAL_PLUGIN_ID, LOCAL_PLAYLIST_ID, true);
  };

  const handleClearAll = async () => {
    await clearAll();
    await fetchPlaylists();
    setNotice('已清空本地导入列表');
  };

  const handlePlayIndex = (index: number) => {
    const queue = entries.map((e) => e.item);
    if (queue.length === 0) return;
    onClose();
    void playQueue(queue, index);
    router.push('/player');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.card, { backgroundColor: colors.modalBg }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                本地音乐与歌词导入
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                支持一次多选 MP3 / FLAC / M4A / WAV 与同名 .lrc（及 .trans.lrc / 封面图），自动按文件名配对
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.actionRow}>
            <FramelessButton
              label={busy ? '正在读取...' : '选择音频 / .lrc 文件'}
              icon="folder-open-outline"
              active
              disabled={busy}
              onPress={() => void handleBatchPick()}
            />

            {entries.length > 0 ? (
              <FramelessButton
                label={`播放全部 (${entries.length})`}
                icon="play"
                onPress={() => handlePlayIndex(0)}
              />
            ) : null}

            {entries.length > 0 ? (
              <FramelessButton
                label="清空"
                icon="trash-outline"
                size="sm"
                onPress={() => void handleClearAll()}
              />
            ) : null}
          </View>

          {busy ? (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={[styles.noticeText, { color: colors.textMuted }]}>
                正在解析文件与编码...
              </Text>
            </View>
          ) : notice ? (
            <Text style={[styles.noticeText, { color: colors.accent }]}>
              {notice}
            </Text>
          ) : null}

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {entries.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons
                  name="musical-notes-outline"
                  size={30}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
                  还没有导入本地音乐
                </Text>
                <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
                  点上方「选择音频 / .lrc 文件」，把歌和歌词一起选进来就能直接听。
                  {Platform.OS === 'web'
                    ? '（浏览器预览版仅在当前标签页有效，打成安卓 APK 后自动持久保存）'
                    : ''}
                </Text>
              </View>
            ) : (
              entries.map((entry, idx) => {
                const hasOrig = Boolean(entry.lyric?.original?.trim());
                const hasTrans = Boolean(entry.lyric?.translation?.trim());
                const lyricStatus = hasOrig
                  ? hasTrans
                    ? '已配双语 LRC'
                    : '已配 LRC'
                  : '暂无歌词';

                return (
                  <Pressable
                    key={entry.item.id}
                    style={({ pressed }) => [
                      styles.trackRow,
                      pressed && { backgroundColor: colors.accentSoft },
                    ]}
                    onPress={() => handlePlayIndex(idx)}
                  >
                    <CoverArtwork
                      uri={entry.item.coverUrl}
                      size={42}
                      borderRadius={theme.radius.sm}
                      dark={colors.isDark}
                    />
                    <View style={styles.trackMeta}>
                      <Text
                        style={[styles.trackTitle, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {entry.item.title}
                      </Text>
                      <Text
                        style={[styles.trackSub, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {entry.item.artist} · {lyricStatus}
                      </Text>
                    </View>

                    <FramelessButton
                      label={hasOrig ? '换歌词' : '配歌词'}
                      size="sm"
                      onPress={() => void handleAttachLyric(entry.item.id)}
                    />

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleRemove(entry.item.id);
                      }}
                      hitSlop={8}
                      style={styles.removeBtn}
                    >
                      <Ionicons
                        name="close"
                        size={17}
                        color={colors.textMuted}
                      />
                    </Pressable>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 12, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '82%',
    borderRadius: theme.radius.xl,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
    ...theme.shadows.float,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  title: {
    ...theme.typography.titleMd,
  },
  subtitle: {
    ...theme.typography.caption,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeText: {
    ...theme.typography.caption,
    fontWeight: '500',
  },
  listScroll: {
    maxHeight: 340,
  },
  listContent: {
    gap: 4,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.xl * 1.4,
    gap: 8,
  },
  emptyTitle: {
    ...theme.typography.titleSm,
  },
  emptyHint: {
    ...theme.typography.caption,
    textAlign: 'center',
    maxWidth: 420,
    lineHeight: 19,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: theme.radius.md,
  },
  trackMeta: {
    flex: 1,
    gap: 2,
  },
  trackTitle: {
    ...theme.typography.titleSm,
  },
  trackSub: {
    ...theme.typography.caption,
  },
  removeBtn: {
    padding: 4,
  },
});

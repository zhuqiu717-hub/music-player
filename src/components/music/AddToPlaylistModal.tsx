import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLibraryStore } from '@/store/libraryStore';
import { useThemeColors } from '@/theme/useAppTheme';
import type { MusicItem, PlaylistItem } from '@/types/plugin';

interface AddToPlaylistModalProps {
  visible: boolean;
  tracks: MusicItem[];
  onClose: (succeeded?: boolean) => void;
}

export function AddToPlaylistModal({
  visible,
  tracks,
  onClose,
}: AddToPlaylistModalProps) {
  const { colors } = useThemeColors();
  const playlists = useLibraryStore((s) => s.playlists);
  const addTracksToPlaylist = useLibraryStore((s) => s.addTracksToPlaylist);
  const createUserPlaylist = useLibraryStore((s) => s.createUserPlaylist);

  const [newName, setNewName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const targetPluginId = tracks[0]?.pluginId;

  const candidatePlaylists = useMemo(() => {
    if (!targetPluginId) return [];
    return playlists.filter(
      (p) =>
        p.pluginId === targetPluginId &&
        (p.category === 'created' || p.category === 'favorite')
    );
  }, [playlists, targetPluginId]);

  const handleSelectPlaylist = async (playlist: PlaylistItem) => {
    if (busyId) return;
    setBusyId(playlist.id);
    try {
      const res = await addTracksToPlaylist(playlist, tracks);
      Alert.alert(res.ok ? '已加入歌单' : '操作失败', res.message);
      if (res.ok) onClose(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePlaylist = async () => {
    const trimmed = newName.trim();
    if (!trimmed || !targetPluginId || creating) return;
    setCreating(true);
    try {
      const res = await createUserPlaylist(targetPluginId, trimmed);
      if (!res.ok || !res.playlist) {
        Alert.alert('新建歌单失败', res.message);
        return;
      }
      setNewName('');
      const addRes = await addTracksToPlaylist(res.playlist, tracks);
      Alert.alert(addRes.ok ? '新建并添加成功' : '已新建但添加失败', addRes.message);
      if (addRes.ok) onClose(true);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => onClose(false)}
    >
      <Pressable style={styles.backdrop} onPress={() => onClose(false)}>
        <Pressable
          style={[styles.card, { backgroundColor: colors.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              加入自建歌单（{tracks.length} 首）
            </Text>
            <Pressable onPress={() => onClose(false)} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="输入新歌单名称并直接加入..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
            />
            <Pressable
              onPress={() => void handleCreatePlaylist()}
              disabled={creating || !newName.trim()}
              style={[
                styles.createBtn,
                {
                  backgroundColor: colors.accent,
                  opacity: creating || !newName.trim() ? 0.45 : 1,
                },
              ]}
            >
              {creating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.createBtnText}>新建</Text>
              )}
            </Pressable>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {candidatePlaylists.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                暂无同平台可写入的自建歌单，请先在设置中扫码登录对应平台或上方新建歌单。
              </Text>
            ) : (
              candidatePlaylists.map((pl) => (
                <Pressable
                  key={`${pl.pluginId}::${pl.id}`}
                  onPress={() => void handleSelectPlaylist(pl)}
                  style={[styles.row, { borderBottomColor: colors.specularEdge }]}
                >
                  <View style={styles.rowText}>
                    <Text
                      style={[styles.rowTitle, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {pl.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textMuted }]}>
                      {pl.category === 'favorite' ? '我喜欢' : '自建歌单'} ·{' '}
                      {pl.trackCount ?? 0} 首
                    </Text>
                  </View>
                  {busyId === pl.id ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Ionicons
                      name="add-circle-outline"
                      size={22}
                      color={colors.accent}
                    />
                  )}
                </Pressable>
              ))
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
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '76%',
    borderRadius: 24,
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  createBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  list: {
    maxHeight: 300,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    paddingRight: 12,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
    paddingVertical: 16,
    textAlign: 'center',
  },
});

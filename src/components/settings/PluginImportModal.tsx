import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface PluginImportModalProps {
  visible: boolean;
  importing: boolean;
  onClose: () => void;
  onImportUrl: (url: string) => Promise<void>;
  onImportScript: (script: string) => Promise<void>;
}

export function PluginImportModal({
  visible,
  importing,
  onClose,
  onImportUrl,
  onImportScript,
}: PluginImportModalProps) {
  const { colors } = useAppTheme();
  const [mode, setMode] = useState<'url' | 'script'>('url');
  const [url, setUrl] = useState('');
  const [script, setScript] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const resetAndClose = () => {
    if (importing || submittingRef.current) return;
    setLocalError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (importing || submittingRef.current) return;
    submittingRef.current = true;
    setLocalError(null);
    try {
      if (mode === 'url') {
        await onImportUrl(url);
        setUrl('');
      } else {
        await onImportScript(script);
        setScript('');
      }
      setLocalError(null);
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={resetAndClose}
    >
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <Pressable style={styles.backdrop} onPress={resetAndClose}>
        <Pressable
          style={[
            styles.modalCard,
            {
              backgroundColor: colors.modalBg,
              borderColor: colors.specularEdge,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              导入音源插件
            </Text>
            <Pressable onPress={resetAndClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={[styles.tabs, { backgroundColor: colors.surfaceMuted }]}>
            <Pressable
              style={[
                styles.tab,
                mode === 'url' && { backgroundColor: colors.surfaceElevated },
              ]}
              onPress={() => {
                setMode('url');
                setLocalError(null);
              }}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color:
                      mode === 'url' ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
              >
                通过 URL 导入
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.tab,
                mode === 'script' && { backgroundColor: colors.surfaceElevated },
              ]}
              onPress={() => {
                setMode('script');
                setLocalError(null);
              }}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color:
                      mode === 'script' ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
              >
                粘贴 JS 脚本
              </Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {mode === 'url' ? (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  远程插件脚本地址（HTTP / HTTPS）
                </Text>
                <TextInput
                  style={[
                    styles.urlInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.textPrimary,
                    },
                  ]}
                  value={url}
                  onChangeText={setUrl}
                  placeholder="https://example.com/plugins/qqmusic.js"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                />
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  脚本需导出符合 MusicPlugin 协议的对象或工厂函数 (context) =&gt; MusicPlugin。仅导入来源可信的脚本。
                </Text>
              </View>
            ) : (
              <View style={styles.fieldGroup}>
                <View style={styles.scriptHeader}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    JavaScript 插件代码
                  </Text>
                </View>
                <TextInput
                  style={[
                    styles.codeInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.textPrimary,
                    },
                  ]}
                  value={script}
                  onChangeText={setScript}
                  multiline
                  textAlignVertical="top"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="module.exports = (context) => ({ id: '...', ... });"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            )}

            {localError ? (
              <View
                style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}
              >
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {localError}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable style={styles.cancelBtn} onPress={resetAndClose}>
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                取消
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.submitBtn,
                { backgroundColor: colors.accent },
                importing && styles.submitDisabled,
              ]}
              disabled={importing}
              onPress={() => void handleSubmit()}
            >
              {importing ? (
                <ActivityIndicator size="small" color={colors.accentForeground} />
              ) : (
                <Text
                  style={[
                    styles.submitBtnText,
                    { color: colors.accentForeground },
                  ]}
                >
                  确认安装
                </Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 12, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '85%',
    borderRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    ...theme.shadows.float,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
  },
  title: {
    ...theme.typography.titleMd,
  },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    marginHorizontal: theme.spacing.xl,
    borderRadius: theme.radius.md,
    gap: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
  },
  tabText: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  body: {
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  fieldGroup: {
    gap: theme.spacing.sm,
  },
  scriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  urlInput: {
    height: 44,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    ...theme.typography.body,
  },
  codeInput: {
    height: 220,
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
    fontFamily: 'monospace',
    fontSize: 12,
    lineHeight: 18,
  },
  hint: {
    ...theme.typography.caption,
  },
  errorBox: {
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
  },
  errorText: {
    ...theme.typography.caption,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
  },
  cancelBtn: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
  },
  cancelBtnText: {
    ...theme.typography.body,
  },
  submitBtn: {
    minWidth: 108,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
  },
  submitDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    ...theme.typography.body,
    fontWeight: '600',
  },
});

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { pluginManager } from '@/core/plugin/PluginManager';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useLibraryStore } from '@/store/libraryStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PluginQrLoginSession } from '@/types/plugin';

interface QrLoginModalProps {
  visible: boolean;
  pluginId: string | null;
  pluginName: string;
  onClose: () => void;
}

/**
 * 通用插件化扫码登录弹窗：
 * 任何实现了 `MusicPlugin.auth.startQrLogin / pollQrLogin` 的外部音源插件或自建网关，
 * 均可在 App 内一键发起扫码登录、自动 2.2s 轮询状态，成功后自动写入多平台账号仓并刷新歌单。
 */
export function QrLoginModal({
  visible,
  pluginId,
  pluginName,
  onClose,
}: QrLoginModalProps) {
  const { colors } = useAppTheme();
  const saveLoginResult = useAccountVaultStore((s) => s.saveLoginResult);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);

  const [session, setSession] = useState<PluginQrLoginSession | null>(null);
  const [statusText, setStatusText] = useState('正在请求登录二维码…');
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startSession = useCallback(async () => {
    if (!pluginId) return;
    stopPolling();
    setLoading(true);
    setExpired(false);
    setErrorText(null);
    setSession(null);
    setStatusText('正在生成登录二维码…');

    const res = await pluginManager.safeStartQrLogin(pluginId);
    if (!activeRef.current) return;
    setLoading(false);

    if (!res.ok || !res.data) {
      setErrorText(res.error || '无法启动扫码登录，请检查插件或网关配置');
      return;
    }

    const qrSession = res.data;
    setSession(qrSession);
    setStatusText(qrSession.tip || '请使用对应手机 App 扫描二维码并确认登录');

    pollTimerRef.current = setInterval(async () => {
      if (!activeRef.current || !pluginId) return;
      const pollRes = await pluginManager.safePollQrLogin(pluginId, qrSession.qrKey);
      if (!activeRef.current) return;

      if (!pollRes.ok || !pollRes.data) {
        return;
      }

      const poll = pollRes.data;
      if (poll.status === 'scanned') {
        setStatusText(poll.message || '已扫码，请在手机上点击确认登录…');
      } else if (poll.status === 'expired') {
        stopPolling();
        setExpired(true);
        setStatusText('二维码已过期，点击下方按钮重新获取');
      } else if (poll.status === 'error') {
        stopPolling();
        setErrorText(poll.message || '扫码登录异常，请重试');
      } else if (poll.status === 'confirmed' && poll.credential) {
        stopPolling();
        setStatusText('登录成功，正在同步歌单…');
        await saveLoginResult(pluginId, {
          credential: poll.credential,
          profile: poll.profile,
          expiresAt: poll.expiresAt,
        });
        void fetchPlaylists();
        onClose();
      }
    }, 2200);
  }, [pluginId, stopPolling, saveLoginResult, fetchPlaylists, onClose]);

  useEffect(() => {
    if (visible && pluginId) {
      activeRef.current = true;
      void startSession();
    } else {
      activeRef.current = false;
      stopPolling();
    }
    return () => {
      activeRef.current = false;
      stopPolling();
    };
  }, [visible, pluginId, startSession, stopPolling]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.card, { backgroundColor: colors.surfaceElevated }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                扫码登录 · {pluginName}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                凭证仅保存在本机多平台账号仓
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.qrStage}>
            {loading ? (
              <ActivityIndicator size="large" color={colors.accent} />
            ) : errorText ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {errorText}
              </Text>
            ) : session?.qrImageBase64 ? (
              <Image
                source={{ uri: session.qrImageBase64 }}
                style={[styles.qrImage, expired && styles.qrExpired]}
                resizeMode="contain"
              />
            ) : session?.qrUrl ? (
              <View style={styles.qrLinkBox}>
                <Ionicons name="qr-code-outline" size={56} color={colors.accent} />
                <Text
                  style={[styles.qrUrlText, { color: colors.textSecondary }]}
                  numberOfLines={3}
                  selectable
                >
                  {session.qrUrl}
                </Text>
                <FramelessButton
                  label="在浏览器/客户端中打开授权链接"
                  icon="open-outline"
                  active
                  onPress={() => void Linking.openURL(session.qrUrl!)}
                />
              </View>
            ) : null}
          </View>

          <Text style={[styles.statusText, { color: colors.textSecondary }]}>
            {statusText}
          </Text>

          <View style={styles.footer}>
            <FramelessButton
              label="刷新二维码"
              icon="refresh-outline"
              onPress={() => void startSession()}
            />
            <FramelessButton label="关闭" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 14, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.xl,
    gap: theme.spacing.lg,
    ...theme.shadows.float,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  title: {
    ...theme.typography.titleMd,
  },
  subtitle: {
    ...theme.typography.caption,
    marginTop: 2,
  },
  qrStage: {
    minHeight: 208,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrImage: {
    width: 196,
    height: 196,
    borderRadius: theme.radius.md,
    backgroundColor: '#FFFFFF',
  },
  qrExpired: {
    opacity: 0.3,
  },
  qrLinkBox: {
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
  },
  qrUrlText: {
    ...theme.typography.micro,
    textAlign: 'center',
  },
  statusText: {
    ...theme.typography.caption,
    textAlign: 'center',
  },
  errorText: {
    ...theme.typography.body,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
  },
});

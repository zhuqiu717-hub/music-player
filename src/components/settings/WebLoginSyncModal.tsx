import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FramelessButton } from '@/components/common/FramelessButton';
import {
  buildPlaylistScanScript,
  buildTracksScanScript,
  normalizeRawPlaylists,
  normalizeRawTracks,
  parseWebSyncMessage,
} from '@/core/webSync/domExtractors';
import {
  WEB_SYNC_PLATFORMS,
  type WebSyncPlatform,
} from '@/core/webSync/types';
import { useLibraryStore } from '@/store/libraryStore';
import { useWebSyncStore } from '@/store/webSyncStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

interface WebViewHandle {
  goBack: () => void;
  reload: () => void;
  injectJavaScript: (script: string) => void;
}

interface WebViewMessageEvent {
  nativeEvent: {
    data: string;
  };
}

interface WebLoginSyncModalProps {
  visible: boolean;
  platform: WebSyncPlatform | null;
  onClose: () => void;
}

function getNativeWebViewComponent(): React.ComponentType<Record<string, unknown>> | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview') as {
      WebView?: React.ComponentType<Record<string, unknown>>;
    };
    return mod.WebView ?? null;
  } catch {
    return null;
  }
}

/**
 * 内置 WebView 官方网页登录与只读 DOM 歌单同步弹窗：
 * - 仅打开官方网页（QQ 音乐 / 网易云音乐）由用户自行完成登录；
 * - 用户点击「扫描歌单」或「扫描当前歌单曲目」时注入只读脚本，通过 postMessage 回传并持久化；
 * - Web 预览端自动显示原生端提示，防止 WebView 报错崩溃。
 */
export function WebLoginSyncModal({
  visible,
  platform,
  onClose,
}: WebLoginSyncModalProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebViewHandle | null>(null);
  const savePlaylists = useWebSyncStore((s) => s.savePlaylists);
  const savePlaylistTracks = useWebSyncStore((s) => s.savePlaylistTracks);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'info' | 'success' | 'error'>('info');
  const [pageLoading, setPageLoading] = useState(false);

  if (!platform) return null;

  const config = WEB_SYNC_PLATFORMS[platform];
  const NativeWebView = getNativeWebViewComponent();

  const updateStatus = (text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setStatusMessage(text);
    setStatusTone(tone);
  };

  const handleScanPlaylists = () => {
    if (!webViewRef.current) return;
    updateStatus('正在扫描当前页面歌单…', 'info');
    webViewRef.current.injectJavaScript(buildPlaylistScanScript(platform));
  };

  const handleScanTracks = () => {
    if (!webViewRef.current) return;
    updateStatus('正在扫描当前歌单曲目…', 'info');
    webViewRef.current.injectJavaScript(buildTracksScanScript(platform));
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    const msg = parseWebSyncMessage(event.nativeEvent.data);
    if (!msg) return;

    if (msg.type === 'error') {
      updateStatus(msg.message, 'error');
      return;
    }

    if (msg.type === 'playlists') {
      const normalized = normalizeRawPlaylists(msg.platform, msg.items);
      if (normalized.length === 0) {
        updateStatus('未解析到有效歌单，请确认页面已完整加载。', 'error');
        return;
      }
      void savePlaylists(msg.platform, normalized, msg.nickname).then(() => {
        void fetchPlaylists();
      });
      updateStatus(
        `已同步 ${normalized.length} 个歌单${msg.nickname ? `（${msg.nickname}）` : ''}，点开某个歌单后可继续扫描曲目。`,
        'success'
      );
      return;
    }

    if (msg.type === 'tracks') {
      const normalized = normalizeRawTracks(msg.platform, msg.items);
      if (normalized.length === 0) {
        updateStatus('未解析到有效曲目，请确认当前处于歌单详情页。', 'error');
        return;
      }
      const plId = msg.playlistId || 'current';
      void savePlaylistTracks(msg.platform, plId, normalized, msg.playlistName).then(
        () => {
          void fetchPlaylists();
        }
      );
      updateStatus(
        `已同步「${msg.playlistName || '当前歌单'}」共 ${normalized.length} 首曲目，已加入「我的音乐」。`,
        'success'
      );
    }
  };

  const toneColor =
    statusTone === 'success'
      ? colors.success
      : statusTone === 'error'
        ? colors.danger
        : colors.textSecondary;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        {/* 顶部工具栏 */}
        <View style={[styles.toolbar, { backgroundColor: colors.surface }]}>
          <View style={styles.toolbarLeft}>
            <Pressable
              onPress={onClose}
              style={styles.iconBtn}
              accessibilityLabel="关闭登录页"
            >
              <Ionicons name="close" size={22} color={colors.textPrimary} />
            </Pressable>
            <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
              {config.name} · 官方网页同步
            </Text>
          </View>

          {Platform.OS !== 'web' && NativeWebView ? (
            <View style={styles.toolbarActions}>
              <Pressable
                onPress={() => webViewRef.current?.goBack()}
                style={styles.iconBtn}
                accessibilityLabel="返回上一页"
              >
                <Ionicons name="arrow-back" size={19} color={colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => webViewRef.current?.reload()}
                style={styles.iconBtn}
                accessibilityLabel="刷新页面"
              >
                <Ionicons name="refresh" size={19} color={colors.textSecondary} />
              </Pressable>
              <FramelessButton
                label="扫描歌单"
                icon="albums-outline"
                size="sm"
                active
                onPress={handleScanPlaylists}
              />
              <FramelessButton
                label="扫描当前歌单曲目"
                icon="musical-notes-outline"
                size="sm"
                onPress={handleScanTracks}
              />
            </View>
          ) : null}
        </View>

        {/* 状态提示条 */}
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                statusTone === 'error'
                  ? colors.dangerSoft
                  : statusTone === 'success'
                    ? colors.successSoft
                    : colors.surfaceSubtle,
            },
          ]}
        >
          {pageLoading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons
              name={
                statusTone === 'success'
                  ? 'checkmark-circle-outline'
                  : statusTone === 'error'
                    ? 'alert-circle-outline'
                    : 'information-circle-outline'
              }
              size={16}
              color={toneColor}
            />
          )}
          <Text style={[styles.bannerText, { color: toneColor }]} numberOfLines={2}>
            {statusMessage || config.hint}
          </Text>
        </View>

        {/* WebView 主区域 / Web 端降级提示 */}
        {Platform.OS === 'web' || !NativeWebView ? (
          <View style={styles.webFallback}>
            <Ionicons name="tablet-landscape-outline" size={44} color={colors.textMuted} />
            <Text style={[styles.fallbackTitle, { color: colors.textPrimary }]}>
              请在安卓平板 / 手机端使用网页同步
            </Text>
            <Text style={[styles.fallbackDesc, { color: colors.textMuted }]}>
              浏览器预览环境受 iframe 同源与登录 Cookie 安全策略限制，无法内置打开 {config.name} 官方网页并读取 DOM。
              请在平板 Expo Go 或独立 APK 中打开本页使用完整扫码登录与歌单同步功能。
            </Text>
            <FramelessButton label="返回设置" active onPress={onClose} />
          </View>
        ) : (
          <NativeWebView
            ref={(instance: WebViewHandle | null) => {
              webViewRef.current = instance;
            }}
            source={{ uri: config.entryUrl }}
            userAgent={config.userAgent}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            setSupportMultipleWindows={false}
            startInLoadingState
            onLoadStart={() => setPageLoading(true)}
            onLoadEnd={() => setPageLoading(false)}
            onMessage={handleMessage}
            style={styles.webview}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...theme.typography.titleSm,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 9,
  },
  bannerText: {
    flex: 1,
    ...theme.typography.caption,
  },
  webview: {
    flex: 1,
  },
  webFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  fallbackTitle: {
    ...theme.typography.titleMd,
    textAlign: 'center',
  },
  fallbackDesc: {
    ...theme.typography.body,
    textAlign: 'center',
    maxWidth: 460,
    lineHeight: 22,
  },
});

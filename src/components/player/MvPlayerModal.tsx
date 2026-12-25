import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';

const NativeWebView = WebView as unknown as React.ComponentType<any>;
import { pluginManager } from '@/core/plugin/PluginManager';
import { theme } from '@/theme/tokens';
import type { MusicItem } from '@/types/plugin';

interface MvPlayerModalProps {
  visible: boolean;
  track: MusicItem | null;
  onClose: () => void;
}

type MvSourceTab = 'direct' | 'bilibili';

/**
 * 应用内 MV 播放器弹窗：
 * - 优先加载当前歌曲原平台 MV（QQ 音乐 / 网易云）；
 * - 若原平台无 MV 或加载失败，支持一键切换站内 B 站 MV 搜索页直接在应用内播放；
 * - 支持安卓物理返回键优先网页后退、防止双开音频泄漏。
 */
export const MvPlayerModal = React.memo(function MvPlayerModal({
  visible,
  track,
  onClose,
}: MvPlayerModalProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const webRef = useRef<WebView>(null);
  const [directUrl, setDirectUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [activeTab, setActiveTab] = useState<MvSourceTab>('direct');
  const [canGoBack, setCanGoBack] = useState(false);
  const [webLoading, setWebLoading] = useState(true);
  const [webError, setWebError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const slideDist = Math.max(480, Math.round(windowHeight));
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(slideDist)).current;
  const closingRef = useRef(false);

  const trackId = track?.id ?? '';
  const trackPluginId = track?.pluginId ?? '';

  const bilibiliSearchUrl = useMemo(() => {
    if (!track) return '';
    const kw = `${track.title} ${track.artist} MV`.trim();
    return `https://m.bilibili.com/search?keyword=${encodeURIComponent(kw)}`;
  }, [track]);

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
        damping: 15,
        mass: 0.92,
        useNativeDriver: true,
      }),
    ]).start();

    let alive = true;
    setResolving(true);
    setDirectUrl(null);
    setCanGoBack(false);
    setWebError(null);

    void pluginManager.safeGetMvUrl(track).then((res) => {
      if (!alive) return;
      setResolving(false);
      if (res.ok && res.data) {
        setDirectUrl(res.data);
        setActiveTab('direct');
      } else {
        setDirectUrl(null);
        setActiveTab('bilibili');
      }
    });

    return () => {
      alive = false;
    };
  }, [visible, trackId, trackPluginId, slideDist, backdropAnim, sheetY]);

  const switchTab = (tab: MvSourceTab) => {
    setActiveTab(tab);
    setCanGoBack(false);
    setWebError(null);
    setWebLoading(true);
  };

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

  const handleRequestClose = () => {
    if (canGoBack && webRef.current) {
      webRef.current.goBack();
      return;
    }
    handleClose();
  };

  const currentUrl = activeTab === 'direct' && directUrl ? directUrl : bilibiliSearchUrl;

  // 若直链本身是 MP4 视频文件，直接用内嵌 HTML5 <video> 播放，体验最纯净
  const isDirectMp4 = Boolean(
    activeTab === 'direct' && directUrl && /\.mp4(\?|$)/i.test(directUrl)
  );

  const mp4Html = useMemo(() => {
    if (!isDirectMp4 || !directUrl) return '';
    const safeUrl = directUrl.replace(/"/g, '&quot;');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/><style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;display:flex;align-items:center;justify-content:center;overflow:hidden}video{width:100%;height:100%;object-fit:contain}</style></head><body><video src="${safeUrl}" controls autoplay playsinline webkit-playsinline></video></body></html>`;
  }, [isDirectMp4, directUrl]);

  const handleShouldStartLoad = (req: { url: string }) => {
    // 拦截 bilibili://、qqmusic://、orpheus:// 等唤起外部 App 的 Scheme，防止跳出应用
    if (!/^https?:\/\//i.test(req.url) && !req.url.startsWith('about:')) {
      return false;
    }
    return true;
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleRequestClose}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Animated.View
          style={[
            styles.sheet,
            {
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(insets.bottom, 10),
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          {/* 顶部极简导航条 */}
          <View style={styles.topBar}>
            <View style={styles.topLeft}>
              {canGoBack ? (
                <Pressable
                  style={styles.iconBtn}
                  onPress={() => webRef.current?.goBack()}
                  accessibilityLabel="网页后退"
                >
                  <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
                </Pressable>
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  MV · {track?.title ?? ''}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {track?.artist ?? ''}
                </Text>
              </View>
            </View>

            <View style={styles.tabGroup}>
              {directUrl ? (
                <Pressable
                  style={[
                    styles.sourceTab,
                    activeTab === 'direct' && styles.sourceTabActive,
                  ]}
                  onPress={() => switchTab('direct')}
                >
                  <Text
                    style={[
                      styles.sourceTabText,
                      activeTab === 'direct' && styles.sourceTabTextActive,
                    ]}
                  >
                    官方 MV
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[
                  styles.sourceTab,
                  activeTab === 'bilibili' && styles.sourceTabActive,
                ]}
                onPress={() => switchTab('bilibili')}
              >
                <Text
                  style={[
                    styles.sourceTabText,
                    activeTab === 'bilibili' && styles.sourceTabTextActive,
                  ]}
                >
                  站内搜 MV
                </Text>
              </Pressable>
              <Pressable
                style={styles.iconBtn}
                onPress={handleClose}
                accessibilityLabel="关闭 MV"
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* 应用内 MV 播放舞台 */}
          <View style={styles.webWrap}>
            {resolving ? (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color="#FFFFFF" />
                <Text style={styles.loadingText}>正在匹配歌曲 MV…</Text>
              </View>
            ) : Platform.OS === 'web' ? (
              <View style={styles.loadingOverlay}>
                <Text style={styles.loadingText}>请在 Android/iOS 设备上观看内嵌 MV</Text>
              </View>
            ) : webError ? (
              <View style={styles.loadingOverlay}>
                <Ionicons name="alert-circle-outline" size={32} color="rgba(255,255,255,0.68)" />
                <Text style={styles.loadingText}>{webError}</Text>
                <View style={styles.errorActions}>
                  <Pressable
                    style={styles.sourceTabActive}
                    onPress={() => {
                      setWebError(null);
                      setWebLoading(true);
                      setReloadKey((k) => k + 1);
                    }}
                  >
                    <Text style={[styles.sourceTabTextActive, { paddingHorizontal: 14, paddingVertical: 8 }]}>
                      重试加载
                    </Text>
                  </Pressable>
                  {activeTab === 'direct' ? (
                    <Pressable
                      style={styles.sourceTab}
                      onPress={() => switchTab('bilibili')}
                    >
                      <Text style={styles.sourceTabText}>切换站内搜 MV</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : visible && currentUrl ? (
              <>
                <NativeWebView
                  key={`${activeTab}-${currentUrl}-${reloadKey}`}
                  ref={webRef}
                  source={isDirectMp4 ? { html: mp4Html } : { uri: currentUrl }}
                  style={styles.webview}
                  allowsFullscreenVideo
                  allowsInlineMediaPlayback
                  mediaPlaybackRequiresUserAction={false}
                  javaScriptEnabled
                  domStorageEnabled
                  onShouldStartLoadWithRequest={handleShouldStartLoad}
                  onNavigationStateChange={(nav: WebViewNavigation) => {
                    setCanGoBack(Boolean(nav.canGoBack));
                  }}
                  onLoadStart={() => {
                    setWebLoading(true);
                    setWebError(null);
                  }}
                  onLoadEnd={() => setWebLoading(false)}
                  onError={() => {
                    setWebLoading(false);
                    setWebError('MV 页面加载失败，可能链接已过期或网络受限');
                  }}
                  onHttpError={(e: { nativeEvent?: { statusCode?: number } }) => {
                    const code = e?.nativeEvent?.statusCode ?? 0;
                    if (code >= 400) {
                      setWebLoading(false);
                      setWebError(`视频源返回异常 (HTTP ${code})`);
                    }
                  }}
                />
                {webLoading ? (
                  <View pointerEvents="none" style={styles.loadingBar}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 12, 0.88)',
  },
  sheet: {
    flex: 1,
    backgroundColor: '#0A0D14',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  topLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.56)',
    marginTop: 1,
  },
  tabGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sourceTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  sourceTabActive: {
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  sourceTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  sourceTabTextActive: {
    color: '#0A0D14',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webWrap: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
  },
  webview: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loadingOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.68)',
  },
  errorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  loadingBar: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

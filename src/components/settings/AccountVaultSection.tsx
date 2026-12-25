import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { QrLoginModal } from '@/components/settings/QrLoginModal';
import { WebLoginSyncModal } from '@/components/settings/WebLoginSyncModal';
import { WEB_SYNC_PLATFORMS, type WebSyncPlatform } from '@/core/webSync/types';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePluginStore } from '@/store/pluginStore';
import { useWebSyncStore } from '@/store/webSyncStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const WEB_SYNC_ORDER: WebSyncPlatform[] = ['qq', 'netease'];

/**
 * 多平台账号仓（AccountVault）：
 * 1. 官方网页只读同步区（QQ 音乐 / 网易云音乐，内置 WebView 登录并扫描歌单与曲目，零 API 部署）；
 * 2. 插件化扫码登录与凭证续签区（面向实现了 MusicPlugin.auth 的外部插件）。
 */
export function AccountVaultSection() {
  const { colors } = useAppTheme();
  const plugins = usePluginStore((s) => s.plugins);
  const slots = useAccountVaultStore((s) => s.slots);
  const validateSlot = useAccountVaultStore((s) => s.validateSlot);
  const logoutSlot = useAccountVaultStore((s) => s.logoutSlot);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);

  const webSyncAccounts = useWebSyncStore((s) => s.accounts);
  const clearPlatform = useWebSyncStore((s) => s.clearPlatform);
  const getPlatformStats = useWebSyncStore((s) => s.getPlatformStats);

  const [webSyncTarget, setWebSyncTarget] = useState<WebSyncPlatform | null>(null);
  const [qrTarget, setQrTarget] = useState<{ id: string; name: string } | null>(null);
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);
  const [hintText, setHintText] = useState<string | null>(null);

  const authCapablePlugins = plugins.filter(
    (p) => p.enabled && (p.supportsQrLogin || p.configSchema.some((f) => f.key === 'cookie'))
  );

  return (
    <View style={styles.wrap}>
      <Text style={[styles.desc, { color: colors.textMuted }]}>
        可通过内置浏览器打开官方网页登录并同步歌单（零 API 部署，播放时自动向本地曲库或其他已启用音源匹配音频）；也支持外部插件扫码登录。
      </Text>

      {hintText ? (
        <Text style={[styles.hint, { color: colors.accent }]}>{hintText}</Text>
      ) : null}

      <View style={styles.list}>
        {WEB_SYNC_ORDER.map((platform) => {
          const cfg = WEB_SYNC_PLATFORMS[platform];
          // 订阅 accounts 确保清空或同步后立即刷新统计
          void webSyncAccounts[platform];
          const stats = getPlatformStats(platform);
          const hasData = stats.playlistCount > 0 || stats.trackCount > 0;

          return (
            <View key={`websync-${platform}`} style={styles.row}>
              <View style={styles.rowLeft}>
                <Ionicons
                  name={hasData ? 'globe' : 'globe-outline'}
                  size={23}
                  color={hasData ? colors.accent : colors.textMuted}
                />
                <View style={styles.meta}>
                  <Text style={[styles.name, { color: colors.textPrimary }]}>
                    {cfg.name}（官方网页同步）
                  </Text>
                  <Text style={[styles.status, { color: colors.textMuted }]}>
                    {hasData
                      ? `已同步 ${stats.playlistCount} 个歌单 · ${stats.trackCount} 首曲目${stats.nickname ? ` · ${stats.nickname}` : ''}`
                      : '未同步 · 打开官方页登录后点击扫描'}
                  </Text>
                </View>
              </View>

              <View style={styles.actions}>
                <FramelessButton
                  label="打开官方页登录"
                  icon="open-outline"
                  size="sm"
                  active
                  onPress={() => setWebSyncTarget(platform)}
                />
                {hasData ? (
                  <FramelessButton
                    label="清空"
                    icon="trash-outline"
                    size="sm"
                    onPress={() => {
                      void clearPlatform(platform).then(() => {
                        setHintText(`已清空「${cfg.name}」的网页同步数据`);
                        void fetchPlaylists();
                      });
                    }}
                  />
                ) : null}
              </View>
            </View>
          );
        })}

        {authCapablePlugins.map((plugin) => {
          const slot = slots[plugin.id];
          const isLoggedIn = Boolean(slot?.loggedIn);
          const isBusy = busyPluginId === plugin.id;

          return (
            <View key={plugin.id} style={styles.row}>
              <View style={styles.rowLeft}>
                <Ionicons
                  name={isLoggedIn ? 'person-circle' : 'person-circle-outline'}
                  size={24}
                  color={isLoggedIn ? colors.accent : colors.textMuted}
                />
                <View style={styles.meta}>
                  <Text style={[styles.name, { color: colors.textPrimary }]}>
                    {plugin.name}
                  </Text>
                  <Text style={[styles.status, { color: colors.textMuted }]}>
                    {isLoggedIn
                      ? `已登录 · ${slot.profile?.nickname || slot.profile?.uid || '已保存凭证'}`
                      : plugin.supportsQrLogin
                        ? '未登录 · 支持扫码登录'
                        : '未登录 · 可在下方展开插件配置填写凭证'}
                  </Text>
                </View>
              </View>

              <View style={styles.actions}>
                {plugin.supportsQrLogin ? (
                  <FramelessButton
                    label={isLoggedIn ? '重扫' : '扫码登录'}
                    icon="qr-code-outline"
                    size="sm"
                    active={!isLoggedIn}
                    onPress={() => setQrTarget({ id: plugin.id, name: plugin.name })}
                  />
                ) : null}

                {isLoggedIn ? (
                  <>
                    <FramelessButton
                      label={isBusy ? '校验中…' : '校验续签'}
                      icon="refresh-outline"
                      size="sm"
                      disabled={isBusy}
                      onPress={() => {
                        setBusyPluginId(plugin.id);
                        setHintText(null);
                        void validateSlot(plugin.id)
                          .then((ok) => {
                            setHintText(
                              ok
                                ? `「${plugin.name}」登录凭证有效`
                                : `「${plugin.name}」凭证已过期，请重新登录`
                            );
                            if (ok) void fetchPlaylists();
                          })
                          .finally(() => setBusyPluginId(null));
                      }}
                    />
                    <FramelessButton
                      label="退出"
                      icon="log-out-outline"
                      size="sm"
                      onPress={() => {
                        void logoutSlot(plugin.id).then(() => {
                          setHintText(`已退出「${plugin.name}」账号`);
                          void fetchPlaylists();
                        });
                      }}
                    />
                  </>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      <WebLoginSyncModal
        visible={Boolean(webSyncTarget)}
        platform={webSyncTarget}
        onClose={() => setWebSyncTarget(null)}
      />

      <QrLoginModal
        visible={Boolean(qrTarget)}
        pluginId={qrTarget?.id ?? null}
        pluginName={qrTarget?.name ?? ''}
        onClose={() => setQrTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: theme.spacing.sm,
  },
  desc: {
    ...theme.typography.caption,
  },
  hint: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  list: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 180,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...theme.typography.titleSm,
  },
  status: {
    ...theme.typography.micro,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
});

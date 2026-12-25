import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { QrLoginModal } from '@/components/settings/QrLoginModal';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePluginStore } from '@/store/pluginStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

/**
 * 多平台账号仓（AccountVault）：
 * 统一展示各启用音源插件的登录态、过期时间、扫码登录入口与一键续签/退出。
 */
export function AccountVaultSection() {
  const { colors } = useAppTheme();
  const plugins = usePluginStore((s) => s.plugins);
  const slots = useAccountVaultStore((s) => s.slots);
  const validateSlot = useAccountVaultStore((s) => s.validateSlot);
  const logoutSlot = useAccountVaultStore((s) => s.logoutSlot);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);

  const [qrTarget, setQrTarget] = useState<{ id: string; name: string } | null>(null);
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);
  const [hintText, setHintText] = useState<string | null>(null);

  const authCapablePlugins = plugins.filter(
    (p) => p.enabled && (p.supportsQrLogin || p.configSchema.some((f) => f.key === 'cookie'))
  );

  if (authCapablePlugins.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.desc, { color: colors.textMuted }]}>
        各平台账号独立存储在本地账号仓，支持插件化扫码登录、自动续签与同步直读歌单。
      </Text>

      {hintText ? (
        <Text style={[styles.hint, { color: colors.accent }]}>{hintText}</Text>
      ) : null}

      <View style={styles.list}>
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
  },
});

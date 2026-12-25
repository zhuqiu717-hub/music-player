import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { QrLoginModal } from '@/components/settings/QrLoginModal';
import { MOCK_PLUGIN_ID } from '@/core/plugin/mockPlugin';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePluginStore } from '@/store/pluginStore';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

/**
 * 多平台账号仓（AccountVault）：
 * 统一管理 QQ 音乐、网易云音乐及外部音源插件的扫码登录、凭证校验与退出。
 */
export function AccountVaultSection() {
  const { colors } = useAppTheme();
  const plugins = usePluginStore((s) => s.plugins);
  const slots = useAccountVaultStore((s) => s.slots);
  const validateSlotDetailed = useAccountVaultStore((s) => s.validateSlotDetailed);
  const logoutSlot = useAccountVaultStore((s) => s.logoutSlot);
  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);
  const prunePluginCaches = useLibraryStore((s) => s.prunePluginCaches);

  const [qrTarget, setQrTarget] = useState<{ id: string; name: string } | null>(null);
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [hintText, setHintText] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleCloseQr = useCallback(() => {
    setQrTarget(null);
  }, []);

  const authCapablePlugins = plugins.filter(
    (p) =>
      p.enabled &&
      p.id !== MOCK_PLUGIN_ID &&
      (p.supportsQrLogin || p.configSchema.some((f) => f.key === 'cookie'))
  );

  return (
    <View style={styles.wrap}>
      <Text style={[styles.desc, { color: colors.textMuted }]}>
        扫码登录 QQ 音乐、网易云音乐等直连音源，凭证仅加密保存在本机，登录后自动同步个人歌单并支持直接播放。
      </Text>

      {hintText ? (
        <Text style={[styles.hint, { color: colors.accent }]}>{hintText}</Text>
      ) : null}

      <View style={styles.list}>
        {authCapablePlugins.map((plugin) => {
          const slot = slots[plugin.id];
          const isLoggedIn = Boolean(slot?.loggedIn);
          const isBusy = Boolean(busyMap[plugin.id]);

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
                        setBusyMap((prev) => ({ ...prev, [plugin.id]: true }));
                        setHintText(null);
                        void validateSlotDetailed(plugin.id)
                          .then((outcome) => {
                            if (!mountedRef.current) return;
                            if (outcome === 'valid') {
                              setHintText(`「${plugin.name}」登录凭证有效`);
                              void fetchPlaylists();
                            } else if (outcome === 'network_error') {
                              setHintText(`「${plugin.name}」网络异常，暂时无法校验，请稍后重试`);
                            } else {
                              setHintText(`「${plugin.name}」凭证已过期，请重新登录`);
                            }
                          })
                          .catch(() => {
                            if (mountedRef.current) {
                              setHintText(`「${plugin.name}」校验失败，请检查网络连接`);
                            }
                          })
                          .finally(() => {
                            if (mountedRef.current) {
                              setBusyMap((prev) => {
                                const next = { ...prev };
                                delete next[plugin.id];
                                return next;
                              });
                            }
                          });
                      }}
                    />
                    <FramelessButton
                      label="退出"
                      icon="log-out-outline"
                      size="sm"
                      disabled={isBusy}
                      onPress={() => {
                        void logoutSlot(plugin.id)
                          .then(() => {
                            prunePluginCaches(plugin.id);
                            if (mountedRef.current) {
                              setHintText(`已退出「${plugin.name}」账号`);
                            }
                            void fetchPlaylists();
                          })
                          .catch(() => {
                            // ignore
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
        onClose={handleCloseQr}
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

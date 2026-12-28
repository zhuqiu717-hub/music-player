import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  clearApiDiagnostics,
  formatSanitizedDiagnosticsReport,
  getApiDiagnostics,
  getPlatformDiagnosticSummaries,
  subscribeApiDiagnostics,
  type ApiDiagnosticEntry,
} from '@/services/diagnostics/apiDiagnostics';
import { useAccountVaultStore } from '@/store/accountVaultStore';
import { useThemeColors } from '@/theme/useAppTheme';

const PLATFORM_LABELS: Record<string, string> = {
  qq: 'QQ 音乐',
  netease: '网易云',
  kugou: '酷狗',
  other: '其他',
};

export function DiagnosticsPanel() {
  const { colors } = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const [logs, setLogs] = useState<ApiDiagnosticEntry[]>(() => getApiDiagnostics());
  const accounts = useAccountVaultStore((s) => s.slots);

  useEffect(() => {
    return subscribeApiDiagnostics(() => {
      setLogs(getApiDiagnostics());
    });
  }, []);

  const summaries = getPlatformDiagnosticSummaries();

  const handleExportReport = async () => {
    const accountLines = Object.entries(accounts).map(([pluginId, rec]) => {
      const name = rec.profile?.nickname || '已登录';
      const exp = rec.expiresAt
        ? new Date(rec.expiresAt).toLocaleDateString()
        : '长期/未知';
      return `- ${pluginId}: ${name} (有效期参考: ${exp})`;
    });
    const report = formatSanitizedDiagnosticsReport(accountLines);

    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(report);
        Alert.alert('已复制', '脱敏诊断报告已复制到剪贴板');
        return;
      } catch {
        // fallback
      }
    }
    try {
      await Share.share({ message: report, title: 'Chordy7 接口诊断报告' });
    } catch {
      Alert.alert('诊断报告', report.slice(0, 600));
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={styles.headerRow}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="pulse-outline" size={18} color={colors.accent} />
          <View>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              接口诊断面板（脱敏）
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              已记录 {logs.length} 条请求 · 自动隐藏 Cookie / Token
            </Text>
          </View>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textSecondary}
        />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <View style={styles.summaryRow}>
            {summaries.map((item) => (
              <View
                key={item.platform}
                style={[styles.metricBox, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
                  {PLATFORM_LABELS[item.platform]}
                </Text>
                <Text style={[styles.metricValue, { color: colors.textPrimary }]}>
                  {item.total === 0 ? '--' : `${item.successRate}%`}
                </Text>
                <Text style={[styles.metricSub, { color: colors.textMuted }]}>
                  {item.total}次 · {item.avgDurationMs}ms
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => void handleExportReport()}
              style={[styles.btn, { backgroundColor: colors.accent }]}
            >
              <Text style={styles.btnTextPrimary}>导出脱敏报告</Text>
            </Pressable>
            <Pressable
              onPress={() => clearApiDiagnostics()}
              style={[styles.btn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.btnText, { color: colors.textSecondary }]}>
                清空日志
              </Text>
            </Pressable>
          </View>

          {logs.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textMuted }]}>
              暂无接口请求日志，播放或搜索歌曲后将自动采集耗时与状态。
            </Text>
          ) : (
            <View style={styles.logList}>
              {logs.slice(0, 15).map((entry) => (
                <View
                  key={entry.id}
                  style={[styles.logItem, { borderBottomColor: colors.specularEdge }]}
                >
                  <View style={styles.logTop}>
                    <Text
                      style={[
                        styles.badge,
                        { color: entry.ok ? colors.success : '#F87171' },
                      ]}
                    >
                      {entry.ok ? `HTTP ${entry.status}` : `ERR ${entry.status}`}
                    </Text>
                    <Text
                      style={[styles.logPath, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {entry.host}
                      {entry.path}
                    </Text>
                    <Text style={[styles.logMs, { color: colors.textMuted }]}>
                      {entry.durationMs}ms
                    </Text>
                  </View>
                  {entry.error ? (
                    <Text style={styles.logErr} numberOfLines={1}>
                      {entry.error}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  body: {
    gap: 12,
    paddingTop: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  metricSub: {
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnTextPrimary: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  btnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  empty: {
    fontSize: 12,
    paddingVertical: 8,
  },
  logList: {
    gap: 6,
  },
  logItem: {
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  logTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    minWidth: 56,
  },
  logPath: {
    flex: 1,
    fontSize: 12,
  },
  logMs: {
    fontSize: 11,
  },
  logErr: {
    fontSize: 11,
    color: '#F87171',
  },
});

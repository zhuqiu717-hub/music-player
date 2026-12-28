import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { AccountVaultSection } from '@/components/settings/AccountVaultSection';
import { PluginConfigForm } from '@/components/settings/PluginConfigForm';
import { SleepTimerModal } from '@/components/player/SleepTimerModal';
import { DiagnosticsPanel } from '@/components/settings/DiagnosticsPanel';
import { PluginImportModal } from '@/components/settings/PluginImportModal';
import { ThemePickerSection } from '@/components/settings/ThemePickerSection';
import { pluginManager } from '@/core/plugin/PluginManager';
import { audioService } from '@/services/audio/AudioService';
import { useLibraryStore } from '@/store/libraryStore';
import {
  getTotalCacheSizeMb,
  useOfflineCacheStore,
} from '@/store/offlineCacheStore';
import { usePluginStore } from '@/store/pluginStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  formatSleepCountdown,
  useSleepTimerStore,
} from '@/store/sleepTimerStore';
import { commonStyles } from '@/theme/commonStyles';
import { theme } from '@/theme/tokens';
import { scaledFont, useFontScale, useThemeColors } from '@/theme/useAppTheme';
import type { PluginConfigValues } from '@/types/plugin';

const EMPTY_CONFIG: PluginConfigValues = {};

const QUALITY_OPTIONS: Array<{ key: 'standard' | 'high' | 'lossless'; label: string }> = [
  { key: 'standard', label: '标准' },
  { key: 'high', label: '高品' },
  { key: 'lossless', label: '无损' },
];

export default function SettingsScreen() {
  const { colors } = useThemeColors();
  const fontScale = useFontScale();

  const plugins = usePluginStore((s) => s.plugins);
  const configs = usePluginStore((s) => s.configs);
  const importing = usePluginStore((s) => s.importing);
  const pluginError = usePluginStore((s) => s.error);
  const importPluginFromUrl = usePluginStore((s) => s.importPluginFromUrl);
  const importPluginFromScript = usePluginStore((s) => s.importPluginFromScript);
  const togglePluginEnabled = usePluginStore((s) => s.togglePluginEnabled);
  const uninstallPlugin = usePluginStore((s) => s.uninstallPlugin);
  const updatePluginConfig = usePluginStore((s) => s.updatePluginConfig);
  const clearPluginError = usePluginStore((s) => s.clearError);

  const fetchPlaylists = useLibraryStore((s) => s.fetchPlaylists);

  const showTranslation = useSettingsStore((s) => s.showTranslation);
  const showRomanization = useSettingsStore((s) => s.showRomanization);
  const preferredQuality = useSettingsStore((s) => s.preferredQuality);
  const lyricOffsetMs = useSettingsStore((s) => s.lyricOffsetMs);
  const syncPlayCount = useSettingsStore((s) => s.syncPlayCount);
  const crossfadeDurationSec = useSettingsStore((s) => s.crossfadeDurationSec);
  const loudnessNormalization = useSettingsStore((s) => s.loudnessNormalization);
  const fluidGradientBackground = useSettingsStore((s) => s.fluidGradientBackground);
  const setShowTranslation = useSettingsStore((s) => s.setShowTranslation);
  const setShowRomanization = useSettingsStore((s) => s.setShowRomanization);
  const setPreferredQuality = useSettingsStore((s) => s.setPreferredQuality);
  const adjustLyricOffsetMs = useSettingsStore((s) => s.adjustLyricOffsetMs);
  const setLyricOffsetMs = useSettingsStore((s) => s.setLyricOffsetMs);
  const setSyncPlayCount = useSettingsStore((s) => s.setSyncPlayCount);
  const setCrossfadeDurationSec = useSettingsStore((s) => s.setCrossfadeDurationSec);
  const setLoudnessNormalization = useSettingsStore((s) => s.setLoudnessNormalization);
  const setFluidGradientBackground = useSettingsStore((s) => s.setFluidGradientBackground);

  const autoCacheOnPlay = useOfflineCacheStore((s) => s.autoCacheOnPlay);
  const cacheEntries = useOfflineCacheStore((s) => s.entries);
  const maxCacheMb = useOfflineCacheStore((s) => s.maxCacheMb);
  const hydrateCache = useOfflineCacheStore((s) => s.hydrate);
  const setAutoCacheOnPlay = useOfflineCacheStore((s) => s.setAutoCacheOnPlay);
  const clearAllCache = useOfflineCacheStore((s) => s.clearAllCache);

  const sleepMode = useSleepTimerStore((s) => s.mode);
  const sleepRemainingSec = useSleepTimerStore((s) => s.remainingSec);

  const [importVisible, setImportVisible] = useState(false);
  const [sleepModalVisible, setSleepModalVisible] = useState(false);

  useEffect(() => {
    void hydrateCache();
  }, [hydrateCache]);
  const [expandedPluginId, setExpandedPluginId] = useState<string | null>(null);
  const [appearanceExpanded, setAppearanceExpanded] = useState(false);

  const handleUninstall = (pluginId: string, name: string) => {
    const runUninstall = () => {
      void uninstallPlugin(pluginId).then(() => fetchPlaylists());
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`确认卸载「${name}」及其本地配置？`)) {
        runUninstall();
      }
      return;
    }
    Alert.alert('卸载音源插件', `确认卸载「${name}」及其本地配置？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '卸载',
        style: 'destructive',
        onPress: runUninstall,
      },
    ]);
  };

  return (
    <ScrollView
      style={commonStyles.screenContainer}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.pageHeader}>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.pageTitle,
              {
                color: colors.textPrimary,
                fontSize: scaledFont(theme.typography.display.fontSize, fontScale),
              },
            ]}
          >
            我的
          </Text>
          <Text
            style={[
              styles.pageSubtitle,
              {
                color: colors.textMuted,
                fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
              },
            ]}
          >
            多平台账号登录、个性化外观设置与音源歌词管理
          </Text>
        </View>
        <FramelessButton
          label="导入插件"
          icon="add"
          active
          onPress={() => setImportVisible(true)}
        />
      </View>

      {pluginError ? (
        <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>
            {pluginError}
          </Text>
          <Pressable onPress={clearPluginError} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.danger} />
          </Pressable>
        </View>
      ) : null}

      {/* 1. 账号登录（置顶，方便首次使用快速扫码连接各音乐平台） */}
      <View style={styles.sectionBlock}>
        <Text
          style={[
            commonStyles.sectionTitle,
            {
              color: colors.textPrimary,
              fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
              lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
            },
          ]}
        >
          账号登录 · 多平台账号仓
        </Text>
        <AccountVaultSection />
      </View>

      {/* 2. 个性化外观与主题配色（默认折叠收起，点击展开） */}
      <View style={styles.sectionBlock}>
        <Pressable
          onPress={() => setAppearanceExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={appearanceExpanded ? '收起个性化外观与主题' : '展开个性化外观与主题'}
          style={({ pressed }) => [
            styles.collapsibleSectionCard,
            { backgroundColor: colors.surface },
            pressed && { opacity: 0.86 },
          ]}
        >
          <View style={styles.collapsibleSectionLeft}>
            <View
              style={[
                styles.collapsibleSectionIcon,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Ionicons
                name="color-palette-outline"
                size={20}
                color={colors.accent}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={[
                  styles.pluginName,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale),
                  },
                ]}
              >
                个性化外观与主题
              </Text>
              <Text
                style={[
                  styles.pluginMeta,
                  {
                    color: colors.textMuted,
                    fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                  },
                ]}
              >
                基础色板、选色卡、背景磨砂、字体大小与边缘氛围灯
              </Text>
            </View>
          </View>
          <View style={styles.collapsibleSectionRight}>
            <View
              style={[
                styles.collapsibleAccentDot,
                { backgroundColor: colors.accent },
              ]}
            />
            <Text style={[styles.collapsibleToggleLabel, { color: colors.textSecondary }]}>
              {appearanceExpanded ? '收起' : '展开'}
            </Text>
            <Ionicons
              name={appearanceExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textMuted}
            />
          </View>
        </Pressable>

        {appearanceExpanded ? <ThemePickerSection /> : null}
      </View>

      {/* 2. 已安装音源插件 */}
      <View style={styles.sectionBlock}>
        <Text
          style={[
            commonStyles.sectionTitle,
            {
              color: colors.textPrimary,
              fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
              lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
            },
          ]}
        >
          音源插件 · {plugins.length}
        </Text>

        {plugins.map((plugin) => {
          const isExpanded = expandedPluginId === plugin.id;
          const hasConfig = plugin.configSchema.length > 0;
          const originLabel =
            plugin.origin === 'builtin'
              ? '内置'
              : plugin.origin === 'url'
                ? 'URL'
                : '脚本';

          return (
            <View
              key={plugin.id}
              style={[styles.pluginCard, { backgroundColor: colors.surface }]}
            >
              <View style={styles.pluginHeader}>
                <View style={styles.pluginInfo}>
                  <Text
                    style={[
                      styles.pluginName,
                      {
                        color: colors.textPrimary,
                        fontSize: scaledFont(theme.typography.titleSm.fontSize, fontScale),
                      },
                    ]}
                  >
                    {plugin.name}
                  </Text>
                  <Text
                    style={[
                      styles.pluginMeta,
                      {
                        color: colors.textMuted,
                        fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                      },
                    ]}
                  >
                    {originLabel} · v{plugin.version} · {plugin.id}
                  </Text>
                  {plugin.lastError ? (
                    <Text style={[styles.pluginErrText, { color: colors.danger }]}>
                      最近异常（已隔离）：{plugin.lastError}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.pluginActions}>
                  {hasConfig ? (
                    <FramelessButton
                      label={isExpanded ? '收起' : '配置'}
                      icon="options-outline"
                      size="sm"
                      active={isExpanded}
                      onPress={() =>
                        setExpandedPluginId(isExpanded ? null : plugin.id)
                      }
                    />
                  ) : null}

                  {plugin.origin !== 'builtin' ? (
                    <Pressable
                      style={styles.uninstallBtn}
                      onPress={() => handleUninstall(plugin.id, plugin.name)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={colors.danger}
                      />
                    </Pressable>
                  ) : null}

                  <Switch
                    value={plugin.enabled}
                    onValueChange={(value) => {
                      void togglePluginEnabled(plugin.id, value).then(() =>
                        fetchPlaylists()
                      );
                    }}
                    trackColor={{
                      false: colors.surfaceMuted,
                      true: colors.accent,
                    }}
                  />
                </View>
              </View>

              {isExpanded && hasConfig ? (
                <PluginConfigForm
                  schema={plugin.configSchema}
                  values={configs[plugin.id] ?? EMPTY_CONFIG}
                  onSave={async (nextValues) => {
                    await updatePluginConfig(plugin.id, nextValues);
                    void fetchPlaylists();
                  }}
                  onTestConnection={async () => {
                    const plRes = await pluginManager.safeGetUserPlaylists(plugin.id);
                    if (plRes.ok && plRes.data) {
                      return {
                        ok: true,
                        message: `连接成功：同步到 ${plRes.data.length} 个歌单`,
                      };
                    }
                    const searchRes = await pluginManager.safeSearch(plugin.id, 'Yellow');
                    if (searchRes.ok && searchRes.data) {
                      return {
                        ok: true,
                        message: `搜索接口正常（命中 ${searchRes.data.length} 首）`,
                      };
                    }
                    return {
                      ok: false,
                      message: plRes.error || searchRes.error || '无法连接到插件服务',
                    };
                  }}
                />
              ) : null}
            </View>
          );
        })}
      </View>

      {/* 3. 歌词与播放偏好 */}
      <View style={styles.sectionBlock}>
        <Text
          style={[
            commonStyles.sectionTitle,
            {
              color: colors.textPrimary,
              fontSize: scaledFont(theme.typography.titleMd.fontSize, fontScale),
              lineHeight: scaledFont(theme.typography.titleMd.lineHeight, fontScale),
            },
          ]}
        >
          歌词与播放偏好
        </Text>
        <View style={[styles.prefCard, { backgroundColor: colors.surface }]}>
          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text
                style={[
                  styles.prefTitle,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(theme.typography.body.fontSize, fontScale),
                  },
                ]}
              >
                默认显示中文翻译 [译]
              </Text>
              <Text
                style={[
                  styles.prefDesc,
                  {
                    color: colors.textMuted,
                    fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                  },
                ]}
              >
                外语歌曲含翻译轨时自动展示，单曲播放页随时可切换
              </Text>
            </View>
            <Switch
              value={showTranslation}
              onValueChange={(v) => void setShowTranslation(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text
                style={[
                  styles.prefTitle,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(theme.typography.body.fontSize, fontScale),
                  },
                ]}
              >
                默认显示罗马音 / 音译 [音]
              </Text>
              <Text
                style={[
                  styles.prefDesc,
                  {
                    color: colors.textMuted,
                    fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                  },
                ]}
              >
                适配日语、韩语等三轨歌词曲目
              </Text>
            </View>
            <Switch
              value={showRomanization}
              onValueChange={(v) => void setShowRomanization(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                歌词时间偏移（
                {lyricOffsetMs > 0
                  ? `+${(lyricOffsetMs / 1000).toFixed(1)}s`
                  : `${(lyricOffsetMs / 1000).toFixed(1)}s`}
                ）
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                微调歌词与音频对齐：+0.2s 提前显示，-0.2s 延后显示
              </Text>
            </View>
            <View style={styles.qualityGroup}>
              <FramelessButton
                label="-0.2s"
                size="sm"
                onPress={() => void adjustLyricOffsetMs(-200)}
              />
              {lyricOffsetMs !== 0 ? (
                <FramelessButton
                  label="归零"
                  size="sm"
                  active
                  onPress={() => void setLyricOffsetMs(0)}
                />
              ) : null}
              <FramelessButton
                label="+0.2s"
                size="sm"
                onPress={() => void adjustLyricOffsetMs(200)}
              />
            </View>
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text
                style={[
                  styles.prefTitle,
                  {
                    color: colors.textPrimary,
                    fontSize: scaledFont(theme.typography.body.fontSize, fontScale),
                  },
                ]}
              >
                同步播放次数到账号端
              </Text>
              <Text
                style={[
                  styles.prefDesc,
                  {
                    color: colors.textMuted,
                    fontSize: scaledFont(theme.typography.caption.fontSize, fontScale),
                  },
                ]}
              >
                听满 30 秒或播完后自动上报至网易云 / QQ 音乐 / 酷狗账号（需先扫码登录）
              </Text>
            </View>
            <Switch
              value={syncPlayCount}
              onValueChange={(v) => void setSyncPlayCount(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                切歌淡入淡出（Crossfade）
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                切歌与起播时音量柔滑过渡，消除突兀切音
              </Text>
            </View>
            <View style={styles.qualityGroup}>
              {[0, 1, 2, 3].map((sec) => (
                <FramelessButton
                  key={sec}
                  label={sec === 0 ? '关闭' : `${sec}s`}
                  size="sm"
                  active={crossfadeDurationSec === sec}
                  onPress={() => void setCrossfadeDurationSec(sec)}
                />
              ))}
            </View>
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                跨平台响度均衡
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                自动平衡 QQ / 网易云 / 酷狗 / 本地音频响度差异
              </Text>
            </View>
            <Switch
              value={loudnessNormalization}
              onValueChange={(v) => void setLoudnessNormalization(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                实时流体渐变背景
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                提取专辑封面主色驱动三轨流体光幕（关闭可更省电）
              </Text>
            </View>
            <Switch
              value={fluidGradientBackground}
              onValueChange={(v) => void setFluidGradientBackground(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                睡眠定时器
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                {sleepMode === 'countdown'
                  ? `剩余 ${formatSleepCountdown(sleepRemainingSec)} 后自动渐弱暂停`
                  : sleepMode === 'end_of_track'
                    ? '播完当前曲目后自动暂停'
                    : '睡前定时停止播放'}
              </Text>
            </View>
            <FramelessButton
              label={sleepMode === 'off' ? '设置定时' : '调整定时'}
              size="sm"
              active={sleepMode !== 'off'}
              onPress={() => setSleepModalVisible(true)}
            />
          </View>

          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                请求音质偏好
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                透传至插件 getMediaSource(item, quality)
              </Text>
            </View>
            <View style={styles.qualityGroup}>
              {QUALITY_OPTIONS.map((opt) => (
                <FramelessButton
                  key={opt.key}
                  label={opt.label}
                  size="sm"
                  active={preferredQuality === opt.key}
                  onPress={() => void setPreferredQuality(opt.key)}
                />
              ))}
            </View>
          </View>
        </View>
      </View>

      {/* 3.5 边听边存与离线下载管理 */}
      <View style={styles.sectionBlock}>
        <Text style={[commonStyles.sectionTitle, { color: colors.textPrimary }]}>
          边听边存与离线缓存
        </Text>
        <View style={[styles.engineCard, { backgroundColor: colors.surface }]}>
          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                边听边存
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                起播后自动缓存曲目直链/离线音频，上限 {maxCacheMb} MB（LRU 自动淘汰）
              </Text>
            </View>
            <Switch
              value={autoCacheOnPlay}
              onValueChange={(v) => void setAutoCacheOnPlay(v)}
              trackColor={{
                false: colors.surfaceMuted,
                true: colors.accent,
              }}
            />
          </View>
          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
                已缓存 {Object.keys(cacheEntries).length} 首 · 约 {getTotalCacheSizeMb(cacheEntries)} MB
              </Text>
              <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
                优先命中离线缓存秒播，减少弱网缓冲与直链过期
              </Text>
            </View>
            <FramelessButton
              label="清空缓存"
              size="sm"
              onPress={() => {
                void clearAllCache();
                Alert.alert('缓存已清空', '所有已缓存音频索引与离线文件已释放');
              }}
            />
          </View>
        </View>
      </View>

      {/* 4. 音频引擎抽象层状态 */}
      <View style={styles.sectionBlock}>
        <Text style={[commonStyles.sectionTitle, { color: colors.textPrimary }]}>
          音频播放引擎
        </Text>
        <View style={[styles.engineCard, { backgroundColor: colors.surface }]}>
          <View style={styles.engineRow}>
            <Text style={[styles.prefTitle, { color: colors.textPrimary }]}>
              当前激活实现
            </Text>
            <Text style={[styles.engineValue, { color: colors.success }]}>
              {audioService.engineName}
            </Text>
          </View>
          <Text style={[styles.prefDesc, { color: colors.textMuted }]}>
            已通过 IAudioService 彻底解耦：现阶段采用 Expo Go 原生支持的 expo-audio；后续打 APK 接入系统通知栏与锁屏控制时，在 AudioService.ts 一键切换至 TrackPlayerAudioService 即可。
          </Text>
        </View>
      </View>

      {/* 5. 内置接口诊断面板（脱敏） */}
      <View style={styles.sectionBlock}>
        <DiagnosticsPanel />
      </View>

      <SleepTimerModal
        visible={sleepModalVisible}
        onClose={() => setSleepModalVisible(false)}
      />

      <PluginImportModal
        visible={importVisible}
        importing={importing}
        onClose={() => setImportVisible(false)}
        onImportUrl={async (url) => {
          await importPluginFromUrl(url);
          await fetchPlaylists();
        }}
        onImportScript={async (code) => {
          await importPluginFromScript(code);
          await fetchPlaylists();
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.layout.miniPlayerHeight + theme.spacing.xxl + 12,
    gap: theme.spacing.xl,
    maxWidth: theme.layout.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    flexWrap: 'wrap',
  },
  pageTitle: {
    ...theme.typography.display,
  },
  pageSubtitle: {
    ...theme.typography.caption,
    marginTop: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
  },
  errorText: {
    flex: 1,
    ...theme.typography.caption,
  },
  sectionBlock: {
    gap: theme.spacing.md,
  },
  collapsibleSectionCard: {
    padding: theme.spacing.lg,
    borderRadius: theme.radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    ...theme.shadows.soft,
  },
  collapsibleSectionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  collapsibleSectionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsibleSectionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  collapsibleAccentDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  collapsibleToggleLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  pluginCard: {
    padding: theme.spacing.lg,
    borderRadius: theme.radius.xl,
    ...theme.shadows.soft,
  },
  pluginHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    flexWrap: 'wrap',
  },
  pluginInfo: {
    flex: 1,
    minWidth: 200,
    gap: 4,
  },
  pluginName: {
    ...theme.typography.titleSm,
  },
  pluginMeta: {
    ...theme.typography.caption,
  },
  pluginErrText: {
    ...theme.typography.caption,
  },
  pluginActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  uninstallBtn: {
    padding: 6,
  },
  prefCard: {
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
    borderRadius: theme.radius.xl,
    ...theme.shadows.soft,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    flexWrap: 'wrap',
  },
  prefText: {
    flex: 1,
    minWidth: 200,
    gap: 3,
  },
  prefTitle: {
    ...theme.typography.titleSm,
  },
  prefDesc: {
    ...theme.typography.caption,
  },
  qualityGroup: {
    flexDirection: 'row',
    gap: 4,
  },
  engineCard: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    borderRadius: theme.radius.xl,
    ...theme.shadows.soft,
  },
  engineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  engineValue: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
});

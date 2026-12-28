import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AuroraGlassOverlay,
  getGlowTextStyle,
} from '@/components/common/AuroraGlassSurface';
import { useSettingsStore } from '@/store/settingsStore';
import {
  formatSleepCountdown,
  useSleepTimerStore,
} from '@/store/sleepTimerStore';
import { useThemeColors } from '@/theme/useAppTheme';

interface SleepTimerModalProps {
  visible: boolean;
  onClose: () => void;
}

const PRESET_MINUTES = [15, 30, 45, 60, 90];

export function SleepTimerModal({ visible, onClose }: SleepTimerModalProps) {
  const { colors } = useThemeColors();
  const auroraGlowUi = useSettingsStore((s) => s.auroraGlowUi);
  const glowActive = auroraGlowUi && colors.isDark;
  const mode = useSleepTimerStore((s) => s.mode);
  const remainingSec = useSleepTimerStore((s) => s.remainingSec);
  const presetMinutes = useSleepTimerStore((s) => s.presetMinutes);
  const startCountdown = useSleepTimerStore((s) => s.startCountdown);
  const startEndOfTrack = useSleepTimerStore((s) => s.startEndOfTrack);
  const addMinutes = useSleepTimerStore((s) => s.addMinutes);
  const cancel = useSleepTimerStore((s) => s.cancel);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.card, { backgroundColor: colors.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <AuroraGlassOverlay
            enabled={glowActive}
            variant="halo"
            borderRadius={24}
          />
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="moon-outline" size={20} color={colors.accent} />
              <Text
                style={[
                  styles.title,
                  { color: colors.textPrimary },
                  getGlowTextStyle(glowActive, { intensity: 'subtle' }),
                ]}
              >
                睡眠定时器
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={[styles.statusBanner, { backgroundColor: colors.surfaceMuted }]}>
            <AuroraGlassOverlay
              enabled={glowActive}
              variant="frost"
              borderRadius={14}
            />
            <Text
              style={[
                styles.statusText,
                { color: colors.textPrimary },
                mode !== 'off'
                  ? getGlowTextStyle(glowActive, { intensity: 'strong' })
                  : undefined,
              ]}
            >
              {mode === 'countdown'
                ? `将在 ${formatSleepCountdown(remainingSec)} 后渐弱暂停`
                : mode === 'end_of_track'
                  ? '将在当前曲目播放完毕后自动暂停'
                  : '当前未开启睡眠定时'}
            </Text>
          </View>

          <View style={styles.grid}>
            {PRESET_MINUTES.map((min) => {
              const active = mode === 'countdown' && presetMinutes === min;
              return (
                <Pressable
                  key={min}
                  onPress={() => {
                    startCountdown(min);
                    onClose();
                  }}
                  style={[
                    styles.presetBtn,
                    {
                      backgroundColor: active ? colors.accent : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetLabel,
                      { color: active ? '#FFFFFF' : colors.textPrimary },
                    ]}
                  >
                    {min} 分钟
                  </Text>
                </Pressable>
              );
            })}

            <Pressable
              onPress={() => {
                startEndOfTrack();
                onClose();
              }}
              style={[
                styles.presetBtn,
                {
                  backgroundColor:
                    mode === 'end_of_track' ? colors.accent : colors.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.presetLabel,
                  {
                    color:
                      mode === 'end_of_track' ? '#FFFFFF' : colors.textPrimary,
                  },
                ]}
              >
                播完当前曲目
              </Text>
            </Pressable>
          </View>

          <View style={styles.footerRow}>
            {mode === 'countdown' ? (
              <Pressable
                onPress={() => addMinutes(10)}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={[styles.actionText, { color: colors.accent }]}>
                  +10 分钟
                </Text>
              </Pressable>
            ) : null}

            {mode !== 'off' ? (
              <Pressable
                onPress={() => {
                  cancel();
                  onClose();
                }}
                style={[styles.actionBtn, { backgroundColor: 'rgba(239,68,68,0.16)' }]}
              >
                <Text style={[styles.actionText, { color: '#F87171' }]}>
                  关闭定时
                </Text>
              </Pressable>
            ) : null}
          </View>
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
    maxWidth: 420,
    borderRadius: 24,
    padding: 20,
    gap: 16,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  statusBanner: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetBtn: {
    width: '31%',
    minWidth: 96,
    flexGrow: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  actionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
  },
});

import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FramelessButton } from '@/components/common/FramelessButton';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PluginConfigField, PluginConfigValues } from '@/types/plugin';

interface PluginConfigFormProps {
  schema: PluginConfigField[];
  values: PluginConfigValues;
  onSave: (nextValues: PluginConfigValues) => Promise<void>;
  onTestConnection?: (
    nextValues: PluginConfigValues
  ) => Promise<{ ok: boolean; message: string }>;
}

export function PluginConfigForm({
  schema,
  values,
  onSave,
  onTestConnection,
}: PluginConfigFormProps) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState<PluginConfigValues>(values);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [statusNotice, setStatusNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setDraft(values);
  }, [values]);

  if (schema.length === 0) {
    return null;
  }

  const handleSave = async () => {
    await onSave(draft);
    setStatusNotice({ ok: true, text: '已保存并注入插件上下文' });
    setTimeout(() => setStatusNotice(null), 2200);
  };

  const handleTest = async () => {
    if (!onTestConnection) return;
    setTesting(true);
    setStatusNotice(null);
    try {
      await onSave(draft);
      const res = await onTestConnection(draft);
      setStatusNotice({ ok: res.ok, text: res.message });
    } catch (err) {
      setStatusNotice({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <View style={styles.container}>
      {schema.map((field) => {
        const isPassword = field.type === 'password';
        const showPlain = Boolean(visiblePasswords[field.key]);

        return (
          <View key={field.key} style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {field.label}
            </Text>
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <TextInput
                style={[styles.input, { color: colors.textPrimary }]}
                value={draft[field.key] ?? ''}
                placeholder={field.placeholder ?? `请输入 ${field.label}`}
                placeholderTextColor={colors.textMuted}
                secureTextEntry={isPassword && !showPlain}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={field.type === 'url' ? 'url' : 'default'}
                onChangeText={(text) =>
                  setDraft((prev) => ({ ...prev, [field.key]: text }))
                }
              />
              {isPassword ? (
                <Pressable
                  style={styles.eyeBtn}
                  onPress={() =>
                    setVisiblePasswords((prev) => ({
                      ...prev,
                      [field.key]: !prev[field.key],
                    }))
                  }
                  hitSlop={8}
                >
                  <Ionicons
                    name={showPlain ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}

      <View style={styles.footerRow}>
        <FramelessButton
          label="保存配置"
          active
          onPress={() => void handleSave()}
        />
        {onTestConnection ? (
          <FramelessButton
            label={testing ? '正在检测...' : '测试连接'}
            icon="pulse-outline"
            disabled={testing}
            onPress={() => void handleTest()}
          />
        ) : null}
        {statusNotice ? (
          <Text
            style={[
              styles.savedText,
              { color: statusNotice.ok ? colors.success : colors.danger },
            ]}
          >
            {statusNotice.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: theme.spacing.md,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.md,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
  },
  input: {
    flex: 1,
    height: 42,
    ...theme.typography.body,
  },
  eyeBtn: {
    paddingLeft: theme.spacing.sm,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
  },
  saveBtnText: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  savedText: {
    ...theme.typography.caption,
    fontWeight: '500',
  },
});

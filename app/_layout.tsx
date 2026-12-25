import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppBootstrap } from '@/hooks/useAppBootstrap';
import { theme } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

export default function RootLayout() {
  const { ready } = useAppBootstrap();
  const { colors } = useAppTheme();

  return (
    <SafeAreaProvider>
      <StatusBar style={colors.statusBarStyle} />
      {ready ? (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(main)" />
          <Stack.Screen
            name="player"
            options={{
              presentation: 'transparentModal',
              animation: 'none',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
        </Stack>
      ) : (
        <View style={[styles.splash, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[styles.splashText, { color: colors.textSecondary }]}>
            正在初始化音源插件框架...
          </Text>
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  splashText: {
    ...theme.typography.body,
  },
});

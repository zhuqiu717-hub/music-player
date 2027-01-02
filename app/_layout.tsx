import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppBootstrap } from '@/hooks/useAppBootstrap';
import { useAppTheme } from '@/theme/useAppTheme';

export default function RootLayout() {
  const { ready } = useAppBootstrap();
  const { colors } = useAppTheme();
  const [curtainMounted, setCurtainMounted] = useState(true);
  const revealAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!ready) return;
    revealAnim.stopAnimation();
    revealAnim.setValue(0);
    // 短暂等待首帧主页面就绪后，以 950ms 丝绸缓出缓慢褪去全黑幕布，显现主页面
    const startTimer = setTimeout(() => {
      Animated.timing(revealAnim, {
        toValue: 1,
        duration: 950,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start(() => {
        setCurtainMounted(false);
      });
    }, 60);

    // 安全兜底：即使热更新打断动画回调，也保证黑幕必卸不卡黑屏
    const fallbackTimer = setTimeout(() => {
      setCurtainMounted(false);
    }, 1500);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(fallbackTimer);
    };
  }, [ready, revealAnim]);

  const curtainOpacity = revealAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });
  const contentScale = revealAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.985, 1],
  });

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider style={styles.root}>
      <StatusBar style={curtainMounted ? 'light' : colors.statusBarStyle} />
      {ready ? (
        <Animated.View
          style={[
            styles.contentWrap,
            curtainMounted && { transform: [{ scale: contentScale }] },
          ]}
        >
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: '#000000' },
            }}
          >
            <Stack.Screen
              name="(main)"
              options={{ contentStyle: { backgroundColor: '#000000' } }}
            />
            <Stack.Screen
              name="player"
              options={{
                presentation: 'transparentModal',
                animation: 'none',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen
              name="album-wall"
              options={{
                presentation: 'fullScreenModal',
                animation: 'fade',
                contentStyle: { backgroundColor: '#07090F' },
              }}
            />
            <Stack.Screen
              name="daily-swipe"
              options={{
                presentation: 'fullScreenModal',
                animation: 'fade',
                contentStyle: { backgroundColor: '#07090F' },
              }}
            />
            <Stack.Screen
              name="entity"
              options={{
                presentation: 'fullScreenModal',
                animation: 'fade',
                contentStyle: { backgroundColor: '#07090F' },
              }}
            />
          </Stack>
        </Animated.View>
      ) : (
        <View style={styles.blackSplash} />
      )}

      {curtainMounted ? (
        <Animated.View
          pointerEvents={ready ? 'none' : 'auto'}
          style={[
            StyleSheet.absoluteFill,
            styles.blackCurtain,
            { opacity: curtainOpacity },
          ]}
        />
      ) : null}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  contentWrap: {
    flex: 1,
  },
  blackSplash: {
    flex: 1,
    backgroundColor: '#000000',
  },
  blackCurtain: {
    backgroundColor: '#000000',
    zIndex: 999,
  },
});

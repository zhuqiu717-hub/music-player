import React from 'react';
import { Stack } from 'expo-router';
import { ResponsiveShell } from '@/components/layout/ResponsiveShell';

/**
 * 使用 Stack 替代 Slot：主页（index）始终常驻路由栈底不卸载，
 * 从歌单、搜索、设置页切回主页面时 0ms 瞬出并保留原有滚动位置，彻底消除重挂载卡顿。
 */
export default function MainLayout() {
  return (
    <ResponsiveShell>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'none',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
    </ResponsiveShell>
  );
}

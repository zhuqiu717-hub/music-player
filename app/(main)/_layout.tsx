import React from 'react';
import { Slot } from 'expo-router';
import { ResponsiveShell } from '@/components/layout/ResponsiveShell';

export default function MainLayout() {
  return (
    <ResponsiveShell>
      <Slot />
    </ResponsiveShell>
  );
}

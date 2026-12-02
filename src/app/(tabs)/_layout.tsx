import { Tabs } from 'expo-router';
import React from 'react';

import { MusifyTabBar } from '@/components/MusifyTabBar';
import { ProfileDrawer } from '@/components/ProfileDrawer';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useAppTheme } from '@/store/useSettingsStore';

export default function TabsLayout() {
  const { isDesktop } = useIsDesktop();
  const theme = useAppTheme();

  return (
    <>
      <Tabs
        tabBar={(props) => (isDesktop ? null : <MusifyTabBar {...props} />)}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.background },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="search" options={{ title: 'Search' }} />
        <Tabs.Screen name="library" options={{ title: 'Your Library' }} />
      </Tabs>
      <ProfileDrawer />
    </>
  );
}

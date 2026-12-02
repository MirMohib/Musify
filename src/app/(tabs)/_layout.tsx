import { Tabs } from 'expo-router';
import React from 'react';

import { MusifyTabBar } from '@/components/MusifyTabBar';
import { ProfileDrawer } from '@/components/ProfileDrawer';
import { useIsDesktop } from '@/hooks/useIsDesktop';

export default function TabsLayout() {
  const { isDesktop } = useIsDesktop();

  return (
    <>
      <Tabs
        tabBar={(props) => (isDesktop ? null : <MusifyTabBar {...props} />)}
        screenOptions={{
          headerShown: false,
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

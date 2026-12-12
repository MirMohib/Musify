import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppEntranceLoader } from '@/components/AppEntranceLoader';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { AppUpdateBanner } from '@/components/AppUpdateBanner';
import { RemoteNoticeBanner } from '@/components/RemoteNoticeBanner';
import { DesktopShell } from '@/components/desktop/DesktopShell';
import { WebAlertHost } from '@/components/desktop/WebAlertHost';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  installGlobalErrorHandlers,
  startAnalyticsLoop,
} from '@/services/analytics/eventLogger';
import { startDeviceTelemetryLoop } from '@/services/telemetry/deviceTelemetryService';
import { useAppUpdateStore } from '@/store/useAppUpdateStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useRemoteConfigStore } from '@/store/useRemoteConfigStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';

SplashScreen.preventAutoHideAsync().catch(() => {});
installGlobalErrorHandlers();

const MIN_ENTRANCE_MS = 1200;
const MAX_PRELOAD_WAIT_MS = 2800;

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const [storesReady, setStoresReady] = useState(false);
  const [minEntranceDone, setMinEntranceDone] = useState(false);
  const [maxWaitDone, setMaxWaitDone] = useState(false);
  const [entranceFinished, setEntranceFinished] = useState(false);

  const router = useRouter();
  const segments = useSegments();

  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const hydrateLibrary = useLibraryStore((s) => s.hydrate);
  const hydrateDownloads = useDownloadStore((s) => s.hydrate);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const isLoadingFeed = useLibraryStore((s) => s.isLoadingFeed);
  const isScanningDevice = useLibraryStore((s) => s.isScanningDevice);
  const initAudio = usePlayerStore((s) => s.initAudio);
  const playbackError = usePlayerStore((s) => s.playbackError);
  const clearError = usePlayerStore((s) => s.clearError);
  const onboarded = useSettingsStore((s) => s.profile.onboarded);
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const checkUpdatesInBackground = useAppUpdateStore((s) => s.checkInBackground);
  const updateStatus = useAppUpdateStore((s) => s.status);
  const forceUpdate = useRemoteConfigStore((s) => s.config.forceUpdate);
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  useEffect(() => {
    const minTimer = setTimeout(() => setMinEntranceDone(true), MIN_ENTRANCE_MS);
    const maxTimer = setTimeout(() => setMaxWaitDone(true), MAX_PRELOAD_WAIT_MS);
    return () => {
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    async function boot() {
      try {
        await hydrateSettings();
        await useRemoteConfigStore.getState().hydrate();
        await Promise.all([hydrateLibrary(), hydrateDownloads()]);
        await hydrateAuth();
        initAudio();
      } finally {
        if (mounted) {
          setStoresReady(true);
        }
      }
    }
    boot();
    return () => {
      mounted = false;
    };
  }, [hydrateSettings, hydrateLibrary, hydrateDownloads, hydrateAuth, initAudio]);

  const handleLoaderLayout = useCallback(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const handleFinishExit = useCallback(() => {
    setEntranceFinished(true);
  }, []);

  useEffect(() => {
    if (!storesReady) return;
    const inOnboarding = segments[0] === 'onboarding';
    const inAuth = (segments[0] as string) === 'auth';
    if (!onboarded && !inOnboarding && !inAuth) {
      router.replace('/onboarding/start');
    } else if (onboarded && inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [storesReady, onboarded, segments, router]);

  useEffect(() => {
    if (playbackError) {
      Alert.alert('Playback Notice', playbackError, [{ text: 'OK', onPress: clearError }]);
    }
  }, [playbackError, clearError]);

  useEffect(() => {
    if (!storesReady || offlineOnly) return;
    checkUpdatesInBackground().catch(() => {});
    const stopTelemetry = startDeviceTelemetryLoop();
    const stopAnalytics = startAnalyticsLoop();
    const remote = useRemoteConfigStore.getState();
    const previousApiUrl = remote.config.musicApiUrl;
    remote
      .refresh({ force: true })
      .then((next) => {
        // A new default music server from the dashboard: reload Home so it shows right away.
        if (next.musicApiUrl !== previousApiUrl) {
          useLibraryStore.getState().refreshDiscovery().catch(() => {});
        }
      })
      .catch(() => {});
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkUpdatesInBackground().catch(() => {});
        useAuthStore.getState().syncNow().catch(() => {});
        useRemoteConfigStore.getState().refresh().catch(() => {});
      }
    });
    return () => {
      stopTelemetry();
      stopAnalytics();
      sub.remove();
    };
  }, [storesReady, offlineOnly, checkUpdatesInBackground]);

  // Dashboard "Force update": check once, and install any available update automatically.
  const forceCheckedRef = useRef(false);
  useEffect(() => {
    if (!storesReady || offlineOnly || !forceUpdate) {
      forceCheckedRef.current = false;
      return;
    }
    if (updateStatus === 'available') {
      useAppUpdateStore.getState().applyUpdate().catch(() => {});
    } else if (
      !forceCheckedRef.current &&
      (updateStatus === 'idle' || updateStatus === 'up-to-date')
    ) {
      forceCheckedRef.current = true;
      useAppUpdateStore.getState().checkManually().catch(() => {});
    }
  }, [storesReady, offlineOnly, forceUpdate, updateStatus]);

  const coreReady = fontsLoaded && storesReady;
  const preloadSettled = !isLoadingFeed && !isScanningDevice;
  const isAppReady =
    coreReady && minEntranceDone && (preloadSettled || maxWaitDone);

  let statusText = 'Initializing app...';
  if (isAppReady) {
    statusText = 'Ready';
  } else if (coreReady && isScanningDevice) {
    statusText = 'Scanning local audio...';
  } else if (coreReady && isLoadingFeed) {
    statusText = 'Loading music library...';
  } else if (coreReady) {
    statusText = 'Preparing interface...';
  }

  const useDesktopChrome =
    isDesktop &&
    segments[0] !== 'onboarding' &&
    (segments[0] as string) !== 'auth';

  const stackContent = (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: isDesktop ? '#121212' : theme.background },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="album/[id]" />
      <Stack.Screen name="artist/[id]" />
      <Stack.Screen name="playlist/[id]" />
      <Stack.Screen name="downloads" />
      <Stack.Screen name="stats" />
      <Stack.Screen name="recents" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="settings" />
      <Stack.Screen
        name="auth"
        options={{
          presentation: 'modal',
          animation: 'fade',
        }}
      />
      <Stack.Screen name="onboarding/start" options={{ animation: 'fade' }} />
      <Stack.Screen name="onboarding/signup" />
      <Stack.Screen name="onboarding/choose-artists" />
      <Stack.Screen name="onboarding/choose-podcasts" />
      <Stack.Screen
        name="player"
        options={{
          presentation: isDesktop ? 'card' : 'fullScreenModal',
          animation: isDesktop ? 'fade' : 'slide_from_bottom',
        }}
      />
      <Stack.Screen
        name="queue"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen
        name="track-options"
        options={{
          presentation: isDesktop ? 'transparentModal' : 'modal',
          animation: isDesktop ? 'fade' : 'slide_from_bottom',
          contentStyle: isDesktop ? { backgroundColor: 'transparent' } : undefined,
        }}
      />
      <Stack.Screen
        name="album-options"
        options={{
          presentation: isDesktop ? 'transparentModal' : 'modal',
          animation: isDesktop ? 'fade' : 'slide_from_bottom',
          contentStyle: isDesktop ? { backgroundColor: 'transparent' } : undefined,
        }}
      />
      <Stack.Screen
        name="share"
        options={{
          presentation: isDesktop ? 'transparentModal' : 'modal',
          animation: isDesktop ? 'fade' : 'slide_from_bottom',
          contentStyle: isDesktop ? { backgroundColor: 'transparent' } : undefined,
        }}
      />
      <Stack.Screen
        name="devices"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen
        name="scanner"
        options={{
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
      />
    </Stack>
  );

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <AppErrorBoundary onReset={() => router.replace('/(tabs)')}>
        {coreReady &&
          (useDesktopChrome ? <DesktopShell>{stackContent}</DesktopShell> : stackContent)}
      </AppErrorBoundary>

      {coreReady && entranceFinished && <AppUpdateBanner />}
      {coreReady && entranceFinished && <RemoteNoticeBanner />}
      <WebAlertHost />

      {!entranceFinished && (
        <AppEntranceLoader
          isReady={isAppReady}
          statusText={statusText}
          onFirstLayout={handleLoaderLayout}
          onFinishExit={handleFinishExit}
        />
      )}
    </SafeAreaProvider>
  );
}
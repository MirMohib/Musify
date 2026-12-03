import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { FontFamily, Palette, Radii } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useSettingsStore } from '@/store/useSettingsStore';

const DRAG_PROPS =
  Platform.OS === 'web' ? ({ className: 'musify-drag-region' } as Record<string, unknown>) : {};
const NO_DRAG_PROPS =
  Platform.OS === 'web' ? ({ className: 'musify-no-drag' } as Record<string, unknown>) : {};

export function DesktopTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const isHome = pathname === '/' || pathname === '/index';
  const isSearch = pathname.startsWith('/search');

  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const desktopSearchQuery = useDesktopUiStore((s) => s.desktopSearchQuery);
  const setDesktopSearchQuery = useDesktopUiStore((s) => s.setDesktopSearchQuery);
  const toggleProfileMenu = useDesktopUiStore((s) => s.toggleProfileMenu);
  const toggleAppMenu = useDesktopUiStore((s) => s.toggleAppMenu);
  const closeTransientMenus = useDesktopUiStore((s) => s.closeTransientMenus);

  const [searchFocused, setSearchFocused] = useState(false);

  const electronPlatform =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.electronAPI?.platform
      : undefined;
  const isMacElectron = electronPlatform === 'darwin';
  const isWinElectron = electronPlatform === 'win32';

  const handleBack = () => {
    closeTransientMenus();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleForward = () => {
    closeTransientMenus();
    if (typeof window !== 'undefined' && window.history?.forward) {
      window.history.forward();
    }
  };

  const handleSearchChange = (text: string) => {
    setDesktopSearchQuery(text);
    if (!pathname.startsWith('/search')) {
      router.push('/(tabs)/search' as never);
    }
  };

  const handleOpenBrowse = () => {
    closeTransientMenus();
    setDesktopSearchQuery('');
    router.push('/(tabs)/search' as never);
  };

  return (
    <View
      {...DRAG_PROPS}
      style={[
        styles.topBar,
        isMacElectron && { paddingLeft: 80 },
        isWinElectron && { paddingRight: 146 },
      ]}
    >
      {/* Left: Menu (...) + Back / Forward Chevrons */}
      <View {...NO_DRAG_PROPS} style={styles.leftCluster}>
        <Pressable
          onPress={toggleAppMenu}
          hitSlop={8}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.bareIconBtn,
            hovered && styles.bareIconHover,
            pressed && { opacity: 0.7 },
          ]}
          accessibilityLabel="Application menu"
        >
          <Ionicons name="ellipsis-horizontal" size={20} color="#B3B3B3" />
        </Pressable>

        <Pressable
          onPress={handleBack}
          hitSlop={8}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.bareIconBtn,
            hovered && styles.bareIconHover,
            pressed && { opacity: 0.7 },
          ]}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color="#B3B3B3" />
        </Pressable>

        <Pressable
          onPress={handleForward}
          hitSlop={8}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.bareIconBtn,
            hovered && styles.bareIconHover,
            pressed && { opacity: 0.7 },
          ]}
          accessibilityLabel="Go forward"
        >
          <Ionicons name="chevron-forward" size={22} color="#7A7A7A" />
        </Pressable>
      </View>

      {/* Center: Home Circle + "What do you want to play?" Search Pill */}
      <View {...NO_DRAG_PROPS} style={styles.centerCluster}>
        <Pressable
          onPress={() => {
            closeTransientMenus();
            router.replace('/(tabs)');
          }}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.homeCircle,
            hovered && styles.homeCircleHover,
            pressed && { opacity: 0.85 },
          ]}
          accessibilityLabel="Home"
        >
          <Ionicons
            name={isHome ? 'home' : 'home-outline'}
            size={22}
            color={isHome ? Palette.white : '#B3B3B3'}
          />
        </Pressable>

        <View
          style={[
            styles.searchPill,
            searchFocused && styles.searchPillFocused,
          ]}
        >
          <Ionicons
            name="search-outline"
            size={21}
            color={searchFocused ? Palette.white : '#B3B3B3'}
          />

          <TextInput
            value={desktopSearchQuery}
            onChangeText={handleSearchChange}
            onFocus={() => {
              closeTransientMenus();
              setSearchFocused(true);
              if (!pathname.startsWith('/search') && desktopSearchQuery.trim().length > 0) {
                router.push('/(tabs)/search' as never);
              }
            }}
            onBlur={() => setSearchFocused(false)}
            placeholder="What do you want to play?"
            placeholderTextColor="#B3B3B3"
            returnKeyType="search"
            style={styles.searchInput}
            accessibilityLabel="Search songs, artists, or albums"
          />

          {desktopSearchQuery.length > 0 && (
            <Pressable
              onPress={() => setDesktopSearchQuery('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close" size={19} color="#B3B3B3" />
            </Pressable>
          )}

          <View style={styles.searchDivider} />

          <Pressable
            onPress={handleOpenBrowse}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.browseBtn,
              hovered && { opacity: 1 },
            ]}
            accessibilityLabel="Browse categories"
          >
            <Ionicons
              name={isSearch && !desktopSearchQuery ? 'file-tray-full' : 'file-tray-full-outline'}
              size={20}
              color={isSearch && !desktopSearchQuery ? Palette.white : '#B3B3B3'}
            />
          </Pressable>
        </View>
      </View>

      {/* Right: Offline Pill + Notifications/Recents + Activity/Stats + Avatar Circle */}
      <View {...NO_DRAG_PROPS} style={styles.rightCluster}>
        {offlineOnly && (
          <Pressable
            onPress={() => router.push('/downloads')}
            style={styles.offlineChip}
            accessibilityLabel="Offline mode active"
          >
            <Ionicons name="cloud-offline-outline" size={13} color="#1ED760" />
            <Text style={styles.offlineChipText}>Offline</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => {
            closeTransientMenus();
            router.push('/recents' as never);
          }}
          hitSlop={8}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.bareIconBtn,
            hovered && styles.bareIconHover,
            pressed && { opacity: 0.75 },
          ]}
          accessibilityLabel="What's New and Recents"
        >
          <Ionicons name="notifications-outline" size={19} color="#B3B3B3" />
        </Pressable>

        <Pressable
          onPress={() => {
            closeTransientMenus();
            router.push('/stats' as never);
          }}
          hitSlop={8}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.bareIconBtn,
            hovered && styles.bareIconHover,
            pressed && { opacity: 0.75 },
          ]}
          accessibilityLabel="Listening activity"
        >
          <Ionicons name="people-outline" size={19} color="#B3B3B3" />
        </Pressable>

        <Pressable
          onPress={toggleProfileMenu}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
            styles.avatarOuterRing,
            hovered && styles.avatarOuterRingHover,
            pressed && { opacity: 0.85 },
          ]}
          accessibilityLabel="Account menu"
        >
          <View pointerEvents="none">
            <ProfileAvatar size={32} />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#000000',
    zIndex: 20,
  },
  leftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 120,
  },
  bareIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bareIconHover: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  centerCluster: {
    flex: 1,
    maxWidth: 546,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
  },
  homeCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  homeCircleHover: {
    backgroundColor: '#2A2A2A',
  },
  searchPill: {
    flex: 1,
    height: 44,
    maxWidth: 474,
    backgroundColor: '#1F1F1F',
    borderRadius: Radii.full,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingLeft: 14,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchPillFocused: {
    backgroundColor: '#242424',
    borderColor: Palette.white,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FontFamily.regular,
    fontSize: 14.5,
    color: Palette.white,
    paddingVertical: 0,
  },
  searchDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  browseBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.9,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    minWidth: 120,
  },
  offlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: Radii.full,
    backgroundColor: '#1F1F1F',
  },
  offlineChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#1ED760',
  },
  avatarOuterRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  avatarOuterRingHover: {
    backgroundColor: '#2A2A2A',
  },
});

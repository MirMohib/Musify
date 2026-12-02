import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MusifyLogo } from '@/components/MusifyLogo';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const NAV_ITEMS: {
  key: 'home' | 'search' | 'library';
  label: string;
  route: '/' | '/(tabs)/search' | '/(tabs)/library';
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', label: 'Home', route: '/', icon: 'home-outline', activeIcon: 'home' },
  { key: 'search', label: 'Search', route: '/(tabs)/search', icon: 'search-outline', activeIcon: 'search' },
  {
    key: 'library',
    label: 'Your Library',
    route: '/(tabs)/library',
    icon: 'library-outline',
    activeIcon: 'library',
  },
];

export function DesktopSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const playlists = useLibraryStore((s) => s.playlists);
  const likedCount = useLibraryStore((s) => s.likedTrackIds.length);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const coverExpanded = useDesktopUiStore((s) => s.coverExpanded);
  const toggleCoverExpanded = useDesktopUiStore((s) => s.toggleCoverExpanded);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  const isMacElectron =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.electronAPI?.platform === 'darwin';

  const isNavActive = (key: 'home' | 'search' | 'library') => {
    if (key === 'home') return pathname === '/' || pathname === '/index';
    if (key === 'search') return pathname.startsWith('/search');
    return pathname.startsWith('/library');
  };

  return (
    <View style={styles.sidebar}>
      {/* Top padding leaves clean breathing room for macOS traffic lights in frameless Electron */}
      <View style={[styles.brandRow, isMacElectron && { paddingTop: 34 }]}>
        <MusifyLogo size={26} />
        <Text style={styles.brandName}>Musify</Text>
      </View>

      {/* Primary Figma Navigation */}
      <View style={styles.navSection}>
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item.key);
          return (
            <Pressable
              key={item.key}
              onPress={() => router.replace(item.route as never)}
              style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.72 }]}
            >
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={23}
                color={active ? Palette.white : '#B3B3B3'}
              />
              <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Secondary Figma Actions: Create Playlist & Liked Songs */}
      <View style={styles.actionsSection}>
        <Pressable
          onPress={() => setCreatePlaylistOpen(true)}
          style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.72 }]}
        >
          <View style={styles.createIconBox}>
            <Ionicons name="add" size={18} color="#000000" />
          </View>
          <Text style={styles.navText}>Create Playlist</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/playlist/liked')}
          style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.72 }]}
        >
          <LinearGradient
            colors={[Palette.likedGradientStart, Palette.likedGradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.likedIconBox}
          >
            <Ionicons name="heart" size={14} color={Palette.white} />
          </LinearGradient>
          <Text
            style={[
              styles.navText,
              pathname === '/playlist/liked' && styles.navTextActive,
            ]}
          >
            Liked Songs
          </Text>
          {likedCount > 0 && <Text style={styles.countBadge}>{likedCount}</Text>}
        </Pressable>
      </View>

      <View style={styles.divider} />

      {/* Scrollable Playlists List */}
      <ScrollView
        style={styles.playlistScroll}
        contentContainerStyle={styles.playlistScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {playlists.map((pl) => {
          const active = pathname === `/playlist/${pl.id}`;
          return (
            <Pressable
              key={pl.id}
              onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
              style={({ pressed }) => [styles.playlistItem, pressed && { opacity: 0.72 }]}
            >
              <Text
                style={[styles.playlistName, active && styles.playlistNameActive]}
                numberOfLines={1}
              >
                {pl.name}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => router.push('/downloads')}
          style={({ pressed }) => [styles.playlistItem, pressed && { opacity: 0.72 }]}
        >
          <Text style={styles.playlistName} numberOfLines={1}>
            Offline Downloads
          </Text>
        </Pressable>
      </ScrollView>

      {/* Figma Bottom-Left Expanded Album Art Preview */}
      {currentTrack && coverExpanded && (
        <View style={styles.expandedArtWrap}>
          <TrackArtwork
            artworkUrl={currentTrack.artworkUrl}
            localArtworkUri={currentTrack.localArtworkUri}
            artworkAsset={currentTrack.artworkAsset}
            dominantColor={currentTrack.dominantColor}
            size={248}
            borderRadius={0}
          />
          <Pressable
            onPress={toggleCoverExpanded}
            style={styles.collapseArtBtn}
            accessibilityLabel="Collapse cover preview"
          >
            <Ionicons name="chevron-down" size={16} color={Palette.white} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 248,
    backgroundColor: '#000000',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
    flexShrink: 0,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.lg,
    paddingTop: 18,
    paddingBottom: 14,
  },
  brandName: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.white,
    letterSpacing: -0.5,
  },
  navSection: {
    paddingHorizontal: Spacing.lg,
    gap: 4,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  navText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  navTextActive: {
    color: Palette.white,
  },
  actionsSection: {
    paddingHorizontal: Spacing.lg,
    marginTop: 14,
    gap: 4,
  },
  createIconBox: {
    width: 24,
    height: 24,
    borderRadius: 3,
    backgroundColor: '#B3B3B3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  likedIconBox: {
    width: 24,
    height: 24,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadge: {
    marginLeft: 'auto',
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#8E8E93',
  },
  divider: {
    height: 1,
    backgroundColor: '#282828',
    marginHorizontal: Spacing.lg,
    marginTop: 12,
    marginBottom: 8,
  },
  playlistScroll: {
    flex: 1,
  },
  playlistScrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 6,
    gap: 10,
  },
  playlistItem: {
    paddingVertical: 2,
  },
  playlistName: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
  },
  playlistNameActive: {
    color: Palette.white,
    fontFamily: FontFamily.semiBold,
  },
  expandedArtWrap: {
    width: 248,
    height: 248,
    position: 'relative',
    backgroundColor: '#181818',
  },
  collapseArtBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

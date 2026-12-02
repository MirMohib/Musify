import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MusifyLogo } from '@/components/MusifyLogo';
import { PlaylistCollageArtwork } from '@/components/PlaylistCollageArtwork';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';

const NAV_ITEMS: {
  key: 'home' | 'search' | 'library';
  label: string;
  route: '/' | '/(tabs)/search' | '/(tabs)/library';
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', label: 'Home', route: '/', icon: 'home-outline', activeIcon: 'home' },
  {
    key: 'search',
    label: 'Explore & Search',
    route: '/(tabs)/search',
    icon: 'compass-outline',
    activeIcon: 'compass',
  },
  {
    key: 'library',
    label: 'Full Library',
    route: '/(tabs)/library',
    icon: 'library-outline',
    activeIcon: 'library',
  },
];

export function DesktopSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const playlists = useLibraryStore((s) => s.playlists);
  const tracksById = useLibraryStore((s) => s.tracksById);
  const likedCount = useLibraryStore((s) => s.likedTrackIds.length);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const importLocalMusic = useLibraryStore((s) => s.importLocalMusic);
  const downloads = useDownloadStore((s) => s.downloads);

  const sidebarFilter = useDesktopUiStore((s) => s.sidebarFilter);
  const setSidebarFilter = useDesktopUiStore((s) => s.setSidebarFilter);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  const completedDownloadsCount = useMemo(
    () => Object.values(downloads).filter((d) => d.status === 'completed').length,
    [downloads]
  );

  const artistThumbnails = useMemo(() => {
    const allTracks = Object.values(tracksById);
    return followedArtists.map((name) => {
      const key = name.trim().toLowerCase();
      const sample =
        allTracks.find((t) => t.artist?.trim().toLowerCase() === key) ??
        allTracks.find((t) => t.artist?.toLowerCase().includes(key));
      return {
        id: sample?.artistId || name,
        name,
        artworkUrl: sample?.artworkUrl,
        localArtworkUri: sample?.localArtworkUri,
        dominantColor: sample?.dominantColor,
      };
    });
  }, [followedArtists, tracksById]);

  const isMacElectron =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.electronAPI?.platform === 'darwin';

  const isNavActive = (key: 'home' | 'search' | 'library') => {
    if (key === 'home') return pathname === '/' || pathname === '/index';
    if (key === 'search') return pathname.startsWith('/search');
    return pathname.startsWith('/library');
  };

  const showPlaylists = sidebarFilter === 'all' || sidebarFilter === 'playlists';
  const showArtists = sidebarFilter === 'all' || sidebarFilter === 'artists';

  return (
    <View style={styles.column}>
      {/* Top Bento Island: Brand + Navigation */}
      <View style={[styles.navIsland, isMacElectron && { paddingTop: 32 }]}>
        <View style={styles.brandRow}>
          <MusifyLogo size={26} />
          <Text style={styles.brandName}>Musify</Text>
          <View style={styles.proBadge}>
            <Text style={styles.proBadgeText}>STUDIO</Text>
          </View>
        </View>

        <View style={styles.navList}>
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item.key);
            return (
              <Pressable
                key={item.key}
                onPress={() => router.replace(item.route as never)}
                style={({
                  hovered,
                  pressed,
                }: {
                  hovered?: boolean;
                  pressed: boolean;
                }) => [
                  styles.navItem,
                  active && styles.navItemActive,
                  hovered && !active && styles.navItemHover,
                  pressed && { opacity: 0.8 },
                ]}
              >
                {active && <View style={styles.activeAccentBar} />}
                <Ionicons
                  name={active ? item.activeIcon : item.icon}
                  size={21}
                  color={active ? Palette.brandGreen : '#A8A8B3'}
                />
                <Text style={[styles.navText, active && styles.navTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Bottom Bento Island: Rich Library Rail */}
      <View style={styles.libraryIsland}>
        <View style={styles.libHeader}>
          <View style={styles.libTitleRow}>
            <Ionicons name="albums-outline" size={18} color="#B3B3BD" />
            <Text style={styles.libHeading}>Your Collection</Text>
          </View>

          <View style={styles.libHeaderActions}>
            <Pressable
              onPress={() => void importLocalMusic()}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.headerIconBtn,
                hovered && styles.headerIconBtnHover,
              ]}
              accessibilityLabel="Import local audio"
            >
              <Ionicons name="folder-open-outline" size={16} color="#B3B3BD" />
            </Pressable>
            <Pressable
              onPress={() => setCreatePlaylistOpen(true)}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.headerIconBtn,
                hovered && styles.headerIconBtnHover,
              ]}
              accessibilityLabel="Create playlist"
            >
              <Ionicons name="add" size={19} color="#E5E5EA" />
            </Pressable>
          </View>
        </View>

        {/* Mini Filter Pills */}
        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'playlists', label: 'Playlists' },
              { id: 'artists', label: 'Artists' },
            ] as const
          ).map((chip) => {
            const active = sidebarFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setSidebarFilter(chip.id)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {showPlaylists && (
            <>
              {/* Pinned Liked Songs */}
              <Pressable
                onPress={() => router.push('/playlist/liked')}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.mediaRow,
                  pathname === '/playlist/liked' && styles.mediaRowActive,
                  hovered && pathname !== '/playlist/liked' && styles.mediaRowHover,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <LinearGradient
                  colors={[Palette.likedGradientStart, Palette.likedGradientEnd]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.specialArtBox}
                >
                  <Ionicons name="heart" size={19} color={Palette.white} />
                </LinearGradient>
                <View style={styles.mediaMeta}>
                  <Text style={styles.mediaTitle} numberOfLines={1}>
                    Liked Songs
                  </Text>
                  <View style={styles.pinSubRow}>
                    <Ionicons name="pin" size={11} color={Palette.brandGreen} />
                    <Text style={styles.mediaSub} numberOfLines={1}>
                      Playlist · {likedCount} {likedCount === 1 ? 'song' : 'songs'}
                    </Text>
                  </View>
                </View>
              </Pressable>

              {/* Pinned Downloads */}
              <Pressable
                onPress={() => router.push('/downloads')}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.mediaRow,
                  pathname === '/downloads' && styles.mediaRowActive,
                  hovered && pathname !== '/downloads' && styles.mediaRowHover,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <View style={[styles.specialArtBox, { backgroundColor: '#0A4D3C' }]}>
                  <Ionicons name="arrow-down-circle" size={20} color="#34D399" />
                </View>
                <View style={styles.mediaMeta}>
                  <Text style={styles.mediaTitle} numberOfLines={1}>
                    Offline Downloads
                  </Text>
                  <Text style={styles.mediaSub} numberOfLines={1}>
                    Saved · {completedDownloadsCount}{' '}
                    {completedDownloadsCount === 1 ? 'track' : 'tracks'}
                  </Text>
                </View>
              </Pressable>

              {/* User Playlists with Collage Artwork */}
              {playlists.map((pl) => {
                const plTracks = pl.trackIds
                  .map((tid) => tracksById[tid])
                  .filter(Boolean);
                const active = pathname === `/playlist/${pl.id}`;
                return (
                  <Pressable
                    key={pl.id}
                    onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
                    style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                      styles.mediaRow,
                      active && styles.mediaRowActive,
                      hovered && !active && styles.mediaRowHover,
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <PlaylistCollageArtwork
                      tracks={plTracks}
                      fallbackArtworkUrl={pl.artworkUrl}
                      fallbackAsset={pl.artworkAsset}
                      size={44}
                      borderRadius={6}
                    />
                    <View style={styles.mediaMeta}>
                      <Text
                        style={[styles.mediaTitle, active && { color: Palette.brandGreen }]}
                        numberOfLines={1}
                      >
                        {pl.name}
                      </Text>
                      <Text style={styles.mediaSub} numberOfLines={1}>
                        Playlist · {pl.trackIds.length}{' '}
                        {pl.trackIds.length === 1 ? 'song' : 'songs'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </>
          )}

          {/* Followed Artists */}
          {showArtists &&
            artistThumbnails.map((artist) => (
              <Pressable
                key={`side-artist-${artist.name}`}
                onPress={() =>
                  router.push({
                    pathname: '/artist/[id]',
                    params: { id: artist.id, name: artist.name },
                  })
                }
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.mediaRow,
                  hovered && styles.mediaRowHover,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <TrackArtwork
                  artworkUrl={artist.artworkUrl}
                  localArtworkUri={artist.localArtworkUri}
                  dominantColor={artist.dominantColor}
                  size={44}
                  circular
                />
                <View style={styles.mediaMeta}>
                  <Text style={styles.mediaTitle} numberOfLines={1}>
                    {artist.name}
                  </Text>
                  <Text style={[styles.mediaSub, { color: Palette.brandGreen }]} numberOfLines={1}>
                    Following · Artist
                  </Text>
                </View>
              </Pressable>
            ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    width: 274,
    flexShrink: 0,
    gap: 8,
  },
  navIsland: {
    backgroundColor: '#101014',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  brandName: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: Palette.white,
    letterSpacing: -0.5,
  },
  proBadge: {
    marginLeft: 'auto',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(29,185,84,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(29,185,84,0.35)',
  },
  proBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: Palette.brandGreen,
    letterSpacing: 0.7,
  },
  navList: {
    gap: 3,
  },
  navItem: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: Radii.md,
  },
  navItemHover: {
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  navItemActive: {
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  activeAccentBar: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 2,
    backgroundColor: Palette.brandGreen,
  },
  navText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#A8A8B3',
  },
  navTextActive: {
    color: Palette.white,
    fontFamily: FontFamily.bold,
  },
  libraryIsland: {
    flex: 1,
    backgroundColor: '#101014',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    paddingTop: 12,
    overflow: 'hidden',
  },
  libHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  libTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  libHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#D1D1DA',
  },
  libHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnHover: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  filterChipActive: {
    backgroundColor: Palette.white,
  },
  filterChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#C7C7D1',
  },
  filterChipTextActive: {
    color: '#0A0A0E',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 8,
    paddingBottom: Spacing.md,
    gap: 2,
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: Radii.md,
  },
  mediaRowHover: {
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  mediaRowActive: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  specialArtBox: {
    width: 44,
    height: 44,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mediaTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
  },
  pinSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mediaSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#8E8E99',
  },
});

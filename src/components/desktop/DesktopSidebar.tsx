import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { PlaylistCollageArtwork } from '@/components/PlaylistCollageArtwork';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { isMeaningfulAlbumName } from '@/services/recommendations/listeningRecommendations';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export function DesktopSidebar() {
  const router = useRouter();
  const pathname = usePathname();

  const profileName = useSettingsStore((s) => s.profile.name) || 'You';
  const playlists = useLibraryStore((s) => s.playlists);
  const tracksById = useLibraryStore((s) => s.tracksById);
  const likedCount = useLibraryStore((s) => s.likedTrackIds.length);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const contextTitle = usePlayerStore((s) => s.contextTitle);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const downloads = useDownloadStore((s) => s.downloads);

  const sidebarCollapsed = useDesktopUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useDesktopUiStore((s) => s.toggleSidebarCollapsed);
  const compactLibrary = useDesktopUiStore((s) => s.compactLibrary);
  const sidebarFilter = useDesktopUiStore((s) => s.sidebarFilter);
  const setSidebarFilter = useDesktopUiStore((s) => s.setSidebarFilter);
  const sidebarSort = useDesktopUiStore((s) => s.sidebarSort);
  const setSidebarSort = useDesktopUiStore((s) => s.setSidebarSort);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  const [searchOpen, setSearchOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const completedDownloadsCount = useMemo(
    () => Object.values(downloads).filter((d) => d.status === 'completed').length,
    [downloads]
  );

  const libraryAlbums = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        title: string;
        artist: string;
        artworkUrl?: string;
        localArtworkUri?: string;
        dominantColor?: string;
      }
    >();
    for (const t of Object.values(tracksById)) {
      if (!isMeaningfulAlbumName(t.album)) continue;
      const title = t.album!.trim();
      const key = t.albumId || title.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          title,
          artist: t.artist,
          artworkUrl: t.artworkUrl,
          localArtworkUri: t.localArtworkUri,
          dominantColor: t.dominantColor,
        });
      }
      if (map.size >= 14) break;
    }
    return Array.from(map.values());
  }, [tracksById]);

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

  const q = filterQuery.trim().toLowerCase();

  const visiblePlaylists = useMemo(() => {
    const filtered = playlists.filter((p) => !q || p.name.toLowerCase().includes(q));
    return sidebarSort === 'alpha'
      ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
      : filtered;
  }, [playlists, q, sidebarSort]);

  const visibleAlbums = useMemo(() => {
    const filtered = libraryAlbums.filter(
      (a) => !q || a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)
    );
    return sidebarSort === 'alpha'
      ? [...filtered].sort((a, b) => a.title.localeCompare(b.title))
      : filtered;
  }, [libraryAlbums, q, sidebarSort]);

  const visibleArtists = useMemo(() => {
    const filtered = artistThumbnails.filter((a) => !q || a.name.toLowerCase().includes(q));
    return sidebarSort === 'alpha'
      ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
      : filtered;
  }, [artistThumbnails, q, sidebarSort]);

  const showPlaylists = sidebarFilter === 'all' || sidebarFilter === 'playlists';
  const showAlbums = sidebarFilter === 'all' || sidebarFilter === 'albums';
  const showArtists = sidebarFilter === 'all' || sidebarFilter === 'artists';

  // Collapsed Icon Rail (Screenshots 1, 5, 7, 8)
  if (sidebarCollapsed) {
    return (
      <View style={styles.railCard}>
        <View style={styles.railTopControls}>
          <Pressable
            onPress={toggleSidebarCollapsed}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.railIconBtn,
              hovered && styles.railIconBtnHover,
            ]}
            accessibilityLabel="Expand Your Library"
          >
            <Ionicons name="library-outline" size={23} color="#B3B3B3" />
          </Pressable>

          <Pressable
            onPress={() => setCreatePlaylistOpen(true)}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.railPlusCircle,
              hovered && { backgroundColor: '#2A2A2A' },
            ]}
            accessibilityLabel="Create playlist"
          >
            <Ionicons name="add" size={20} color="#B3B3B3" />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.railScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Liked Songs */}
          <Pressable
            onPress={() => router.push('/playlist/liked')}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.railTileWrap,
              pathname === '/playlist/liked' && styles.railTileActive,
              hovered && styles.railTileHover,
            ]}
            accessibilityLabel="Liked Songs"
          >
            <LinearGradient
              colors={['#450AF5', '#8E8FFA', '#C4EFD9']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.railSquareArt}
            >
              <Ionicons name="heart" size={20} color={Palette.white} />
            </LinearGradient>
          </Pressable>

          {/* Downloads (when user has offline songs) */}
          {completedDownloadsCount > 0 && (
            <Pressable
              onPress={() => router.push('/downloads')}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.railTileWrap,
                pathname === '/downloads' && styles.railTileActive,
                hovered && styles.railTileHover,
              ]}
              accessibilityLabel="Downloads"
            >
              <View style={[styles.railSquareArt, { backgroundColor: '#006450' }]}>
                <Ionicons name="arrow-down" size={20} color="#1ED760" />
              </View>
            </Pressable>
          )}

          {/* Playlists */}
          {playlists.map((pl) => {
            const plTracks = pl.trackIds.map((tid) => tracksById[tid]).filter(Boolean);
            const active = pathname === `/playlist/${pl.id}`;
            return (
              <Pressable
                key={pl.id}
                onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.railTileWrap,
                  active && styles.railTileActive,
                  hovered && styles.railTileHover,
                ]}
                accessibilityLabel={pl.name}
              >
                <PlaylistCollageArtwork
                  tracks={plTracks}
                  fallbackArtworkUrl={pl.artworkUrl}
                  fallbackAsset={pl.artworkAsset}
                  size={48}
                  borderRadius={6}
                />
              </Pressable>
            );
          })}

          {/* Albums */}
          {libraryAlbums.slice(0, 6).map((alb) => (
            <Pressable
              key={`rail-alb-${alb.id}`}
              onPress={() =>
                router.push({
                  pathname: '/album/[id]',
                  params: { id: alb.id, title: alb.title, artist: alb.artist },
                })
              }
              style={({ hovered }: { hovered?: boolean }) => [
                styles.railTileWrap,
                hovered && styles.railTileHover,
              ]}
              accessibilityLabel={alb.title}
            >
              <TrackArtwork
                artworkUrl={alb.artworkUrl}
                localArtworkUri={alb.localArtworkUri}
                dominantColor={alb.dominantColor}
                size={48}
                borderRadius={6}
              />
            </Pressable>
          ))}

          {/* Followed Artists (Circular) */}
          {artistThumbnails.map((artist) => (
            <Pressable
              key={`rail-art-${artist.name}`}
              onPress={() =>
                router.push({
                  pathname: '/artist/[id]',
                  params: { id: artist.id, name: artist.name },
                })
              }
              style={({ hovered }: { hovered?: boolean }) => [
                styles.railTileWrap,
                hovered && styles.railTileHover,
              ]}
              accessibilityLabel={artist.name}
            >
              <TrackArtwork
                artworkUrl={artist.artworkUrl}
                localArtworkUri={artist.localArtworkUri}
                dominantColor={artist.dominantColor}
                size={48}
                circular
              />
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  const isLikedActive =
    pathname === '/playlist/liked' || (isPlaying && contextTitle === 'Liked Songs');

  // Expanded "Your Library" Sidebar (Screenshots 2, 3, 4)
  return (
    <View style={styles.expandedCard}>
      {/* Library Header */}
      <View style={styles.libHeader}>
        <Pressable
          onPress={toggleSidebarCollapsed}
          style={styles.libTitleBtn}
          accessibilityLabel="Collapse Your Library"
        >
          {({ hovered }: { hovered?: boolean }) => (
            <>
              <Ionicons
                name="library"
                size={21}
                color={hovered ? Palette.white : '#B3B3B3'}
              />
              <Text style={[styles.libHeading, hovered && { color: Palette.white }]}>
                Your Library
              </Text>
            </>
          )}
        </Pressable>

        <View style={styles.libHeaderActions}>
          <Pressable
            onPress={() => setCreatePlaylistOpen(true)}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.createPill,
              hovered && { backgroundColor: '#282828' },
            ]}
            accessibilityLabel="Create playlist"
          >
            <Ionicons name="add" size={18} color="#B3B3B3" />
            <Text style={styles.createPillText}>Create</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/library')}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.expandLibBtn,
              hovered && { backgroundColor: '#1F1F1F' },
            ]}
            accessibilityLabel="Open full library"
          >
            <Ionicons name="resize-outline" size={16} color="#B3B3B3" />
          </Pressable>
        </View>
      </View>

      {/* Filter Pills: Playlists | Albums | Artists */}
      <View style={styles.filterRow}>
        {sidebarFilter !== 'all' && (
          <Pressable
            onPress={() => setSidebarFilter('all')}
            style={styles.clearChip}
            accessibilityLabel="Clear filter"
          >
            <Ionicons name="close" size={15} color={Palette.white} />
          </Pressable>
        )}
        {(
          [
            { id: 'playlists', label: 'Playlists' },
            { id: 'albums', label: 'Albums' },
            { id: 'artists', label: 'Artists' },
          ] as const
        ).map((chip) => {
          const active = sidebarFilter === chip.id;
          return (
            <Pressable
              key={chip.id}
              onPress={() => setSidebarFilter(active ? 'all' : chip.id)}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.filterChip,
                active && styles.filterChipActive,
                hovered && !active && { backgroundColor: '#2E2E2E' },
              ]}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Search + Recents Sort Row */}
      <View style={styles.searchSortRow}>
        {searchOpen ? (
          <View style={styles.inlineSearchBox}>
            <Ionicons name="search" size={15} color="#B3B3B3" />
            <TextInput
              value={filterQuery}
              onChangeText={setFilterQuery}
              placeholder="Search in Your Library"
              placeholderTextColor="#8E8E8E"
              autoFocus
              style={styles.inlineSearchInput}
            />
            <Pressable
              onPress={() => {
                setFilterQuery('');
                setSearchOpen(false);
              }}
              hitSlop={6}
            >
              <Ionicons name="close" size={15} color="#B3B3B3" />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => setSearchOpen(true)}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.searchIconBtn,
              hovered && { backgroundColor: '#242424' },
            ]}
            accessibilityLabel="Search in Your Library"
          >
            <Ionicons name="search-outline" size={17} color="#B3B3B3" />
          </Pressable>
        )}

        <Pressable
          onPress={() => setSidebarSort(sidebarSort === 'recent' ? 'alpha' : 'recent')}
          style={styles.sortBtn}
          accessibilityLabel="Toggle library sort order"
        >
          {({ hovered }: { hovered?: boolean }) => (
            <>
              <Text style={[styles.sortLabel, hovered && { color: Palette.white }]}>
                {sidebarSort === 'recent' ? 'Recents' : 'Alphabetical'}
              </Text>
              <Ionicons
                name="list-outline"
                size={16}
                color={hovered ? Palette.white : '#B3B3B3'}
              />
            </>
          )}
        </Pressable>
      </View>

      {/* Library Items */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {showPlaylists && (!q || 'liked songs'.includes(q)) && (
          <Pressable
            onPress={() => router.push('/playlist/liked')}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.mediaRow,
              compactLibrary && styles.mediaRowCompact,
              pathname === '/playlist/liked' && styles.mediaRowSelected,
              hovered && pathname !== '/playlist/liked' && styles.mediaRowHover,
              pressed && { opacity: 0.82 },
            ]}
          >
            {!compactLibrary && (
              <LinearGradient
                colors={['#450AF5', '#8E8FFA', '#C4EFD9']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.specialArtBox}
              >
                <Ionicons name="heart" size={20} color={Palette.white} />
              </LinearGradient>
            )}
            <View style={styles.mediaMeta}>
              <Text
                style={[styles.mediaTitle, isLikedActive && { color: Palette.brandGreen }]}
                numberOfLines={1}
              >
                Liked Songs
              </Text>
              {!compactLibrary && (
                <View style={styles.pinSubRow}>
                  <Ionicons name="pin" size={12} color={Palette.brandGreen} />
                  <Text style={styles.mediaSub} numberOfLines={1}>
                    Playlist • {profileName}
                    {likedCount > 0 ? ` • ${likedCount}` : ''}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>
        )}

        {showPlaylists && completedDownloadsCount > 0 && (!q || 'downloads'.includes(q)) && (
          <Pressable
            onPress={() => router.push('/downloads')}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.mediaRow,
              compactLibrary && styles.mediaRowCompact,
              pathname === '/downloads' && styles.mediaRowSelected,
              hovered && pathname !== '/downloads' && styles.mediaRowHover,
              pressed && { opacity: 0.82 },
            ]}
          >
            {!compactLibrary && (
              <View style={[styles.specialArtBox, { backgroundColor: '#006450' }]}>
                <Ionicons name="arrow-down" size={20} color="#1ED760" />
              </View>
            )}
            <View style={styles.mediaMeta}>
              <Text style={styles.mediaTitle} numberOfLines={1}>
                Your Downloads
              </Text>
              {!compactLibrary && (
                <Text style={styles.mediaSub} numberOfLines={1}>
                  Saved • {completedDownloadsCount}{' '}
                  {completedDownloadsCount === 1 ? 'song' : 'songs'}
                </Text>
              )}
            </View>
          </Pressable>
        )}

        {showPlaylists &&
          visiblePlaylists.map((pl) => {
            const plTracks = pl.trackIds.map((tid) => tracksById[tid]).filter(Boolean);
            const selected = pathname === `/playlist/${pl.id}`;
            const playingThis = isPlaying && contextTitle === pl.name;
            return (
              <Pressable
                key={pl.id}
                onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.mediaRow,
                  compactLibrary && styles.mediaRowCompact,
                  selected && styles.mediaRowSelected,
                  hovered && !selected && styles.mediaRowHover,
                  pressed && { opacity: 0.82 },
                ]}
              >
                {!compactLibrary && (
                  <PlaylistCollageArtwork
                    tracks={plTracks}
                    fallbackArtworkUrl={pl.artworkUrl}
                    fallbackAsset={pl.artworkAsset}
                    size={48}
                    borderRadius={4}
                  />
                )}
                <View style={styles.mediaMeta}>
                  <Text
                    style={[
                      styles.mediaTitle,
                      (selected || playingThis) && { color: Palette.brandGreen },
                    ]}
                    numberOfLines={1}
                  >
                    {pl.name}
                  </Text>
                  {!compactLibrary && (
                    <Text style={styles.mediaSub} numberOfLines={1}>
                      Playlist • {pl.owner || profileName}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}

        {showAlbums &&
          visibleAlbums.map((alb) => (
            <Pressable
              key={`side-alb-${alb.id}`}
              onPress={() =>
                router.push({
                  pathname: '/album/[id]',
                  params: { id: alb.id, title: alb.title, artist: alb.artist },
                })
              }
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                styles.mediaRow,
                compactLibrary && styles.mediaRowCompact,
                hovered && styles.mediaRowHover,
                pressed && { opacity: 0.82 },
              ]}
            >
              {!compactLibrary && (
                <TrackArtwork
                  artworkUrl={alb.artworkUrl}
                  localArtworkUri={alb.localArtworkUri}
                  dominantColor={alb.dominantColor}
                  size={48}
                  borderRadius={4}
                />
              )}
              <View style={styles.mediaMeta}>
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {alb.title}
                </Text>
                {!compactLibrary && (
                  <Text style={styles.mediaSub} numberOfLines={1}>
                    Album • {alb.artist}
                  </Text>
                )}
              </View>
            </Pressable>
          ))}

        {showArtists &&
          visibleArtists.map((artist) => (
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
                compactLibrary && styles.mediaRowCompact,
                hovered && styles.mediaRowHover,
                pressed && { opacity: 0.82 },
              ]}
            >
              {!compactLibrary && (
                <TrackArtwork
                  artworkUrl={artist.artworkUrl}
                  localArtworkUri={artist.localArtworkUri}
                  dominantColor={artist.dominantColor}
                  size={48}
                  circular
                />
              )}
              <View style={styles.mediaMeta}>
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {artist.name}
                </Text>
                {!compactLibrary && (
                  <Text style={styles.mediaSub} numberOfLines={1}>
                    Artist
                  </Text>
                )}
              </View>
            </Pressable>
          ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  railCard: {
    width: 72,
    flexShrink: 0,
    backgroundColor: '#121212',
    borderRadius: 8,
    paddingTop: 10,
    alignItems: 'center',
    overflow: 'hidden',
  },
  railTopControls: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  railIconBtn: {
    width: 44,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railIconBtnHover: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  railPlusCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railScrollContent: {
    alignItems: 'center',
    paddingBottom: Spacing.md,
    gap: 4,
  },
  railTileWrap: {
    padding: 6,
    borderRadius: 8,
  },
  railTileHover: {
    backgroundColor: '#1F1F1F',
  },
  railTileActive: {
    backgroundColor: '#232323',
  },
  railSquareArt: {
    width: 48,
    height: 48,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },

  expandedCard: {
    width: 292,
    flexShrink: 0,
    backgroundColor: '#121212',
    borderRadius: 8,
    paddingTop: 12,
    overflow: 'hidden',
  },
  libHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  libTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  libHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#B3B3B3',
  },
  libHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: Radii.full,
    backgroundColor: '#1F1F1F',
  },
  createPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  expandLibBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  clearChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#232323',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: Radii.full,
    backgroundColor: '#232323',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: Palette.white,
  },
  filterChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Palette.white,
  },
  filterChipTextActive: {
    color: '#000000',
    fontFamily: FontFamily.semiBold,
  },
  searchSortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    height: 34,
    marginBottom: 4,
    gap: 8,
  },
  searchIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineSearchBox: {
    flex: 1,
    height: 30,
    borderRadius: 4,
    backgroundColor: '#242424',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 6,
  },
  inlineSearchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: Palette.white,
    paddingVertical: 0,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  sortLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#B3B3B3',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 8,
    paddingBottom: Spacing.md,
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 6,
  },
  mediaRowCompact: {
    paddingVertical: 6,
  },
  mediaRowHover: {
    backgroundColor: '#1F1F1F',
  },
  mediaRowSelected: {
    backgroundColor: '#232323',
  },
  specialArtBox: {
    width: 48,
    height: 48,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mediaTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.white,
  },
  pinSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mediaSub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
  },
});

import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlayingEqualizer } from '@/components/PlayingEqualizer';
import { PlaylistCard } from '@/components/PlaylistCard';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { HomeFeedSkeleton } from '@/components/SkeletonLoader';
import { TrackArtwork } from '@/components/TrackArtwork';
import { DesktopHeroBanner } from '@/components/desktop/DesktopHeroBanner';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  buildFollowedArtistsFeed,
  isMeaningfulArtistName,
} from '@/services/recommendations/listeningRecommendations';
import { filterVisibleTracks } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { hexWithAlpha } from '@/utils/format';

type HomeFilter = 'all' | 'music' | 'offline';

const HOME_FILTERS: { id: HomeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'music', label: 'Music' },
  { id: 'offline', label: 'Offline' },
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

interface QuickTileItem {
  key: string;
  title: string;
  artworkUrl?: string;
  localArtworkUri?: string;
  artworkAsset?: number;
  dominantColor?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
  iconBg?: string;
  isLiked?: boolean;
  isActive?: boolean;
  onPress: () => void;
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop, isWideDesktop } = useIsDesktop();
  const profile = useSettingsStore((s) => s.profile);
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const explicitContent = useSettingsStore((s) => s.settings.explicitContent);
  const openProfileDrawer = useSettingsStore((s) => s.openProfileDrawer);

  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const recentlyPlayedIds = useLibraryStore((s) => s.recentlyPlayedIds);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const hiddenTrackIds = useLibraryStore((s) => s.hiddenTrackIds);
  const discoveryFeed = useLibraryStore((s) => s.discoveryFeed);
  const relatedFeed = useLibraryStore((s) => s.relatedFeed);
  const isLoadingFeed = useLibraryStore((s) => s.isLoadingFeed);
  const isScanningDevice = useLibraryStore((s) => s.isScanningDevice);
  const refreshDiscovery = useLibraryStore((s) => s.refreshDiscovery);
  const rescanDeviceMusic = useLibraryStore((s) => s.rescanDeviceMusic);

  const downloads = useDownloadStore((s) => s.downloads);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const [activeFilter, setActiveFilter] = useState<HomeFilter>(
    offlineOnly ? 'offline' : 'all'
  );

  const recentTracks = useMemo(
    () =>
      filterVisibleTracks(
        recentlyPlayedIds.map((id) => tracksById[id]).filter(Boolean),
        { explicitContent, hiddenTrackIds }
      ),
    [recentlyPlayedIds, tracksById, explicitContent, hiddenTrackIds]
  );

  const localTracks = useMemo(
    () =>
      filterVisibleTracks(
        Object.values(tracksById).filter((t) => t.sourceId === 'local'),
        { explicitContent, hiddenTrackIds }
      ),
    [tracksById, explicitContent, hiddenTrackIds]
  );

  const downloadedTracks = useMemo(
    () =>
      filterVisibleTracks(
        Object.values(downloads)
          .filter((d) => d.status === 'completed')
          .map((d) => tracksById[d.trackId])
          .filter(Boolean),
        { explicitContent, hiddenTrackIds }
      ),
    [downloads, tracksById, explicitContent, hiddenTrackIds]
  );

  const offlinePool = useMemo(
    () => [...downloadedTracks, ...localTracks],
    [downloadedTracks, localTracks]
  );

  const musicTrending = useMemo(
    () =>
      filterVisibleTracks(
        [...discoveryFeed.audiusTracks, ...discoveryFeed.hearthisTracks],
        { explicitContent, hiddenTrackIds }
      ),
    [discoveryFeed.audiusTracks, discoveryFeed.hearthisTracks, explicitContent, hiddenTrackIds]
  );

  const relatedTracks = useMemo(
    () =>
      filterVisibleTracks(relatedFeed.tracks, {
        explicitContent,
        hiddenTrackIds,
      }),
    [relatedFeed.tracks, explicitContent, hiddenTrackIds]
  );

  const relatedAlbums = useMemo(
    () => (offlineOnly ? [] : relatedFeed.albums),
    [relatedFeed.albums, offlineOnly]
  );

  const recommendedTracks = useMemo(
    () =>
      filterVisibleTracks(discoveryFeed.recommendedTracks, {
        explicitContent,
        hiddenTrackIds,
      }),
    [discoveryFeed.recommendedTracks, explicitContent, hiddenTrackIds]
  );

  const ccTracks = useMemo(
    () =>
      filterVisibleTracks(
        [...discoveryFeed.jamendoTracks, ...discoveryFeed.archiveTracks],
        { explicitContent, hiddenTrackIds }
      ),
    [discoveryFeed.jamendoTracks, discoveryFeed.archiveTracks, explicitContent, hiddenTrackIds]
  );

  // Up to 8 quick-access tiles (2x4 grid) dynamically built from real user data
  const quickTiles = useMemo<QuickTileItem[]>(() => {
    const items: QuickTileItem[] = [
      {
        key: 'liked',
        title: 'Liked Songs',
        isLiked: true,
        onPress: () => router.push('/playlist/liked'),
      },
    ];

    for (const pl of playlists.slice(0, 4)) {
      const firstTrack = pl.trackIds[0] ? tracksById[pl.trackIds[0]] : undefined;
      items.push({
        key: `pl-${pl.id}`,
        title: pl.name,
        artworkUrl: pl.artworkUrl ?? firstTrack?.artworkUrl,
        localArtworkUri: firstTrack?.localArtworkUri,
        artworkAsset: pl.artworkAsset ?? firstTrack?.artworkAsset,
        dominantColor: firstTrack?.dominantColor,
        iconName: 'musical-notes',
        iconBg: theme.surfaceElevated,
        onPress: () => router.push(`/playlist/${encodeURIComponent(pl.id)}`),
      });
    }

    items.push({
      key: 'downloads',
      title: 'Downloads',
      iconName: 'cloud-done',
      iconBg: Palette.episodesBg,
      onPress: () => router.push('/downloads'),
    });

    items.push({
      key: 'device',
      title: 'Device Music',
      iconName: 'phone-portrait',
      iconBg: theme.surfaceElevated,
      onPress: () =>
        router.push({ pathname: '/(tabs)/library', params: { filter: 'device' } }),
    });

    for (const t of recentTracks) {
      if (items.length >= 8) break;
      items.push({
        key: `recent-tile-${t.id}`,
        title: t.title,
        artworkUrl: t.artworkUrl,
        localArtworkUri: t.localArtworkUri,
        artworkAsset: t.artworkAsset,
        dominantColor: t.dominantColor,
        iconName: 'musical-note',
        iconBg: theme.surfaceElevated,
        isActive: currentTrack?.id === t.id,
        onPress: () => playTrack(t, recentTracks, 'Jump back in'),
      });
    }

    return items.slice(0, 8);
  }, [playlists, tracksById, recentTracks, theme.surfaceElevated, router, playTrack, currentTrack?.id]);

  const followedArtistsFeed = useMemo(() => {
    if (followedArtists.length === 0) return [];
    const visiblePool = filterVisibleTracks(
      [...Object.values(tracksById), ...discoveryFeed.allTracks, ...recentTracks],
      { explicitContent, hiddenTrackIds, excludeSourceIds: ['radio'] }
    );
    return buildFollowedArtistsFeed(visiblePool, followedArtists, 14);
  }, [
    followedArtists,
    tracksById,
    discoveryFeed.allTracks,
    recentTracks,
    explicitContent,
    hiddenTrackIds,
  ]);

  // Unique featured artists from followed artists + live & local catalog
  const featuredArtists = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        artworkUrl?: string;
        localArtworkUri?: string;
        color?: string;
        isFollowed: boolean;
      }
    >();
    const pool = [...recentTracks, ...discoveryFeed.allTracks, ...localTracks, ...Object.values(tracksById)];
    const followedSet = new Set(followedArtists.map((a) => a.trim().toLowerCase()));

    // First pin artists the user explicitly follows
    for (const followedName of followedArtists) {
      const key = followedName.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      const sample =
        pool.find((t) => t.artist?.trim().toLowerCase() === key) ??
        pool.find((t) => t.artist?.toLowerCase().includes(key));
      map.set(key, {
        id: sample?.artistId || followedName,
        name:
          sample?.artist && sample.artist.trim().toLowerCase() === key
            ? sample.artist
            : followedName,
        artworkUrl: sample?.artworkUrl,
        localArtworkUri: sample?.localArtworkUri,
        color: sample?.dominantColor,
        isFollowed: true,
      });
    }

    for (const t of pool) {
      if (!isMeaningfulArtistName(t.artist)) continue;
      const key = t.artist.trim().toLowerCase();
      if (map.has(key)) continue;
      map.set(key, {
        id: t.artistId || t.artist,
        name: t.artist,
        artworkUrl: t.artworkUrl,
        localArtworkUri: t.localArtworkUri,
        color: t.dominantColor,
        isFollowed: followedSet.has(key),
      });
      if (map.size >= 12) break;
    }
    return Array.from(map.values()).slice(0, 12);
  }, [followedArtists, recentTracks, discoveryFeed.allTracks, localTracks, tracksById]);

  const handleRefresh = async () => {
    await Promise.all([
      rescanDeviceMusic(false),
      offlineOnly ? Promise.resolve() : refreshDiscovery(),
    ]);
  };

  const renderCardShelf = (
    title: string,
    tracks: Track[],
    contextTitle: string,
    showLiveIndicator = false
  ) => {
    if (tracks.length === 0) return null;
    return (
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
          {showLiveIndicator && isLoadingFeed && (
            <ActivityIndicator size="small" color={Palette.brandGreen} />
          )}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalList}
        >
          {tracks.slice(0, 12).map((track) => (
            <PlaylistCard
              key={`${contextTitle}-${track.id}`}
              title={track.title}
              subtitle={track.artist}
              artworkUrl={track.artworkUrl}
              localArtworkUri={track.localArtworkUri}
              artworkAsset={track.artworkAsset}
              dominantColor={track.dominantColor}
              size={isDesktop ? 172 : 150}
              onPress={() => playTrack(track, tracks, contextTitle)}
            />
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderAlbumShelf = (
    title: string,
    albums: typeof relatedAlbums
  ) => {
    if (albums.length === 0) return null;
    return (
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
          {isLoadingFeed && <ActivityIndicator size="small" color={Palette.brandGreen} />}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalList}
        >
          {albums.slice(0, 10).map((album) => (
            <PlaylistCard
              key={`related-album-${album.id}`}
              title={album.title}
              subtitle={
                album.trackCount > 1
                  ? `${album.artist} · ${album.trackCount} tracks`
                  : album.artist
              }
              artworkUrl={album.artworkUrl}
              localArtworkUri={album.localArtworkUri}
              artworkAsset={album.artworkAsset}
              dominantColor={album.dominantColor}
              size={isDesktop ? 172 : 150}
              onPress={() =>
                router.push({
                  pathname: '/album/[id]',
                  params: {
                    id: album.id,
                    title: album.title,
                    artist: album.artist,
                  },
                })
              }
            />
          ))}
        </ScrollView>
      </View>
    );
  };

  const relatedSongsTitle = relatedFeed.seedLabel
    ? `More like ${relatedFeed.seedLabel}`
    : 'Related to your listening';

  const effectiveFilter: HomeFilter = offlineOnly ? 'offline' : activeFilter;
  const showMusic = effectiveFilter === 'all' || effectiveFilter === 'music';
  const showOffline = effectiveFilter === 'all' || effectiveFilter === 'offline';

  const ambientColor =
    currentTrack?.dominantColor || recentTracks[0]?.dominantColor || Palette.brandGreen;
  const ambientTop = hexWithAlpha(
    buildDynamicPlayerGradient(ambientColor, theme.surfaceElevated, theme.backgroundHome).top,
    0.72
  );

  const heroSpotlightTrack =
    currentTrack ??
    followedArtistsFeed[0] ??
    relatedTracks[0] ??
    recommendedTracks[0] ??
    recentTracks[0] ??
    musicTrending[0] ??
    null;

  const heroQueuePool = useMemo(() => {
    const merged = [
      ...followedArtistsFeed,
      ...relatedTracks,
      ...recommendedTracks,
      ...recentTracks,
      ...musicTrending,
    ];
    const seen = new Set<string>();
    return merged.filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [followedArtistsFeed, relatedTracks, recommendedTracks, recentTracks, musicTrending]);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.backgroundHome }]}
      contentContainerStyle={{ paddingBottom: 28 }}
      refreshControl={
        <RefreshControl
          refreshing={isLoadingFeed || isScanningDevice}
          onRefresh={handleRefresh}
          tintColor={Palette.brandGreen}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <LinearGradient
        colors={[ambientTop, theme.backgroundHome]}
        locations={[0, 1]}
        style={{ paddingTop: isDesktop ? Spacing.lg : insets.top + 14, paddingBottom: Spacing.sm }}
      >
        {/* Top Greeting & Quick Shortcuts Bar */}
        {isDesktop ? (
          <View style={styles.desktopGreetingRow}>
            <Text style={[styles.desktopGreetingTitle, { color: theme.text }]} numberOfLines={1}>
              {getGreeting()}
              {profile.isGuest ? '' : `, ${profile.name}`}
            </Text>
          </View>
        ) : (
          <View style={styles.greetingBar}>
            <Pressable
              onPress={openProfileDrawer}
              style={styles.greetingLeft}
              accessibilityLabel="Open profile menu"
            >
              <ProfileAvatar size={36} onPress={openProfileDrawer} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.greetingTitle, { color: theme.text }]} numberOfLines={1}>
                  {getGreeting()}
                  {profile.isGuest ? '' : `, ${profile.name}`}
                </Text>
              </View>
            </Pressable>

            <View style={styles.quickActionsRow}>
              <Pressable
                onPress={() => router.push('/recents' as never)}
                hitSlop={8}
                style={[styles.quickActionBtn, { backgroundColor: theme.surfaceElevated }]}
                accessibilityLabel="Recently played"
              >
                <Ionicons name="time-outline" size={19} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/stats' as never)}
                hitSlop={8}
                style={[styles.quickActionBtn, { backgroundColor: theme.surfaceElevated }]}
                accessibilityLabel="Listening recap"
              >
                <Ionicons name="stats-chart-outline" size={19} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/settings')}
                hitSlop={8}
                style={[styles.quickActionBtn, { backgroundColor: theme.surfaceElevated }]}
                accessibilityLabel="Open settings"
              >
                <Ionicons name="settings-outline" size={19} color={theme.text} />
              </Pressable>
            </View>
          </View>
        )}

        {/* Filter Pills */}
        <View style={styles.topBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillsRow}
          >
            {HOME_FILTERS.map((f) => {
              const active = effectiveFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setActiveFilter(f.id)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? Palette.brandGreen : theme.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      { color: active ? '#121212' : theme.text },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Dynamic Desktop Featured Hero Banner */}
        {isDesktop && showMusic && (
          <DesktopHeroBanner
            spotlightTrack={heroSpotlightTrack}
            queuePool={heroQueuePool}
          />
        )}

        {/* Compact Quick Access Grid */}
        <View style={[styles.quickGrid, isDesktop && { justifyContent: 'flex-start', gap: 12 }]}>
          {quickTiles.slice(0, isDesktop ? 6 : 8).map((tile) => {
            const thumbSize = isDesktop ? 68 : 54;
            return (
              <Pressable
                key={tile.key}
                onPress={tile.onPress}
                style={({
                  hovered,
                  pressed,
                }: {
                  hovered?: boolean;
                  pressed: boolean;
                }) => [
                  styles.quickTile,
                  { backgroundColor: theme.surfaceElevated },
                  isDesktop && {
                    height: 68,
                    width: isWideDesktop ? '32.2%' : '48.8%',
                    borderRadius: Radii.md,
                    borderWidth: 1,
                    borderColor: hovered
                      ? 'rgba(255,255,255,0.16)'
                      : 'rgba(255,255,255,0.05)',
                  },
                  isDesktop && hovered && { backgroundColor: 'rgba(255,255,255,0.12)' },
                  pressed && { opacity: 0.78 },
                ]}
              >
                {tile.isLiked ? (
                  <LinearGradient
                    colors={[Palette.likedGradientStart, Palette.likedGradientEnd]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[styles.quickThumb, { width: thumbSize, height: thumbSize }]}
                  >
                    <Ionicons name="heart" size={20} color="#FFFFFF" />
                  </LinearGradient>
                ) : tile.artworkUrl || tile.localArtworkUri || tile.artworkAsset ? (
                  <TrackArtwork
                    artworkUrl={tile.artworkUrl}
                    localArtworkUri={tile.localArtworkUri}
                    artworkAsset={tile.artworkAsset}
                    dominantColor={tile.dominantColor}
                    size={thumbSize}
                    borderRadius={0}
                  />
                ) : (
                  <View
                    style={[
                      styles.quickThumb,
                      { backgroundColor: tile.iconBg ?? theme.surface, width: thumbSize, height: thumbSize },
                    ]}
                  >
                    <Ionicons name={tile.iconName ?? 'musical-notes'} size={20} color="#FFFFFF" />
                  </View>
                )}

                <View style={styles.quickTitleWrap}>
                  <View style={styles.quickTitleRow}>
                    {tile.isActive && <PlayingEqualizer active isPlaying={isPlaying} />}
                    <Text
                      style={[
                        styles.quickTitle,
                        isDesktop && { fontSize: 14 },
                        { color: tile.isActive ? Palette.brandGreen : theme.text, flexShrink: 1 },
                      ]}
                      numberOfLines={2}
                    >
                      {tile.title}
                    </Text>
                  </View>
                </View>

                {isDesktop && (
                  <View style={styles.quickPlayBubble}>
                    <Ionicons
                      name={tile.isActive && isPlaying ? 'pause' : 'play'}
                      size={14}
                      color="#08080C"
                      style={!(tile.isActive && isPlaying) ? { marginLeft: 1 } : undefined}
                    />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </LinearGradient>

      {/* Loading skeleton while initial remote feed fetches */}
      {!offlineOnly && showMusic && isLoadingFeed && discoveryFeed.allTracks.length === 0 && (
        <HomeFeedSkeleton />
      )}

      {/* Horizontal Shelves */}
      {showMusic && renderCardShelf('Picked for you', recommendedTracks, 'Picked for you')}

      {showMusic &&
        renderCardShelf(
          'From artists you follow',
          followedArtistsFeed,
          'From artists you follow',
          true
        )}

      {showMusic && renderCardShelf(relatedSongsTitle, relatedTracks, 'Related to your listening', true)}

      {showMusic && renderAlbumShelf('Related albums', relatedAlbums)}

      {showMusic && renderCardShelf('Trending Now', musicTrending, 'Trending Now', true)}

      {showMusic && renderCardShelf('Jump back in', recentTracks, 'Jump back in')}

      {showMusic && renderCardShelf('Free & Downloadable (CC)', ccTracks, 'Free Creative Commons')}

      {showOffline && (
        offlinePool.length > 0 ? (
          renderCardShelf('Available Offline', offlinePool, 'Available Offline')
        ) : effectiveFilter === 'offline' ? (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Available Offline</Text>
            <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
              No downloaded or local device tracks yet. Download Creative Commons tracks or import local audio files in Your Library.
            </Text>
          </View>
        ) : null
      )}

      {/* Circular Artists Shelf */}
      {!offlineOnly && showMusic && featuredArtists.length > 0 && (
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Artists for you</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {featuredArtists.map((artist) => (
              <PlaylistCard
                key={artist.id}
                title={artist.name}
                subtitle={artist.isFollowed ? 'Following' : undefined}
                artworkUrl={artist.artworkUrl}
                localArtworkUri={artist.localArtworkUri}
                dominantColor={artist.color}
                size={isDesktop ? 138 : 118}
                circular
                onPress={() =>
                  router.push({
                    pathname: '/artist/[id]',
                    params: { id: artist.id, name: artist.name },
                  })
                }
              />
            ))}
          </ScrollView>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  greetingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    gap: 10,
  },
  greetingLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  greetingTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  desktopGreetingRow: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  desktopGreetingTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 30,
    letterSpacing: -0.7,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    gap: 10,
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  filterPillText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  quickTile: {
    width: '48.8%',
    height: 54,
    borderRadius: Radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  quickThumb: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitleWrap: {
    flex: 1,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  quickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  quickTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    lineHeight: 16,
  },
  quickPlayBubble: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  sectionBlock: {
    marginTop: Spacing.xl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: Spacing.lg,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 21,
    letterSpacing: -0.4,
    paddingHorizontal: Spacing.lg,
  },
  horizontalList: {
    paddingHorizontal: Spacing.lg,
  },
  emptyHint: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    lineHeight: 20,
  },
});

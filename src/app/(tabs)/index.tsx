import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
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
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  buildFollowedArtistsFeed,
  isMeaningfulArtistName,
} from '@/services/recommendations/listeningRecommendations';
import { filterVisibleTracks, searchAllSources } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useRemoteConfigStore } from '@/store/useRemoteConfigStore';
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
  const [hoveredTileColor, setHoveredTileColor] = useState<string | null>(null);

  // "Featured" shelf curated from the admin dashboard (remote config).
  const featured = useRemoteConfigStore((s) => s.config.featured);
  const [featuredTracks, setFeaturedTracks] = useState<Track[]>([]);
  useEffect(() => {
    if (!featured.enabled || offlineOnly) return;
    let cancelled = false;
    searchAllSources(featured.query, false, featured.source, { explicitContent, hiddenTrackIds })
      .then((out) => {
        if (!cancelled) setFeaturedTracks(out.tracks.slice(0, 12));
      })
      .catch(() => {
        if (!cancelled) setFeaturedTracks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [featured.enabled, featured.query, featured.source, offlineOnly, explicitContent, hiddenTrackIds]);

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

  // Up to 8 quick-access tiles (2x4 grid on Desktop, 4x2 on Mobile)
  const quickTiles = useMemo<QuickTileItem[]>(() => {
    const items: QuickTileItem[] = [
      {
        key: 'liked',
        title: 'Liked Songs',
        dominantColor: '#5038A0',
        isLiked: true,
        onPress: () => router.push('/playlist/liked'),
      },
    ];

    for (const pl of playlists.slice(0, 5)) {
      const firstTrack = pl.trackIds[0] ? tracksById[pl.trackIds[0]] : undefined;
      items.push({
        key: `pl-${pl.id}`,
        title: pl.name,
        artworkUrl: pl.artworkUrl ?? firstTrack?.artworkUrl,
        localArtworkUri: firstTrack?.localArtworkUri,
        artworkAsset: pl.artworkAsset ?? firstTrack?.artworkAsset,
        dominantColor: firstTrack?.dominantColor,
        iconName: 'musical-notes',
        iconBg: '#282828',
        onPress: () => router.push(`/playlist/${encodeURIComponent(pl.id)}`),
      });
    }

    if (downloadedTracks.length > 0 || !isDesktop) {
      items.push({
        key: 'downloads',
        title: 'Downloads',
        dominantColor: '#006450',
        iconName: 'arrow-down',
        iconBg: '#006450',
        onPress: () => router.push('/downloads'),
      });
    }

    if (localTracks.length > 0 || !isDesktop) {
      items.push({
        key: 'device',
        title: isDesktop ? 'Local Files' : 'Device Music',
        iconName: isDesktop ? 'folder-open' : 'phone-portrait',
        iconBg: '#282828',
        onPress: () =>
          router.push({ pathname: '/(tabs)/library', params: { filter: 'device' } }),
      });
    }

    const fallbackPool = [...recentTracks, ...recommendedTracks, ...musicTrending];
    const seenIds = new Set<string>();
    for (const t of fallbackPool) {
      if (items.length >= 8) break;
      if (seenIds.has(t.id)) continue;
      seenIds.add(t.id);
      items.push({
        key: `recent-tile-${t.id}`,
        title: t.title,
        artworkUrl: t.artworkUrl,
        localArtworkUri: t.localArtworkUri,
        artworkAsset: t.artworkAsset,
        dominantColor: t.dominantColor,
        iconName: 'musical-note',
        iconBg: '#282828',
        isActive: currentTrack?.id === t.id,
        onPress: () => void playTrack(t, fallbackPool.slice(0, 20), 'Jump back in'),
      });
    }

    return items.slice(0, 8);
  }, [
    playlists,
    tracksById,
    downloadedTracks.length,
    localTracks.length,
    isDesktop,
    recentTracks,
    recommendedTracks,
    musicTrending,
    router,
    playTrack,
    currentTrack?.id,
  ]);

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
    const pool = [
      ...recentTracks,
      ...discoveryFeed.allTracks,
      ...localTracks,
      ...Object.values(tracksById),
    ];
    const followedSet = new Set(followedArtists.map((a) => a.trim().toLowerCase()));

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
    options?: {
      eyebrow?: string;
      showLiveIndicator?: boolean;
      onShowAll?: () => void;
    }
  ) => {
    if (tracks.length === 0) return null;
    const cardSize = isDesktop ? 162 : 150;

    return (
      <View style={[styles.sectionBlock, isDesktop && styles.sectionBlockDesktop]}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeadingCol}>
            {options?.eyebrow ? (
              <Text style={styles.sectionEyebrow}>{options.eyebrow}</Text>
            ) : null}
            <Text
              style={[
                styles.sectionTitle,
                { color: isDesktop ? Palette.white : theme.text },
                isDesktop && styles.sectionTitleDesktop,
              ]}
            >
              {title}
            </Text>
          </View>

          <View style={styles.sectionRightRow}>
            {options?.showLiveIndicator && isLoadingFeed && (
              <ActivityIndicator size="small" color={Palette.brandGreen} />
            )}
            {isDesktop && tracks.length > 4 && (
              <Pressable
                onPress={
                  options?.onShowAll ??
                  (() => void playTrack(tracks[0], tracks, contextTitle))
                }
              >
                {({ hovered }: { hovered?: boolean }) => (
                  <Text
                    style={[
                      styles.showAllText,
                      hovered && { color: Palette.white, textDecorationLine: 'underline' },
                    ]}
                  >
                    Show all
                  </Text>
                )}
              </Pressable>
            )}
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.horizontalList,
            isDesktop && styles.horizontalListDesktop,
          ]}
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
              size={cardSize}
              onPress={() => void playTrack(track, tracks, contextTitle)}
            />
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderAlbumShelf = (title: string, albums: typeof relatedAlbums) => {
    if (albums.length === 0) return null;
    const cardSize = isDesktop ? 162 : 150;

    return (
      <View style={[styles.sectionBlock, isDesktop && styles.sectionBlockDesktop]}>
        <View style={styles.sectionHeaderRow}>
          <Text
            style={[
              styles.sectionTitle,
              { color: isDesktop ? Palette.white : theme.text },
              isDesktop && styles.sectionTitleDesktop,
            ]}
          >
            {title}
          </Text>
          {isLoadingFeed && <ActivityIndicator size="small" color={Palette.brandGreen} />}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.horizontalList,
            isDesktop && styles.horizontalListDesktop,
          ]}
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
              size={cardSize}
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

  const baseHomeBg = isDesktop ? '#121212' : theme.backgroundHome;
  const ambientSeed =
    hoveredTileColor ||
    currentTrack?.dominantColor ||
    recentTracks[0]?.dominantColor ||
    '#342E59';
  const ambientTop = hexWithAlpha(
    buildDynamicPlayerGradient(ambientSeed, '#242424', baseHomeBg).top,
    isDesktop ? 0.36 : 0.72
  );

  const madeForName = profile.name?.trim() || 'You';

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: baseHomeBg }]}
      contentContainerStyle={{ paddingBottom: 32 }}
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
        colors={[ambientTop, baseHomeBg]}
        locations={[0, 1]}
        style={{
          paddingTop: isDesktop ? 16 : insets.top + 14,
          paddingBottom: Spacing.sm,
        }}
      >
        {/* Mobile Greeting Bar (Desktop omits big greeting — minimal Spotify layout) */}
        {!isDesktop && (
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

        {/* Filter Pills (Desktop: white active pill + translucent dark inactive pills) */}
        <View style={[styles.topBar, isDesktop && styles.topBarDesktop]}>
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
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.filterPill,
                    isDesktop
                      ? [
                          styles.filterPillDesktop,
                          active
                            ? { backgroundColor: Palette.white }
                            : {
                                backgroundColor: hovered
                                  ? 'rgba(255,255,255,0.16)'
                                  : 'rgba(255,255,255,0.1)',
                              },
                        ]
                      : {
                          backgroundColor: active
                            ? Palette.brandGreen
                            : theme.surfaceElevated,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      isDesktop
                        ? {
                            color: active ? '#000000' : Palette.white,
                            fontFamily: active ? FontFamily.semiBold : FontFamily.regular,
                          }
                        : { color: active ? '#121212' : theme.text },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Compact Quick Access Grid (Desktop: 2x4 minimal 48px horizontal cards) */}
        <View
          style={[
            styles.quickGrid,
            isDesktop && styles.quickGridDesktop,
          ]}
        >
          {quickTiles.map((tile) => {
            const thumbSize = isDesktop ? 48 : 54;
            return (
              <Pressable
                key={tile.key}
                onPress={tile.onPress}
                onHoverIn={() => {
                  if (isDesktop && tile.dominantColor) {
                    setHoveredTileColor(tile.dominantColor);
                  }
                }}
                onHoverOut={() => {
                  if (isDesktop) {
                    setHoveredTileColor(null);
                  }
                }}
                style={({
                  hovered,
                  pressed,
                }: {
                  hovered?: boolean;
                  pressed: boolean;
                }) => [
                  styles.quickTile,
                  isDesktop
                    ? [
                        styles.quickTileDesktop,
                        {
                          width: isWideDesktop ? '24.1%' : '49%',
                          backgroundColor: hovered
                            ? 'rgba(255,255,255,0.18)'
                            : 'rgba(255,255,255,0.08)',
                        },
                      ]
                    : { backgroundColor: theme.surfaceElevated },
                  pressed && { opacity: 0.82 },
                ]}
              >
                {({ hovered }: { hovered?: boolean }) => (
                  <>
                    {tile.isLiked ? (
                      <LinearGradient
                        colors={['#450AF5', '#8E8FFA', '#C4EFD9']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.quickThumb, { width: thumbSize, height: thumbSize }]}
                      >
                        <Ionicons name="heart" size={18} color="#FFFFFF" />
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
                          {
                            backgroundColor: tile.iconBg ?? theme.surface,
                            width: thumbSize,
                            height: thumbSize,
                          },
                        ]}
                      >
                        <Ionicons
                          name={tile.iconName ?? 'musical-notes'}
                          size={19}
                          color={tile.key === 'downloads' ? Palette.brandGreen : '#FFFFFF'}
                        />
                      </View>
                    )}

                    <View style={styles.quickTitleWrap}>
                      <View style={styles.quickTitleRow}>
                        {tile.isActive && <PlayingEqualizer active isPlaying={isPlaying} />}
                        <Text
                          style={[
                            styles.quickTitle,
                            isDesktop && styles.quickTitleDesktop,
                            {
                              color: tile.isActive
                                ? Palette.brandGreen
                                : isDesktop
                                  ? Palette.white
                                  : theme.text,
                              flexShrink: 1,
                            },
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {tile.title}
                        </Text>
                      </View>
                    </View>

                    {isDesktop && (hovered || (tile.isActive && isPlaying)) && (
                      <View style={styles.quickPlayBubble}>
                        <Ionicons
                          name={tile.isActive && isPlaying ? 'pause' : 'play'}
                          size={15}
                          color="#000000"
                          style={!(tile.isActive && isPlaying) ? { marginLeft: 1.5 } : undefined}
                        />
                      </View>
                    )}
                  </>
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

      {/* Featured (curated from the admin dashboard) */}
      {showMusic &&
        !offlineOnly &&
        featured.enabled &&
        renderCardShelf(featured.title, featuredTracks, featured.title, { eyebrow: 'Featured' })}

      {/* Made For <Name> / Picked For You */}
      {showMusic &&
        renderCardShelf(
          isDesktop ? madeForName : 'Picked for you',
          recommendedTracks,
          isDesktop ? `Made For ${madeForName}` : 'Picked for you',
          isDesktop ? { eyebrow: 'Made For' } : undefined
        )}

      {/* Jump Back In */}
      {showMusic &&
        renderCardShelf('Jump back in', recentTracks, 'Jump back in', {
          onShowAll: () => router.push('/recents' as never),
        })}

      {showMusic &&
        renderCardShelf('From artists you follow', followedArtistsFeed, 'From artists you follow', {
          showLiveIndicator: true,
        })}

      {showMusic &&
        renderCardShelf(relatedSongsTitle, relatedTracks, 'Related to your listening', {
          showLiveIndicator: true,
        })}

      {showMusic && renderAlbumShelf('Related albums', relatedAlbums)}

      {showMusic &&
        renderCardShelf('Trending Now', musicTrending, 'Trending Now', {
          showLiveIndicator: true,
        })}

      {showMusic && renderCardShelf('Free & Downloadable (CC)', ccTracks, 'Free Creative Commons')}

      {showOffline &&
        (offlinePool.length > 0 ? (
          renderCardShelf('Available Offline', offlinePool, 'Available Offline', {
            onShowAll: () => router.push('/downloads'),
          })
        ) : effectiveFilter === 'offline' ? (
          <View style={styles.sectionBlock}>
            <Text
              style={[
                styles.sectionTitle,
                { color: isDesktop ? Palette.white : theme.text },
              ]}
            >
              Available Offline
            </Text>
            <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
              No downloaded or local device tracks yet. Download Creative Commons tracks or import local audio files in Your Library.
            </Text>
          </View>
        ) : null)}

      {/* Circular Artists Shelf */}
      {!offlineOnly && showMusic && featuredArtists.length > 0 && (
        <View style={[styles.sectionBlock, isDesktop && styles.sectionBlockDesktop]}>
          <View style={styles.sectionHeaderRow}>
            <Text
              style={[
                styles.sectionTitle,
                { color: isDesktop ? Palette.white : theme.text },
                isDesktop && styles.sectionTitleDesktop,
              ]}
            >
              Artists for you
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.horizontalList,
              isDesktop && styles.horizontalListDesktop,
            ]}
          >
            {featuredArtists.map((artist) => (
              <PlaylistCard
                key={artist.id}
                title={artist.name}
                subtitle={artist.isFollowed ? 'Following' : 'Artist'}
                artworkUrl={artist.artworkUrl}
                localArtworkUri={artist.localArtworkUri}
                dominantColor={artist.color}
                size={isDesktop ? 150 : 118}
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
  topBarDesktop: {
    paddingHorizontal: 24,
    marginBottom: 14,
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
  filterPillDesktop: {
    paddingHorizontal: 13,
    paddingVertical: 6,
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
  quickGridDesktop: {
    paddingHorizontal: 24,
    justifyContent: 'flex-start',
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
  quickTileDesktop: {
    height: 48,
    borderRadius: 4,
  },
  quickThumb: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitleWrap: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  quickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 5,
  },
  quickTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    lineHeight: 16,
  },
  quickTitleDesktop: {
    fontSize: 13.5,
    lineHeight: 17,
  },
  quickPlayBubble: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
  },
  sectionBlock: {
    marginTop: Spacing.xl,
  },
  sectionBlockDesktop: {
    marginTop: 26,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingRight: 24,
    marginBottom: 8,
  },
  sectionHeadingCol: {
    flex: 1,
    gap: 2,
  },
  sectionEyebrow: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#B3B3B3',
    paddingHorizontal: 24,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 21,
    letterSpacing: -0.4,
    paddingHorizontal: Spacing.lg,
  },
  sectionTitleDesktop: {
    fontSize: 23,
    letterSpacing: -0.5,
    paddingHorizontal: 24,
  },
  sectionRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  showAllText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#B3B3B3',
  },
  horizontalList: {
    paddingHorizontal: Spacing.lg,
  },
  horizontalListDesktop: {
    paddingHorizontal: 12,
  },
  emptyHint: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    lineHeight: 20,
  },
});

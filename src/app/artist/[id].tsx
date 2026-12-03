import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DockedMiniPlayerFooter } from '@/components/DockedMiniPlayerFooter';
import { PlaylistCard } from '@/components/PlaylistCard';
import { PlaylistCollageArtwork } from '@/components/PlaylistCollageArtwork';
import { SongTile } from '@/components/SongTile';
import { TrackArtwork } from '@/components/TrackArtwork';
import { DesktopTrackTable } from '@/components/desktop/DesktopTrackTable';
import { FontFamily, Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { isMeaningfulAlbumName } from '@/services/recommendations/listeningRecommendations';
import { filterVisibleTracks, searchAllSources } from '@/services/sources/sourceRegistry';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';

function safeDecodeParam(value?: string): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function ArtistScreen() {
  const { id, name: paramName } = useLocalSearchParams<{ id: string; name?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const explicitContent = useSettingsStore((s) => s.settings.explicitContent);

  const decodedId = safeDecodeParam(id);
  const decodedName = safeDecodeParam(paramName);

  const tracksById = useLibraryStore((s) => s.tracksById);
  const playCountsByTrackId = useLibraryStore((s) => s.playCountsByTrackId);
  const hiddenTrackIds = useLibraryStore((s) => s.hiddenTrackIds);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const toggleFollowArtist = useLibraryStore((s) => s.toggleFollowArtist);
  const registerTracks = useLibraryStore((s) => s.registerTracks);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  const [resolvedArtist, setResolvedArtist] = useState<string | null>(null);
  const [fetchedTracks, setFetchedTracks] = useState<Track[]>([]);
  const [showAllTracks, setShowAllTracks] = useState(false);

  const cachedMatches = useMemo(() => {
    const all = Object.values(tracksById);
    return filterVisibleTracks(
      all.filter(
        (t) =>
          t.artistId === decodedId ||
          (decodedName && t.artist.toLowerCase() === decodedName.toLowerCase()) ||
          t.artist.toLowerCase() === decodedId.toLowerCase()
      ),
      { explicitContent, hiddenTrackIds }
    );
  }, [tracksById, decodedId, decodedName, explicitContent, hiddenTrackIds]);

  const artistName =
    decodedName || cachedMatches[0]?.artist || (decodedId.includes(':') ? 'Artist' : decodedId) || 'Artist';
  const following = followedArtists.some(
    (a) => a.toLowerCase() === artistName.toLowerCase()
  );
  const shouldFetch = !offlineOnly && Boolean(artistName) && artistName !== 'Artist';
  const loading = shouldFetch && resolvedArtist !== artistName;

  useEffect(() => {
    if (!shouldFetch) return;
    let cancelled = false;
    searchAllSources(artistName, false, 'all', { explicitContent, hiddenTrackIds })
      .then((out) => {
        if (!cancelled) {
          const filtered = out.tracks.filter(
            (t) =>
              t.artist.toLowerCase().includes(artistName.toLowerCase()) ||
              artistName.toLowerCase().includes(t.artist.toLowerCase())
          );
          if (filtered.length > 0) {
            registerTracks(filtered);
            setFetchedTracks(filtered);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setResolvedArtist(artistName);
      });
    return () => {
      cancelled = true;
    };
  }, [shouldFetch, artistName, explicitContent, hiddenTrackIds, registerTracks]);

  const artistTracks = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of [...cachedMatches, ...fetchedTracks]) {
      map.set(t.id, t);
    }
    return Array.from(map.values());
  }, [cachedMatches, fetchedTracks]);

  const popularTracks = useMemo(() => {
    return [...artistTracks].sort((a, b) => {
      const aPlays = playCountsByTrackId[a.id] ?? 0;
      const bPlays = playCountsByTrackId[b.id] ?? 0;
      if (aPlays !== bPlays) return bPlays - aPlays;

      const aSource = a.sourceId === 'custom' ? 2 : a.sourceId === 'local' ? 1 : 0;
      const bSource = b.sourceId === 'custom' ? 2 : b.sourceId === 'local' ? 1 : 0;
      if (aSource !== bSource) return bSource - aSource;

      const aArt = a.localArtworkUri || a.artworkUrl ? 1 : 0;
      const bArt = b.localArtworkUri || b.artworkUrl ? 1 : 0;
      if (aArt !== bArt) return bArt - aArt;

      return (b.year ?? 0) - (a.year ?? 0);
    });
  }, [artistTracks, playCountsByTrackId]);

  const displayedPopularTracks = useMemo(
    () => (showAllTracks ? popularTracks : popularTracks.slice(0, 5)),
    [popularTracks, showAllTracks]
  );

  const artistAlbums = useMemo(() => {
    const map = new Map<
      string,
      { id: string; title: string; artworkUrl?: string; tracks: Track[]; year?: number; isCollection?: boolean }
    >();
    for (const t of popularTracks) {
      if (!isMeaningfulAlbumName(t.album)) continue;
      const title = t.album!.trim();
      const key = t.albumId || title.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(t);
        if (!existing.artworkUrl && (t.localArtworkUri || t.artworkUrl)) {
          existing.artworkUrl = t.localArtworkUri || t.artworkUrl;
        }
        if (!existing.year && t.year) existing.year = t.year;
      } else {
        map.set(key, {
          id: key,
          title,
          artworkUrl: t.localArtworkUri || t.artworkUrl,
          tracks: [t],
          year: t.year,
        });
      }
    }

    const explicitAlbums = Array.from(map.values()).sort(
      (a, b) => b.tracks.length - a.tracks.length || (b.year ?? 0) - (a.year ?? 0)
    );

    if (explicitAlbums.length > 0) {
      return explicitAlbums;
    }

    if (popularTracks.length >= 2 && artistName && artistName !== 'Artist') {
      return [
        {
          id: `collection:${encodeURIComponent(artistName)}`,
          title: `${artistName} Collection`,
          artworkUrl: popularTracks[0]?.localArtworkUri || popularTracks[0]?.artworkUrl,
          tracks: popularTracks,
          year: popularTracks[0]?.year,
          isCollection: true,
        },
      ];
    }

    return [];
  }, [popularTracks, artistName]);

  const heroTrack = popularTracks[0] ?? artistTracks[0];
  const isArtistPlaying = isPlaying && popularTracks.some((t) => t.id === currentTrack?.id);

  const handleShufflePlay = () => {
    if (popularTracks.length === 0) return;
    if (!shuffle) toggleShuffle();
    const randomIndex = Math.floor(Math.random() * popularTracks.length);
    void playTrack(popularTracks[randomIndex], popularTracks, artistName);
  };

  if (isDesktop) {
    const heroGradTop = buildDynamicPlayerGradient(
      heroTrack?.dominantColor || '#404040',
      '#303030',
      '#121212'
    ).top;
    const heroTitleSize = artistName.length > 22 ? 44 : 64;

    return (
      <View style={[styles.root, { backgroundColor: '#121212' }]}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 36 }}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient
            colors={[heroGradTop, 'rgba(26,26,26,0.9)', '#121212']}
            locations={[0, 0.62, 1]}
            style={styles.desktopHeroGrad}
          >
            <View style={styles.desktopHeroRow}>
              <View style={Shadows.artwork}>
                <TrackArtwork
                  artworkUrl={heroTrack?.artworkUrl}
                  localArtworkUri={heroTrack?.localArtworkUri}
                  dominantColor={heroTrack?.dominantColor}
                  size={184}
                  circular
                />
              </View>

              <View style={styles.desktopHeroMeta}>
                <Text style={styles.desktopEyebrow}>Artist</Text>
                <Text
                  style={[
                    styles.desktopHeroTitle,
                    { fontSize: heroTitleSize, lineHeight: heroTitleSize + 8 },
                  ]}
                  numberOfLines={2}
                >
                  {artistName}
                </Text>
                <Text style={styles.desktopStatsMuted}>
                  {artistTracks.length} {artistTracks.length === 1 ? 'track' : 'tracks'} in catalog
                </Text>
              </View>
            </View>

            <View style={styles.desktopActionRow}>
              <Pressable
                onPress={() =>
                  isArtistPlaying
                    ? void togglePlayPause()
                    : popularTracks[0] && void playTrack(popularTracks[0], popularTracks, artistName)
                }
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.playCircle,
                  hovered && { transform: [{ scale: 1.04 }], backgroundColor: '#3BE477' },
                  pressed && { opacity: 0.9 },
                ]}
              >
                <Ionicons
                  name={isArtistPlaying ? 'pause' : 'play'}
                  size={26}
                  color="#000000"
                  style={!isArtistPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>

              <Pressable onPress={handleShufflePlay} hitSlop={8}>
                <Ionicons
                  name="shuffle"
                  size={26}
                  color={shuffle ? Palette.brandGreen : '#B3B3B3'}
                />
              </Pressable>

              <Pressable
                onPress={() => void toggleFollowArtist(artistName)}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopFollowPill,
                  hovered && { borderColor: Palette.white },
                ]}
              >
                <Text style={styles.desktopFollowPillText}>
                  {following ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            </View>
          </LinearGradient>

          <View style={styles.desktopSectionHeader}>
            <Text style={styles.desktopSectionTitle}>Popular</Text>
            {loading && <ActivityIndicator size="small" color={Palette.brandGreen} />}
          </View>

          {popularTracks.length === 0 && !loading ? (
            <Text style={[styles.emptyText, { color: '#B3B3B3' }]}>
              No tracks found for {artistName}.
            </Text>
          ) : (
            <>
              <DesktopTrackTable
                tracks={displayedPopularTracks}
                contextTitle={artistName}
                showHeader={false}
                showMetaColumn
                metaColumnHeader="Source"
                onPlayTrack={(track) => void playTrack(track, popularTracks, artistName)}
              />

              {popularTracks.length > 5 && (
                <Pressable
                  onPress={() => setShowAllTracks((prev) => !prev)}
                  style={styles.desktopSeeMoreBtn}
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Text
                      style={[
                        styles.desktopSeeMoreText,
                        hovered && { color: Palette.white },
                      ]}
                    >
                      {showAllTracks ? 'Show less' : 'See more'}
                    </Text>
                  )}
                </Pressable>
              )}
            </>
          )}

          {artistAlbums.length > 0 && (
            <View style={{ marginTop: 28 }}>
              <Text style={[styles.desktopSectionTitle, { paddingHorizontal: 24, marginBottom: 12 }]}>
                Discography
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 14 }}
              >
                {artistAlbums.map((alb) => (
                  <PlaylistCard
                    key={alb.id}
                    title={alb.title}
                    subtitle={
                      alb.isCollection
                        ? `${alb.tracks.length} tracks • Collection`
                        : `${alb.year ?? 'Release'} • Album`
                    }
                    artworkUrl={alb.artworkUrl}
                    size={156}
                    onPress={() =>
                      router.push({
                        pathname: '/album/[id]',
                        params: { id: alb.id, title: alb.title, artist: artistName },
                      })
                    }
                  />
                ))}
              </ScrollView>
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[heroTrack?.dominantColor || theme.surfaceElevated, theme.background]}
          style={[styles.hero, { paddingTop: insets.top + 8 }]}
        >
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={Palette.white} />
          </Pressable>

          <View style={styles.avatarRow}>
            <TrackArtwork
              artworkUrl={heroTrack?.artworkUrl}
              localArtworkUri={heroTrack?.localArtworkUri}
              dominantColor={heroTrack?.dominantColor}
              size={136}
              circular
            />
          </View>

          <Text style={styles.name}>{artistName}</Text>
          <Text style={styles.followers}>
            {artistTracks.length} track{artistTracks.length === 1 ? '' : 's'} available
          </Text>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => toggleFollowArtist(artistName)}
              style={[
                styles.followBtn,
                following && {
                  borderColor: Palette.brandGreen,
                  backgroundColor: 'rgba(29,185,84,0.16)',
                },
              ]}
            >
              <Text style={[styles.followText, following && { color: Palette.brandGreen }]}>
                {following ? 'Following' : 'Follow'}
              </Text>
            </Pressable>

            <View style={styles.playControlsRow}>
              <Pressable
                onPress={handleShufflePlay}
                disabled={popularTracks.length === 0}
                style={({ pressed }) => [
                  styles.shuffleBtn,
                  pressed && { opacity: 0.7 },
                ]}
                accessibilityLabel={`Shuffle ${artistName}`}
              >
                <Ionicons
                  name="shuffle"
                  size={22}
                  color={shuffle ? Palette.brandGreen : Palette.mutedText}
                />
              </Pressable>

              <Pressable
                onPress={() =>
                  isArtistPlaying
                    ? togglePlayPause()
                    : popularTracks[0] && playTrack(popularTracks[0], popularTracks, artistName)
                }
                style={styles.playCircle}
              >
                <Ionicons
                  name={isArtistPlaying ? 'pause' : 'play'}
                  size={26}
                  color="#121212"
                  style={!isArtistPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Popular</Text>
          {loading && <ActivityIndicator size="small" color={Palette.brandGreen} />}
        </View>

        {popularTracks.length === 0 && !loading ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No tracks found for {artistName}.
          </Text>
        ) : (
          <>
            {displayedPopularTracks.map((t, index) => (
              <SongTile
                key={t.id}
                track={t}
                indexNumber={index + 1}
                isActive={currentTrack?.id === t.id}
                showSourceBadge
                showDownloadAction
                onPress={() => playTrack(t, popularTracks, artistName)}
                onMorePress={() =>
                  router.push({ pathname: '/track-options', params: { trackId: t.id } })
                }
              />
            ))}

            {popularTracks.length > 5 && (
              <Pressable
                onPress={() => setShowAllTracks((prev) => !prev)}
                style={({ pressed }) => [
                  styles.seeAllBtn,
                  { borderColor: theme.border },
                  pressed && { opacity: 0.72 },
                ]}
              >
                <Text style={[styles.seeAllText, { color: theme.text }]}>
                  {showAllTracks ? 'Show less' : `See all ${popularTracks.length} tracks`}
                </Text>
              </Pressable>
            )}
          </>
        )}

        {artistAlbums.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: Spacing.lg }]}>
              Albums
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: Spacing.lg }}
            >
              {artistAlbums.map((alb) => (
                <Pressable
                  key={alb.id}
                  onPress={() =>
                    router.push({
                      pathname: '/album/[id]',
                      params: { id: alb.id, title: alb.title, artist: artistName },
                    })
                  }
                  style={({ pressed }) => [
                    styles.albumCard,
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <PlaylistCollageArtwork
                    tracks={alb.tracks}
                    fallbackArtworkUrl={alb.artworkUrl}
                    size={140}
                    borderRadius={8}
                  />
                  <Text style={[styles.albumTitle, { color: theme.text }]} numberOfLines={2}>
                    {alb.title}
                  </Text>
                  <Text style={[styles.albumSubtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                    {alb.isCollection
                      ? `${alb.tracks.length} tracks · Collection`
                      : `${alb.year ?? 'Release'} · ${alb.tracks.length} ${alb.tracks.length === 1 ? 'track' : 'tracks'}`}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
      </ScrollView>

      <DockedMiniPlayerFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  desktopHeroGrad: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 18,
  },
  desktopHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 24,
    paddingBottom: 24,
  },
  desktopHeroMeta: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  desktopEyebrow: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: Palette.white,
  },
  desktopHeroTitle: {
    fontFamily: FontFamily.bold,
    color: Palette.white,
    letterSpacing: -1.6,
  },
  desktopStatsMuted: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 2,
  },
  desktopActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
    paddingVertical: 10,
  },
  desktopFollowPill: {
    paddingHorizontal: 16,
    height: 32,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: '#727272',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopFollowPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  desktopSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 12,
    marginBottom: 8,
  },
  desktopSectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
    letterSpacing: -0.4,
  },
  desktopSeeMoreBtn: {
    alignSelf: 'flex-start',
    marginLeft: 40,
    marginTop: 10,
    paddingVertical: 4,
  },
  desktopSeeMoreText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#B3B3B3',
  },

  hero: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  backBtn: {
    width: 34,
    height: 34,
    justifyContent: 'center',
  },
  avatarRow: {
    alignItems: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  name: {
    fontFamily: FontFamily.bold,
    fontSize: 30,
    color: Palette.white,
    letterSpacing: -0.6,
  },
  followers: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Palette.mutedText,
    marginTop: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
  },
  followBtn: {
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  followText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  playCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  shuffleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seeAllBtn: {
    alignSelf: 'flex-start',
    marginLeft: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  seeAllText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  albumCard: {
    width: 140,
    marginRight: Spacing.md,
  },
  albumTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    marginTop: Spacing.sm,
    lineHeight: 18,
  },
  albumSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: Spacing.lg,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  emptyText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
});

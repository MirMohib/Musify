import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DockedMiniPlayerFooter } from '@/components/DockedMiniPlayerFooter';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import { formatBytes, getSourceLabel, hexWithAlpha } from '@/utils/format';
import { buildListeningRecap, formatListeningTime } from '@/utils/listeningStats';

export default function ListeningStatsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const profile = useSettingsStore((s) => s.profile);
  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const recentlyPlayedIds = useLibraryStore((s) => s.recentlyPlayedIds);
  const playCountsByTrackId = useLibraryStore((s) => s.playCountsByTrackId);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const downloads = useDownloadStore((s) => s.downloads);
  const totalBytesUsed = useDownloadStore((s) => s.totalBytesUsed);

  const stats = useMemo(
    () =>
      buildListeningRecap({
        tracksById,
        playCountsByTrackId,
        recentlyPlayedIds,
        likedTrackIds,
        playlists,
        downloads,
      }),
    [tracksById, playCountsByTrackId, recentlyPlayedIds, likedTrackIds, playlists, downloads]
  );

  const topTracksQueue = useMemo(
    () => stats.topTracks.map((item) => item.track),
    [stats.topTracks]
  );

  const cards = [
    {
      label: 'Total Plays',
      value: String(stats.totalPlays),
      sub:
        stats.totalListeningMs > 0
          ? `${formatListeningTime(stats.totalListeningMs)} listened`
          : 'No playback yet',
      icon: 'play-circle-outline' as const,
      onPress: () => router.push('/recents' as never),
    },
    {
      label: 'Liked Songs',
      value: String(stats.likedCount),
      sub: 'Saved to Favorites',
      icon: 'heart-outline' as const,
      onPress: () => router.push('/(tabs)/library'),
    },
    {
      label: 'Playlists',
      value: String(stats.playlistsCount),
      sub: `${stats.uniqueArtistsCount} ${stats.uniqueArtistsCount === 1 ? 'artist' : 'artists'} played`,
      icon: 'musical-notes-outline' as const,
      onPress: () => router.push('/(tabs)/library'),
    },
    {
      label: 'Offline Audio',
      value: String(stats.completedDownloads + stats.deviceTracksCount),
      sub: `${formatBytes(totalBytesUsed)} cached · ${stats.deviceTracksCount} device`,
      icon: 'cloud-offline-outline' as const,
      onPress: () => router.push('/downloads'),
    },
  ];

  const spotlightTrack = stats.topTracks[0];
  const spotlightArtist = stats.topArtists[0];

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: isDesktop ? '#121212' : theme.background,
          paddingTop: isDesktop ? 24 : insets.top + 8,
        },
      ]}
    >
      {!isDesktop && (
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Listening Recap</Text>
          <View style={{ width: 24 }} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {isDesktop && <Text style={styles.desktopPageTitle}>Listening Recap</Text>}
        {/* Hero Listening Recap Banner */}
        <LinearGradient
          colors={['#17472C', '#14241B', theme.surfaceElevated]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.recapCard}
        >
          <View style={styles.recapTopRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.recapEyebrow}>PERSONAL RECAP</Text>
              <Text style={styles.recapTitle} numberOfLines={1}>
                {profile.name}&apos;s Highlights
              </Text>
              <Text style={styles.recapSub}>
                {stats.totalPlays > 0
                  ? `${formatListeningTime(stats.totalListeningMs)} listened · ${stats.totalPlays} plays across ${stats.uniqueArtistsCount} artists`
                  : 'Play songs to build your personalized Listening Recap.'}
              </Text>
            </View>
            {spotlightTrack && (
              <TrackArtwork
                artworkUrl={spotlightTrack.track.artworkUrl}
                localArtworkUri={spotlightTrack.track.localArtworkUri}
                artworkAsset={spotlightTrack.track.artworkAsset}
                dominantColor={spotlightTrack.track.dominantColor}
                size={68}
                borderRadius={Radii.lg}
              />
            )}
          </View>

          {spotlightTrack && (
            <View style={styles.recapFooterRow}>
              <View style={styles.recapSpotlightPills}>
                {spotlightArtist && (
                  <View style={styles.spotlightChip}>
                    <Text style={styles.spotlightChipText} numberOfLines={1}>
                      #1 Artist: {spotlightArtist.artist}
                    </Text>
                  </View>
                )}
                <View style={styles.spotlightChip}>
                  <Text style={styles.spotlightChipText} numberOfLines={1}>
                    #1 Song: {spotlightTrack.track.title}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  playTrack(spotlightTrack.track, topTracksQueue, 'Your Top Songs')
                }
                style={styles.playRecapBtn}
                accessibilityLabel="Play top songs mix"
              >
                <Ionicons name="play" size={16} color="#121212" />
                <Text style={styles.playRecapText}>Play Top</Text>
              </Pressable>
            </View>
          )}
        </LinearGradient>

        {/* 2x2 Summary Cards */}
        <View style={styles.grid}>
          {cards.map((card) => (
            <Pressable
              key={card.label}
              onPress={card.onPress}
              style={[styles.statCard, { backgroundColor: theme.surfaceElevated }]}
            >
              <View style={styles.statTopRow}>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                  {card.label}
                </Text>
                <Ionicons name={card.icon} size={18} color={Palette.brandGreen} />
              </View>
              <Text style={[styles.statValue, { color: theme.text }]}>{card.value}</Text>
              <Text style={[styles.statSub, { color: theme.textSecondary }]} numberOfLines={1}>
                {card.sub}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Top Songs */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surfaceElevated }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Top Tracks</Text>
            {stats.recentCount > 0 && (
              <Pressable onPress={() => router.push('/recents' as never)} hitSlop={8}>
                <Text style={styles.linkText}>See recents</Text>
              </Pressable>
            )}
          </View>

          {stats.topTracks.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Play tracks to rank your most-replayed songs here.
            </Text>
          ) : (
            stats.topTracks.map(({ track, plays }, index) => (
              <Pressable
                key={track.id}
                onPress={() => playTrack(track, topTracksQueue, 'Your Top Songs')}
                style={[
                  styles.listRow,
                  index < stats.topTracks.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.rankNum, { color: Palette.brandGreen }]}>
                  {index + 1}
                </Text>
                <TrackArtwork
                  artworkUrl={track.artworkUrl}
                  localArtworkUri={track.localArtworkUri}
                  artworkAsset={track.artworkAsset}
                  dominantColor={track.dominantColor}
                  size={42}
                  borderRadius={4}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {track.artist} · {plays} {plays === 1 ? 'play' : 'plays'}
                  </Text>
                </View>
                <Ionicons name="play-circle-outline" size={20} color={Palette.brandGreen} />
              </Pressable>
            ))
          )}
        </View>

        {/* Top Artists */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surfaceElevated }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Top Artists</Text>

          {stats.topArtists.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Play some tracks to see your most-listened artists here.
            </Text>
          ) : (
            stats.topArtists.map((item, index) => (
              <Pressable
                key={item.artist}
                onPress={() => router.push(`/artist/${encodeURIComponent(item.artist)}`)}
                style={[
                  styles.listRow,
                  index < stats.topArtists.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.rankNum, { color: Palette.brandGreen }]}>
                  {index + 1}
                </Text>
                <TrackArtwork
                  artworkUrl={item.artworkUrl}
                  localArtworkUri={item.localArtworkUri}
                  dominantColor={item.dominantColor}
                  size={40}
                  borderRadius={20}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                    {item.artist}
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                    {item.plays} {item.plays === 1 ? 'play' : 'plays'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </Pressable>
            ))
          )}
        </View>

        {/* Top Genres (when metadata exists) */}
        {stats.topGenres.length > 0 && (
          <View style={[styles.sectionCard, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Top Genres</Text>
            {stats.topGenres.map((item) => (
              <View key={item.genre} style={styles.sourceItem}>
                <View style={styles.sourceTop}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>{item.genre}</Text>
                  <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                    {item.plays} {item.plays === 1 ? 'play' : 'plays'} · {item.sharePct}%
                  </Text>
                </View>
                <View
                  style={[
                    styles.barTrack,
                    { backgroundColor: hexWithAlpha(theme.text, 0.1) },
                  ]}
                >
                  <View
                    style={[
                      styles.barFill,
                      { width: `${item.sharePct}%`, backgroundColor: Palette.brandGreen },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Playback by Source */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surfaceElevated }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {stats.isRecentBreakdown ? 'Recent Playback by Source' : 'Indexed Library by Source'}
          </Text>

          {stats.topSources.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No indexed sources yet. Search or scan device audio to get started.
            </Text>
          ) : (
            stats.topSources.map(({ sourceId, count, sharePct }) => {
              const widthPct = Math.max(8, Math.round((count / stats.maxSourceCount) * 100));
              return (
                <View key={sourceId} style={styles.sourceItem}>
                  <View style={styles.sourceTop}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {getSourceLabel(sourceId)}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                      {count} {count === 1 ? 'track' : 'tracks'} · {sharePct}%
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: hexWithAlpha(theme.text, 0.1) },
                    ]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        { width: `${widthPct}%`, backgroundColor: Palette.brandGreen },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <DockedMiniPlayerFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
  },
  content: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 28,
    gap: Spacing.lg,
  },
  contentDesktop: {
    width: '100%',
    maxWidth: 840,
    alignSelf: 'center',
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  desktopPageTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 32,
    letterSpacing: -0.8,
    color: Palette.white,
    marginBottom: 4,
  },
  recapCard: {
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  recapTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  recapEyebrow: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: Palette.brandGreen,
  },
  recapTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.white,
  },
  recapSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.8)',
  },
  recapFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  recapSpotlightPills: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  spotlightChip: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    maxWidth: '100%',
  },
  spotlightChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: Palette.white,
  },
  playRecapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.brandGreen,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  playRecapText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#121212',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: 6,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
  },
  statValue: {
    fontFamily: FontFamily.bold,
    fontSize: 26,
    letterSpacing: -0.4,
  },
  statSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
  },
  sectionCard: {
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
  linkText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.brandGreen,
  },
  emptyText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 19,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  rankNum: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    width: 20,
    textAlign: 'center',
  },
  rowTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
  },
  rowSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    marginTop: 1,
  },
  sourceItem: {
    gap: 6,
  },
  sourceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: 6,
    borderRadius: 3,
  },
});

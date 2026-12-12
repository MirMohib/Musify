import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { SongListSkeleton } from '@/components/SkeletonLoader';
import { SongTile } from '@/components/SongTile';
import { TrackArtwork } from '@/components/TrackArtwork';
import { BROWSE_GENRES, type BrowseGenre } from '@/data/seedCatalog';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { findArtistSearchMatches } from '@/services/recommendations/listeningRecommendations';
import { logSearch } from '@/services/analytics/eventLogger';
import { customApiSourceProvider } from '@/services/sources/customApiSource';
import { isTrackDownloadable, searchAllSources } from '@/services/sources/sourceRegistry';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { MusicSourceId, Track } from '@/types/music';
import { getSourceLabel } from '@/utils/format';

const SOURCE_FILTERS: { id: MusicSourceId | 'all'; label: string }[] = [
  { id: 'all', label: 'All Sources' },
  { id: 'custom', label: 'Custom' },
  { id: 'audius', label: 'Audius' },
  { id: 'hearthis', label: 'HearThis' },
  { id: 'archive', label: 'Archive' },
  { id: 'local', label: 'Device' },
];

const DISCOVER_TAGS = [
  { id: 'tag-electronic', tag: '#electronic', query: 'electronic', color: Palette.genrePop },
  { id: 'tag-ambient', tag: '#ambient', query: 'ambient', color: Palette.genreNews },
  { id: 'tag-lofi', tag: '#lofi', query: 'lofi', color: Palette.genrePodcasts },
  { id: 'tag-jazz', tag: '#jazz', query: 'jazz', color: Palette.genreComedy },
  { id: 'tag-indie', tag: '#indie', query: 'indie', color: Palette.genreIndie },
];

function GenreCard({
  genre,
  artworkUrl,
  isDesktop = false,
  onPress,
}: {
  genre: BrowseGenre;
  artworkUrl?: string;
  isDesktop?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.genreCard,
        { backgroundColor: genre.color },
        isDesktop && styles.genreCardDesktop,
        pressed && { opacity: 0.82 },
      ]}
    >
      <Text style={styles.genreTitle} numberOfLines={2}>
        {genre.title}
      </Text>

      <View style={styles.genreTiltedBox}>
        {artworkUrl ? (
          <Image
            source={{ uri: artworkUrl }}
            style={styles.genreTiltedImg}
            contentFit="cover"
          />
        ) : genre.artworkAsset ? (
          <Image
            source={genre.artworkAsset}
            style={styles.genreTiltedImg}
            contentFit="cover"
          />
        ) : (
          <View style={styles.genreTiltedPlaceholder}>
            <Ionicons name="musical-notes" size={24} color="rgba(255,255,255,0.85)" />
          </View>
        )}
      </View>
    </Pressable>
  );
}

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const explicitContent = useSettingsStore((s) => s.settings.explicitContent);
  const openProfileDrawer = useSettingsStore((s) => s.openProfileDrawer);

  const discoveryFeed = useLibraryStore((s) => s.discoveryFeed);
  const tracksById = useLibraryStore((s) => s.tracksById);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const toggleFollowArtist = useLibraryStore((s) => s.toggleFollowArtist);
  const hiddenTrackIds = useLibraryStore((s) => s.hiddenTrackIds);
  const recentSearches = useLibraryStore((s) => s.recentSearches);
  const addRecentSearch = useLibraryStore((s) => s.addRecentSearch);
  const clearRecentSearches = useLibraryStore((s) => s.clearRecentSearches);
  const registerTracks = useLibraryStore((s) => s.registerTracks);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const downloads = useDownloadStore((s) => s.downloads);
  const downloadTrack = useDownloadStore((s) => s.downloadTrack);
  const desktopSearchQuery = useDesktopUiStore((s) => s.desktopSearchQuery);
  const setDesktopSearchQuery = useDesktopUiStore((s) => s.setDesktopSearchQuery);

  const [isSearching, setIsSearching] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<MusicSourceId | 'all'>('all');
  const [downloadableOnly, setDownloadableOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<Track[]>([]);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);

  const effectiveQuery = isDesktop ? desktopSearchQuery : query;
  const effectiveIsSearching = isDesktop ? effectiveQuery.trim().length > 0 : isSearching;

  const visibleResults = useMemo(
    () => (downloadableOnly ? results.filter((t) => isTrackDownloadable(t)) : results),
    [results, downloadableOnly]
  );

  const matchedArtists = useMemo(
    () => findArtistSearchMatches(visibleResults, effectiveQuery, followedArtists, 3),
    [visibleResults, effectiveQuery, followedArtists]
  );

  const artworkPool = useMemo(() => {
    const combined = [...discoveryFeed.allTracks, ...Object.values(tracksById)];
    return combined.filter((t) => Boolean(t.localArtworkUri || t.artworkUrl));
  }, [discoveryFeed.allTracks, tracksById]);

  useEffect(() => {
    if (!effectiveIsSearching) return;
    const trimmed = effectiveQuery.trim();
    if (!trimmed) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const out = await searchAllSources(trimmed, offlineOnly, sourceFilter, {
          explicitContent,
          hiddenTrackIds,
        });
        if (!cancelled) {
          registerTracks(out.tracks);
          setResults(out.tracks);
          if (!offlineOnly && sourceFilter === 'all') {
            logSearch(trimmed, out.tracks.length);
          }
          setSourceErrors(out.errors.map((e) => `${e.sourceId}: ${e.message}`));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 340);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    effectiveQuery,
    sourceFilter,
    effectiveIsSearching,
    offlineOnly,
    explicitContent,
    hiddenTrackIds,
    registerTracks,
  ]);

  const handleQueryChange = (text: string) => {
    if (isDesktop) {
      setDesktopSearchQuery(text);
    } else {
      setQuery(text);
    }
    if (!text.trim()) {
      setResults([]);
      setSourceErrors([]);
    }
  };

  const handleOpenQuery = (q: string, filter: MusicSourceId | 'all' = 'all') => {
    setSourceFilter(filter);
    if (isDesktop) {
      setDesktopSearchQuery(q);
    } else {
      setIsSearching(true);
      setQuery(q);
    }
  };

  const handleTrackPress = useCallback(
    async (track: Track) => {
      await addRecentSearch({
        id: `track:${track.id}`,
        query: effectiveQuery.trim() || track.title,
        kind: 'track',
        title: track.title,
        subtitle: `Song · ${track.artist}`,
        artworkUrl: track.artworkUrl,
      });
      await playTrack(
        track,
        visibleResults.length > 0 ? visibleResults : [track],
        effectiveQuery.trim() || 'Search'
      );
    },
    [addRecentSearch, playTrack, effectiveQuery, visibleResults]
  );

  const handleDownload = useCallback(
    async (track: Track) => {
      try {
        await downloadTrack(track);
      } catch (err) {
        Alert.alert(
          'Download Unavailable',
          err instanceof Error ? err.message : 'Unable to download.'
        );
      }
    },
    [downloadTrack]
  );

  const renderSearchItem = useCallback(
    ({ item }: { item: Track }) => (
      <SongTile
        track={item}
        isActive={currentTrack?.id === item.id}
        showSourceBadge
        showDownloadAction
        downloadRecord={downloads[item.id]}
        onPress={() => handleTrackPress(item)}
        onDownloadPress={() => handleDownload(item)}
        onMorePress={() =>
          router.push({ pathname: '/track-options', params: { trackId: item.id } })
        }
      />
    ),
    [currentTrack?.id, downloads, handleDownload, handleTrackPress, router]
  );

  const keyExtractor = useCallback((item: Track) => item.id, []);

  if (effectiveIsSearching) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: isDesktop ? '#121212' : theme.background,
            paddingTop: isDesktop ? 10 : insets.top,
          },
        ]}
      >
        {!isDesktop && (
          <View style={styles.activeHeader}>
            <View
              style={[
                styles.activeInputWrap,
                { backgroundColor: theme.surfaceElevated },
              ]}
            >
              <Ionicons
                name="search"
                size={16}
                color={inputFocused ? Palette.brandGreen : theme.textSecondary}
              />
              <TextInput
                value={query}
                onChangeText={handleQueryChange}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder="What do you want to listen to?"
                placeholderTextColor={theme.textSecondary}
                autoFocus
                returnKeyType="search"
                style={[styles.activeInput, { color: theme.text }]}
              />
              {query.length > 0 && (
                <Pressable onPress={() => handleQueryChange('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={17} color={theme.textSecondary} />
                </Pressable>
              )}
            </View>
            <Pressable
              onPress={() => {
                setQuery('');
                setResults([]);
                setIsSearching(false);
              }}
              hitSlop={8}
            >
              <Text style={[styles.cancelText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.filterRow,
            isDesktop && { paddingHorizontal: 24 },
          ]}
          style={styles.filterScroll}
        >
          {SOURCE_FILTERS.map((f) => {
            const active = sourceFilter === f.id;
            const unconfigured = f.id === 'custom' && !customApiSourceProvider.isConfigured();
            return (
              <Pressable
                key={f.id}
                onPress={() => setSourceFilter(f.id)}
                style={[
                  styles.filterPill,
                  isDesktop
                    ? {
                        backgroundColor: active ? Palette.white : '#232323',
                        borderColor: 'transparent',
                      }
                    : {
                        backgroundColor: active ? Palette.brandGreen : theme.surfaceElevated,
                        borderColor: active ? Palette.brandGreen : theme.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    {
                      color: active
                        ? isDesktop
                          ? '#000000'
                          : '#121212'
                        : isDesktop
                          ? Palette.white
                          : theme.text,
                    },
                  ]}
                >
                  {f.label}
                  {unconfigured ? ' (Setup)' : ''}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setDownloadableOnly((v) => !v)}
            style={[
              styles.filterPill,
              isDesktop
                ? {
                    backgroundColor: downloadableOnly ? Palette.white : '#232323',
                    borderColor: 'transparent',
                  }
                : {
                    backgroundColor: downloadableOnly
                      ? Palette.brandGreen
                      : theme.surfaceElevated,
                    borderColor: downloadableOnly ? Palette.brandGreen : theme.border,
                  },
            ]}
          >
            <Text
              style={[
                styles.filterPillText,
                {
                  color: downloadableOnly
                    ? isDesktop
                      ? '#000000'
                      : '#121212'
                    : isDesktop
                      ? Palette.white
                      : theme.text,
                },
              ]}
            >
              Downloadable
            </Text>
          </Pressable>
        </ScrollView>

        {sourceFilter === 'custom' && !customApiSourceProvider.isConfigured() && (
          <Pressable
            onPress={() => router.push('/settings')}
            style={[styles.infoBanner, { backgroundColor: theme.surfaceElevated }]}
          >
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>
              No custom audio server URL set. Tap here to configure your{' '}
              <Text style={{ color: Palette.brandGreen }}>Custom Audio Server</Text> in Settings.
            </Text>
          </Pressable>
        )}

        {effectiveQuery.trim().length === 0 ? (
          <ScrollView contentContainerStyle={styles.recentContainer}>
            <View style={styles.recentHeaderRow}>
              <Text style={[styles.recentHeading, { color: theme.text }]}>Recent searches</Text>
              {recentSearches.length > 0 && (
                <Pressable onPress={clearRecentSearches}>
                  <Text style={[styles.clearText, { color: theme.textSecondary }]}>Clear</Text>
                </Pressable>
              )}
            </View>
            {recentSearches.length === 0 ? (
              <Text
                style={[
                  styles.emptyHint,
                  { color: theme.textSecondary },
                  isDesktop && { textAlign: 'left', maxWidth: 540 },
                ]}
              >
                Search tracks, mixes, and local audio across your custom server, Audius,
                HearThis.at, Internet Archive, and this device.
              </Text>
            ) : (
              recentSearches.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleOpenQuery(item.query)}
                  style={styles.recentRow}
                >
                  <Ionicons name="time-outline" size={20} color={theme.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.recentTitle, { color: theme.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.subtitle && (
                      <Text
                        style={[styles.recentSub, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {item.subtitle}
                      </Text>
                    )}
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        ) : loading ? (
          <View style={{ paddingTop: Spacing.md }}>
            <SongListSkeleton count={7} />
          </View>
        ) : (
          <FlatList
            style={styles.resultsList}
            contentContainerStyle={styles.resultsListContent}
            data={visibleResults.slice(1)}
            keyExtractor={keyExtractor}
            windowSize={7}
            maxToRenderPerBatch={8}
            initialNumToRender={10}
            removeClippedSubviews={Platform.OS !== 'web'}
            ListHeaderComponent={
              <View>
                {sourceErrors.length > 0 && (
                  <Text style={styles.warningText}>{sourceErrors.join(' · ')}</Text>
                )}
                {matchedArtists.length > 0 && (
                  <View
                    style={[
                      styles.topResultSection,
                      isDesktop && { paddingHorizontal: 24 },
                    ]}
                  >
                    <Text style={[styles.topResultHeading, { color: theme.text }]}>
                      Artist
                    </Text>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/artist/[id]',
                          params: { id: matchedArtists[0].id, name: matchedArtists[0].name },
                        })
                      }
                      style={({ pressed }) => [
                        styles.artistSpotlightCard,
                        { backgroundColor: isDesktop ? '#1F1F1F' : theme.surfaceElevated },
                        pressed && { opacity: 0.86 },
                      ]}
                      accessibilityLabel={`Open artist ${matchedArtists[0].name}`}
                    >
                      <TrackArtwork
                        artworkUrl={matchedArtists[0].artworkUrl}
                        localArtworkUri={matchedArtists[0].localArtworkUri}
                        artworkAsset={matchedArtists[0].artworkAsset}
                        dominantColor={matchedArtists[0].dominantColor}
                        size={60}
                        circular
                      />
                      <View style={styles.topResultMeta}>
                        <Text style={styles.topResultTag}>
                          {matchedArtists[0].isFollowed ? 'Following' : 'Artist'}
                        </Text>
                        <Text
                          style={[styles.topResultTitle, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {matchedArtists[0].name}
                        </Text>
                        <Text
                          style={[styles.topResultArtist, { color: theme.textSecondary }]}
                          numberOfLines={1}
                        >
                          {matchedArtists[0].trackCount}{' '}
                          {matchedArtists[0].trackCount === 1 ? 'track' : 'tracks'} in results
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          toggleFollowArtist(matchedArtists[0].name);
                        }}
                        style={[
                          styles.artistFollowChip,
                          {
                            borderColor: matchedArtists[0].isFollowed
                              ? Palette.brandGreen
                              : theme.border,
                            backgroundColor: matchedArtists[0].isFollowed
                              ? 'rgba(29,185,84,0.16)'
                              : 'transparent',
                          },
                        ]}
                        hitSlop={6}
                      >
                        <Text
                          style={[
                            styles.artistFollowChipText,
                            {
                              color: matchedArtists[0].isFollowed
                                ? Palette.brandGreen
                                : theme.text,
                            },
                          ]}
                        >
                          {matchedArtists[0].isFollowed ? 'Following' : 'Follow'}
                        </Text>
                      </Pressable>
                    </Pressable>

                    {matchedArtists.length > 1 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.secondaryArtistsRow}
                      >
                        {matchedArtists.slice(1).map((artist) => (
                          <Pressable
                            key={`${artist.id}-${artist.name}`}
                            onPress={() =>
                              router.push({
                                pathname: '/artist/[id]',
                                params: { id: artist.id, name: artist.name },
                              })
                            }
                            style={({ pressed }) => [
                              styles.secondaryArtistChip,
                              {
                                backgroundColor: isDesktop ? '#1F1F1F' : theme.surfaceElevated,
                                borderColor: artist.isFollowed ? Palette.brandGreen : theme.border,
                              },
                              pressed && { opacity: 0.8 },
                            ]}
                          >
                            <TrackArtwork
                              artworkUrl={artist.artworkUrl}
                              localArtworkUri={artist.localArtworkUri}
                              dominantColor={artist.dominantColor}
                              size={24}
                              circular
                            />
                            <Text
                              style={[styles.secondaryArtistText, { color: theme.text }]}
                              numberOfLines={1}
                            >
                              {artist.name}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                )}
                {visibleResults[0] && (
                  <View
                    style={[
                      styles.topResultSection,
                      isDesktop && { paddingHorizontal: 24 },
                    ]}
                  >
                    <Text style={[styles.topResultHeading, { color: theme.text }]}>
                      Top result
                    </Text>
                    <Pressable
                      onPress={() => handleTrackPress(visibleResults[0])}
                      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                        styles.topResultCard,
                        { backgroundColor: isDesktop ? '#181818' : theme.surfaceElevated },
                        isDesktop && styles.topResultCardDesktop,
                        isDesktop && hovered && { backgroundColor: '#242424' },
                        pressed && { opacity: 0.85 },
                      ]}
                      accessibilityLabel={`Play top result ${visibleResults[0].title}`}
                    >
                      <TrackArtwork
                        artworkUrl={visibleResults[0].artworkUrl}
                        localArtworkUri={visibleResults[0].localArtworkUri}
                        artworkAsset={visibleResults[0].artworkAsset}
                        dominantColor={visibleResults[0].dominantColor}
                        size={isDesktop ? 84 : 68}
                        borderRadius={isDesktop ? 6 : Radii.lg}
                      />
                      <View style={styles.topResultMeta}>
                        <View style={styles.topResultBadges}>
                          <Text style={styles.topResultTag}>
                            {getSourceLabel(visibleResults[0].sourceId)}
                          </Text>
                          {isTrackDownloadable(visibleResults[0]) && (
                            <Ionicons
                              name="arrow-down-circle"
                              size={14}
                              color={Palette.brandGreen}
                            />
                          )}
                        </View>
                        <Text
                          style={[
                            styles.topResultTitle,
                            { color: theme.text },
                            isDesktop && { fontSize: 22, lineHeight: 28 },
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {visibleResults[0].title}
                        </Text>
                        <Text
                          style={[styles.topResultArtist, { color: theme.textSecondary }]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          Song • {visibleResults[0].artist}
                        </Text>
                      </View>
                      <View style={styles.topResultPlayBtn}>
                        <Ionicons
                          name={
                            currentTrack?.id === visibleResults[0].id ? 'volume-high' : 'play'
                          }
                          size={20}
                          color="#121212"
                          style={
                            currentTrack?.id !== visibleResults[0].id
                              ? { marginLeft: 2 }
                              : undefined
                          }
                        />
                      </View>
                    </Pressable>
                    {visibleResults.length > 1 && (
                      <Text
                        style={[
                          styles.songsHeading,
                          { color: theme.text },
                          isDesktop && { fontSize: 20, marginTop: 22 },
                        ]}
                      >
                        Songs
                      </Text>
                    )}
                  </View>
                )}
              </View>
            }
            ListEmptyComponent={
              visibleResults.length === 0 ? (
                <View style={styles.centerState}>
                  <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
                    {downloadableOnly && results.length > 0
                      ? `No downloadable results for “${effectiveQuery}”. Turn off the Downloadable filter to see stream-only matches.`
                      : `No tracks found for “${effectiveQuery}”. Try another keyword or source filter.`}
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={renderSearchItem}
          />
        )}
      </View>
    );
  }

  const topFour = BROWSE_GENRES.slice(0, 4);
  const restGenres = BROWSE_GENRES.slice(4);

  return (
    <ScrollView
      style={[
        styles.root,
        { backgroundColor: isDesktop ? '#121212' : theme.background },
      ]}
      contentContainerStyle={{
        paddingTop: isDesktop ? 20 : insets.top + 10,
        paddingBottom: 28,
        paddingHorizontal: isDesktop ? 24 : Spacing.lg,
      }}
      showsVerticalScrollIndicator={false}
    >
      {/* Header: Profile Avatar + Search + Camera */}
      <View style={styles.browseHeader}>
        <View style={styles.browseTitleGroup}>
          {!isDesktop && <ProfileAvatar size={34} onPress={openProfileDrawer} />}
          <Text
            style={[
              styles.screenTitle,
              { color: isDesktop ? Palette.white : theme.text },
            ]}
          >
            {isDesktop ? 'Browse all' : 'Search'}
          </Text>
        </View>
        {!isDesktop && (
          <Pressable
            onPress={() => router.push('/scanner')}
            hitSlop={10}
            accessibilityLabel="Open scanner"
          >
            <Ionicons name="camera-outline" size={25} color={theme.text} />
          </Pressable>
        )}
      </View>

      {/* Mobile White Search Bar (Desktop uses the global TopBar search input) */}
      {!isDesktop && (
        <Pressable
          onPress={() => setIsSearching(true)}
          style={styles.whiteSearchBar}
          accessibilityRole="search"
        >
          <Ionicons name="search" size={20} color="#131313" />
          <Text style={styles.whiteSearchPlaceholder}>What do you want to listen to?</Text>
        </Pressable>
      )}

      {/* Top Category Cards */}
      <View style={[styles.gridWrap, isDesktop && { justifyContent: 'flex-start' }]}>
        {topFour.map((g, idx) => {
          const sample = artworkPool[idx];
          return (
            <GenreCard
              key={g.id}
              genre={g}
              artworkUrl={sample?.localArtworkUri || sample?.artworkUrl}
              isDesktop={isDesktop}
              onPress={() => handleOpenQuery(g.query)}
            />
          );
        })}
      </View>

      {/* Discover Something New - Tall Portrait Cards */}
      <Text style={[styles.sectionHeading, { color: theme.text, marginTop: Spacing.xl }]}>
        Discover something new
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.discoverRow}
        style={styles.discoverScroll}
      >
        {DISCOVER_TAGS.map((item, idx) => {
          const sample = artworkPool[(idx + 4) % Math.max(1, artworkPool.length)];
          return (
            <Pressable
              key={item.id}
              onPress={() => handleOpenQuery(item.query)}
              style={({ pressed }) => [
                styles.discoverCard,
                { backgroundColor: item.color },
                pressed && { opacity: 0.85 },
              ]}
            >
              {sample && (
                <TrackArtwork
                  artworkUrl={sample.artworkUrl}
                  localArtworkUri={sample.localArtworkUri}
                  dominantColor={item.color}
                  size={200}
                  borderRadius={0}
                  style={styles.discoverBgImg}
                />
              )}
              <LinearGradient
                colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.78)']}
                style={styles.discoverOverlay}
              >
                <Text style={styles.discoverTag}>{item.tag}</Text>
              </LinearGradient>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Browse All Grid */}
      <Text style={[styles.sectionHeading, { color: theme.text, marginTop: Spacing.lg }]}>
        Browse all
      </Text>
      <View style={[styles.gridWrap, isDesktop && { justifyContent: 'flex-start' }]}>
        {restGenres.map((g, idx) => {
          const sample = artworkPool[idx + 2];
          return (
            <GenreCard
              key={g.id}
              genre={g}
              artworkUrl={sample?.localArtworkUri || sample?.artworkUrl}
              isDesktop={isDesktop}
              onPress={() => handleOpenQuery(g.query)}
            />
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  browseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  browseTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  screenTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 24,
  },
  whiteSearchBar: {
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Palette.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    gap: 10,
    marginBottom: Spacing.lg,
  },
  whiteSearchPlaceholder: {
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: '#131313',
  },
  sectionHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    marginBottom: Spacing.md,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  genreCard: {
    width: '48%',
    height: 92,
    borderRadius: Radii.md,
    padding: Spacing.md,
    overflow: 'hidden',
    position: 'relative',
  },
  genreCardDesktop: {
    width: '23.6%',
    minWidth: 170,
    height: 132,
  },
  genreTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: Palette.white,
    maxWidth: '68%',
  },
  genreTiltedBox: {
    position: 'absolute',
    right: -12,
    bottom: -6,
    width: 64,
    height: 64,
    transform: [{ rotate: '22deg' }],
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  genreTiltedImg: {
    width: '100%',
    height: '100%',
  },
  genreTiltedPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discoverScroll: {
    marginHorizontal: -Spacing.lg,
  },
  discoverRow: {
    paddingHorizontal: Spacing.lg,
    gap: 12,
  },
  discoverCard: {
    width: 128,
    height: 200,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  discoverBgImg: {
    width: '100%',
    height: '100%',
  },
  discoverOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    padding: Spacing.md,
  },
  discoverTag: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: 12,
  },
  activeInputWrap: {
    flex: 1,
    height: 38,
    borderRadius: Radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
  },
  activeInput: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 14,
    paddingVertical: 0,
    outlineStyle: 'none',
  } as never,
  resultsList: {
    flex: 1,
  },
  resultsListContent: {
    paddingBottom: 28,
  },
  cancelText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
  },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterRow: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 34,
    borderRadius: Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    lineHeight: 16,
  },
  infoBanner: {
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
  },
  infoText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  recentContainer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  recentHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
  clearText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  recentTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
  },
  recentSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    marginTop: 2,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
  },
  emptyHint: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  warningText: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: Palette.warning,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 6,
  },
  topResultSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  topResultHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    marginBottom: Spacing.sm,
  },
  topResultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radii.xl,
    gap: Spacing.md,
  },
  topResultCardDesktop: {
    maxWidth: 480,
    padding: 18,
    borderRadius: 8,
  },
  topResultMeta: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    gap: 4,
  },
  topResultBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topResultTag: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: Palette.brandGreen,
  },
  topResultTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
  topResultArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
  },
  topResultPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artistSpotlightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radii.xl,
    gap: Spacing.md,
  },
  artistFollowChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  artistFollowChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  secondaryArtistsRow: {
    paddingTop: Spacing.sm,
    gap: 8,
  },
  secondaryArtistChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  secondaryArtistText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    maxWidth: 140,
  },
  songsHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    marginTop: Spacing.lg,
    marginBottom: Spacing.xs,
  },
});

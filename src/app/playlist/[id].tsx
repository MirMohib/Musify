import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DockedMiniPlayerFooter } from '@/components/DockedMiniPlayerFooter';
import { MusifyLogo } from '@/components/MusifyLogo';
import { PlaylistCollageArtwork } from '@/components/PlaylistCollageArtwork';
import { PlaylistFormModal } from '@/components/PlaylistModal';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { SongTile } from '@/components/SongTile';
import { TrackArtwork } from '@/components/TrackArtwork';
import { DesktopTrackTable } from '@/components/desktop/DesktopTrackTable';
import { FontFamily, Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { isTrackDownloadable } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { formatDuration, getSourceLabel } from '@/utils/format';

function formatLongTotalDuration(totalMs: number): string {
  if (!totalMs || totalMs <= 0) return '';
  const totalMin = Math.floor(totalMs / 60000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  const secs = Math.floor((totalMs % 60000) / 1000);
  if (hrs > 0) {
    return `${hrs} hr ${mins} min`;
  }
  return `${mins} min ${secs} sec`;
}

export default function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const profileName = useSettingsStore((s) => s.profile.name) || 'You';

  const decodedId = id ? decodeURIComponent(id) : 'liked';
  const isLikedView = decodedId === 'liked';

  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const likeAllTracks = useLibraryStore((s) => s.likeAllTracks);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);

  const downloads = useDownloadStore((s) => s.downloads);
  const downloadTrack = useDownloadStore((s) => s.downloadTrack);

  const [findQuery, setFindQuery] = useState('');
  const [desktopSearchOpen, setDesktopSearchOpen] = useState(false);
  const [sortByTitle, setSortByTitle] = useState(false);
  const [activeTag, setActiveTag] = useState<string>('All');
  const [showEditModal, setShowEditModal] = useState(false);

  const playlist = useMemo(
    () => playlists.find((p) => p.id === decodedId),
    [playlists, decodedId]
  );

  const rawTracks = useMemo(() => {
    const ids = isLikedView ? likedTrackIds : playlist?.trackIds ?? [];
    return ids.map((tid) => tracksById[tid]).filter(Boolean);
  }, [isLikedView, likedTrackIds, playlist, tracksById]);

  const filterTags = useMemo(() => {
    const tags = new Set<string>();
    for (const t of rawTracks) {
      if (t.genre && t.genre.trim().length > 1 && t.genre.trim().length <= 18) {
        tags.add(t.genre.trim());
      } else {
        tags.add(getSourceLabel(t.sourceId));
      }
      if (tags.size >= 8) break;
    }
    return ['All', ...Array.from(tags)];
  }, [rawTracks]);

  const displayedTracks = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    const byTag =
      activeTag === 'All'
        ? rawTracks
        : rawTracks.filter(
            (t) =>
              t.genre?.trim() === activeTag ||
              getSourceLabel(t.sourceId) === activeTag
          );
    const filtered = q
      ? byTag.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.album && t.album.toLowerCase().includes(q))
        )
      : byTag;
    return sortByTitle
      ? [...filtered].sort((a, b) => a.title.localeCompare(b.title))
      : filtered;
  }, [rawTracks, findQuery, sortByTitle, activeTag]);

  const title = isLikedView ? 'Liked Songs' : playlist?.name ?? 'Playlist';
  const description = isLikedView
    ? ''
    : playlist?.description ?? '';
  const owner = isLikedView ? profileName : playlist?.owner || profileName;
  const totalMs = rawTracks.reduce((acc, t) => acc + (t.durationMs || 0), 0);
  const isPlaylistPlaying =
    isPlaying && rawTracks.some((t) => t.id === currentTrack?.id);

  const downloadableTracks = rawTracks.filter((t) => isTrackDownloadable(t));
  const hasDownloadable = downloadableTracks.length > 0;
  const allDownloaded =
    hasDownloadable &&
    downloadableTracks.every((t) => downloads[t.id]?.status === 'completed');
  const anyDownloading = downloadableTracks.some(
    (t) => downloads[t.id]?.status === 'downloading'
  );

  const handlePlay = async () => {
    if (isPlaylistPlaying) {
      await togglePlayPause();
    } else if (displayedTracks[0]) {
      await playTrack(displayedTracks[0], displayedTracks, title);
    }
  };

  const handlePlaylistMenu = () => {
    if (isLikedView || !playlist) return;
    Alert.alert(playlist.name, 'Manage playlist', [
      { text: 'Edit details', onPress: () => setShowEditModal(true) },
      {
        text: 'Delete playlist',
        style: 'destructive',
        onPress: async () => {
          await deletePlaylist(playlist.id);
          router.back();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleDownloadAll = () => {
    const pending = downloadableTracks.filter(
      (t) => downloads[t.id]?.status !== 'completed'
    );
    if (pending.length === 0) {
      Alert.alert('Offline Ready', 'All downloadable songs in this playlist are saved offline.');
      return;
    }
    for (const t of pending) {
      downloadTrack(t).catch(() => {});
    }
  };

  const firstTrack = rawTracks[0];
  const gradientTop = isLikedView
    ? '#5038A0'
    : buildDynamicPlayerGradient(
        firstTrack?.dominantColor || '#6B3434',
        '#4A2424',
        '#121212'
      ).top;

  // Minimal Spotify Desktop Playlist / Liked Songs View (Screenshots 3, 4, 5)
  if (isDesktop) {
    const longDuration = formatLongTotalDuration(totalMs);
    const titleFontSize = title.length > 18 ? 44 : title.length > 12 ? 54 : 68;

    return (
      <View style={[styles.root, { backgroundColor: '#121212' }]}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 36 }}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient
            colors={
              isLikedView
                ? ['#5038A0', '#2B1E58', '#121212']
                : [gradientTop, 'rgba(32,20,22,0.85)', '#121212']
            }
            locations={[0, 0.62, 1]}
            style={styles.desktopHeroGrad}
          >
            {/* Horizontal Cover + Giant Title Row */}
            <View style={styles.desktopHeroRow}>
              <View style={[styles.desktopCoverShadow, Shadows.artwork]}>
                {isLikedView ? (
                  <LinearGradient
                    colors={['#450AF5', '#8E8FFA', '#C4EFD9']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.desktopLikedArt}
                  >
                    <Ionicons name="heart" size={76} color={Palette.white} />
                  </LinearGradient>
                ) : (
                  <PlaylistCollageArtwork
                    tracks={rawTracks}
                    fallbackArtworkUrl={playlist?.artworkUrl ?? firstTrack?.artworkUrl}
                    fallbackAsset={playlist?.artworkAsset}
                    size={188}
                    borderRadius={6}
                  />
                )}
              </View>

              <View style={styles.desktopMetaCol}>
                <Text style={styles.desktopOverline}>
                  {isLikedView ? 'Playlist' : 'Public Playlist'}
                </Text>
                <Text
                  style={[
                    styles.desktopGiantTitle,
                    { fontSize: titleFontSize, lineHeight: titleFontSize + 8 },
                  ]}
                  numberOfLines={2}
                >
                  {title}
                </Text>

                {Boolean(description) && (
                  <Text style={styles.desktopDescription} numberOfLines={2}>
                    {description}
                  </Text>
                )}

                <View style={styles.desktopCreatorRow}>
                  <View pointerEvents="none">
                    <ProfileAvatar size={24} />
                  </View>
                  <Text style={styles.desktopCreatorName}>{owner}</Text>
                  <Text style={styles.desktopCreatorStats}>
                    • {rawTracks.length} {rawTracks.length === 1 ? 'song' : 'songs'}
                    {longDuration ? `, ${longDuration}` : ''}
                  </Text>
                </View>
              </View>
            </View>

            {/* Action Bar */}
            <View style={styles.desktopActionsBar}>
              <View style={styles.desktopLeftActions}>
                <Pressable
                  onPress={handlePlay}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.desktopPlayCircle,
                    hovered && { transform: [{ scale: 1.04 }], backgroundColor: '#3BE477' },
                    pressed && { opacity: 0.88 },
                  ]}
                  accessibilityLabel={isPlaylistPlaying ? 'Pause' : 'Play'}
                >
                  <Ionicons
                    name={isPlaylistPlaying ? 'pause' : 'play'}
                    size={26}
                    color="#000000"
                    style={!isPlaylistPlaying ? { marginLeft: 2 } : undefined}
                  />
                </Pressable>

                <Pressable
                  onPress={toggleShuffle}
                  hitSlop={8}
                  style={styles.desktopIconBtn}
                  accessibilityLabel="Toggle shuffle"
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Ionicons
                      name="shuffle"
                      size={25}
                      color={shuffle ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                    />
                  )}
                </Pressable>

                {hasDownloadable && (
                  <Pressable
                    onPress={handleDownloadAll}
                    hitSlop={8}
                    style={styles.desktopIconBtn}
                    accessibilityLabel="Download playlist"
                  >
                    {({ hovered }: { hovered?: boolean }) =>
                      anyDownloading ? (
                        <ActivityIndicator size="small" color={Palette.brandGreen} />
                      ) : (
                        <Ionicons
                          name={allDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                          size={27}
                          color={
                            allDownloaded
                              ? Palette.brandGreen
                              : hovered
                                ? Palette.white
                                : '#B3B3B3'
                          }
                        />
                      )
                    }
                  </Pressable>
                )}

                {!isLikedView && (
                  <Pressable
                    onPress={handlePlaylistMenu}
                    hitSlop={8}
                    style={styles.desktopIconBtn}
                    accessibilityLabel="Playlist options"
                  >
                    {({ hovered }: { hovered?: boolean }) => (
                      <Ionicons
                        name="ellipsis-horizontal"
                        size={24}
                        color={hovered ? Palette.white : '#B3B3B3'}
                      />
                    )}
                  </Pressable>
                )}
              </View>

              {/* Right: Search + Sort */}
              <View style={styles.desktopRightTools}>
                {desktopSearchOpen ? (
                  <View style={styles.desktopFindInputWrap}>
                    <Ionicons name="search" size={15} color="#B3B3B3" />
                    <TextInput
                      value={findQuery}
                      onChangeText={setFindQuery}
                      placeholder="Search in playlist"
                      placeholderTextColor="#8E8E8E"
                      autoFocus
                      style={styles.desktopFindInput}
                    />
                    <Pressable
                      onPress={() => {
                        setFindQuery('');
                        setDesktopSearchOpen(false);
                      }}
                      hitSlop={6}
                    >
                      <Ionicons name="close" size={15} color="#B3B3B3" />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => setDesktopSearchOpen(true)}
                    style={({ hovered }: { hovered?: boolean }) => [
                      styles.desktopSearchIconBtn,
                      hovered && { backgroundColor: 'rgba(255,255,255,0.09)' },
                    ]}
                    accessibilityLabel="Search in playlist"
                  >
                    <Ionicons name="search-outline" size={17} color="#B3B3B3" />
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setSortByTitle((v) => !v)}
                  style={styles.desktopSortBtn}
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <>
                      <Text
                        style={[
                          styles.desktopSortLabel,
                          hovered && { color: Palette.white },
                        ]}
                      >
                        {sortByTitle
                          ? 'Title'
                          : isLikedView
                            ? 'Recently added'
                            : 'Custom order'}
                      </Text>
                      <Ionicons
                        name="list-outline"
                        size={17}
                        color={hovered ? Palette.white : '#B3B3B3'}
                      />
                    </>
                  )}
                </Pressable>
              </View>
            </View>

            {/* Secondary Chips Row: "+ Add" / "Name & details" for custom playlists OR filter tags for Liked Songs */}
            {!isLikedView ? (
              <View style={styles.desktopChipsRow}>
                <Pressable
                  onPress={() => router.push('/(tabs)/search')}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.desktopActionChip,
                    hovered && { backgroundColor: '#333333' },
                  ]}
                >
                  <Ionicons name="add" size={16} color={Palette.white} />
                  <Text style={styles.desktopActionChipText}>Add</Text>
                </Pressable>

                <Pressable
                  onPress={() => setShowEditModal(true)}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.desktopActionChip,
                    hovered && { backgroundColor: '#333333' },
                  ]}
                >
                  <Ionicons name="pencil-outline" size={14} color={Palette.white} />
                  <Text style={styles.desktopActionChipText}>Name &amp; details</Text>
                </Pressable>
              </View>
            ) : filterTags.length > 2 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.desktopChipsRow}
              >
                {filterTags.map((tag) => {
                  const selected = activeTag === tag;
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => setActiveTag(selected ? 'All' : tag)}
                      style={({ hovered }: { hovered?: boolean }) => [
                        styles.desktopTagChip,
                        selected && styles.desktopTagChipActive,
                        hovered && !selected && { backgroundColor: '#333333' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.desktopTagText,
                          selected && styles.desktopTagTextActive,
                        ]}
                      >
                        {tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </LinearGradient>

          {displayedTracks.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: '#B3B3B3' }]}>
                {findQuery
                  ? `No songs matching “${findQuery}”.`
                  : 'No songs here yet. Click the + button on any track or search above to add music.'}
              </Text>
            </View>
          ) : (
            <DesktopTrackTable
              tracks={displayedTracks}
              contextTitle={title}
              playlistId={isLikedView ? '' : playlist?.id ?? ''}
              playlistCreatedAt={playlist?.createdAt}
            />
          )}
        </ScrollView>

        {playlist && (
          <PlaylistFormModal
            visible={showEditModal}
            initialPlaylist={playlist}
            onClose={() => setShowEditModal(false)}
          />
        )}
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
          colors={[isLikedView ? Palette.likedGradientStart : firstTrack?.dominantColor ?? theme.surfaceElevated, theme.background]}
          locations={[0, 1]}
          style={[styles.headerGrad, { paddingTop: insets.top + 8 }]}
        >
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={Palette.white} />
          </Pressable>

          <View style={styles.searchRow}>
            <View style={styles.findBox}>
              <Ionicons name="search" size={15} color={Palette.white} />
              <TextInput
                value={findQuery}
                onChangeText={setFindQuery}
                placeholder="Find in playlist"
                placeholderTextColor="rgba(255,255,255,0.72)"
                style={styles.findInput}
              />
            </View>
            <Pressable
              onPress={() => setSortByTitle((v) => !v)}
              style={[
                styles.sortBox,
                sortByTitle && { borderColor: Palette.brandGreen, borderWidth: 1 },
              ]}
            >
              <Text style={styles.sortText}>{sortByTitle ? 'A–Z' : 'Sort'}</Text>
            </Pressable>
          </View>

          <View style={[styles.coverWrap, Shadows.artwork]}>
            {isLikedView ? (
              <LinearGradient
                colors={[Palette.likedGradientStart, Palette.likedGradientEnd]}
                style={styles.likedCover}
              >
                <Ionicons name="heart" size={88} color={Palette.white} />
              </LinearGradient>
            ) : (
              <TrackArtwork
                artworkUrl={playlist?.artworkUrl ?? firstTrack?.artworkUrl}
                localArtworkUri={firstTrack?.localArtworkUri}
                dominantColor={gradientTop}
                size={236}
                borderRadius={4}
              />
            )}
          </View>

          <Text style={styles.plTitle}>{title}</Text>
          {Boolean(description) && <Text style={styles.plDesc}>{description}</Text>}

          <View style={styles.ownerRow}>
            <MusifyLogo size={20} />
            <Text style={styles.ownerText}>{owner}</Text>
          </View>

          <Text style={styles.statsText}>
            {rawTracks.length} song{rawTracks.length === 1 ? '' : 's'}
            {totalMs > 0 ? ` · ${formatDuration(totalMs)}` : ''}
          </Text>

          <View style={styles.controlsRow}>
            <View style={styles.leftIcons}>
              {!isLikedView && (
                <Pressable onPress={() => likeAllTracks(rawTracks)} hitSlop={10}>
                  <Ionicons name="heart-outline" size={24} color={Palette.white} />
                </Pressable>
              )}

              {hasDownloadable && (
                <Pressable onPress={handleDownloadAll} style={styles.downloadAllBtn}>
                  {anyDownloading ? (
                    <ActivityIndicator size="small" color={Palette.brandGreen} />
                  ) : (
                    <Ionicons
                      name={allDownloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
                      size={20}
                      color={allDownloaded ? Palette.brandGreen : Palette.white}
                    />
                  )}
                  <Text
                    style={[
                      styles.downloadAllText,
                      allDownloaded && { color: Palette.brandGreen },
                    ]}
                  >
                    {allDownloaded ? 'Downloaded' : anyDownloading ? 'Downloading' : 'Download All'}
                  </Text>
                </Pressable>
              )}

              {!isLikedView && (
                <Pressable onPress={handlePlaylistMenu} hitSlop={10}>
                  <Ionicons name="ellipsis-horizontal" size={24} color={Palette.white} />
                </Pressable>
              )}
            </View>

            <View style={styles.rightPlayGroup}>
              <Pressable onPress={toggleShuffle} hitSlop={10} style={{ marginRight: 16 }}>
                <Ionicons
                  name="shuffle"
                  size={22}
                  color={shuffle ? Palette.brandGreen : Palette.mutedText}
                />
              </Pressable>
              <Pressable onPress={handlePlay} style={styles.playCircle}>
                <Ionicons
                  name={isPlaylistPlaying ? 'pause' : 'play'}
                  size={26}
                  color="#121212"
                  style={!isPlaylistPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>
            </View>
          </View>
        </LinearGradient>

        {displayedTracks.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {findQuery
                ? `No songs matching “${findQuery}”.`
                : 'No songs here yet. Tap the heart on any track or add songs from Search.'}
            </Text>
          </View>
        ) : (
          displayedTracks.map((track) => (
            <SongTile
              key={track.id}
              track={track}
              isActive={currentTrack?.id === track.id}
              showSourceBadge
              showDownloadAction
              onPress={() => playTrack(track, displayedTracks, title)}
              onMorePress={() =>
                router.push({
                  pathname: '/track-options',
                  params: {
                    trackId: track.id,
                    playlistId: isLikedView ? '' : playlist?.id ?? '',
                  },
                })
              }
            />
          ))
        )}
      </ScrollView>

      <DockedMiniPlayerFooter />

      {playlist && (
        <PlaylistFormModal
          visible={showEditModal}
          initialPlaylist={playlist}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },

  /* Desktop Styles (Screenshots 3, 4, 5) */
  desktopHeroGrad: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 14,
  },
  desktopHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 24,
  },
  desktopCoverShadow: {
    flexShrink: 0,
  },
  desktopLikedArt: {
    width: 188,
    height: 188,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopMetaCol: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 2,
  },
  desktopOverline: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
    marginBottom: 4,
  },
  desktopGiantTitle: {
    fontFamily: FontFamily.bold,
    color: Palette.white,
    letterSpacing: -1.8,
  },
  desktopDescription: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 6,
  },
  desktopCreatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
  },
  desktopCreatorName: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  desktopCreatorStats: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.75)',
  },
  desktopActionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 14,
  },
  desktopLeftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  desktopPlayCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopRightTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  desktopSearchIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopFindInputWrap: {
    width: 200,
    height: 32,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
  },
  desktopFindInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: Palette.white,
    paddingVertical: 0,
  },
  desktopSortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  desktopSortLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  desktopChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 6,
  },
  desktopActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
    backgroundColor: '#242424',
  },
  desktopActionChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  desktopTagChip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopTagChipActive: {
    backgroundColor: Palette.white,
  },
  desktopTagText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Palette.white,
  },
  desktopTagTextActive: {
    color: '#000000',
    fontFamily: FontFamily.semiBold,
  },

  /* Mobile Styles */
  headerGrad: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  backBtn: {
    width: 34,
    height: 34,
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  findBox: {
    flex: 1,
    height: 38,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
  },
  findInput: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: Palette.white,
  },
  sortBox: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.white,
  },
  coverWrap: {
    alignSelf: 'center',
    marginTop: Spacing.xl,
    marginBottom: Spacing.lg,
  },
  likedCover: {
    width: 230,
    height: 230,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
  },
  plDesc: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Palette.mutedText,
    marginTop: 4,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  ownerText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  statsText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: Palette.mutedText,
    marginTop: 6,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
  },
  leftIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  downloadAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  downloadAllText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.white,
  },
  rightPlayGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  playCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    padding: Spacing.xxl,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});

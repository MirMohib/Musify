import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PlayingEqualizer } from '@/components/PlayingEqualizer';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette } from '@/constants/theme';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import type { Track } from '@/types/music';
import { formatDuration, getSourceLabel } from '@/utils/format';

interface DesktopTrackTableProps {
  tracks: Track[];
  contextTitle: string;
  playlistId?: string;
  playlistCreatedAt?: number;
  showHeader?: boolean;
  showArtwork?: boolean;
  showAlbumColumn?: boolean;
  showMetaColumn?: boolean;
  metaColumnHeader?: string;
  onPlayTrack?: (track: Track, index: number) => void;
}

export function DesktopTrackTable({
  tracks,
  contextTitle,
  playlistId,
  playlistCreatedAt,
  showHeader = true,
  showArtwork = true,
  showAlbumColumn = true,
  showMetaColumn = true,
  metaColumnHeader = 'Date added',
  onPlayTrack,
}: DesktopTrackTableProps) {
  const router = useRouter();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);

  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const handleRowPress = (track: Track, idx: number) => {
    if (currentTrack?.id === track.id) {
      void togglePlayPause();
      return;
    }
    if (onPlayTrack) {
      onPlayTrack(track, idx);
    } else {
      void playTrack(track, tracks, contextTitle);
    }
  };

  const formattedAddedDate = playlistCreatedAt
    ? new Date(playlistCreatedAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <View style={styles.tableWrap}>
      {showHeader && (
        <View style={styles.headerRow}>
          <View style={styles.indexCol}>
            <Text style={styles.headerText}>#</Text>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.headerText}>Title</Text>
          </View>
          {showAlbumColumn && (
            <View style={styles.albumCol}>
              <Text style={styles.headerText}>Album</Text>
            </View>
          )}
          {showMetaColumn && (
            <View style={styles.metaCol}>
              <Text style={styles.headerText}>{metaColumnHeader}</Text>
            </View>
          )}
          <View style={styles.durationCol}>
            <Ionicons name="time-outline" size={16} color="#B3B3B3" />
          </View>
        </View>
      )}

      {tracks.map((track, idx) => {
        const isActive = currentTrack?.id === track.id;
        const isLiked = likedTrackIds.includes(track.id);
        const metaText = formattedAddedDate
          ? formattedAddedDate
          : track.year
            ? `${track.year} · ${getSourceLabel(track.sourceId)}`
            : getSourceLabel(track.sourceId);

        return (
          <Pressable
            key={`${track.id}-${idx}`}
            onPress={() => handleRowPress(track, idx)}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.row,
              hovered && styles.rowHover,
              pressed && { opacity: 0.85 },
            ]}
            accessibilityLabel={`Play ${track.title} by ${track.artist}`}
          >
            {({ hovered }: { hovered?: boolean }) => (
              <>
                {/* # / Play Icon / Equalizer */}
                <View style={styles.indexCol}>
                  {hovered ? (
                    <Ionicons
                      name={isActive && isPlaying ? 'pause' : 'play'}
                      size={15}
                      color={Palette.white}
                    />
                  ) : isActive ? (
                    <PlayingEqualizer active isPlaying={isPlaying} />
                  ) : (
                    <Text style={styles.indexText}>{idx + 1}</Text>
                  )}
                </View>

                {/* Title + Optional 40x40 Thumbnail + Artist */}
                <View style={styles.titleCol}>
                  {showArtwork && (
                    <TrackArtwork
                      artworkUrl={track.artworkUrl}
                      localArtworkUri={track.localArtworkUri}
                      artworkAsset={track.artworkAsset}
                      dominantColor={track.dominantColor}
                      size={40}
                      borderRadius={4}
                    />
                  )}
                  <View style={styles.titleMeta}>
                    <View style={styles.titleLine}>
                      <Text
                        style={[styles.trackTitle, isActive && { color: Palette.brandGreen }]}
                        numberOfLines={1}
                      >
                        {track.title}
                      </Text>
                    </View>

                    <View style={styles.artistLine}>
                      {track.explicit && (
                        <View style={styles.explicitBadge}>
                          <Text style={styles.explicitText}>E</Text>
                        </View>
                      )}
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/artist/[id]',
                            params: {
                              id: track.artistId || track.artist,
                              name: track.artist,
                            },
                          });
                        }}
                        style={{ flexShrink: 1 }}
                      >
                        <Text
                          style={[styles.artistText, hovered && { color: Palette.white }]}
                          numberOfLines={1}
                        >
                          {track.artist}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>

                {/* Album */}
                {showAlbumColumn && (
                  <View style={styles.albumCol}>
                    {track.album ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/album/[id]',
                            params: {
                              id: track.albumId || track.album || track.id,
                              title: track.album,
                              artist: track.artist,
                            },
                          });
                        }}
                      >
                        <Text
                          style={[styles.cellMutedText, hovered && { color: Palette.white }]}
                          numberOfLines={1}
                        >
                          {track.album}
                        </Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.cellMutedText} numberOfLines={1}>
                        {track.title}
                      </Text>
                    )}
                  </View>
                )}

                {/* Date Added / Source */}
                {showMetaColumn && (
                  <View style={styles.metaCol}>
                    <Text style={styles.cellMutedText} numberOfLines={1}>
                      {metaText}
                    </Text>
                  </View>
                )}

                {/* Like Checkmark + Duration + More (...) */}
                <View style={styles.durationCol}>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void toggleLike(track);
                    }}
                    hitSlop={6}
                    style={[styles.likeSlot, !isLiked && !hovered && { opacity: 0 }]}
                    accessibilityLabel={isLiked ? 'Unlike track' : 'Like track'}
                  >
                    <Ionicons
                      name={isLiked ? 'checkmark-circle' : 'add-circle-outline'}
                      size={17}
                      color={isLiked ? Palette.brandGreen : '#B3B3B3'}
                    />
                  </Pressable>

                  <Text style={styles.durationText}>
                    {track.durationMs ? formatDuration(track.durationMs) : '--:--'}
                  </Text>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push({
                        pathname: '/track-options',
                        params: {
                          trackId: track.id,
                          playlistId: playlistId ?? '',
                        },
                      });
                    }}
                    hitSlop={6}
                    style={[styles.moreSlot, !hovered && { opacity: 0 }]}
                    accessibilityLabel="Track options"
                  >
                    <Ionicons name="ellipsis-horizontal" size={17} color={Palette.white} />
                  </Pressable>
                </View>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tableWrap: {
    paddingHorizontal: 24,
  },
  headerRow: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
    marginBottom: 8,
    gap: 14,
  },
  headerText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#B3B3B3',
  },
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: 4,
    gap: 14,
  },
  rowHover: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  indexCol: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  indexText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: '#B3B3B3',
    fontVariant: ['tabular-nums'],
  },
  titleCol: {
    flex: 2.2,
    minWidth: 0,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleMeta: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  trackTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.white,
    flexShrink: 1,
  },
  artistLine: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 6,
  },
  explicitBadge: {
    backgroundColor: 'rgba(255,255,255,0.6)',
    borderRadius: 2,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
    flexShrink: 0,
  },
  explicitText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#121212',
  },
  artistText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  albumCol: {
    flex: 1.3,
    minWidth: 0,
    overflow: 'hidden',
  },
  metaCol: {
    flex: 0.9,
    minWidth: 0,
    overflow: 'hidden',
  },
  cellMutedText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  durationCol: {
    width: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 12,
    flexShrink: 0,
  },
  likeSlot: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#B3B3B3',
    fontVariant: ['tabular-nums'],
    minWidth: 38,
    textAlign: 'right',
  },
  moreSlot: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

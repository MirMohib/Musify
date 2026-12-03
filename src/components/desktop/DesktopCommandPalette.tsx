import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { findArtistSearchMatches } from '@/services/recommendations/listeningRecommendations';
import { searchAllSources } from '@/services/sources/sourceRegistry';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { getSourceLabel } from '@/utils/format';

export function DesktopCommandPalette() {
  const router = useRouter();
  const visible = useDesktopUiStore((s) => s.commandPaletteOpen);
  const setVisible = useDesktopUiStore((s) => s.setCommandPaletteOpen);
  const setRightPanelTab = useDesktopUiStore((s) => s.setRightPanelTab);
  const setCreatePlaylistOpen = useDesktopUiStore((s) => s.setCreatePlaylistOpen);

  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const explicitContent = useSettingsStore((s) => s.settings.explicitContent);
  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const hiddenTrackIds = useLibraryStore((s) => s.hiddenTrackIds);
  const registerTracks = useLibraryStore((s) => s.registerTracks);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const [query, setQuery] = useState('');
  const [remoteTracks, setRemoteTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchAllSources(trimmed, offlineOnly, 'all', {
          explicitContent,
          hiddenTrackIds,
        });
        if (!cancelled) {
          registerTracks(res.tracks);
          setRemoteTracks(res.tracks.slice(0, 8));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [visible, query, offlineOnly, explicitContent, hiddenTrackIds, registerTracks]);

  const closePalette = () => {
    setVisible(false);
    setQuery('');
    setRemoteTracks([]);
  };

  const localInstantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return Object.values(tracksById).slice(0, 5);
    return Object.values(tracksById)
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [tracksById, query]);

  const combinedTracks = useMemo(() => {
    if (query.trim().length < 2) return localInstantMatches;
    const map = new Map<string, Track>();
    for (const t of [...remoteTracks, ...localInstantMatches]) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return Array.from(map.values()).slice(0, 7);
  }, [query, remoteTracks, localInstantMatches]);

  const matchedArtists = useMemo(
    () =>
      query.trim().length >= 2
        ? findArtistSearchMatches(combinedTracks, query, followedArtists, 2)
        : [],
    [combinedTracks, query, followedArtists]
  );

  const matchedPlaylists = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return playlists.slice(0, 3);
    return playlists.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 3);
  }, [playlists, query]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={closePalette}
    >
      <Pressable style={styles.backdrop} onPress={closePalette}>
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          <View style={styles.inputRow}>
            <Ionicons name="search" size={19} color={Palette.brandGreen} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search songs, artists, playlists, or run a command..."
              placeholderTextColor="#7C7C84"
              autoFocus
              style={styles.input}
              onSubmitEditing={() => {
                if (combinedTracks[0]) {
                  void playTrack(combinedTracks[0], combinedTracks, 'Quick Search');
                  closePalette();
                } else {
                  closePalette();
                  router.replace('/(tabs)/search');
                }
              }}
            />
            {loading && <ActivityIndicator size="small" color={Palette.brandGreen} />}
            <Pressable onPress={closePalette} style={styles.escBadge}>
              <Text style={styles.escText}>ESC</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Quick Actions when query is empty */}
            {query.trim().length === 0 && (
              <View style={styles.group}>
                <Text style={styles.groupTitle}>Quick Actions</Text>
                <Pressable
                  onPress={() => {
                    void togglePlayPause();
                    closePalette();
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.actionRow,
                    (hovered || pressed) && styles.actionRowHover,
                  ]}
                >
                  <View style={styles.actionIconBox}>
                    <Ionicons
                      name={isPlaying ? 'pause' : 'play'}
                      size={16}
                      color={Palette.brandGreen}
                    />
                  </View>
                  <Text style={styles.actionText}>
                    {isPlaying ? 'Pause Playback' : 'Resume Playback'}
                  </Text>
                  <Text style={styles.shortcutHint}>Space</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setRightPanelTab('lyrics');
                    closePalette();
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.actionRow,
                    (hovered || pressed) && styles.actionRowHover,
                  ]}
                >
                  <View style={styles.actionIconBox}>
                    <Ionicons name="mic-outline" size={16} color="#A78BFA" />
                  </View>
                  <Text style={styles.actionText}>Open Live Synced Lyrics</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    closePalette();
                    setCreatePlaylistOpen(true);
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.actionRow,
                    (hovered || pressed) && styles.actionRowHover,
                  ]}
                >
                  <View style={styles.actionIconBox}>
                    <Ionicons name="add-circle-outline" size={16} color="#38BDF8" />
                  </View>
                  <Text style={styles.actionText}>Create New Playlist</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    closePalette();
                    router.push('/stats' as never);
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.actionRow,
                    (hovered || pressed) && styles.actionRowHover,
                  ]}
                >
                  <View style={styles.actionIconBox}>
                    <Ionicons name="stats-chart-outline" size={16} color="#F472B6" />
                  </View>
                  <Text style={styles.actionText}>View Listening Recap & Stats</Text>
                </Pressable>
              </View>
            )}

            {/* Matched Artists */}
            {matchedArtists.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.groupTitle}>Artists</Text>
                {matchedArtists.map((artist) => (
                  <Pressable
                    key={artist.id}
                    onPress={() => {
                      closePalette();
                      router.push({
                        pathname: '/artist/[id]',
                        params: { id: artist.id, name: artist.name },
                      });
                    }}
                    style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                      styles.actionRow,
                      (hovered || pressed) && styles.actionRowHover,
                    ]}
                  >
                    <TrackArtwork
                      artworkUrl={artist.artworkUrl}
                      localArtworkUri={artist.localArtworkUri}
                      dominantColor={artist.dominantColor}
                      size={36}
                      circular
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionText} numberOfLines={1}>
                        {artist.name}
                      </Text>
                      <Text style={styles.subText}>
                        {artist.isFollowed ? 'Following · ' : ''}Artist · {artist.trackCount} tracks
                      </Text>
                    </View>
                    <Ionicons name="arrow-forward" size={15} color="#8E8E93" />
                  </Pressable>
                ))}
              </View>
            )}

            {/* Matched Songs */}
            {combinedTracks.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.groupTitle}>
                  {query.trim().length < 2 ? 'Recent & Library Tracks' : 'Songs'}
                </Text>
                {combinedTracks.map((track) => (
                  <Pressable
                    key={track.id}
                    onPress={() => {
                      void playTrack(track, combinedTracks, 'Spotlight Search');
                      closePalette();
                    }}
                    style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                      styles.actionRow,
                      (hovered || pressed) && styles.actionRowHover,
                    ]}
                  >
                    <TrackArtwork
                      artworkUrl={track.artworkUrl}
                      localArtworkUri={track.localArtworkUri}
                      artworkAsset={track.artworkAsset}
                      dominantColor={track.dominantColor}
                      size={38}
                      borderRadius={6}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionText} numberOfLines={1}>
                        {track.title}
                      </Text>
                      <Text style={styles.subText} numberOfLines={1}>
                        {track.artist}
                      </Text>
                    </View>
                    <View style={styles.sourceChip}>
                      <Text style={styles.sourceChipText}>{getSourceLabel(track.sourceId)}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}

            {/* Matched Playlists */}
            {matchedPlaylists.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.groupTitle}>Playlists</Text>
                {matchedPlaylists.map((pl) => (
                  <Pressable
                    key={pl.id}
                    onPress={() => {
                      closePalette();
                      router.push(`/playlist/${encodeURIComponent(pl.id)}`);
                    }}
                    style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                      styles.actionRow,
                      (hovered || pressed) && styles.actionRowHover,
                    ]}
                  >
                    <View style={styles.actionIconBox}>
                      <Ionicons name="musical-notes-outline" size={16} color={Palette.white} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionText} numberOfLines={1}>
                        {pl.name}
                      </Text>
                      <Text style={styles.subText}>{pl.trackIds.length} songs</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    paddingTop: 84,
    paddingHorizontal: Spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 620,
    maxHeight: 520,
    backgroundColor: '#1F1F1F',
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.65,
    shadowRadius: 32,
    elevation: 20,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    height: 58,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  input: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.white,
    outlineStyle: 'none',
  } as never,
  escBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  escText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#A0A0AB',
    letterSpacing: 0.5,
  },
  resultsScroll: {
    maxHeight: 450,
  },
  resultsContent: {
    padding: 12,
    gap: 14,
  },
  group: {
    gap: 4,
  },
  groupTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#8E8E98',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    paddingHorizontal: 10,
    marginBottom: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.md,
  },
  actionRowHover: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  actionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
  },
  subText: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#9A9AA6',
    marginTop: 1,
  },
  shortcutHint: {
    marginLeft: 'auto',
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#8E8E98',
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  sourceChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(29,185,84,0.14)',
  },
  sourceChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Palette.brandGreen,
    textTransform: 'uppercase',
  },
});

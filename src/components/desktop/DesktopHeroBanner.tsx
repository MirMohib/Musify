import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PlayingEqualizer } from '@/components/PlayingEqualizer';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import type { Track } from '@/types/music';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { getSourceLabel, hexWithAlpha } from '@/utils/format';

interface DesktopHeroBannerProps {
  spotlightTrack: Track | null;
  queuePool: Track[];
}

export function DesktopHeroBanner({ spotlightTrack, queuePool }: DesktopHeroBannerProps) {
  const router = useRouter();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const setRightPanelTab = useDesktopUiStore((s) => s.setRightPanelTab);

  if (!spotlightTrack) return null;

  const isCurrent = currentTrack?.id === spotlightTrack.id;
  const isLiked = likedTrackIds.includes(spotlightTrack.id);
  const baseHex = spotlightTrack.dominantColor || '#1E3A8A';
  const gradTop = hexWithAlpha(
    buildDynamicPlayerGradient(baseHex, '#1D283A', '#14141C').top,
    0.85
  );

  const handlePrimaryPlay = () => {
    if (isCurrent) {
      void togglePlayPause();
    } else {
      const pool = queuePool.length > 0 ? queuePool : [spotlightTrack];
      void playTrack(spotlightTrack, pool, 'Featured Spotlight');
    }
  };

  const handleShuffleMix = () => {
    const pool = queuePool.length > 0 ? queuePool : [spotlightTrack];
    if (!shuffle) toggleShuffle();
    const randomTrack = pool[Math.floor(Math.random() * pool.length)] ?? spotlightTrack;
    void playTrack(randomTrack, pool, 'Featured Mix');
  };

  return (
    <LinearGradient
      colors={[gradTop, 'rgba(24,24,34,0.92)', '#13131A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.banner}
    >
      <TrackArtwork
        artworkUrl={spotlightTrack.artworkUrl}
        localArtworkUri={spotlightTrack.localArtworkUri}
        artworkAsset={spotlightTrack.artworkAsset}
        dominantColor={spotlightTrack.dominantColor}
        size={132}
        borderRadius={12}
      />

      <View style={styles.metaCol}>
        <View style={styles.eyebrowRow}>
          {isCurrent && <PlayingEqualizer active isPlaying={isPlaying} />}
          <Text style={styles.eyebrowText}>
            {isCurrent ? 'NOW SPINNING' : 'FEATURED FOR YOU'} ·{' '}
            {getSourceLabel(spotlightTrack.sourceId)}
          </Text>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {spotlightTrack.title}
        </Text>

        <Pressable
          onPress={() =>
            router.push({
              pathname: '/artist/[id]',
              params: {
                id: spotlightTrack.artistId || spotlightTrack.artist,
                name: spotlightTrack.artist,
              },
            })
          }
          style={{ alignSelf: 'flex-start' }}
        >
          <Text style={styles.artist} numberOfLines={1}>
            {spotlightTrack.artist}
            {spotlightTrack.album ? ` · ${spotlightTrack.album}` : ''}
          </Text>
        </Pressable>

        <View style={styles.actionsRow}>
          <Pressable
            onPress={handlePrimaryPlay}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.playPill,
              hovered && { backgroundColor: '#1ED760' },
              pressed && { opacity: 0.86 },
            ]}
          >
            <Ionicons
              name={isCurrent && isPlaying ? 'pause' : 'play'}
              size={16}
              color="#08080C"
            />
            <Text style={styles.playPillText}>
              {isCurrent && isPlaying ? 'Pause' : isCurrent ? 'Resume' : 'Play Now'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleShuffleMix}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.glassPill,
              hovered && styles.glassPillHover,
            ]}
          >
            <Ionicons name="shuffle" size={15} color={Palette.white} />
            <Text style={styles.glassPillText}>Shuffle Mix</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              if (!isCurrent) {
                const pool = queuePool.length > 0 ? queuePool : [spotlightTrack];
                void playTrack(spotlightTrack, pool, 'Featured Spotlight');
              }
              setRightPanelTab('lyrics');
            }}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.glassPill,
              hovered && styles.glassPillHover,
            ]}
          >
            <Ionicons name="mic-outline" size={15} color={Palette.brandGreen} />
            <Text style={styles.glassPillText}>Lyrics</Text>
          </Pressable>

          <Pressable
            onPress={() => void toggleLike(spotlightTrack)}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.heartBtn,
              hovered && styles.glassPillHover,
            ]}
            accessibilityLabel={isLiked ? 'Unlike song' : 'Like song'}
          >
            <Ionicons
              name={isLiked ? 'heart' : 'heart-outline'}
              size={17}
              color={isLiked ? Palette.brandGreen : Palette.white}
            />
          </Pressable>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: Palette.brandGreen,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 26,
    color: Palette.white,
    letterSpacing: -0.6,
    lineHeight: 32,
  },
  artist: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#C7C7D4',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 9,
    marginTop: 8,
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 18,
    height: 36,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brandGreen,
  },
  playPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#08080C',
  },
  glassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  glassPillHover: {
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  glassPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Palette.white,
  },
  heartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

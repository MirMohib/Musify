import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { ArtworkColorSampler } from '@/components/ArtworkColorSampler';
import { SeekSlider } from '@/components/SeekSlider';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { audioService } from '@/services/audio/AudioService';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export function DesktopPlayerBar() {
  const router = useRouter();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const positionMs = usePlayerStore((s) => s.positionMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeatMode = usePlayerStore((s) => s.repeatMode);

  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const playNext = usePlayerStore((s) => s.next);
  const playPrevious = usePlayerStore((s) => s.previous);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeatMode);

  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const volume = useDesktopUiStore((s) => s.volume);
  const setDesktopVolume = useDesktopUiStore((s) => s.setDesktopVolume);
  const coverExpanded = useDesktopUiStore((s) => s.coverExpanded);
  const toggleCoverExpanded = useDesktopUiStore((s) => s.toggleCoverExpanded);
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);

  const [volWidth, setVolWidth] = useState(88);
  const [prevVolume, setPrevVolume] = useState(1);

  const isLiked = Boolean(currentTrack && likedTrackIds.includes(currentTrack.id));

  const applyVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setDesktopVolume(clamped);
    void audioService.setVolume(clamped);
  };

  // Global desktop keyboard shortcuts
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.replace('/(tabs)/search');
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        void usePlayerStore.getState().togglePlayPause();
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        void usePlayerStore.getState().next();
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        void usePlayerStore.getState().previous();
      } else if (e.key.toLowerCase() === 'm') {
        const curVol = useDesktopUiStore.getState().volume;
        const nextVol = curVol > 0 ? 0 : 1;
        useDesktopUiStore.getState().setDesktopVolume(nextVol);
        void audioService.setVolume(nextVol);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [router]);

  const handleToggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      applyVolume(0);
    } else {
      applyVolume(prevVolume > 0 ? prevVolume : 1);
    }
  };

  return (
    <View style={styles.bar}>
      <ArtworkColorSampler track={currentTrack} />

      {/* Left: Track Info */}
      <View style={styles.leftCol}>
        {currentTrack ? (
          <>
            {!coverExpanded && (
              <View style={styles.thumbWrap}>
                <TrackArtwork
                  artworkUrl={currentTrack.artworkUrl}
                  localArtworkUri={currentTrack.localArtworkUri}
                  artworkAsset={currentTrack.artworkAsset}
                  dominantColor={currentTrack.dominantColor}
                  size={56}
                  borderRadius={4}
                />
                <Pressable
                  onPress={toggleCoverExpanded}
                  style={styles.expandThumbBtn}
                  accessibilityLabel="Expand cover preview"
                >
                  <Ionicons name="chevron-up" size={14} color={Palette.white} />
                </Pressable>
              </View>
            )}
            <View style={styles.metaCol}>
              <Pressable onPress={() => router.push('/player')}>
                <Text style={styles.trackTitle} numberOfLines={1}>
                  {currentTrack.title}
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/artist/[id]',
                    params: {
                      id: currentTrack.artistId || currentTrack.artist,
                      name: currentTrack.artist,
                    },
                  })
                }
              >
                <Text style={styles.trackArtist} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => void toggleLike(currentTrack)}
              hitSlop={8}
              accessibilityLabel={isLiked ? 'Unlike song' : 'Like song'}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={18}
                color={isLiked ? Palette.brandGreen : '#B3B3B3'}
              />
            </Pressable>
          </>
        ) : (
          <View style={styles.metaCol}>
            <Text style={styles.idleTitle}>Ready to play</Text>
            <Text style={styles.trackArtist}>Select a track to listen</Text>
          </View>
        )}
      </View>

      {/* Center: Playback Controls & Seek Slider */}
      <View style={styles.centerCol}>
        <View style={styles.controlsRow}>
          <Pressable
            onPress={toggleShuffle}
            hitSlop={8}
            accessibilityLabel="Toggle shuffle"
          >
            <Ionicons
              name="shuffle"
              size={18}
              color={shuffle ? Palette.brandGreen : '#B3B3B3'}
            />
          </Pressable>

          <Pressable
            onPress={() => void playPrevious()}
            hitSlop={8}
            accessibilityLabel="Previous track"
          >
            <Ionicons name="play-skip-back" size={20} color="#E5E5E5" />
          </Pressable>

          <Pressable
            onPress={() => void togglePlayPause()}
            style={({ pressed }) => [styles.playBtn, pressed && { transform: [{ scale: 0.95 }] }]}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={isBuffering ? 'ellipsis-horizontal' : isPlaying ? 'pause' : 'play'}
              size={18}
              color="#000000"
              style={!isPlaying && !isBuffering ? { marginLeft: 2 } : undefined}
            />
          </Pressable>

          <Pressable
            onPress={() => void playNext()}
            hitSlop={8}
            accessibilityLabel="Next track"
          >
            <Ionicons name="play-skip-forward" size={20} color="#E5E5E5" />
          </Pressable>

          <Pressable
            onPress={cycleRepeat}
            hitSlop={8}
            style={styles.repeatBtn}
            accessibilityLabel="Cycle repeat"
          >
            <Ionicons
              name="repeat"
              size={18}
              color={repeatMode !== 'off' ? Palette.brandGreen : '#B3B3B3'}
            />
            {repeatMode === 'one' && <Text style={styles.repeatOne}>1</Text>}
          </Pressable>
        </View>

        <View style={styles.seekWrap}>
          <SeekSlider
            positionMs={positionMs}
            durationMs={durationMs || currentTrack?.durationMs || 0}
            onSeek={(ms) => void seekTo(ms)}
          />
        </View>
      </View>

      {/* Right: Lyrics, Queue, Volume, Fullscreen */}
      <View style={styles.rightCol}>
        <Pressable
          onPress={() => toggleRightPanel('lyrics')}
          hitSlop={8}
          accessibilityLabel="Lyrics panel"
        >
          <Ionicons
            name="mic-outline"
            size={18}
            color={rightPanelOpen && rightPanelTab === 'lyrics' ? Palette.brandGreen : '#B3B3B3'}
          />
        </Pressable>

        <Pressable
          onPress={() => toggleRightPanel('queue')}
          hitSlop={8}
          accessibilityLabel="Queue panel"
        >
          <Ionicons
            name="list"
            size={19}
            color={rightPanelOpen && rightPanelTab === 'queue' ? Palette.brandGreen : '#B3B3B3'}
          />
        </Pressable>

        <Pressable onPress={handleToggleMute} hitSlop={8} accessibilityLabel="Mute toggle">
          <Ionicons
            name={volume === 0 ? 'volume-mute' : volume < 0.5 ? 'volume-low' : 'volume-high'}
            size={18}
            color="#B3B3B3"
          />
        </Pressable>

        <Pressable
          onLayout={(e: LayoutChangeEvent) => setVolWidth(e.nativeEvent.layout.width)}
          onPress={(evt) => {
            const ratio = Math.max(0, Math.min(1, evt.nativeEvent.locationX / Math.max(1, volWidth)));
            applyVolume(ratio);
          }}
          style={styles.volTrackWrap}
          accessibilityLabel="Volume slider"
        >
          <View style={styles.volTrackBg}>
            <View style={[styles.volTrackFill, { width: `${Math.round(volume * 100)}%` }]} />
          </View>
        </Pressable>

        <Pressable
          onPress={() => router.push('/player')}
          hitSlop={8}
          accessibilityLabel="Open full player"
        >
          <Ionicons name="expand-outline" size={18} color="#B3B3B3" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 92,
    backgroundColor: '#181818',
    borderTopWidth: 1,
    borderTopColor: '#282828',
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  leftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '28%',
    minWidth: 190,
  },
  thumbWrap: {
    position: 'relative',
  },
  expandThumbBtn: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
  },
  idleTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#B3B3B3',
  },
  trackTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
  },
  trackArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#B3B3B3',
    marginTop: 2,
  },
  centerCol: {
    flex: 1,
    maxWidth: 560,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    marginBottom: 4,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatBtn: {
    position: 'relative',
  },
  repeatOne: {
    position: 'absolute',
    top: -4,
    right: -5,
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: Palette.brandGreen,
  },
  seekWrap: {
    width: '100%',
  },
  rightCol: {
    width: '26%',
    minWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 14,
  },
  volTrackWrap: {
    width: 88,
    height: 20,
    justifyContent: 'center',
  },
  volTrackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#535353',
    overflow: 'hidden',
  },
  volTrackFill: {
    height: '100%',
    backgroundColor: Palette.white,
    borderRadius: 2,
  },
});

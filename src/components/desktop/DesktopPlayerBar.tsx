import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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
import { PlayingEqualizer } from '@/components/PlayingEqualizer';
import { SeekSlider } from '@/components/SeekSlider';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { audioService } from '@/services/audio/AudioService';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { getSourceLabel, hexWithAlpha } from '@/utils/format';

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
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);

  const [volWidth, setVolWidth] = useState(96);
  const [volHovered, setVolHovered] = useState(false);
  const [volDragging, setVolDragging] = useState(false);
  const [prevVolume, setPrevVolume] = useState(1);
  const volPointerIdRef = React.useRef<number | null>(null);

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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useDesktopUiStore.getState().toggleCommandPalette();
        return;
      }

      if (e.key === 'Escape' && useDesktopUiStore.getState().commandPaletteOpen) {
        useDesktopUiStore.getState().setCommandPaletteOpen(false);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;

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
  }, []);

  const handleToggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      applyVolume(0);
    } else {
      applyVolume(prevVolume > 0 ? prevVolume : 1);
    }
  };

  const accentHex = currentTrack?.dominantColor || Palette.brandGreen;
  const ambientTint = hexWithAlpha(
    buildDynamicPlayerGradient(accentHex, '#181822', '#101014').top,
    currentTrack ? 0.34 : 0.08
  );

  return (
    <LinearGradient
      colors={[ambientTint, '#101014', '#101014']}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 0.65, y: 0.5 }}
      style={styles.bar}
    >
      <ArtworkColorSampler track={currentTrack} />

      {/* Left: Artwork + Title + Source Pill + Like */}
      <View style={styles.leftCol}>
        {currentTrack ? (
          <>
            <Pressable
              onPress={() => toggleRightPanel('now-playing')}
              style={styles.thumbWrap}
              accessibilityLabel="Open Now Playing Studio"
            >
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={58}
                borderRadius={8}
              />
            </Pressable>

            <View style={styles.metaCol}>
              <View style={styles.titleLine}>
                <PlayingEqualizer active isPlaying={isPlaying} />
                <Pressable onPress={() => router.push('/player')} style={{ flexShrink: 1 }}>
                  <Text style={styles.trackTitle} numberOfLines={1}>
                    {currentTrack.title}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.artistLine}>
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
                  style={{ flexShrink: 1 }}
                >
                  <Text style={styles.trackArtist} numberOfLines={1}>
                    {currentTrack.artist}
                  </Text>
                </Pressable>
                <View style={styles.sourceChip}>
                  <Text style={styles.sourceChipText}>
                    {getSourceLabel(currentTrack.sourceId)}
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              onPress={() => void toggleLike(currentTrack)}
              hitSlop={8}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.iconActionBtn,
                hovered && styles.iconActionBtnHover,
              ]}
              accessibilityLabel={isLiked ? 'Unlike song' : 'Like song'}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={19}
                color={isLiked ? Palette.brandGreen : '#B8B8C4'}
              />
            </Pressable>
          </>
        ) : (
          <View style={styles.metaCol}>
            <Text style={styles.idleTitle}>Ready to play</Text>
            <Text style={styles.trackArtist}>Press Ctrl+K to search any song</Text>
          </View>
        )}
      </View>

      {/* Center: Playback Controls & Seek Slider */}
      <View style={styles.centerCol}>
        <View style={styles.controlsRow}>
          <Pressable
            onPress={toggleShuffle}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.smallCtrlBtn,
              hovered && styles.iconActionBtnHover,
            ]}
            accessibilityLabel="Toggle shuffle"
          >
            <Ionicons
              name="shuffle"
              size={18}
              color={shuffle ? Palette.brandGreen : '#B8B8C4'}
            />
          </Pressable>

          <Pressable
            onPress={() => void playPrevious()}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.smallCtrlBtn,
              hovered && styles.iconActionBtnHover,
            ]}
            accessibilityLabel="Previous track"
          >
            <Ionicons name="play-skip-back" size={20} color="#F2F2F7" />
          </Pressable>

          <Pressable
            onPress={() => void togglePlayPause()}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.playBtn,
              hovered && { backgroundColor: '#1ED760' },
              pressed && { opacity: 0.86 },
            ]}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={isBuffering ? 'ellipsis-horizontal' : isPlaying ? 'pause' : 'play'}
              size={19}
              color="#08080C"
              style={!isPlaying && !isBuffering ? { marginLeft: 2 } : undefined}
            />
          </Pressable>

          <Pressable
            onPress={() => void playNext()}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.smallCtrlBtn,
              hovered && styles.iconActionBtnHover,
            ]}
            accessibilityLabel="Next track"
          >
            <Ionicons name="play-skip-forward" size={20} color="#F2F2F7" />
          </Pressable>

          <Pressable
            onPress={cycleRepeat}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.smallCtrlBtn,
              styles.repeatBtn,
              hovered && styles.iconActionBtnHover,
            ]}
            accessibilityLabel="Cycle repeat"
          >
            <Ionicons
              name="repeat"
              size={18}
              color={repeatMode !== 'off' ? Palette.brandGreen : '#B8B8C4'}
            />
            {repeatMode === 'one' && <Text style={styles.repeatOne}>1</Text>}
          </Pressable>
        </View>

        <View style={styles.seekWrap}>
          <SeekSlider
            inline
            positionMs={positionMs}
            durationMs={durationMs || currentTrack?.durationMs || 0}
            onSeek={(ms) => void seekTo(ms)}
          />
        </View>
      </View>

      {/* Right: Studio, Lyrics, Queue, Volume, Fullscreen */}
      <View style={styles.rightCol}>
        <Pressable
          onPress={() => toggleRightPanel('now-playing')}
          hitSlop={6}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.iconActionBtn,
            hovered && styles.iconActionBtnHover,
          ]}
          accessibilityLabel="Now Playing Studio"
        >
          <Ionicons
            name="disc-outline"
            size={18}
            color={
              rightPanelOpen && rightPanelTab === 'now-playing'
                ? Palette.brandGreen
                : '#B8B8C4'
            }
          />
        </Pressable>

        <Pressable
          onPress={() => toggleRightPanel('lyrics')}
          hitSlop={6}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.iconActionBtn,
            hovered && styles.iconActionBtnHover,
          ]}
          accessibilityLabel="Lyrics panel"
        >
          <Ionicons
            name="mic-outline"
            size={18}
            color={
              rightPanelOpen && rightPanelTab === 'lyrics' ? Palette.brandGreen : '#B8B8C4'
            }
          />
        </Pressable>

        <Pressable
          onPress={() => toggleRightPanel('queue')}
          hitSlop={6}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.iconActionBtn,
            hovered && styles.iconActionBtnHover,
          ]}
          accessibilityLabel="Queue panel"
        >
          <Ionicons
            name="list"
            size={19}
            color={
              rightPanelOpen && rightPanelTab === 'queue' ? Palette.brandGreen : '#B8B8C4'
            }
          />
        </Pressable>

        <Pressable
          onPress={handleToggleMute}
          hitSlop={6}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.iconActionBtn,
            hovered && styles.iconActionBtnHover,
          ]}
          accessibilityLabel="Mute toggle"
        >
          <Ionicons
            name={volume === 0 ? 'volume-mute' : volume < 0.5 ? 'volume-low' : 'volume-high'}
            size={18}
            color="#B8B8C4"
          />
        </Pressable>

        <View
          onLayout={(e: LayoutChangeEvent) => setVolWidth(e.nativeEvent.layout.width)}
          style={[
            styles.volTrackWrap,
            Platform.OS === 'web' &&
              ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as never),
          ]}
          accessibilityLabel="Volume slider"
          {...(Platform.OS === 'web'
            ? ({
                onPointerEnter: () => setVolHovered(true),
                onPointerLeave: () => setVolHovered(false),
                onPointerDown: (e: {
                  pointerId: number;
                  clientX: number;
                  currentTarget: {
                    getBoundingClientRect: () => { left: number; width: number };
                    setPointerCapture?: (id: number) => void;
                  };
                  stopPropagation: () => void;
                  preventDefault: () => void;
                }) => {
                  e.stopPropagation();
                  e.preventDefault();
                  volPointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setVolDragging(true);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const w = Math.max(1, rect.width || volWidth);
                  applyVolume((e.clientX - rect.left) / w);
                },
                onPointerMove: (e: {
                  pointerId: number;
                  clientX: number;
                  currentTarget: {
                    getBoundingClientRect: () => { left: number; width: number };
                  };
                }) => {
                  if (volPointerIdRef.current !== e.pointerId) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const w = Math.max(1, rect.width || volWidth);
                  applyVolume((e.clientX - rect.left) / w);
                },
                onPointerUp: (e: {
                  pointerId: number;
                  clientX: number;
                  currentTarget: {
                    getBoundingClientRect: () => { left: number; width: number };
                    releasePointerCapture?: (id: number) => void;
                  };
                }) => {
                  if (volPointerIdRef.current !== e.pointerId) return;
                  volPointerIdRef.current = null;
                  e.currentTarget.releasePointerCapture?.(e.pointerId);
                  setVolDragging(false);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const w = Math.max(1, rect.width || volWidth);
                  applyVolume((e.clientX - rect.left) / w);
                },
                onPointerCancel: () => {
                  volPointerIdRef.current = null;
                  setVolDragging(false);
                },
              } as Record<string, unknown>)
            : {})}
        >
          <View pointerEvents="none" style={[styles.volTrackBg, (volHovered || volDragging) && { height: 5 }]}>
            <View
              pointerEvents="none"
              style={[
                styles.volTrackFill,
                {
                  width: `${Math.round(volume * 100)}%`,
                  backgroundColor: volHovered || volDragging ? Palette.brandGreen : Palette.white,
                },
              ]}
            />
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/player')}
          hitSlop={6}
          style={({ hovered }: { hovered?: boolean }) => [
            styles.iconActionBtn,
            hovered && styles.iconActionBtnHover,
          ]}
          accessibilityLabel="Open full player"
        >
          <Ionicons name="expand-outline" size={18} color="#B8B8C4" />
        </Pressable>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 88,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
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
    width: '29%',
    minWidth: 210,
  },
  thumbWrap: {
    position: 'relative',
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  artistLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  idleTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#D1D1DA',
  },
  trackTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  trackArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#A0A0AE',
  },
  sourceChip: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sourceChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#D1D1DA',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
    gap: 14,
    marginBottom: 4,
  },
  smallCtrlBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatBtn: {
    position: 'relative',
  },
  repeatOne: {
    position: 'absolute',
    top: 3,
    right: 4,
    fontFamily: FontFamily.bold,
    fontSize: 8.5,
    color: Palette.brandGreen,
  },
  seekWrap: {
    width: '100%',
  },
  rightCol: {
    width: '27%',
    minWidth: 210,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  iconActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionBtnHover: {
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  volTrackWrap: {
    width: 96,
    height: 22,
    justifyContent: 'center',
    marginHorizontal: 4,
  },
  volTrackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  volTrackFill: {
    height: '100%',
    borderRadius: 2,
  },
});

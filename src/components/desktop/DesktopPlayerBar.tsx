import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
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
  const pathname = usePathname();
  const isCanvasPlayer = pathname === '/player';

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const queueLength = usePlayerStore((s) => s.queue.length);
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

  const [volWidth, setVolWidth] = useState(92);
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

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useDesktopUiStore.getState().toggleCommandPalette();
        return;
      }

      if (e.key === 'Escape') {
        if (useDesktopUiStore.getState().commandPaletteOpen) {
          useDesktopUiStore.getState().setCommandPaletteOpen(false);
          return;
        }
        useDesktopUiStore.getState().closeTransientMenus();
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

    // Subscribe to Windows Taskbar thumbnail toolbar buttons (Previous / Play-Pause / Next)
    const unsubscribeTaskbarCmd = window.electronAPI?.media?.onCommand?.((command) => {
      const store = usePlayerStore.getState();
      if (command === 'previous') {
        void store.previous();
      } else if (command === 'togglePlayPause') {
        void store.togglePlayPause();
      } else if (command === 'next') {
        void store.next();
      }
    });

    // Wire OS MediaSession (Windows Win+A / Volume Flyout / Hardware Media Keys / macOS Now Playing)
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const bindAction = (
        action: MediaSessionAction,
        handler: MediaSessionActionHandler | null
      ) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // Ignore unsupported actions
        }
      };

      bindAction('play', () => {
        const s = usePlayerStore.getState();
        if (!s.isPlaying) void s.togglePlayPause();
      });
      bindAction('pause', () => {
        const s = usePlayerStore.getState();
        if (s.isPlaying) void s.togglePlayPause();
      });
      bindAction('previoustrack', () => {
        void usePlayerStore.getState().previous();
      });
      bindAction('nexttrack', () => {
        void usePlayerStore.getState().next();
      });
      bindAction('seekbackward', (details) => {
        const s = usePlayerStore.getState();
        const offsetMs = (details.seekOffset ?? 10) * 1000;
        void s.seekTo(Math.max(0, s.positionMs - offsetMs));
      });
      bindAction('seekforward', (details) => {
        const s = usePlayerStore.getState();
        const offsetMs = (details.seekOffset ?? 10) * 1000;
        const maxDur = s.durationMs || s.currentTrack?.durationMs || 0;
        void s.seekTo(maxDur > 0 ? Math.min(maxDur, s.positionMs + offsetMs) : s.positionMs + offsetMs);
      });
      bindAction('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          void usePlayerStore.getState().seekTo(details.seekTime * 1000);
        }
      });
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubscribeTaskbarCmd?.();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const hasTrack = Boolean(currentTrack);
    if (typeof document !== 'undefined') {
      document.title =
        hasTrack && isPlaying && currentTrack
          ? `${currentTrack.title} - ${currentTrack.artist}`
          : 'Musify';
    }

    if (typeof window !== 'undefined') {
      window.electronAPI?.media?.updateState?.({
        hasTrack,
        isPlaying,
        canPrev: hasTrack,
        canNext: hasTrack && queueLength > 0,
        title: currentTrack?.title ?? '',
        artist: currentTrack?.artist ?? '',
      });
    }

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = hasTrack
          ? isPlaying
            ? 'playing'
            : 'paused'
          : 'none';
      } catch {
        // Ignore read-only playbackState implementations
      }
    }
  }, [currentTrack, isPlaying, queueLength]);

  const handleToggleMute = () => {
    if (volume > 0) {
      setPrevVolume(volume);
      applyVolume(0);
    } else {
      applyVolume(prevVolume > 0 ? prevVolume : 1);
    }
  };

  const handleRightTabToggle = (tab: 'now-playing' | 'lyrics' | 'queue') => {
    if (isCanvasPlayer) {
      useDesktopUiStore.getState().setRightPanelTab(tab);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
      return;
    }
    toggleRightPanel(tab);
  };

  const handleToggleCanvasPlayer = () => {
    if (isCanvasPlayer) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    } else if (currentTrack) {
      router.push('/player');
    }
  };

  const volActive = volHovered || volDragging;
  const volThumbLeft = Math.max(0, Math.min(volWidth - 12, volume * volWidth - 6));

  return (
    <View style={styles.bar}>
      <ArtworkColorSampler track={currentTrack} />

      {/* Left: 56x56 Artwork + Title / Artist + Green Liked Checkmark */}
      <View style={styles.leftCol}>
        {currentTrack ? (
          <>
            <Pressable
              onPress={() => toggleRightPanel('now-playing')}
              style={styles.thumbWrap}
              accessibilityLabel="Toggle Now Playing view"
            >
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={56}
                borderRadius={4}
              />
            </Pressable>

            <View style={styles.metaCol}>
              <Pressable
                onPress={handleToggleCanvasPlayer}
                style={styles.metaTextBtn}
              >
                {({ hovered }: { hovered?: boolean }) => (
                  <Text
                    style={[styles.trackTitle, hovered && styles.hoverUnderline]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {currentTrack.title}
                  </Text>
                )}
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
                style={styles.metaTextBtn}
              >
                {({ hovered }: { hovered?: boolean }) => (
                  <Text
                    style={[
                      styles.trackArtist,
                      hovered && { color: Palette.white, textDecorationLine: 'underline' },
                    ]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {currentTrack.artist}
                  </Text>
                )}
              </Pressable>
            </View>

            <Pressable
              onPress={() => void toggleLike(currentTrack)}
              hitSlop={8}
              style={styles.likeCheckBtn}
              accessibilityLabel={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            >
              {({ hovered }: { hovered?: boolean }) => (
                <Ionicons
                  name={isLiked ? 'checkmark-circle' : 'add-circle-outline'}
                  size={19}
                  color={isLiked ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                />
              )}
            </Pressable>
          </>
        ) : (
          <View style={styles.metaCol}>
            <Text style={styles.idleTitle}>Not Playing</Text>
            <Text style={styles.trackArtist}>Pick any track to begin</Text>
          </View>
        )}
      </View>

      {/* Center: Transport Controls (White Circle Play) + Slim Progress Bar */}
      <View style={styles.centerCol}>
        <View style={styles.controlsRow}>
          <Pressable
            onPress={toggleShuffle}
            hitSlop={8}
            style={styles.ctrlSlot}
            accessibilityLabel="Toggle shuffle"
          >
            {({ hovered }: { hovered?: boolean }) => (
              <>
                <Ionicons
                  name="shuffle"
                  size={17}
                  color={shuffle ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                />
                {shuffle && <View style={styles.activeDot} />}
              </>
            )}
          </Pressable>

          <Pressable
            onPress={() => void playPrevious()}
            hitSlop={8}
            style={styles.ctrlSlot}
            accessibilityLabel="Previous track"
          >
            {({ hovered }: { hovered?: boolean }) => (
              <Ionicons
                name="play-skip-back"
                size={19}
                color={hovered ? Palette.white : '#B3B3B3'}
              />
            )}
          </Pressable>

          <Pressable
            onPress={() => void togglePlayPause()}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.playBtnWhite,
              hovered && { transform: [{ scale: 1.05 }] },
              pressed && { opacity: 0.88 },
            ]}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={isBuffering ? 'ellipsis-horizontal' : isPlaying ? 'pause' : 'play'}
              size={17}
              color="#000000"
              style={!isPlaying && !isBuffering ? { marginLeft: 1.5 } : undefined}
            />
          </Pressable>

          <Pressable
            onPress={() => void playNext()}
            hitSlop={8}
            style={styles.ctrlSlot}
            accessibilityLabel="Next track"
          >
            {({ hovered }: { hovered?: boolean }) => (
              <Ionicons
                name="play-skip-forward"
                size={19}
                color={hovered ? Palette.white : '#B3B3B3'}
              />
            )}
          </Pressable>

          <Pressable
            onPress={cycleRepeat}
            hitSlop={8}
            style={styles.ctrlSlot}
            accessibilityLabel="Cycle repeat"
          >
            {({ hovered }: { hovered?: boolean }) => (
              <>
                <Ionicons
                  name="repeat"
                  size={17}
                  color={
                    repeatMode !== 'off'
                      ? Palette.brandGreen
                      : hovered
                        ? Palette.white
                        : '#B3B3B3'
                  }
                />
                {repeatMode !== 'off' && <View style={styles.activeDot} />}
                {repeatMode === 'one' && <Text style={styles.repeatOne}>1</Text>}
              </>
            )}
          </Pressable>
        </View>

        <View style={styles.seekWrap}>
          <SeekSlider
            inline
            showTotalDuration
            positionMs={positionMs}
            durationMs={durationMs || currentTrack?.durationMs || 0}
            onSeek={(ms) => void seekTo(ms)}
          />
        </View>
      </View>

      {/* Right: Lyrics, Queue, Devices, Volume, Now Playing Toggle, Full-Canvas Expand */}
      <View style={styles.rightCol}>
        <Pressable
          onPress={() => handleRightTabToggle('lyrics')}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel="Lyrics"
        >
          {({ hovered }: { hovered?: boolean }) => {
            const active = !isCanvasPlayer && rightPanelOpen && rightPanelTab === 'lyrics';
            return (
              <>
                <Ionicons
                  name="mic-outline"
                  size={17}
                  color={active ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                />
                {active && <View style={styles.activeDot} />}
              </>
            );
          }}
        </Pressable>

        <Pressable
          onPress={() => handleRightTabToggle('queue')}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel="Queue"
        >
          {({ hovered }: { hovered?: boolean }) => {
            const active = !isCanvasPlayer && rightPanelOpen && rightPanelTab === 'queue';
            return (
              <>
                <Ionicons
                  name="reorder-three-outline"
                  size={20}
                  color={active ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                />
                {active && <View style={styles.activeDot} />}
              </>
            );
          }}
        </Pressable>

        <Pressable
          onPress={() => router.push('/devices')}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel="Connect to a device"
        >
          {({ hovered }: { hovered?: boolean }) => (
            <Ionicons
              name="desktop-outline"
              size={16}
              color={hovered ? Palette.white : '#B3B3B3'}
            />
          )}
        </Pressable>

        <Pressable
          onPress={handleToggleMute}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel="Mute toggle"
        >
          {({ hovered }: { hovered?: boolean }) => (
            <Ionicons
              name={
                volume === 0 ? 'volume-mute-outline' : volume < 0.5 ? 'volume-low-outline' : 'volume-medium-outline'
              }
              size={18}
              color={hovered ? Palette.white : '#B3B3B3'}
            />
          )}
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
          <View pointerEvents="none" style={styles.volTrackBg}>
            <View
              pointerEvents="none"
              style={[
                styles.volTrackFill,
                {
                  width: `${Math.round(volume * 100)}%`,
                  backgroundColor: volActive ? Palette.brandGreen : Palette.white,
                },
              ]}
            />
          </View>
          {volActive && (
            <View
              pointerEvents="none"
              style={[
                styles.volThumb,
                {
                  left: volThumbLeft,
                },
              ]}
            />
          )}
        </View>

        <Pressable
          onPress={() => handleRightTabToggle('now-playing')}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel="Now Playing view"
        >
          {({ hovered }: { hovered?: boolean }) => {
            const active = !isCanvasPlayer && rightPanelOpen && rightPanelTab === 'now-playing';
            return (
              <>
                <Ionicons
                  name="browsers-outline"
                  size={16}
                  color={active ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                />
                {active && <View style={styles.activeDot} />}
              </>
            );
          }}
        </Pressable>

        <Pressable
          onPress={handleToggleCanvasPlayer}
          hitSlop={6}
          style={styles.iconActionBtn}
          accessibilityLabel={isCanvasPlayer ? 'Exit full player' : 'Open full screen player'}
        >
          {({ hovered }: { hovered?: boolean }) => (
            <Ionicons
              name={isCanvasPlayer ? 'contract-outline' : 'expand-outline'}
              size={16}
              color={isCanvasPlayer ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 76,
    backgroundColor: '#000000',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  leftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '30%',
    maxWidth: '30%',
    minWidth: 180,
    overflow: 'hidden',
  },
  thumbWrap: {
    flexShrink: 0,
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    gap: 2,
  },
  metaTextBtn: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minWidth: 0,
  },
  idleTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#B3B3B3',
  },
  trackTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: Palette.white,
  },
  hoverUnderline: {
    textDecorationLine: 'underline',
  },
  trackArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#B3B3B3',
  },
  likeCheckBtn: {
    marginLeft: 4,
    width: 28,
    height: 28,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCol: {
    flex: 1,
    maxWidth: 608,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    marginBottom: 4,
  },
  ctrlSlot: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  playBtnWhite: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    bottom: 0,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.brandGreen,
  },
  repeatOne: {
    position: 'absolute',
    top: 2,
    right: 2,
    fontFamily: FontFamily.bold,
    fontSize: 8,
    color: Palette.brandGreen,
  },
  seekWrap: {
    width: '100%',
  },
  rightCol: {
    width: '30%',
    minWidth: 210,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  iconActionBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  volTrackWrap: {
    width: 92,
    height: 20,
    justifyContent: 'center',
    marginHorizontal: 2,
    position: 'relative',
  },
  volTrackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4D4D4D',
    overflow: 'hidden',
  },
  volTrackFill: {
    height: '100%',
    borderRadius: 2,
  },
  volThumb: {
    position: 'absolute',
    top: 4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Palette.white,
  },
});

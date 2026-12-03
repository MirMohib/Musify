import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArtworkColorSampler } from '@/components/ArtworkColorSampler';
import { AddToPlaylistModal } from '@/components/PlaylistModal';
import { SeekSlider } from '@/components/SeekSlider';
import { SleepTimerSheet } from '@/components/SleepTimerSheet';
import { SyncedLyricsCard } from '@/components/SyncedLyricsCard';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { audioService } from '@/services/audio/AudioService';
import { isTrackDownloadable } from '@/services/sources/sourceRegistry';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { getSourceLabel } from '@/utils/format';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

const PlayerSeekSection = React.memo(function PlayerSeekSection({
  onScrubChange,
}: {
  onScrubChange?: (scrubbing: boolean) => void;
}) {
  const positionMs = usePlayerStore((s) => s.positionMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const seekTo = usePlayerStore((s) => s.seekTo);

  return (
    <SeekSlider
      positionMs={positionMs}
      durationMs={durationMs}
      onSeek={seekTo}
      onScrubChange={onScrubChange}
    />
  );
});

export default function FullPlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const contextTitle = usePlayerStore((s) => s.contextTitle);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);

  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);

  const tracksById = useLibraryStore((s) => s.tracksById);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const toggleFollowArtist = useLibraryStore((s) => s.toggleFollowArtist);
  const autoplaySimilar = useSettingsStore((s) => s.settings.autoplaySimilar);
  const downloads = useDownloadStore((s) => s.downloads);
  const downloadTrack = useDownloadStore((s) => s.downloadTrack);
  const pauseDownload = useDownloadStore((s) => s.pauseDownload);
  const resumeDownload = useDownloadStore((s) => s.resumeDownload);
  const toggleRightPanel = useDesktopUiStore((s) => s.toggleRightPanel);

  const [savedInOpen, setSavedInOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const [artScale] = useState(() => new Animated.Value(isPlaying ? 1 : 0.92));

  useEffect(() => {
    Animated.spring(artScale, {
      toValue: isPlaying ? 1 : 0.92,
      friction: 7,
      tension: 65,
      useNativeDriver: true,
    }).start();
  }, [isPlaying, artScale]);

  const dismissPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderRelease: (_, g) => {
          if (g.dy > 62) {
            router.back();
          }
        },
      }),
    [router]
  );

  const currentArtist = currentTrack?.artist;
  const artistTracksCount = useMemo(() => {
    if (!currentArtist) return 0;
    const target = currentArtist.toLowerCase();
    return Object.values(tracksById).filter(
      (t) => t.artist.toLowerCase() === target
    ).length;
  }, [tracksById, currentArtist]);

  if (!currentTrack) {
    return (
      <View
        style={[
          styles.emptyRoot,
          { backgroundColor: isDesktop ? '#121212' : theme.background, paddingTop: isDesktop ? 20 : insets.top + 12 },
        ]}
      >
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-down" size={28} color={theme.text} />
        </Pressable>
        <Text style={[styles.emptyText, { color: theme.text }]}>Nothing playing right now.</Text>
      </View>
    );
  }

  const isLiked = likedTrackIds.includes(currentTrack.id);
  const inPlaylist = playlists.some((p) => p.trackIds.includes(currentTrack.id));
  const isSaved = isLiked || inPlaylist;
  const isArtistFollowed = followedArtists.some(
    (a) => a.trim().toLowerCase() === currentTrack.artist.trim().toLowerCase()
  );

  const gradient = buildDynamicPlayerGradient(
    currentTrack.dominantColor || '#6B2424',
    isDesktop ? '#5B1F1F' : theme.surfaceElevated,
    isDesktop ? '#1A1212' : theme.background
  );
  const artSize = Math.min(SCREEN_WIDTH - 48, 380);
  const canDownload = isTrackDownloadable(currentTrack);
  const dlRecord = downloads[currentTrack.id];
  const isDownloaded = dlRecord?.status === 'completed';
  const isDownloading = dlRecord?.status === 'downloading';
  const isPausedDl = dlRecord?.status === 'paused';
  const timerActive = sleepTimerMode !== 'off';
  const upNextTrack =
    currentIndex >= 0 && currentIndex + 1 < queue.length ? queue[currentIndex + 1] : null;

  const cyclePlaybackSpeed = () => {
    Haptics.selectionAsync().catch(() => {});
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    audioService.setPlaybackRate(nextRate).catch(() => {});
  };

  const handleDirectDownload = async () => {
    Haptics.selectionAsync().catch(() => {});
    try {
      if (isDownloading) {
        await pauseDownload(currentTrack.id);
      } else if (isPausedDl) {
        await resumeDownload(currentTrack);
      } else if (!isDownloaded) {
        await downloadTrack(currentTrack);
      }
    } catch (err) {
      Alert.alert(
        'Download Failed',
        err instanceof Error ? err.message : 'Unable to download this track.'
      );
    }
  };

  // Minimal Spotify-style Full-Canvas Desktop View (Screenshot 6)
  if (isDesktop) {
    return (
      <LinearGradient
        colors={[gradient.top, gradient.mid, '#181414']}
        locations={[0, 0.68, 1]}
        style={styles.desktopCanvasRoot}
      >
        <ArtworkColorSampler track={currentTrack} />

        <ScrollView
          contentContainerStyle={styles.desktopCanvasScroll}
          showsVerticalScrollIndicator={false}
        >
          {/* Canvas Top Header */}
          <View style={styles.desktopCanvasHeader}>
            <Text style={styles.desktopContextTitle} numberOfLines={1}>
              {contextTitle || currentTrack.album || 'Liked Songs'}
            </Text>

            <View style={styles.desktopCanvasActions}>
              <Pressable
                onPress={cyclePlaybackSpeed}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopSpeedBadge,
                  hovered && { borderColor: Palette.white },
                ]}
                accessibilityLabel={`Playback speed ${playbackRate}x`}
              >
                <Text style={styles.desktopSpeedText}>{playbackRate}x</Text>
              </Pressable>

              <Pressable
                onPress={() => setTimerOpen(true)}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCanvasIconBtn,
                  hovered && styles.desktopCanvasIconHover,
                ]}
                accessibilityLabel="Sleep timer"
              >
                <Ionicons
                  name="timer-outline"
                  size={18}
                  color={timerActive ? Palette.brandGreen : 'rgba(255,255,255,0.8)'}
                />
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
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCanvasIconBtn,
                  hovered && styles.desktopCanvasIconHover,
                ]}
                accessibilityLabel="Go to artist"
              >
                <Ionicons name="person-outline" size={17} color="rgba(255,255,255,0.8)" />
              </Pressable>

              <Pressable
                onPress={() => {
                  router.back();
                  toggleRightPanel('lyrics');
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCanvasIconBtn,
                  hovered && styles.desktopCanvasIconHover,
                ]}
                accessibilityLabel="Lyrics panel"
              >
                <Ionicons name="mic-outline" size={18} color="rgba(255,255,255,0.8)" />
              </Pressable>

              <View style={styles.desktopCanvasDivider} />

              <Pressable
                onPress={() =>
                  router.push({ pathname: '/track-options', params: { trackId: currentTrack.id } })
                }
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCanvasIconBtn,
                  hovered && styles.desktopCanvasIconHover,
                ]}
                accessibilityLabel="More options"
              >
                <Ionicons
                  name="ellipsis-horizontal"
                  size={18}
                  color="rgba(255,255,255,0.8)"
                />
              </Pressable>

              <Pressable
                onPress={() => {
                  if (router.canGoBack()) {
                    router.back();
                  } else {
                    router.replace('/(tabs)');
                  }
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCanvasIconBtn,
                  hovered && styles.desktopCanvasIconHover,
                ]}
                accessibilityLabel="Minimize Now Playing canvas"
              >
                <Ionicons name="contract-outline" size={18} color={Palette.white} />
              </Pressable>
            </View>
          </View>

          {/* Centered Large Rounded Square Artwork */}
          <View style={[styles.desktopCenterArtWrap, Shadows.artwork]}>
            <TrackArtwork
              artworkUrl={currentTrack.artworkUrl}
              localArtworkUri={currentTrack.localArtworkUri}
              artworkAsset={currentTrack.artworkAsset}
              dominantColor={currentTrack.dominantColor}
              size={380}
              borderRadius={12}
            />
          </View>

          {/* Side-by-Side Bottom Cards: About the artist + Credits (Screenshot 6) */}
          <View style={styles.desktopCardsGrid}>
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
              style={styles.desktopInfoCard}
            >
              <View style={styles.desktopArtistBanner}>
                <TrackArtwork
                  artworkUrl={currentTrack.artworkUrl}
                  localArtworkUri={currentTrack.localArtworkUri}
                  artworkAsset={currentTrack.artworkAsset}
                  dominantColor={currentTrack.dominantColor}
                  size={440}
                  borderRadius={0}
                  style={styles.desktopArtistBannerImg}
                />
                <LinearGradient
                  colors={['rgba(0,0,0,0.45)', 'rgba(18,18,18,0.88)']}
                  style={styles.desktopArtistBannerOverlay}
                >
                  <Text style={styles.desktopCardHeading}>About the artist</Text>
                </LinearGradient>
              </View>
              <View style={styles.desktopCardPad}>
                <View style={styles.desktopArtistRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.desktopArtistName} numberOfLines={1}>
                      {currentTrack.artist}
                    </Text>
                    <Text style={styles.desktopCardSub}>
                      {artistTracksCount > 0
                        ? `${artistTracksCount} ${artistTracksCount === 1 ? 'track' : 'tracks'} in catalog · ${getSourceLabel(currentTrack.sourceId)}`
                        : getSourceLabel(currentTrack.sourceId)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void toggleFollowArtist(currentTrack.artist);
                    }}
                    style={styles.desktopFollowPill}
                  >
                    <Text style={styles.desktopFollowPillText}>
                      {isArtistFollowed ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>

            <View style={[styles.desktopInfoCard, styles.desktopCardPad]}>
              <View style={styles.desktopCreditsTopRow}>
                <Text style={styles.desktopCardHeading}>Credits</Text>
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
                  <Text style={styles.desktopShowAllText}>Show all</Text>
                </Pressable>
              </View>

              <View style={styles.desktopCreditEntry}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.desktopCreditValue} numberOfLines={1}>
                    {currentTrack.artist}
                  </Text>
                  <Text style={styles.desktopCardSub}>Main Artist</Text>
                </View>
                <Pressable
                  onPress={() => void toggleFollowArtist(currentTrack.artist)}
                  style={styles.desktopFollowPill}
                >
                  <Text style={styles.desktopFollowPillText}>
                    {isArtistFollowed ? 'Following' : 'Follow'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.desktopCreditEntry}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.desktopCreditValue} numberOfLines={1}>
                    {currentTrack.album || currentTrack.title}
                  </Text>
                  <Text style={styles.desktopCardSub}>
                    Source · {getSourceLabel(currentTrack.sourceId)}
                  </Text>
                </View>
                {canDownload && (
                  <Pressable onPress={handleDirectDownload} style={styles.desktopFollowPill}>
                    <Text style={styles.desktopFollowPillText}>
                      {isDownloaded
                        ? 'Saved'
                        : isDownloading
                          ? 'Saving...'
                          : 'Download'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          {/* Synced Lyrics Below */}
          <View style={styles.desktopLyricsContainer}>
            <SyncedLyricsCard
              track={currentTrack}
              cardBg="rgba(18, 18, 18, 0.72)"
              backdropColor={gradient.top}
            />
          </View>
        </ScrollView>

        <AddToPlaylistModal
          visible={savedInOpen}
          track={currentTrack}
          onClose={() => setSavedInOpen(false)}
        />
        <SleepTimerSheet visible={timerOpen} onClose={() => setTimerOpen(false)} />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={[gradient.top, gradient.mid, gradient.bottom]}
      locations={[0, 0.52, 1]}
      style={styles.root}
    >
      <ArtworkColorSampler track={currentTrack} />

      <ScrollView
        scrollEnabled={!isScrubbing}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 8,
            paddingBottom: Math.max(insets.bottom, 22),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View {...dismissPan.panHandlers}>
          <View style={styles.dragHandle} />

          {/* Top Bar */}
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Minimize player">
              <Ionicons name="chevron-down" size={26} color={Palette.white} />
            </Pressable>
            <View style={styles.contextWrap}>
              <Text style={styles.contextLabel} numberOfLines={1}>
                {contextTitle || currentTrack.album || 'Now Playing'}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/track-options', params: { trackId: currentTrack.id } })
              }
              hitSlop={12}
              accessibilityLabel="Track options"
            >
              <Ionicons name="ellipsis-horizontal" size={24} color={Palette.white} />
            </Pressable>
          </View>
        </View>

        {/* Animated Artwork */}
        <Animated.View
          style={[
            styles.artworkWrap,
            Shadows.artwork,
            { transform: [{ scale: artScale }] },
          ]}
        >
          <TrackArtwork
            artworkUrl={currentTrack.artworkUrl}
            localArtworkUri={currentTrack.localArtworkUri}
            artworkAsset={currentTrack.artworkAsset}
            dominantColor={currentTrack.dominantColor}
            size={artSize}
            borderRadius={10}
          />
        </Animated.View>

        {/* Track Title + Artist + Saved In (+) button */}
        <View style={styles.titleRow}>
          <View style={{ flex: 1, paddingRight: 14 }}>
            <Text style={styles.trackTitle} numberOfLines={1}>
              {currentTrack.title}
            </Text>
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
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setSavedInOpen(true);
            }}
            hitSlop={10}
            accessibilityLabel={isSaved ? 'Manage saved playlists' : 'Save to library or playlist'}
          >
            <Ionicons
              name={isSaved ? 'checkmark-circle' : 'add-circle-outline'}
              size={28}
              color={isSaved ? Palette.brandGreen : Palette.white}
            />
          </Pressable>
        </View>

        {/* Seek Bar */}
        <View style={styles.sliderWrap}>
          <PlayerSeekSection onScrubChange={setIsScrubbing} />
        </View>

        {/* 5 Transport Controls */}
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              cycleRepeatMode();
            }}
            hitSlop={10}
            style={styles.controlSlot}
            accessibilityLabel={`Repeat mode: ${repeatMode}`}
          >
            <Ionicons
              name="repeat"
              size={25}
              color={repeatMode !== 'off' ? Palette.brandGreen : Palette.white}
            />
            {repeatMode !== 'off' && (
              <View style={styles.activeDot}>
                {repeatMode === 'one' && <Text style={styles.repeatOne}>1</Text>}
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              previous();
            }}
            hitSlop={10}
            accessibilityLabel="Previous track"
          >
            <Ionicons name="play-skip-back" size={32} color={Palette.white} />
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              togglePlayPause();
            }}
            style={styles.playCircle}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={30}
              color={gradient.playIconColor}
              style={!isPlaying ? { marginLeft: 3 } : undefined}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              next();
            }}
            hitSlop={10}
            accessibilityLabel="Next track"
          >
            <Ionicons name="play-skip-forward" size={32} color={Palette.white} />
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTimerOpen(true);
            }}
            hitSlop={10}
            style={styles.controlSlot}
            accessibilityLabel="Sleep timer"
          >
            <Ionicons
              name="timer-outline"
              size={25}
              color={timerActive ? Palette.brandGreen : Palette.white}
            />
            {timerActive && <View style={styles.activeDot} />}
          </Pressable>
        </View>

        {/* Bottom Utility Bar */}
        <View style={styles.bottomActions}>
          <View style={styles.leftUtilityIcons}>
            <Pressable
              onPress={() => router.push('/devices')}
              hitSlop={12}
              accessibilityLabel="Connect to a device"
            >
              <Ionicons name="phone-portrait-outline" size={21} color={Palette.white} />
            </Pressable>

            <Pressable
              onPress={cyclePlaybackSpeed}
              hitSlop={10}
              style={[
                styles.speedPill,
                playbackRate !== 1 && { borderColor: Palette.brandGreen },
              ]}
              accessibilityLabel={`Playback speed ${playbackRate}x`}
            >
              <Text
                style={[
                  styles.speedPillText,
                  playbackRate !== 1 && { color: Palette.brandGreen },
                ]}
              >
                {playbackRate}x
              </Text>
            </Pressable>
          </View>

          <View style={styles.rightUtilityIcons}>
            {canDownload && (
              <Pressable
                onPress={handleDirectDownload}
                hitSlop={12}
                accessibilityLabel={
                  isDownloaded
                    ? 'Downloaded offline'
                    : isDownloading
                      ? 'Downloading track'
                      : 'Download track'
                }
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color={Palette.brandGreen} />
                ) : (
                  <Ionicons
                    name={
                      isDownloaded
                        ? 'checkmark-circle'
                        : isPausedDl
                          ? 'pause-circle-outline'
                          : 'arrow-down-circle-outline'
                    }
                    size={22}
                    color={isDownloaded ? Palette.brandGreen : Palette.white}
                  />
                )}
              </Pressable>
            )}
            <Pressable
              onPress={() =>
                router.push({ pathname: '/share', params: { trackId: currentTrack.id } })
              }
              hitSlop={12}
              accessibilityLabel="Share track"
            >
              <Ionicons name="share-outline" size={21} color={Palette.white} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/queue')}
              hitSlop={12}
              accessibilityLabel="Open queue"
            >
              <Ionicons name="reorder-three" size={24} color={Palette.white} />
            </Pressable>
          </View>
        </View>

        {(upNextTrack || autoplaySimilar) && (
          <Pressable
            onPress={() => router.push('/queue')}
            style={[styles.upNextPill, { backgroundColor: gradient.cardBg }]}
            accessibilityLabel="Open upcoming queue"
          >
            <Ionicons
              name={upNextTrack ? 'list-outline' : 'infinite'}
              size={15}
              color={Palette.brandGreen}
            />
            <Text style={styles.upNextText} numberOfLines={1}>
              {upNextTrack
                ? `Up Next · ${upNextTrack.title} — ${upNextTrack.artist}`
                : 'Endless Mix · Similar song plays next'}
            </Text>
            <Ionicons name="chevron-forward" size={15} color="rgba(255,255,255,0.65)" />
          </Pressable>
        )}

        <SyncedLyricsCard
          track={currentTrack}
          cardBg={gradient.cardBg}
          backdropColor={gradient.top}
        />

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
          style={[styles.aboutCard, { backgroundColor: gradient.cardBg }]}
        >
          <View style={styles.aboutBannerWrap}>
            <TrackArtwork
              artworkUrl={currentTrack.artworkUrl}
              localArtworkUri={currentTrack.localArtworkUri}
              artworkAsset={currentTrack.artworkAsset}
              dominantColor={currentTrack.dominantColor}
              size={SCREEN_WIDTH - 48}
              borderRadius={0}
              style={styles.aboutBannerImage}
            />
            <LinearGradient
              colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.1)', 'rgba(0,0,0,0.72)']}
              style={styles.aboutBannerOverlay}
            >
              <Text style={styles.aboutCardTitle}>About the artist</Text>
            </LinearGradient>
          </View>

          <View style={styles.aboutBody}>
            <View style={styles.aboutTitleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.aboutArtistName} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
                <Text style={styles.aboutMeta}>
                  {artistTracksCount > 0
                    ? `${artistTracksCount} ${artistTracksCount === 1 ? 'track' : 'tracks'} in catalog · ${getSourceLabel(currentTrack.sourceId)}`
                    : getSourceLabel(currentTrack.sourceId)}
                </Text>
              </View>
              <View style={styles.viewArtistPill}>
                <Text style={styles.viewArtistText}>View</Text>
              </View>
            </View>
          </View>
        </Pressable>

        <Pressable
          onPress={() => setInfoExpanded((v) => !v)}
          style={[styles.creditsCard, { backgroundColor: gradient.cardBg }]}
        >
          <View style={styles.creditsHeader}>
            <Text style={styles.creditsTitle}>Track Info &amp; Credits</Text>
            <Ionicons
              name={infoExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color="rgba(255,255,255,0.75)"
            />
          </View>
          {infoExpanded && (
            <Text style={styles.creditsBody}>
              {currentTrack.lyricsPreview ||
                `Source: ${getSourceLabel(currentTrack.sourceId)}\nLicense: ${
                  currentTrack.license || 'Audio Stream'
                }\n${
                  canDownload
                    ? 'Offline Download: Available in Track Options (···)'
                    : 'Offline Download: Streaming / Local only'
                }`}
            </Text>
          )}
        </Pressable>
      </ScrollView>

      <AddToPlaylistModal
        visible={savedInOpen}
        track={currentTrack}
        onClose={() => setSavedInOpen(false)}
      />

      <SleepTimerSheet
        visible={timerOpen}
        onClose={() => setTimerOpen(false)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyRoot: {
    flex: 1,
    padding: Spacing.lg,
  },
  emptyText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    marginTop: 40,
    textAlign: 'center',
  },

  /* Desktop Full-Canvas Styles (Screenshot 6) */
  desktopCanvasRoot: {
    flex: 1,
  },
  desktopCanvasScroll: {
    paddingHorizontal: 28,
    paddingTop: 18,
    paddingBottom: 36,
    flexGrow: 1,
  },
  desktopCanvasHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  desktopContextTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.white,
  },
  desktopCanvasActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  desktopSpeedBadge: {
    paddingHorizontal: 9,
    height: 26,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  desktopSpeedText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Palette.white,
  },
  desktopCanvasIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopCanvasIconHover: {
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  desktopCanvasDivider: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginHorizontal: 4,
  },
  desktopCenterArtWrap: {
    alignSelf: 'center',
    marginTop: 36,
    marginBottom: 44,
  },
  desktopCardsGrid: {
    width: '100%',
    maxWidth: 940,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 16,
  },
  desktopInfoCard: {
    flex: 1,
    minWidth: 320,
    backgroundColor: 'rgba(24, 24, 24, 0.78)',
    borderRadius: 10,
    overflow: 'hidden',
  },
  desktopArtistBanner: {
    height: 156,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  desktopArtistBannerImg: {
    width: '100%',
    height: 220,
  },
  desktopArtistBannerOverlay: {
    ...StyleSheet.absoluteFill,
    padding: 18,
    justifyContent: 'flex-end',
  },
  desktopCardPad: {
    padding: 18,
    gap: 14,
  },
  desktopCardHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.white,
  },
  desktopArtistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  desktopArtistName: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  desktopCardSub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
    marginTop: 2,
  },
  desktopFollowPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
  },
  desktopFollowPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: Palette.white,
  },
  desktopCreditsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  desktopShowAllText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#B3B3B3',
  },
  desktopCreditEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  desktopCreditValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
    color: Palette.white,
  },
  desktopLyricsContainer: {
    width: '100%',
    maxWidth: 940,
    alignSelf: 'center',
  },

  /* Mobile Full Player Styles */
  scrollContent: {
    paddingHorizontal: 24,
    flexGrow: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  dragHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.34)',
    marginBottom: 12,
  },
  contextWrap: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  contextLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.white,
  },
  artworkWrap: {
    alignSelf: 'center',
    marginBottom: 26,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trackTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
    letterSpacing: -0.4,
  },
  trackArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 15.5,
    color: 'rgba(255,255,255,0.74)',
    marginTop: 3,
  },
  sliderWrap: {
    marginTop: 18,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  controlSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  playCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    bottom: -7,
    minWidth: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatOne: {
    fontSize: 8,
    fontFamily: FontFamily.bold,
    color: '#121212',
    paddingHorizontal: 2,
  },
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
  },
  leftUtilityIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  speedPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  speedPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: Palette.white,
  },
  rightUtilityIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  upNextPill: {
    marginTop: 14,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  upNextText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.88)',
  },
  aboutCard: {
    marginTop: 22,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  aboutBannerWrap: {
    height: 144,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  aboutBannerImage: {
    width: '100%',
    height: 180,
  },
  aboutBannerOverlay: {
    ...StyleSheet.absoluteFill,
    padding: 16,
    justifyContent: 'flex-start',
  },
  aboutCardTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  aboutBody: {
    padding: 16,
  },
  aboutTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  aboutArtistName: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: Palette.white,
  },
  aboutMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 3,
  },
  viewArtistPill: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: Radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  viewArtistText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Palette.white,
  },
  creditsCard: {
    marginTop: 12,
    borderRadius: Radii.xl,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  creditsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  creditsTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
    color: Palette.white,
  },
  creditsBody: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.78)',
    marginTop: 10,
  },
});

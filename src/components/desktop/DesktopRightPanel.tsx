import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SyncedLyricsCard } from '@/components/SyncedLyricsCard';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii } from '@/constants/theme';
import {
  fetchTrackLyrics,
  findActiveLyricIndex,
  type TrackLyricsResult,
} from '@/services/lyrics/lrclibService';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { getSourceLabel } from '@/utils/format';

const ARABIC_URDU_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function isRtlText(text?: string | null): boolean {
  return Boolean(text && ARABIC_URDU_REGEX.test(text));
}

interface LyricsPreviewProps {
  track: Track;
  onOpenFullLyrics: () => void;
}

const DesktopLyricsPreviewCard = React.memo(function DesktopLyricsPreviewCard({
  track,
  onOpenFullLyrics,
}: LyricsPreviewProps) {
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const positionMs = usePlayerStore((s) => s.positionMs);
  const [loaded, setLoaded] = useState<{
    trackId: string;
    result: TrackLyricsResult | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchTrackLyrics(track, { offlineOnly })
      .then((res) => {
        if (active) {
          setLoaded({ trackId: track.id, result: res });
        }
      })
      .catch(() => {
        if (active) {
          setLoaded({ trackId: track.id, result: null });
        }
      });
    return () => {
      active = false;
    };
  }, [track, offlineOnly]);

  const isLoading = loaded?.trackId !== track.id;
  const lyrics = loaded?.trackId === track.id ? loaded.result : null;

  const previewLines = useMemo(() => {
    if (!lyrics) return [];
    if (lyrics.syncedLines.length > 0) {
      const activeIdx = findActiveLyricIndex(lyrics.syncedLines, positionMs);
      const startIdx = Math.max(0, activeIdx >= 0 ? activeIdx : 0);
      return lyrics.syncedLines.slice(startIdx, startIdx + 3).map((l, idx) => ({
        text: l.text,
        active: idx === 0,
      }));
    }
    if (lyrics.plainLyrics) {
      const lines = lyrics.plainLyrics
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 3);
      return lines.map((text, idx) => ({ text, active: idx === 0 }));
    }
    return [];
  }, [lyrics, positionMs]);

  const cardColor = buildDynamicPlayerGradient(
    track.dominantColor || '#6E2422',
    '#52201E',
    '#1C1C1C'
  ).top;

  const rtl = previewLines.some((l) => isRtlText(l.text));

  return (
    <Pressable
      onPress={onOpenFullLyrics}
      style={({ hovered }: { hovered?: boolean }) => [
        styles.lyricsPreviewCard,
        { backgroundColor: cardColor },
        hovered && { opacity: 0.94 },
      ]}
      accessibilityLabel="Open full synced lyrics"
    >
      {({ hovered }: { hovered?: boolean }) => (
        <>
          <View style={styles.lyricsPreviewTop}>
            <Text style={styles.lyricsPreviewEyebrow}>Lyrics preview</Text>
            {hovered && (
              <View style={styles.showLyricsPill}>
                <Text style={styles.showLyricsPillText}>Show lyrics</Text>
              </View>
            )}
          </View>

          <View style={styles.lyricsPreviewBody}>
            {isLoading ? (
              <Text style={styles.lyricsFallbackText}>Loading synced lyrics...</Text>
            ) : lyrics?.instrumental ? (
              <Text style={styles.lyricsFallbackText}>Instrumental track</Text>
            ) : previewLines.length > 0 ? (
              previewLines.map((line, idx) => (
                <Text
                  key={`${idx}-${line.text}`}
                  numberOfLines={2}
                  style={[
                    styles.lyricsPreviewLine,
                    !line.active && styles.lyricsPreviewLineMuted,
                    rtl && { textAlign: 'right', writingDirection: 'rtl' },
                  ]}
                >
                  {line.text}
                </Text>
              ))
            ) : (
              <Text style={styles.lyricsFallbackText}>
                Open full lyrics view to follow along
              </Text>
            )}
          </View>
        </>
      )}
    </Pressable>
  );
});

export function DesktopRightPanel() {
  const router = useRouter();
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const setRightPanelTab = useDesktopUiStore((s) => s.setRightPanelTab);
  const setRightPanelOpen = useDesktopUiStore((s) => s.setRightPanelOpen);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const contextTitle = usePlayerStore((s) => s.contextTitle);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);

  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const toggleFollowArtist = useLibraryStore((s) => s.toggleFollowArtist);

  // Collapsed slim right-edge "<" handle (Screenshots 2, 3, 4, 6, 7)
  if (!rightPanelOpen) {
    return (
      <Pressable
        onPress={() => setRightPanelOpen(true)}
        style={({ hovered }: { hovered?: boolean }) => [
          styles.collapsedEdgeStrip,
          hovered && styles.collapsedEdgeStripHover,
        ]}
        accessibilityLabel="Show Now Playing panel"
      >
        {({ hovered }: { hovered?: boolean }) => (
          <Ionicons
            name="chevron-back"
            size={16}
            color={hovered ? Palette.white : '#8A8A8A'}
          />
        )}
      </Pressable>
    );
  }

  const upNext = queue.slice(Math.max(0, currentIndex + 1));
  const isLiked = Boolean(currentTrack && likedTrackIds.includes(currentTrack.id));
  const isArtistFollowed = Boolean(
    currentTrack?.artist &&
      followedArtists.some(
        (a) => a.trim().toLowerCase() === currentTrack.artist.trim().toLowerCase()
      )
  );

  const headerTitle =
    rightPanelTab === 'lyrics'
      ? 'Lyrics'
      : rightPanelTab === 'queue'
        ? 'Queue'
        : contextTitle || currentTrack?.album || 'Now Playing';

  return (
    <View style={styles.panel}>
      {/* Minimal Header (Screenshot 1: collapse icon + bold context title | ... + expand) */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            onPress={() => {
              if (rightPanelTab !== 'now-playing') {
                setRightPanelTab('now-playing');
              } else {
                setRightPanelOpen(false);
              }
            }}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.headerIconBtn,
              hovered && styles.headerIconBtnHover,
            ]}
            accessibilityLabel={
              rightPanelTab !== 'now-playing'
                ? 'Back to Now Playing'
                : 'Hide Now Playing view'
            }
          >
            <Ionicons
              name={rightPanelTab !== 'now-playing' ? 'arrow-back' : 'browsers-outline'}
              size={17}
              color="#B3B3B3"
            />
          </Pressable>

          <Text style={styles.headerTitle} numberOfLines={1}>
            {headerTitle}
          </Text>
        </View>

        <View style={styles.headerRight}>
          {currentTrack && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/track-options',
                  params: { trackId: currentTrack.id },
                })
              }
              hitSlop={8}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.headerIconBtn,
                hovered && styles.headerIconBtnHover,
              ]}
              accessibilityLabel="More options"
            >
              <Ionicons name="ellipsis-horizontal" size={18} color="#B3B3B3" />
            </Pressable>
          )}

          {currentTrack && (
            <Pressable
              onPress={() => router.push('/player')}
              hitSlop={8}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.headerIconBtn,
                hovered && styles.headerIconBtnHover,
              ]}
              accessibilityLabel="Expand Now Playing canvas"
            >
              <Ionicons name="resize-outline" size={16} color="#B3B3B3" />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        {!currentTrack ? (
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="musical-notes-outline" size={24} color="#B3B3B3" />
            </View>
            <Text style={styles.emptyTitle}>Nothing playing</Text>
            <Text style={styles.emptySub}>
              Play any song to see cover art, live lyrics preview, artist details, and your queue.
            </Text>
          </View>
        ) : rightPanelTab === 'now-playing' ? (
          <View style={styles.nowPlayingCol}>
            {/* Full-Width Rounded Cover Art */}
            <Pressable
              onPress={() => router.push('/player')}
              style={styles.heroArtWrap}
              accessibilityLabel="Open expanded player"
            >
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={288}
                borderRadius={8}
              />
            </Pressable>

            {/* Title + Artist on Left | Share + Green Checkmark on Right */}
            <View style={styles.trackMetaRow}>
              <View style={styles.trackMetaLeft}>
                <Pressable
                  onPress={() => router.push('/player')}
                  style={{ maxWidth: '100%', minWidth: 0 }}
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Text
                      style={[
                        styles.heroTitle,
                        hovered && { textDecorationLine: 'underline' },
                      ]}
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
                  style={{ maxWidth: '100%', minWidth: 0 }}
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Text
                      style={[
                        styles.heroArtist,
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

              <View style={[styles.trackMetaActions, { flexShrink: 0 }]}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/share',
                      params: { trackId: currentTrack.id },
                    })
                  }
                  hitSlop={8}
                  style={styles.metaIconBtn}
                  accessibilityLabel="Share song"
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Ionicons
                      name="share-outline"
                      size={20}
                      color={hovered ? Palette.white : '#B3B3B3'}
                    />
                  )}
                </Pressable>

                <Pressable
                  onPress={() => void toggleLike(currentTrack)}
                  hitSlop={8}
                  style={styles.metaIconBtn}
                  accessibilityLabel={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                >
                  {({ hovered }: { hovered?: boolean }) => (
                    <Ionicons
                      name={isLiked ? 'checkmark-circle' : 'add-circle-outline'}
                      size={23}
                      color={isLiked ? Palette.brandGreen : hovered ? Palette.white : '#B3B3B3'}
                    />
                  )}
                </Pressable>
              </View>
            </View>

            {/* Dynamic Dominant-Color Lyrics Preview Card (Screenshot 1) */}
            <DesktopLyricsPreviewCard
              track={currentTrack}
              onOpenFullLyrics={() => setRightPanelTab('lyrics')}
            />

            {/* About the Artist Card */}
            <View style={styles.artistCard}>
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
                style={styles.artistBannerWrap}
              >
                <TrackArtwork
                  artworkUrl={currentTrack.artworkUrl}
                  localArtworkUri={currentTrack.localArtworkUri}
                  artworkAsset={currentTrack.artworkAsset}
                  dominantColor={currentTrack.dominantColor}
                  size={288}
                  borderRadius={0}
                  style={styles.artistBannerArt}
                />
                <LinearGradient
                  colors={['rgba(0,0,0,0.52)', 'rgba(0,0,0,0.05)', 'rgba(31,31,31,0.92)']}
                  locations={[0, 0.5, 1]}
                  style={styles.artistBannerOverlay}
                >
                  <Text style={styles.cardHeadingOverlay}>About the artist</Text>
                </LinearGradient>
              </Pressable>

              <View style={styles.artistCardBody}>
                <View style={styles.artistRowBetween}>
                  <View style={{ flex: 1, minWidth: 0 }}>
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
                      <Text style={styles.artistCardName} numberOfLines={1}>
                        {currentTrack.artist}
                      </Text>
                    </Pressable>
                    <Text style={styles.artistCardSub} numberOfLines={1}>
                      {getSourceLabel(currentTrack.sourceId)}
                      {currentTrack.genre ? ` • ${currentTrack.genre}` : ''}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => void toggleFollowArtist(currentTrack.artist)}
                    style={({ hovered }: { hovered?: boolean }) => [
                      styles.followPill,
                      hovered && { borderColor: Palette.white },
                    ]}
                  >
                    <Text style={styles.followPillText}>
                      {isArtistFollowed ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Next in Queue Card */}
            {upNext[0] && (
              <View style={styles.cardBlock}>
                <View style={styles.cardHeaderBetween}>
                  <Text style={styles.cardBlockHeading}>Next in queue</Text>
                  <Pressable onPress={() => setRightPanelTab('queue')}>
                    {({ hovered }: { hovered?: boolean }) => (
                      <Text
                        style={[
                          styles.openQueueLink,
                          hovered && { color: Palette.white, textDecorationLine: 'underline' },
                        ]}
                      >
                        Open queue
                      </Text>
                    )}
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => void playTrack(upNext[0], queue, contextTitle)}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.nextTrackRow,
                    hovered && { backgroundColor: 'rgba(255,255,255,0.08)' },
                  ]}
                >
                  <TrackArtwork
                    artworkUrl={upNext[0].artworkUrl}
                    localArtworkUri={upNext[0].localArtworkUri}
                    artworkAsset={upNext[0].artworkAsset}
                    dominantColor={upNext[0].dominantColor}
                    size={44}
                    borderRadius={4}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.queueTitle} numberOfLines={1}>
                      {upNext[0].title}
                    </Text>
                    <Text style={styles.queueArtist} numberOfLines={1}>
                      {upNext[0].artist}
                    </Text>
                  </View>
                </Pressable>
              </View>
            )}
          </View>
        ) : rightPanelTab === 'lyrics' ? (
          <View style={styles.lyricsWrap}>
            <View style={styles.nowPlayingMini}>
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={44}
                borderRadius={4}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.npTitle} numberOfLines={1}>
                  {currentTrack.title}
                </Text>
                <Text style={styles.npArtist} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
              </View>
            </View>
            <SyncedLyricsCard
              track={currentTrack}
              cardBg="#1F1F1F"
              backdropColor="#121212"
            />
          </View>
        ) : (
          <View>
            <Text style={styles.sectionLabel}>Now playing</Text>
            <View style={styles.queueCurrent}>
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={44}
                borderRadius={4}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[styles.queueTitle, { color: Palette.brandGreen }]}
                  numberOfLines={1}
                >
                  {currentTrack.title}
                </Text>
                <Text style={styles.queueArtist} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
              </View>
            </View>

            <Text style={[styles.sectionLabel, { marginTop: 18 }]}>
              Next from: {contextTitle || 'Queue'}
            </Text>

            {upNext.length === 0 ? (
              <Text style={styles.emptyQueueText}>
                End of queue — Autoplay will continue playing related tracks automatically.
              </Text>
            ) : (
              upNext.map((t, idx) => (
                <Pressable
                  key={`${t.id}-${idx}`}
                  onPress={() => void playTrack(t, queue, contextTitle)}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.queueRow,
                    hovered && { backgroundColor: 'rgba(255,255,255,0.08)' },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <TrackArtwork
                    artworkUrl={t.artworkUrl}
                    localArtworkUri={t.localArtworkUri}
                    artworkAsset={t.artworkAsset}
                    dominantColor={t.dominantColor}
                    size={40}
                    borderRadius={4}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.queueTitle} numberOfLines={1}>
                      {t.title}
                    </Text>
                    <Text style={styles.queueArtist} numberOfLines={1}>
                      {t.artist}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      removeFromQueue(currentIndex + 1 + idx);
                    }}
                    hitSlop={6}
                  >
                    <Ionicons name="close-outline" size={17} color="#8E8E99" />
                  </Pressable>
                </Pressable>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  collapsedEdgeStrip: {
    width: 16,
    marginLeft: -4,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  collapsedEdgeStripHover: {
    backgroundColor: '#1A1A1A',
  },
  panel: {
    width: 320,
    backgroundColor: '#121212',
    borderRadius: 8,
    overflow: 'hidden',
    flexShrink: 0,
  },
  header: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnHover: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.white,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  emptyBox: {
    paddingTop: 64,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  emptySub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
    textAlign: 'center',
    lineHeight: 19,
  },
  nowPlayingCol: {
    gap: 16,
  },
  heroArtWrap: {
    alignSelf: 'center',
    borderRadius: 8,
    overflow: 'hidden',
  },
  trackMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  trackMetaLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: Palette.white,
  },
  heroArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 14.5,
    color: '#B3B3B3',
  },
  trackMetaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaIconBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsPreviewCard: {
    borderRadius: 8,
    padding: 16,
    minHeight: 148,
    justifyContent: 'space-between',
    gap: 14,
  },
  lyricsPreviewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lyricsPreviewEyebrow: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Palette.white,
  },
  showLyricsPill: {
    backgroundColor: Palette.white,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
  },
  showLyricsPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#000000',
  },
  lyricsPreviewBody: {
    gap: 6,
  },
  lyricsPreviewLine: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    lineHeight: 25,
    color: Palette.white,
  },
  lyricsPreviewLineMuted: {
    color: 'rgba(255,255,255,0.68)',
  },
  lyricsFallbackText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: 'rgba(255,255,255,0.82)',
    lineHeight: 20,
  },
  artistCard: {
    backgroundColor: '#1F1F1F',
    borderRadius: 8,
    overflow: 'hidden',
  },
  artistBannerWrap: {
    width: '100%',
    height: 152,
    position: 'relative',
  },
  artistBannerArt: {
    width: '100%',
    height: '100%',
  },
  artistBannerOverlay: {
    ...StyleSheet.absoluteFill,
    padding: 14,
    justifyContent: 'flex-start',
  },
  cardHeadingOverlay: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.white,
  },
  artistCardBody: {
    padding: 14,
  },
  artistRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  artistCardName: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: Palette.white,
  },
  artistCardSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#B3B3B3',
    marginTop: 2,
  },
  followPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
  },
  followPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: Palette.white,
  },
  cardBlock: {
    backgroundColor: '#1F1F1F',
    borderRadius: 8,
    padding: 14,
    gap: 10,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBlockHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.white,
  },
  openQueueLink: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#B3B3B3',
  },
  nextTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 6,
    marginHorizontal: -6,
    borderRadius: 6,
  },
  lyricsWrap: {
    gap: 12,
  },
  nowPlayingMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 6,
  },
  npTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.white,
  },
  npArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#B3B3B3',
  },
  sectionLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Palette.white,
    marginBottom: 8,
  },
  queueCurrent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: 6,
  },
  queueTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: Palette.white,
  },
  queueArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#B3B3B3',
    marginTop: 1,
  },
  emptyQueueText: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
    lineHeight: 19,
    marginTop: 4,
  },
});

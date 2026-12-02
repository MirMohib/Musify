import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PlayingEqualizer } from '@/components/PlayingEqualizer';
import { SyncedLyricsCard } from '@/components/SyncedLyricsCard';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { getSourceLabel, hexWithAlpha } from '@/utils/format';

export function DesktopRightPanel() {
  const router = useRouter();
  const rightPanelOpen = useDesktopUiStore((s) => s.rightPanelOpen);
  const rightPanelTab = useDesktopUiStore((s) => s.rightPanelTab);
  const setRightPanelTab = useDesktopUiStore((s) => s.setRightPanelTab);
  const setRightPanelOpen = useDesktopUiStore((s) => s.setRightPanelOpen);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const contextTitle = usePlayerStore((s) => s.contextTitle);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);

  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const toggleFollowArtist = useLibraryStore((s) => s.toggleFollowArtist);

  if (!rightPanelOpen) return null;

  const upNext = queue.slice(Math.max(0, currentIndex + 1));
  const isLiked = Boolean(currentTrack && likedTrackIds.includes(currentTrack.id));
  const isArtistFollowed = Boolean(
    currentTrack?.artist &&
      followedArtists.some(
        (a) => a.trim().toLowerCase() === currentTrack.artist.trim().toLowerCase()
      )
  );

  const accentHex = currentTrack?.dominantColor || Palette.brandGreen;
  const ambientTop = hexWithAlpha(
    buildDynamicPlayerGradient(accentHex, '#1A1A24', '#101014').top,
    0.58
  );

  return (
    <View style={styles.panel}>
      <LinearGradient
        colors={[ambientTop, '#101014']}
        locations={[0, 1]}
        style={styles.gradientHeader}
      >
        <View style={styles.header}>
          <View style={styles.tabGroup}>
            {(
              [
                { id: 'now-playing', label: 'Studio' },
                { id: 'lyrics', label: 'Lyrics' },
                { id: 'queue', label: 'Queue' },
              ] as const
            ).map((tab) => {
              const active = rightPanelTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setRightPanelTab(tab.id)}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => setRightPanelOpen(false)}
            hitSlop={8}
            style={({ hovered }: { hovered?: boolean }) => [
              styles.closeBtn,
              hovered && { backgroundColor: 'rgba(255,255,255,0.1)' },
            ]}
            accessibilityLabel="Close side panel"
          >
            <Ionicons name="close" size={17} color="#C7C7D1" />
          </Pressable>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        {!currentTrack ? (
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="sparkles-outline" size={26} color={Palette.brandGreen} />
            </View>
            <Text style={styles.emptyTitle}>Now Playing Studio</Text>
            <Text style={styles.emptySub}>
              Start any song to unlock dynamic artwork lighting, live synced lyrics, artist spotlight, and your queue.
            </Text>
          </View>
        ) : rightPanelTab === 'now-playing' ? (
          <View style={styles.studioCol}>
            {/* Context Label */}
            <View style={styles.contextRow}>
              <PlayingEqualizer active isPlaying={isPlaying} />
              <Text style={styles.contextText} numberOfLines={1}>
                {contextTitle || 'Now Playing'}
              </Text>
              <View style={styles.sourceBadge}>
                <Text style={styles.sourceBadgeText}>
                  {getSourceLabel(currentTrack.sourceId)}
                </Text>
              </View>
            </View>

            {/* Large Glowing Artwork */}
            <Pressable onPress={() => router.push('/player')} style={styles.heroArtWrap}>
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={274}
                borderRadius={12}
              />
            </Pressable>

            {/* Title + Like */}
            <View style={styles.trackMetaRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle} numberOfLines={2}>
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
                  <Text style={styles.heroArtist} numberOfLines={1}>
                    {currentTrack.artist}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => void toggleLike(currentTrack)}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.heartCircle,
                  hovered && { backgroundColor: 'rgba(255,255,255,0.12)' },
                ]}
                accessibilityLabel={isLiked ? 'Unlike song' : 'Like song'}
              >
                <Ionicons
                  name={isLiked ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isLiked ? Palette.brandGreen : '#D1D1DA'}
                />
              </Pressable>
            </View>

            {/* Artist Card (Spotify "About the artist" style) */}
            <View style={styles.cardBlock}>
              <Text style={styles.cardBlockHeading}>Artist</Text>
              <View style={styles.artistCardRow}>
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
                  style={styles.artistLeft}
                >
                  <TrackArtwork
                    artworkUrl={currentTrack.artworkUrl}
                    localArtworkUri={currentTrack.localArtworkUri}
                    dominantColor={currentTrack.dominantColor}
                    size={46}
                    circular
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.artistCardName} numberOfLines={1}>
                      {currentTrack.artist}
                    </Text>
                    <Text style={styles.artistCardSub}>View discography</Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => toggleFollowArtist(currentTrack.artist)}
                  style={[
                    styles.followPill,
                    isArtistFollowed && styles.followPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.followPillText,
                      isArtistFollowed && { color: Palette.brandGreen },
                    ]}
                  >
                    {isArtistFollowed ? 'Following' : 'Follow'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Quick Lyrics Jump + Next in Queue Card */}
            <Pressable
              onPress={() => setRightPanelTab('lyrics')}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.lyricsJumpCard,
                hovered && { backgroundColor: '#22222C' },
              ]}
            >
              <Ionicons name="mic" size={18} color={Palette.brandGreen} />
              <View style={{ flex: 1 }}>
                <Text style={styles.lyricsJumpTitle}>Live Synced Lyrics</Text>
                <Text style={styles.lyricsJumpSub}>Follow word-for-word in real time</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#8E8E99" />
            </Pressable>

            {upNext[0] && (
              <View style={styles.cardBlock}>
                <View style={styles.cardHeaderBetween}>
                  <Text style={styles.cardBlockHeading}>Next in queue</Text>
                  <Pressable onPress={() => setRightPanelTab('queue')}>
                    <Text style={styles.openQueueLink}>Open queue</Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => void playTrack(upNext[0], queue, contextTitle)}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.nextTrackRow,
                    hovered && { backgroundColor: 'rgba(255,255,255,0.06)' },
                  ]}
                >
                  <TrackArtwork
                    artworkUrl={upNext[0].artworkUrl}
                    localArtworkUri={upNext[0].localArtworkUri}
                    artworkAsset={upNext[0].artworkAsset}
                    dominantColor={upNext[0].dominantColor}
                    size={42}
                    borderRadius={6}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.queueTitle} numberOfLines={1}>
                      {upNext[0].title}
                    </Text>
                    <Text style={styles.queueArtist} numberOfLines={1}>
                      {upNext[0].artist}
                    </Text>
                  </View>
                  <Ionicons name="play-circle" size={22} color={Palette.brandGreen} />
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
                borderRadius={6}
              />
              <View style={{ flex: 1 }}>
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
              cardBg="#181820"
              backdropColor="#101014"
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
                borderRadius={6}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.queueTitle, { color: Palette.brandGreen }]} numberOfLines={1}>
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
                End of queue — Autoplay Endless Mix will queue similar songs automatically.
              </Text>
            ) : (
              upNext.map((t, idx) => (
                <Pressable
                  key={`${t.id}-${idx}`}
                  onPress={() => void playTrack(t, queue, contextTitle)}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.queueRow,
                    hovered && { backgroundColor: 'rgba(255,255,255,0.06)' },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <TrackArtwork
                    artworkUrl={t.artworkUrl}
                    localArtworkUri={t.localArtworkUri}
                    artworkAsset={t.artworkAsset}
                    dominantColor={t.dominantColor}
                    size={40}
                    borderRadius={5}
                  />
                  <View style={{ flex: 1 }}>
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
  panel: {
    width: 312,
    backgroundColor: '#101014',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
    flexShrink: 0,
  },
  gradientHeader: {
    paddingBottom: 6,
  },
  header: {
    height: 58,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tabGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.36)',
    borderRadius: Radii.pill,
    padding: 3,
    gap: 2,
  },
  tabBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  tabBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  tabText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#B2B2BE',
  },
  tabTextActive: {
    color: Palette.white,
    fontFamily: FontFamily.bold,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: Spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: Spacing.md,
    gap: 10,
  },
  emptyIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(29,185,84,0.12)',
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
    fontSize: 12.5,
    color: '#8E8E99',
    textAlign: 'center',
    lineHeight: 19,
  },
  studioCol: {
    gap: 14,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  contextText: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#C7C7D1',
  },
  sourceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(29,185,84,0.15)',
  },
  sourceBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    color: Palette.brandGreen,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroArtWrap: {
    alignItems: 'center',
  },
  trackMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.white,
    letterSpacing: -0.3,
    lineHeight: 23,
  },
  heroArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#A8A8B5',
    marginTop: 3,
  },
  heartCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBlock: {
    backgroundColor: '#181820',
    borderRadius: Radii.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBlockHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: Palette.white,
  },
  openQueueLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: Palette.brandGreen,
  },
  artistCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  artistLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  artistCardName: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  artistCardSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#8E8E99',
    marginTop: 1,
  },
  followPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  followPillActive: {
    borderColor: Palette.brandGreen,
    backgroundColor: 'rgba(29,185,84,0.14)',
  },
  followPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: Palette.white,
  },
  lyricsJumpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#181820',
    borderRadius: Radii.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  lyricsJumpTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },
  lyricsJumpSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#8E8E99',
    marginTop: 1,
  },
  nextTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 4,
    borderRadius: Radii.md,
  },
  lyricsWrap: {
    gap: 12,
  },
  nowPlayingMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#181820',
    padding: 10,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  npTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  npArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#A8A8B5',
  },
  sectionLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#9A9AA6',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  queueCurrent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: Radii.md,
    backgroundColor: '#181820',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: Radii.md,
  },
  queueTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.white,
  },
  queueArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#9A9AA6',
    marginTop: 1,
  },
  emptyQueueText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#8E8E99',
    lineHeight: 18,
  },
});

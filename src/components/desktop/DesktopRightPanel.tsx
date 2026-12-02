import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SyncedLyricsCard } from '@/components/SyncedLyricsCard';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useDesktopUiStore } from '@/store/useDesktopUiStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export function DesktopRightPanel() {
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

  if (!rightPanelOpen) return null;

  const upNext = queue.slice(Math.max(0, currentIndex + 1));

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.tabGroup}>
          <Pressable
            onPress={() => setRightPanelTab('lyrics')}
            style={[styles.tabBtn, rightPanelTab === 'lyrics' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, rightPanelTab === 'lyrics' && styles.tabTextActive]}>
              Lyrics
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setRightPanelTab('queue')}
            style={[styles.tabBtn, rightPanelTab === 'queue' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, rightPanelTab === 'queue' && styles.tabTextActive]}>
              Queue
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => setRightPanelOpen(false)}
          hitSlop={8}
          style={styles.closeBtn}
          accessibilityLabel="Close side panel"
        >
          <Ionicons name="close" size={18} color="#B3B3B3" />
        </Pressable>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        {!currentTrack ? (
          <View style={styles.emptyBox}>
            <Ionicons name="musical-notes-outline" size={32} color="#6E6E73" />
            <Text style={styles.emptyTitle}>Nothing playing</Text>
            <Text style={styles.emptySub}>
              Play any track to see synced lyrics and your Up Next queue here.
            </Text>
          </View>
        ) : rightPanelTab === 'lyrics' ? (
          <View style={styles.lyricsWrap}>
            <View style={styles.nowPlayingMini}>
              <TrackArtwork
                artworkUrl={currentTrack.artworkUrl}
                localArtworkUri={currentTrack.localArtworkUri}
                artworkAsset={currentTrack.artworkAsset}
                dominantColor={currentTrack.dominantColor}
                size={46}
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
              cardBg="#181818"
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
                borderRadius={5}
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
                  onPress={() => playTrack(t, queue, contextTitle)}
                  style={({ pressed }) => [styles.queueRow, pressed && { opacity: 0.78 }]}
                >
                  <TrackArtwork
                    artworkUrl={t.artworkUrl}
                    localArtworkUri={t.localArtworkUri}
                    artworkAsset={t.artworkAsset}
                    dominantColor={t.dominantColor}
                    size={40}
                    borderRadius={4}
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
                    <Ionicons name="close-outline" size={16} color="#8E8E93" />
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
    width: 316,
    backgroundColor: '#000000',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.08)',
    flexShrink: 0,
  },
  header: {
    height: 64,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  tabGroup: {
    flexDirection: 'row',
    backgroundColor: '#181818',
    borderRadius: Radii.pill,
    padding: 3,
    gap: 2,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  tabBtnActive: {
    backgroundColor: '#2A2A2A',
  },
  tabText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#A7A7A7',
  },
  tabTextActive: {
    color: Palette.white,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: Spacing.md,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.white,
  },
  emptySub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#8E8E93',
    textAlign: 'center',
    lineHeight: 18,
  },
  lyricsWrap: {
    gap: 12,
  },
  nowPlayingMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#181818',
    padding: 10,
    borderRadius: Radii.lg,
  },
  npTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Palette.white,
  },
  npArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#B3B3B3',
  },
  sectionLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#A7A7A7',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  queueCurrent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: Radii.md,
    backgroundColor: '#181818',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 4,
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
    color: '#A7A7A7',
    marginTop: 1,
  },
  emptyQueueText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#8E8E93',
    lineHeight: 18,
  },
});

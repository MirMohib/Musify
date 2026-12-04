import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SleepTimerSheet } from '@/components/SleepTimerSheet';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';

export default function QueueScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const contextTitle = usePlayerStore((s) => s.contextTitle);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const moveQueueItem = usePlayerStore((s) => s.moveQueueItem);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const clearUpcomingQueue = usePlayerStore((s) => s.clearUpcomingQueue);

  const autoplaySimilar = useSettingsStore((s) => s.settings.autoplaySimilar);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [timerOpen, setTimerOpen] = useState(false);

  const upcoming = queue
    .map((track, idx) => ({ track, idx }))
    .filter(({ idx }) => idx > currentIndex);

  const sheetBg = isDesktop ? '#242424' : theme.isDark ? '#1B1B1B' : theme.surface;
  const tileBg = isDesktop ? '#333333' : theme.isDark ? '#2A2A2A' : theme.surfaceElevated;
  const timerActive = sleepTimerMode !== 'off';

  return (
    <View style={[styles.backdrop, isDesktop && styles.backdropDesktop]}>
      <Pressable
        style={isDesktop ? StyleSheet.absoluteFill : styles.dismissArea}
        onPress={() => router.back()}
        accessibilityLabel="Close queue"
      />

      <View
        style={[
          isDesktop ? styles.dialogDesktop : styles.sheet,
          {
            backgroundColor: sheetBg,
            paddingBottom: isDesktop ? 16 : Math.max(insets.bottom, 14),
          },
        ]}
      >
        {!isDesktop && (
          <View
            style={[
              styles.handle,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255,255,255,0.32)'
                  : 'rgba(0,0,0,0.22)',
              },
            ]}
          />
        )}

        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.headerTitle, { color: isDesktop ? Palette.white : theme.text }]}>
              Queue
            </Text>
            <Text
              style={[styles.headerSub, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}
              numberOfLines={1}
            >
              Playing {contextTitle || currentTrack?.album || 'Queue'}
            </Text>
          </View>

          <View style={styles.headerRight}>
            {upcoming.length > 0 && (
              <Pressable onPress={clearUpcomingQueue} hitSlop={10}>
                <Text style={styles.clearBtn}>Clear</Text>
              </Pressable>
            )}
            {isDesktop && (
              <Pressable
                onPress={() => router.back()}
                hitSlop={8}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.closeIconBtn,
                  hovered && { backgroundColor: 'rgba(255,255,255,0.1)' },
                ]}
                accessibilityLabel="Close queue"
              >
                <Ionicons name="close" size={19} color="#B3B3B3" />
              </Pressable>
            )}
          </View>
        </View>

        <FlatList
          data={upcoming}
          keyExtractor={({ track, idx }) => `${track.id}-${idx}`}
          windowSize={7}
          maxToRenderPerBatch={8}
          initialNumToRender={10}
          removeClippedSubviews={Platform.OS !== 'web'}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.headerSection}>
              {currentTrack && (
                <View style={styles.nowPlayingRow}>
                  <TrackArtwork
                    artworkUrl={currentTrack.artworkUrl}
                    localArtworkUri={currentTrack.localArtworkUri}
                    artworkAsset={currentTrack.artworkAsset}
                    dominantColor={currentTrack.dominantColor}
                    size={46}
                    borderRadius={4}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.nowTitle, { color: Palette.brandGreen }]}
                      numberOfLines={1}
                    >
                      {currentTrack.title}
                    </Text>
                    <Text
                      style={[styles.nowSub, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {currentTrack.artist}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      togglePlayPause();
                    }}
                    style={[
                      styles.nowPlayBtn,
                      { backgroundColor: Palette.white },
                    ]}
                    accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
                  >
                    <Ionicons
                      name={isPlaying ? 'pause' : 'play'}
                      size={18}
                      color="#121212"
                      style={!isPlaying ? { marginLeft: 2 } : undefined}
                    />
                  </Pressable>
                </View>
              )}

              <View style={styles.nextHeaderRow}>
                {shuffle && (
                  <Ionicons name="shuffle" size={16} color={theme.textSecondary} />
                )}
                <Text style={[styles.sectionHeading, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
                  {shuffle ? 'Shuffling from:' : `Next from: ${contextTitle || 'Queue'}`}
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}>
              {autoplaySimilar
                ? 'Endless Mix is active — similar tracks will queue automatically when this song finishes.'
                : 'No upcoming tracks in queue. Add tracks from Search or Track Options.'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.queueRow}>
              <Pressable
                onPress={() => playTrack(item.track, queue, contextTitle)}
                style={styles.queueMain}
              >
                <TrackArtwork
                  artworkUrl={item.track.artworkUrl}
                  localArtworkUri={item.track.localArtworkUri}
                  artworkAsset={item.track.artworkAsset}
                  dominantColor={item.track.dominantColor}
                  size={42}
                  borderRadius={4}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[styles.qTitle, { color: isDesktop ? Palette.white : theme.text }]}
                    numberOfLines={1}
                  >
                    {item.track.title}
                  </Text>
                  <Text
                    style={[styles.qSub, { color: isDesktop ? '#B3B3B3' : theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.track.artist}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.reorderGroup}>
                <Pressable
                  onPress={() => moveQueueItem(item.idx, Math.max(currentIndex + 1, item.idx - 1))}
                  hitSlop={8}
                  accessibilityLabel="Move track up"
                >
                  <Ionicons name="chevron-up" size={18} color="#9E9E9E" />
                </Pressable>
                <Pressable
                  onPress={() => moveQueueItem(item.idx, Math.min(queue.length - 1, item.idx + 1))}
                  hitSlop={8}
                  accessibilityLabel="Move track down"
                >
                  <Ionicons name="chevron-down" size={18} color="#9E9E9E" />
                </Pressable>
                <Pressable
                  onPress={() => removeFromQueue(item.idx)}
                  hitSlop={8}
                  accessibilityLabel="Remove from queue"
                >
                  <Ionicons name="close-circle-outline" size={20} color="#9E9E9E" />
                </Pressable>
              </View>
            </View>
          )}
        />

        {/* Sticky Bottom Shuffle + Timer Bar */}
        <View
          style={[
            styles.bottomBar,
            { borderTopColor: isDesktop ? 'rgba(255,255,255,0.1)' : theme.border },
          ]}
        >
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              toggleShuffle();
            }}
            style={[styles.bottomCardBtn, { backgroundColor: tileBg }]}
            accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
          >
            <Ionicons
              name="shuffle"
              size={20}
              color={shuffle ? Palette.brandGreen : Palette.white}
            />
            <Text
              style={[
                styles.bottomBtnLabel,
                { color: shuffle ? Palette.brandGreen : '#B3B3B3' },
              ]}
            >
              Shuffle
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              updateSettings({ autoplaySimilar: !autoplaySimilar }).catch(() => {});
            }}
            style={[styles.bottomCardBtn, { backgroundColor: tileBg }]}
            accessibilityLabel={autoplaySimilar ? 'Disable Endless Mix' : 'Enable Endless Mix'}
          >
            <Ionicons
              name="infinite"
              size={20}
              color={autoplaySimilar ? Palette.brandGreen : Palette.white}
            />
            <Text
              style={[
                styles.bottomBtnLabel,
                { color: autoplaySimilar ? Palette.brandGreen : '#B3B3B3' },
              ]}
            >
              Endless
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTimerOpen(true);
            }}
            style={[styles.bottomCardBtn, { backgroundColor: tileBg }]}
            accessibilityLabel="Sleep timer"
          >
            <Ionicons
              name="timer-outline"
              size={20}
              color={timerActive ? Palette.brandGreen : Palette.white}
            />
            <Text
              style={[
                styles.bottomBtnLabel,
                { color: timerActive ? Palette.brandGreen : '#B3B3B3' },
              ]}
            >
              Timer
            </Text>
          </Pressable>
        </View>
      </View>

      <SleepTimerSheet
        visible={timerOpen}
        onClose={() => setTimerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  backdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    height: '76%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    overflow: 'hidden',
  },
  dialogDesktop: {
    width: '100%',
    maxWidth: 520,
    height: '76%',
    maxHeight: 620,
    borderRadius: 12,
    paddingTop: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.58,
    shadowRadius: 28,
    elevation: 18,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  closeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    marginTop: 2,
  },
  clearBtn: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.brandGreen,
  },
  headerSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 6,
    paddingBottom: 6,
  },
  nowPlayingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  nowTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },
  nowSub: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    marginTop: 2,
  },
  nowPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  nextHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    marginBottom: 4,
  },
  sectionHeading: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
  },
  queueMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  qTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14.5,
  },
  qSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
  reorderGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginLeft: 8,
    flexShrink: 0,
  },
  emptyText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    textAlign: 'center',
    padding: Spacing.xxl,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomCardBtn: {
    flex: 1,
    height: 54,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  bottomBtnLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
  },
});

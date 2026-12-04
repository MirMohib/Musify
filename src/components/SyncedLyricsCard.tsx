import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import {
  fetchTrackLyrics,
  findActiveLyricIndex,
  type TrackLyricsResult,
} from '@/services/lyrics/lrclibService';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

const ARABIC_URDU_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function isRtlScript(text?: string | null): boolean {
  return Boolean(text && ARABIC_URDU_REGEX.test(text));
}

interface SyncedLyricsCardProps {
  track: Track;
  cardBg: string;
  backdropColor: string;
}

/**
 * Isolated real-time lyrics card + expandable modal synced with audio playback position.
 * Only subscribes to positionMs here so FullPlayerScreen artwork and controls never re-render every 250ms.
 */
export const SyncedLyricsCard = React.memo(function SyncedLyricsCard({
  track,
  cardBg,
  backdropColor,
}: SyncedLyricsCardProps) {
  const insets = useSafeAreaInsets();
  const offlineOnly = useSettingsStore((s) => s.settings.offlineOnly);
  const positionMs = usePlayerStore((s) => s.positionMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);

  const [lyrics, setLyrics] = useState<TrackLyricsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const inlineScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const modalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const inlineLineOffsets = useRef<Record<number, number>>({});
  const modalLineOffsets = useRef<Record<number, number>>({});
  const lastScrolledIdx = useRef<number>(-1);

  const loadLyrics = React.useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      inlineLineOffsets.current = {};
      modalLineOffsets.current = {};
      lastScrolledIdx.current = -1;
      try {
        const res = await fetchTrackLyrics(track, { offlineOnly, forceRefresh });
        setLyrics(res);
      } finally {
        setLoading(false);
      }
    },
    [track, offlineOnly]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    inlineLineOffsets.current = {};
    modalLineOffsets.current = {};
    lastScrolledIdx.current = -1;

    fetchTrackLyrics(track, { offlineOnly })
      .then((res) => {
        if (active) setLyrics(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [track, offlineOnly]);

  const syncedLines = useMemo(() => lyrics?.syncedLines ?? [], [lyrics]);
  const activeIndex = useMemo(
    () => findActiveLyricIndex(syncedLines, positionMs),
    [syncedLines, positionMs]
  );

  useEffect(() => {
    if (activeIndex < 0 || activeIndex === lastScrolledIdx.current) return;
    lastScrolledIdx.current = activeIndex;
    const inlineY = inlineLineOffsets.current[activeIndex];
    if (typeof inlineY === 'number') {
      inlineScrollRef.current?.scrollTo({
        y: Math.max(0, inlineY - 64),
        animated: true,
      });
    }
    const modalY = modalLineOffsets.current[activeIndex];
    if (expanded && typeof modalY === 'number') {
      modalScrollRef.current?.scrollTo({
        y: Math.max(0, modalY - 140),
        animated: true,
      });
    }
  }, [activeIndex, expanded]);

  const hasSynced = syncedLines.length > 0;
  const hasPlain = Boolean(lyrics?.plainLyrics);
  const isInstrumental = Boolean(lyrics?.instrumental && !hasSynced && !hasPlain);

  const badgeText = loading
    ? 'Searching...'
    : hasSynced
      ? 'Synced'
      : hasPlain
        ? 'Lyrics'
        : isInstrumental
          ? 'Instrumental'
          : 'Unavailable';

  const renderBody = (inModal: boolean) => {
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color={Palette.brandGreen} />
          <Text style={styles.stateText}>Searching LRCLIB for lyrics...</Text>
        </View>
      );
    }

    if (isInstrumental) {
      return (
        <View style={styles.stateBox}>
          <Ionicons name="musical-notes-outline" size={24} color="rgba(255,255,255,0.75)" />
          <Text style={styles.stateText}>Instrumental track</Text>
        </View>
      );
    }

    if (hasSynced) {
      return (
        <ScrollView
          ref={inModal ? modalScrollRef : inlineScrollRef}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          style={inModal ? styles.modalScroll : styles.inlineScroll}
          contentContainerStyle={styles.linesContainer}
        >
          {syncedLines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = activeIndex >= 0 && idx < activeIndex;
            const rtlLine = isRtlScript(line.text);
            return (
              <Pressable
                key={`${line.timeMs}-${idx}`}
                onLayout={(e) => {
                  const target = inModal ? modalLineOffsets.current : inlineLineOffsets.current;
                  target[idx] = e.nativeEvent.layout.y;
                }}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  seekTo(line.timeMs).catch(() => {});
                }}
                style={styles.lineRow}
              >
                <Text
                  style={[
                    inModal ? styles.modalLineText : styles.inlineLineText,
                    rtlLine && (inModal ? styles.rtlModalLineText : styles.rtlInlineLineText),
                    isActive
                      ? styles.activeLineText
                      : isPast
                        ? styles.pastLineText
                        : styles.upcomingLineText,
                  ]}
                >
                  {line.text}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      );
    }

    if (hasPlain && lyrics?.plainLyrics) {
      const rtlPlain = isRtlScript(lyrics.plainLyrics);
      return (
        <ScrollView
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          style={inModal ? styles.modalScroll : styles.inlineScroll}
          contentContainerStyle={styles.plainContainer}
        >
          <Text
            style={[
              inModal ? styles.modalPlainText : styles.plainText,
              rtlPlain && (inModal ? styles.rtlModalPlainText : styles.rtlPlainText),
            ]}
          >
            {lyrics.plainLyrics}
          </Text>
        </ScrollView>
      );
    }

    return (
      <View style={styles.stateBox}>
        <Text style={styles.stateText}>Lyrics unavailable for this track.</Text>
        {!offlineOnly && (
          <Pressable onPress={() => loadLyrics(true)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <>
      <View style={[styles.card, { backgroundColor: cardBg }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleCluster}>
            <Text style={styles.cardTitle}>Lyrics</Text>
            <View
              style={[
                styles.badge,
                hasSynced && { backgroundColor: 'rgba(30, 215, 96, 0.2)' },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  hasSynced && { color: Palette.brandGreen },
                ]}
              >
                {badgeText}
              </Text>
            </View>
          </View>

          {(hasSynced || hasPlain) && (
            <Pressable
              onPress={() => setExpanded(true)}
              hitSlop={10}
              style={styles.expandBtn}
              accessibilityLabel="Expand lyrics"
            >
              <Ionicons name="expand-outline" size={18} color={Palette.white} />
            </Pressable>
          )}
        </View>

        {renderBody(false)}
      </View>

      <Modal
        visible={expanded}
        animationType="slide"
        onRequestClose={() => setExpanded(false)}
      >
        <View
          style={[
            styles.modalRoot,
            {
              backgroundColor: backdropColor || cardBg,
              paddingTop: insets.top + 12,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.modalCenteredInner}>
            <View style={styles.modalHeader}>
              <Pressable
                onPress={() => setExpanded(false)}
                hitSlop={10}
                accessibilityLabel="Close full lyrics"
              >
                <Ionicons name="chevron-down" size={26} color={Palette.white} />
              </Pressable>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={styles.modalTrackTitle} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={styles.modalTrackArtist} numberOfLines={1}>
                  {track.artist}
                </Text>
              </View>
              <View style={{ width: 26 }} />
            </View>

            <View style={{ flex: 1 }}>{renderBody(true)}</View>

            <View style={styles.modalFooter}>
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  togglePlayPause();
                }}
                style={styles.modalPlayBtn}
                accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
              >
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={24}
                  color="#121212"
                  style={!isPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cardTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  badgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: 'rgba(255,255,255,0.85)',
  },
  expandBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineScroll: {
    maxHeight: 220,
  },
  modalScroll: {
    flex: 1,
  },
  linesContainer: {
    paddingVertical: Spacing.sm,
    gap: 10,
  },
  plainContainer: {
    paddingVertical: Spacing.xs,
  },
  lineRow: {
    paddingVertical: 4,
  },
  inlineLineText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    lineHeight: 24,
  },
  modalLineText: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    lineHeight: 32,
  },
  rtlInlineLineText: {
    fontFamily: Platform.OS === 'ios' ? 'Geeza Pro' : 'sans-serif',
    fontWeight: '600',
    fontSize: 17,
    lineHeight: 34,
    paddingVertical: 4,
    textAlign: 'right',
    writingDirection: 'rtl',
    includeFontPadding: true,
  },
  rtlModalLineText: {
    fontFamily: Platform.OS === 'ios' ? 'Geeza Pro' : 'sans-serif',
    fontWeight: '700',
    fontSize: 22,
    lineHeight: 44,
    paddingVertical: 6,
    textAlign: 'right',
    writingDirection: 'rtl',
    includeFontPadding: true,
  },
  activeLineText: {
    color: Palette.white,
  },
  pastLineText: {
    color: 'rgba(255,255,255,0.45)',
  },
  upcomingLineText: {
    color: 'rgba(255,255,255,0.74)',
  },
  plainText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.88)',
  },
  modalPlainText: {
    fontFamily: FontFamily.medium,
    fontSize: 17,
    lineHeight: 26,
    color: 'rgba(255,255,255,0.9)',
  },
  rtlPlainText: {
    fontFamily: Platform.OS === 'ios' ? 'Geeza Pro' : 'sans-serif',
    fontSize: 16,
    lineHeight: 32,
    paddingVertical: 4,
    textAlign: 'right',
    writingDirection: 'rtl',
    includeFontPadding: true,
  },
  rtlModalPlainText: {
    fontFamily: Platform.OS === 'ios' ? 'Geeza Pro' : 'sans-serif',
    fontSize: 19,
    lineHeight: 38,
    paddingVertical: 6,
    textAlign: 'right',
    writingDirection: 'rtl',
    includeFontPadding: true,
  },
  stateBox: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stateText: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  retryText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Palette.white,
  },
  modalRoot: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
  },
  modalCenteredInner: {
    flex: 1,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  modalTrackTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.white,
  },
  modalTrackArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 2,
  },
  modalFooter: {
    paddingTop: Spacing.md,
    alignItems: 'center',
  },
  modalPlayBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import {
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Shadows, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme } from '@/store/useSettingsStore';
import { buildDynamicPlayerGradient } from '@/utils/colorUtils';
import { sanitizeHttpUrl } from '@/utils/security';

export default function ShareScreen() {
  const { trackId } = useLocalSearchParams<{ trackId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const tracksById = useLibraryStore((s) => s.tracksById);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const track = (trackId ? tracksById[trackId] : undefined) ?? currentTrack;

  if (!track) {
    return (
      <View
        style={[
          isDesktop ? styles.desktopBackdrop : styles.root,
          !isDesktop && { paddingTop: insets.top + 14, paddingHorizontal: Spacing.xl },
        ]}
      >
        <View style={isDesktop ? styles.desktopDialog : undefined}>
          <View style={[styles.header, isDesktop && { padding: 16, marginBottom: 0 }]}>
            <Text style={styles.headerTitle}>Share</Text>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Ionicons name="close" size={22} color={Palette.white} />
            </Pressable>
          </View>
          <Text style={[styles.trackArtist, { textAlign: 'center', padding: 24 }]}>
            Select a track to share.
          </Text>
        </View>
      </View>
    );
  }

  const safePublicStreamUrl =
    track.sourceId !== 'local' ? sanitizeHttpUrl(track.streamUrl) : undefined;
  const shareMessage = `Listen to "${track.title}" by ${track.artist} on Musify! ${
    safePublicStreamUrl ?? ''
  }`.trim();

  const triggerSystemShare = async () => {
    if (isDesktop) {
      await handleCopyShareText();
      return;
    }
    try {
      await Share.share({ message: shareMessage, title: track.title });
    } catch {
      // ignore cancelled share
    }
  };

  const handleCopyShareText = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareMessage);
        Alert.alert('Copied to Clipboard', shareMessage);
        return;
      }
    } catch {
      // Fall back to dialog below
    }
    Alert.alert('Link Ready', shareMessage);
  };

  const targets: {
    label: string;
    bg: string;
    icon: React.ReactNode;
    onPress: () => void;
  }[] = [
    {
      label: 'Copy Link',
      bg: '#383838',
      icon: <Ionicons name="link" size={20} color={Palette.white} />,
      onPress: () => {
        void handleCopyShareText();
      },
    },
    {
      label: 'WhatsApp',
      bg: '#25D366',
      icon: <FontAwesome name="whatsapp" size={22} color={Palette.white} />,
      onPress: triggerSystemShare,
    },
    {
      label: 'Twitter',
      bg: '#1DA1F2',
      icon: <FontAwesome name="twitter" size={20} color={Palette.white} />,
      onPress: triggerSystemShare,
    },
    {
      label: 'Messages',
      bg: '#34C759',
      icon: <Ionicons name="chatbubble" size={20} color={Palette.white} />,
      onPress: triggerSystemShare,
    },
    {
      label: 'More',
      bg: '#4A4A4D',
      icon: <Ionicons name="ellipsis-horizontal" size={20} color={Palette.white} />,
      onPress: triggerSystemShare,
    },
  ];

  const heroTop = buildDynamicPlayerGradient(
    track.dominantColor,
    '#2E2E2E',
    '#181818'
  ).top;

  if (isDesktop) {
    return (
      <View style={styles.desktopBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => router.back()}
          accessibilityLabel="Close share dialog"
        />

        <View style={styles.desktopDialog}>
          <LinearGradient
            colors={[heroTop, '#242424']}
            locations={[0, 1]}
            style={styles.desktopHeroArea}
          >
            <View style={styles.desktopTopRow}>
              <Text style={styles.headerTitle}>Share song</Text>
              <Pressable
                onPress={() => router.back()}
                hitSlop={8}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopCloseBtn,
                  hovered && { backgroundColor: 'rgba(255,255,255,0.14)' },
                ]}
              >
                <Ionicons name="close" size={19} color={Palette.white} />
              </Pressable>
            </View>

            <View style={[styles.desktopArtShadow, Shadows.artwork]}>
              <TrackArtwork
                artworkUrl={track.artworkUrl}
                localArtworkUri={track.localArtworkUri}
                artworkAsset={track.artworkAsset}
                dominantColor={track.dominantColor}
                size={156}
                borderRadius={6}
              />
            </View>

            <Text style={styles.desktopTrackTitle} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.desktopTrackArtist} numberOfLines={1}>
              {track.artist}
            </Text>
          </LinearGradient>

          <View style={styles.desktopTargetsRow}>
            {targets.map((t) => (
              <Pressable
                key={t.label}
                onPress={t.onPress}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.desktopTargetItem,
                  hovered && { transform: [{ scale: 1.05 }] },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <View style={[styles.circle, { backgroundColor: t.bg }]}>{t.icon}</View>
                <Text style={styles.targetLabel} numberOfLines={1}>
                  {t.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <LinearGradient
        colors={[
          buildDynamicPlayerGradient(
            track.dominantColor,
            theme.surfaceElevated,
            theme.background
          ).top,
          theme.background,
        ]}
        locations={[0, 0.72]}
        style={[styles.topArea, { paddingTop: insets.top + 14 }]}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="close" size={26} color={Palette.white} />
          </Pressable>
          <Text style={styles.headerTitle}>Share</Text>
          <View style={{ width: 26 }} />
        </View>

        <View style={[styles.artWrap, Shadows.artwork]}>
          <TrackArtwork
            artworkUrl={track.artworkUrl}
            localArtworkUri={track.localArtworkUri}
            artworkAsset={track.artworkAsset}
            dominantColor={track.dominantColor}
            size={218}
            borderRadius={4}
          />
        </View>

        <Text style={styles.trackTitle} numberOfLines={2}>
          {track.title}
        </Text>
        <Text style={styles.trackArtist}>{track.artist}</Text>
      </LinearGradient>

      <View style={[styles.targetsWrap, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        <View style={styles.targetsGrid}>
          {targets.map((t) => (
            <Pressable key={t.label} onPress={t.onPress} style={styles.targetItem}>
              <View style={[styles.circle, { backgroundColor: t.bg }]}>{t.icon}</View>
              <Text style={styles.targetLabel}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#121212',
  },
  desktopBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  desktopDialog: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#242424',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.6,
    shadowRadius: 30,
    elevation: 18,
  },
  desktopHeroArea: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 22,
    alignItems: 'center',
  },
  desktopTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  desktopCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopArtShadow: {
    borderRadius: 6,
    marginBottom: 16,
  },
  desktopTrackTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.white,
    textAlign: 'center',
  },
  desktopTrackArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 4,
    textAlign: 'center',
  },
  desktopTargetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
    backgroundColor: '#242424',
  },
  desktopTargetItem: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },

  // Mobile styles
  topArea: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
  },
  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 42,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: Palette.white,
  },
  artWrap: {
    marginBottom: 24,
  },
  trackTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.white,
    textAlign: 'center',
  },
  trackArtist: {
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.mutedText,
    marginTop: 6,
  },
  targetsWrap: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
  },
  targetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 22,
  },
  targetItem: {
    width: '20%',
    alignItems: 'center',
    gap: 8,
  },
  circle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: Palette.white,
    textAlign: 'center',
  },
});

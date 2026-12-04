import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { isTrackDownloadable } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme } from '@/store/useSettingsStore';

export default function AlbumOptionsScreen() {
  const { albumId, title: paramTitle, artist: paramArtist } = useLocalSearchParams<{
    albumId: string;
    title?: string;
    artist?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const tracksById = useLibraryStore((s) => s.tracksById);
  const likeAllTracks = useLibraryStore((s) => s.likeAllTracks);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const downloadTrack = useDownloadStore((s) => s.downloadTrack);

  const tracks = useMemo(() => {
    const all = Object.values(tracksById);
    return all.filter(
      (t) =>
        t.albumId === albumId ||
        (paramTitle && t.album?.toLowerCase() === paramTitle.toLowerCase()) ||
        t.album === albumId
    );
  }, [tracksById, albumId, paramTitle]);

  const albumTitle = tracks[0]?.album || paramTitle || 'Collection';
  const artistName = tracks[0]?.artist || paramArtist || 'Artist';
  const artistId = tracks[0]?.artistId || artistName;

  const actions: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
  }[] = [
    {
      icon: 'add-circle-outline',
      label: 'Save all songs to Liked Songs',
      onPress: async () => {
        await likeAllTracks(tracks);
        router.back();
      },
    },
    ...(tracks.some((t) => isTrackDownloadable(t))
      ? [
          {
            icon: 'arrow-down-circle-outline' as keyof typeof Ionicons.glyphMap,
            label: 'Download album',
            onPress: () => {
              for (const t of tracks) {
                if (isTrackDownloadable(t)) {
                  downloadTrack(t).catch(() => {});
                }
              }
              router.back();
            },
          },
        ]
      : []),
    {
      icon: 'list-outline',
      label: 'Add to queue',
      onPress: () => {
        for (const t of tracks) {
          addToQueue(t);
        }
        router.back();
      },
    },
    {
      icon: 'person-outline',
      label: 'Go to artist',
      onPress: () =>
        router.replace({
          pathname: '/artist/[id]',
          params: { id: artistId, name: artistName },
        }),
    },
    ...(tracks[0]
      ? [
          {
            icon: 'share-outline' as keyof typeof Ionicons.glyphMap,
            label: 'Share',
            onPress: () =>
              router.replace({
                pathname: '/share',
                params: { trackId: tracks[0].id },
              }),
          },
        ]
      : []),
  ];

  if (isDesktop) {
    return (
      <View style={styles.desktopBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => router.back()}
          accessibilityLabel="Close album options"
        />

        <View style={styles.desktopDialog}>
          <View style={styles.desktopHeader}>
            <TrackArtwork
              artworkUrl={tracks[0]?.artworkUrl}
              localArtworkUri={tracks[0]?.localArtworkUri}
              size={48}
              borderRadius={4}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.desktopTitle} numberOfLines={1}>
                {albumTitle}
              </Text>
              <Text style={styles.desktopArtist} numberOfLines={1}>
                {artistName}
              </Text>
            </View>
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.desktopCloseIcon,
                hovered && { backgroundColor: 'rgba(255,255,255,0.1)' },
              ]}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={19} color="#B3B3B3" />
            </Pressable>
          </View>

          <View style={styles.desktopMenuList}>
            {actions.map((a) => (
              <Pressable
                key={a.label}
                onPress={a.onPress}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.desktopMenuRow,
                  hovered && styles.desktopMenuRowHover,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons name={a.icon} size={19} color="#D4D4D4" />
                <Text style={styles.desktopMenuLabel}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 32,
            paddingBottom: Math.max(insets.bottom, 24),
          },
        ]}
      >
        <View style={styles.hero}>
          <TrackArtwork
            artworkUrl={tracks[0]?.artworkUrl}
            localArtworkUri={tracks[0]?.localArtworkUri}
            size={164}
          />
          <Text style={[styles.title, { color: theme.text }]}>{albumTitle}</Text>
          <Text style={[styles.artist, { color: theme.textSecondary }]}>
            {artistName}
          </Text>
        </View>

        <View style={styles.list}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.onPress}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name={a.icon} size={23} color={theme.text} />
              <Text style={[styles.rowLabel, { color: theme.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Text style={[styles.closeText, { color: theme.text }]}>Close</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  desktopBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  desktopDialog: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#282828',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.58,
    shadowRadius: 28,
    elevation: 18,
  },
  desktopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.09)',
  },
  desktopTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.white,
  },
  desktopArtist: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#B3B3B3',
    marginTop: 2,
  },
  desktopCloseIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopMenuList: {
    padding: 6,
  },
  desktopMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 4,
  },
  desktopMenuRowHover: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  desktopMenuLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: Palette.white,
    flex: 1,
  },

  // Mobile styles
  content: { paddingHorizontal: Spacing.xl },
  hero: { alignItems: 'center', marginBottom: Spacing.xxl },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    marginTop: Spacing.lg,
  },
  artist: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    marginTop: 4,
  },
  list: { gap: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  rowLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
  },
  closeBtn: {
    alignItems: 'center',
    marginTop: 36,
    paddingVertical: 12,
  },
  closeText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
});

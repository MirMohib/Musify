import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddToPlaylistModal } from '@/components/PlaylistModal';
import { SleepTimerSheet } from '@/components/SleepTimerSheet';
import { TrackArtwork } from '@/components/TrackArtwork';
import { FontFamily, Palette, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { isTrackDownloadable } from '@/services/sources/sourceRegistry';
import { useDownloadStore } from '@/store/useDownloadStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useAppTheme } from '@/store/useSettingsStore';
import { formatDuration, getSourceLabel } from '@/utils/format';

export default function TrackOptionsScreen() {
  const { trackId, playlistId } = useLocalSearchParams<{
    trackId: string;
    playlistId?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();

  const tracksById = useLibraryStore((s) => s.tracksById);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const hideTrack = useLibraryStore((s) => s.hideTrack);
  const removeTrackFromPlaylist = useLibraryStore((s) => s.removeTrackFromPlaylist);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);

  const downloads = useDownloadStore((s) => s.downloads);
  const downloadTrack = useDownloadStore((s) => s.downloadTrack);
  const deleteDownload = useDownloadStore((s) => s.deleteDownload);

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);

  const track = (trackId ? tracksById[trackId] : undefined) ?? currentTrack;

  if (!track) {
    return (
      <View
        style={[
          isDesktop ? styles.desktopBackdrop : styles.root,
          !isDesktop && { backgroundColor: theme.background, paddingTop: insets.top + 24 },
        ]}
      >
        <View style={isDesktop ? styles.desktopDialog : undefined}>
          <Text style={[styles.title, { color: Palette.white }]}>Track not found</Text>
          <Pressable onPress={() => router.back()} style={styles.closeBtn}>
            <Text style={[styles.closeText, { color: Palette.white }]}>Close</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const isLiked = likedTrackIds.includes(track.id);
  const dlRecord = downloads[track.id];
  const isDownloaded = dlRecord?.status === 'completed';
  const canDownload = isTrackDownloadable(track);

  const actions: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    color?: string;
    onPress: () => void;
  }[] = [
    {
      icon: isLiked ? 'checkmark-circle' : 'add-circle-outline',
      label: isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs',
      color: isLiked ? Palette.brandGreen : isDesktop ? Palette.white : theme.text,
      onPress: async () => {
        await toggleLike(track);
        router.back();
      },
    },
    {
      icon: 'add-outline',
      label: 'Add to playlist',
      onPress: () => setShowPlaylistPicker(true),
    },
    ...(playlistId
      ? [
          {
            icon: 'trash-outline' as keyof typeof Ionicons.glyphMap,
            label: 'Remove from this playlist',
            onPress: async () => {
              await removeTrackFromPlaylist(playlistId, track.id);
              router.back();
            },
          },
        ]
      : []),
    {
      icon: 'list-outline',
      label: 'Add to queue',
      onPress: () => {
        addToQueue(track);
        router.back();
      },
    },
    ...(canDownload
      ? [
          {
            icon: (isDownloaded
              ? 'checkmark-circle'
              : 'arrow-down-circle-outline') as keyof typeof Ionicons.glyphMap,
            label: isDownloaded ? 'Remove offline download' : 'Download for offline',
            color: isDownloaded ? Palette.brandGreen : isDesktop ? Palette.white : theme.text,
            onPress: async () => {
              if (isDownloaded) {
                await deleteDownload(track.id);
              } else {
                downloadTrack(track).catch((e) =>
                  Alert.alert('Download Error', e instanceof Error ? e.message : 'Failed')
                );
              }
              router.back();
            },
          },
        ]
      : []),
    {
      icon: 'person-outline',
      label: 'Go to artist',
      onPress: () => {
        router.replace({
          pathname: '/artist/[id]',
          params: {
            id: track.artistId || track.artist,
            name: track.artist,
          },
        });
      },
    },
    {
      icon: 'disc-outline',
      label: 'Go to album',
      onPress: () => {
        router.replace({
          pathname: '/album/[id]',
          params: {
            id: track.albumId || track.album || track.id,
            title: track.album || track.title,
            artist: track.artist,
          },
        });
      },
    },
    {
      icon: 'share-outline',
      label: 'Share',
      onPress: () =>
        router.replace({ pathname: '/share', params: { trackId: track.id } }),
    },
    {
      icon: 'information-circle-outline',
      label: 'Show credits',
      onPress: () => {
        Alert.alert(
          'Song Credits',
          `Title: ${track.title}\nArtist: ${track.artist}\nSource: ${getSourceLabel(
            track.sourceId
          )}\nLicense: ${track.license ?? 'Standard Stream'}\nDuration: ${formatDuration(
            track.durationMs
          )}`
        );
      },
    },
    {
      icon: 'repeat',
      label: `Repeat: ${repeatMode === 'off' ? 'Off' : repeatMode === 'all' ? 'All' : 'One'}`,
      color: repeatMode !== 'off' ? Palette.brandGreen : isDesktop ? Palette.white : theme.text,
      onPress: () => cycleRepeatMode(),
    },
    {
      icon: 'timer-outline',
      label: sleepTimerMode === 'off' ? 'Sleep timer' : 'Sleep timer (Active)',
      color:
        sleepTimerMode !== 'off' ? Palette.brandGreen : isDesktop ? Palette.white : theme.text,
      onPress: () => setShowSleepTimer(true),
    },
    {
      icon: 'remove-circle-outline',
      label: 'Hide song',
      onPress: () => {
        hideTrack(track.id);
        router.back();
      },
    },
  ];

  if (isDesktop) {
    return (
      <View style={styles.desktopBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => router.back()}
          accessibilityLabel="Close track options"
        />

        <View style={styles.desktopDialog}>
          <View style={styles.desktopHeader}>
            <TrackArtwork
              artworkUrl={track.artworkUrl}
              localArtworkUri={track.localArtworkUri}
              artworkAsset={track.artworkAsset}
              dominantColor={track.dominantColor}
              size={48}
              borderRadius={4}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.desktopTitle} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={styles.desktopArtist} numberOfLines={1}>
                {track.artist} • {getSourceLabel(track.sourceId)}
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

          <ScrollView
            style={styles.desktopScroll}
            contentContainerStyle={styles.desktopMenuList}
            showsVerticalScrollIndicator={false}
          >
            {actions.map((item) => (
              <Pressable
                key={item.label}
                onPress={item.onPress}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.desktopMenuRow,
                  hovered && styles.desktopMenuRowHover,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons name={item.icon} size={19} color={item.color ?? '#D4D4D4'} />
                <Text
                  style={[
                    styles.desktopMenuLabel,
                    { color: item.color ?? Palette.white },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <AddToPlaylistModal
          visible={showPlaylistPicker}
          track={track}
          onClose={() => setShowPlaylistPicker(false)}
        />

        <SleepTimerSheet
          visible={showSleepTimer}
          onClose={() => setShowSleepTimer(false)}
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 28,
            paddingBottom: Math.max(insets.bottom, 24),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <TrackArtwork
            artworkUrl={track.artworkUrl}
            localArtworkUri={track.localArtworkUri}
            artworkAsset={track.artworkAsset}
            dominantColor={track.dominantColor}
            size={164}
            borderRadius={4}
          />
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {track.title}
          </Text>
          <Text style={[styles.artist, { color: theme.textSecondary }]}>
            {track.artist} · {getSourceLabel(track.sourceId)}
          </Text>
        </View>

        <View style={styles.menuList}>
          {actions.map((item) => (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name={item.icon} size={23} color={item.color ?? theme.text} />
              <Text style={[styles.menuLabel, { color: item.color ?? theme.text }]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Text style={[styles.closeText, { color: theme.text }]}>Close</Text>
        </Pressable>
      </ScrollView>

      <AddToPlaylistModal
        visible={showPlaylistPicker}
        track={track}
        onClose={() => setShowPlaylistPicker(false)}
      />

      <SleepTimerSheet
        visible={showSleepTimer}
        onClose={() => setShowSleepTimer(false)}
      />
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
    maxWidth: 400,
    maxHeight: '84%',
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
  desktopScroll: {
    flexGrow: 0,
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
    flex: 1,
  },

  // Mobile styles
  content: {
    paddingHorizontal: Spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    textAlign: 'center',
    marginTop: Spacing.lg,
  },
  artist: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    marginTop: 4,
  },
  menuList: {
    gap: 18,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 4,
  },
  menuLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
  },
  closeBtn: {
    alignItems: 'center',
    marginTop: 28,
    paddingVertical: 12,
  },
  closeText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
});

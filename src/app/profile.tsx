import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarCropModal, type AvatarCropResult } from '@/components/AvatarCropModal';
import { DockedMiniPlayerFooter } from '@/components/DockedMiniPlayerFooter';
import { PlaylistCard } from '@/components/PlaylistCard';
import { pickProfileAvatarUri, ProfileAvatar } from '@/components/ProfileAvatar';
import { TrackArtwork } from '@/components/TrackArtwork';
import { DesktopTrackTable } from '@/components/desktop/DesktopTrackTable';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { isMeaningfulArtistName } from '@/services/recommendations/listeningRecommendations';
import {
  exportLibraryBackup,
  importLibraryBackupFromFile,
} from '@/services/storage/backup';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useAppTheme, useSettingsStore } from '@/store/useSettingsStore';
import type { AvatarCropConfig, Track } from '@/types/music';
import { hexWithAlpha } from '@/utils/format';

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const { isDesktop } = useIsDesktop();
  const profile = useSettingsStore((s) => s.profile);
  const updateProfile = useSettingsStore((s) => s.updateProfile);
  const authUser = useAuthStore((s) => s.user);
  const isSyncing = useAuthStore((s) => s.isSyncing);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const syncError = useAuthStore((s) => s.syncError);
  const syncNow = useAuthStore((s) => s.syncNow);
  const signOut = useAuthStore((s) => s.signOut);
  const refreshDiscovery = useLibraryStore((s) => s.refreshDiscovery);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedTrackIds = useLibraryStore((s) => s.likedTrackIds);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const recentlyPlayedIds = useLibraryStore((s) => s.recentlyPlayedIds);
  const playCountsByTrackId = useLibraryStore((s) => s.playCountsByTrackId);
  const tracksById = useLibraryStore((s) => s.tracksById);

  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [busyBackup, setBusyBackup] = useState(false);
  const [cropCandidateUri, setCropCandidateUri] = useState<string | null>(null);
  const [cropInitialConfig, setCropInitialConfig] = useState<AvatarCropConfig | undefined>(
    undefined
  );

  const topTracks = useMemo<Track[]>(() => {
    const recent = recentlyPlayedIds
      .map((id) => tracksById[id])
      .filter((t): t is Track => Boolean(t));
    if (recent.length > 0) {
      return [...recent]
        .sort((a, b) => (playCountsByTrackId[b.id] ?? 0) - (playCountsByTrackId[a.id] ?? 0))
        .slice(0, 5);
    }
    return likedTrackIds
      .map((id) => tracksById[id])
      .filter((t): t is Track => Boolean(t))
      .slice(0, 5);
  }, [recentlyPlayedIds, likedTrackIds, tracksById, playCountsByTrackId]);

  const topArtists = useMemo(() => {
    const allTracks = Object.values(tracksById);
    const map = new Map<
      string,
      { id: string; name: string; artworkUrl?: string; localArtworkUri?: string; color?: string }
    >();

    for (const followed of followedArtists) {
      const key = followed.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      const sample =
        allTracks.find((t) => t.artist?.trim().toLowerCase() === key) ??
        allTracks.find((t) => t.artist?.toLowerCase().includes(key));
      map.set(key, {
        id: sample?.artistId || followed,
        name: followed,
        artworkUrl: sample?.artworkUrl,
        localArtworkUri: sample?.localArtworkUri,
        color: sample?.dominantColor,
      });
    }

    for (const t of topTracks) {
      if (!isMeaningfulArtistName(t.artist)) continue;
      const key = t.artist.trim().toLowerCase();
      if (map.has(key)) continue;
      map.set(key, {
        id: t.artistId || t.artist,
        name: t.artist,
        artworkUrl: t.artworkUrl,
        localArtworkUri: t.localArtworkUri,
        color: t.dominantColor,
      });
    }

    return Array.from(map.values()).slice(0, 8);
  }, [followedArtists, topTracks, tracksById]);

  const handlePickPhoto = async () => {
    const uri = await pickProfileAvatarUri();
    if (uri) {
      setEditing(false);
      setCropInitialConfig(undefined);
      setCropCandidateUri(uri);
    }
  };

  const handleAdjustCurrentPhoto = () => {
    if (!profile.avatarUri) return;
    setEditing(false);
    setCropInitialConfig(profile.avatarCrop);
    setCropCandidateUri(profile.avatarUri);
  };

  const handleApplyCroppedAvatar = async (result: AvatarCropResult) => {
    await updateProfile({
      avatarUri: result.uri,
      avatarCrop: result.crop,
    });
    setCropCandidateUri(null);
    setCropInitialConfig(undefined);
  };

  const handleExportBackup = async () => {
    if (busyBackup) return;
    setBusyBackup(true);
    try {
      const res = await exportLibraryBackup();
      if (!res.canceled) {
        Alert.alert(
          'Backup Saved',
          `Exported ${res.playlistsCount} playlist(s), ${res.likedCount} liked song(s), and ${res.tracksCount} track reference(s).`
        );
      }
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof Error ? err.message : 'Unable to export backup.'
      );
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (busyBackup) return;
    setBusyBackup(true);
    try {
      const res = await importLibraryBackupFromFile();
      if (!res.canceled) {
        if (!useSettingsStore.getState().settings.offlineOnly) {
          refreshDiscovery().catch(() => {});
        }
        Alert.alert(
          'Backup Restored',
          `Imported ${res.playlistsImported} playlist(s) and ${res.likedImported} liked song(s).`
        );
      }
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Unable to import backup.'
      );
    } finally {
      setBusyBackup(false);
    }
  };

  const editModal = (
    <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: isDesktop ? '#282828' : theme.surfaceElevated },
          ]}
        >
          <Text style={[styles.modalTitle, { color: Palette.white }]}>Profile details</Text>
          <TextInput
            value={draftName}
            onChangeText={setDraftName}
            placeholder="Display name"
            placeholderTextColor="#8E8E8E"
            style={[
              styles.modalInput,
              {
                color: Palette.white,
                backgroundColor: isDesktop ? '#3E3E3E' : theme.surfaceInput,
              },
            ]}
          />
          <Pressable onPress={() => void handlePickPhoto()} style={styles.removePhotoRow}>
            <Ionicons name="camera-outline" size={16} color="#B3B3B3" />
            <Text style={[styles.removePhotoText, { color: Palette.white }]}>
              Choose profile photo
            </Text>
          </Pressable>
          {Boolean(profile.avatarUri) && (
            <Pressable onPress={handleAdjustCurrentPhoto} style={styles.removePhotoRow}>
              <Ionicons name="crop-outline" size={16} color={Palette.brandGreen} />
              <Text style={[styles.removePhotoText, { color: Palette.brandGreen }]}>
                Adjust / crop current photo
              </Text>
            </Pressable>
          )}
          {Boolean(profile.avatarUri) && (
            <Pressable
              onPress={async () => {
                await updateProfile({ avatarUri: undefined, avatarCrop: undefined });
                setEditing(false);
              }}
              style={styles.removePhotoRow}
            >
              <Ionicons name="trash-outline" size={16} color="#B3B3B3" />
              <Text style={[styles.removePhotoText, { color: '#B3B3B3' }]}>
                Remove profile photo
              </Text>
            </Pressable>
          )}
          <View style={styles.modalBtns}>
            <Pressable onPress={() => setEditing(false)}>
              <Text style={[styles.modalCancel, { color: '#B3B3B3' }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                if (draftName.trim()) {
                  await updateProfile({ name: draftName.trim() });
                }
                setEditing(false);
              }}
              style={[
                styles.modalSave,
                isDesktop && { backgroundColor: Palette.white },
              ]}
            >
              <Text style={styles.modalSaveText}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );

  const cropModal = (
    <AvatarCropModal
      visible={Boolean(cropCandidateUri)}
      imageUri={cropCandidateUri}
      initialCrop={cropInitialConfig}
      onCancel={() => {
        setCropCandidateUri(null);
        setCropInitialConfig(undefined);
      }}
      onChooseDifferent={() => void handlePickPhoto()}
      onApply={handleApplyCroppedAvatar}
    />
  );

  // Minimal Spotify Desktop Profile View
  if (isDesktop) {
    return (
      <View style={[styles.root, { backgroundColor: '#121212' }]}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Charcoal Gradient Header */}
          <LinearGradient
            colors={['#535353', '#2A2A2A', '#181818']}
            locations={[0, 0.72, 1]}
            style={styles.desktopHero}
          >
            <View style={styles.desktopHeroRow}>
              {/* Pure Circular Avatar Container (no rectangular box shadow artifact) */}
              <View style={styles.desktopCircularAvatarWrap}>
                <ProfileAvatar
                  size={192}
                  onPress={() => void handlePickPhoto()}
                  showEditOverlayOnHover
                  accessibilityLabel="Change profile photo"
                />
              </View>

              <View style={styles.desktopMetaCol}>
                <Text style={styles.desktopOverline}>Profile</Text>
                <Pressable
                  onPress={() => {
                    setDraftName(profile.name);
                    setEditing(true);
                  }}
                >
                  <Text style={styles.desktopName} numberOfLines={1}>
                    {profile.name}
                  </Text>
                </Pressable>
                <Text style={styles.desktopSubStats}>
                  {playlists.length} Public {playlists.length === 1 ? 'Playlist' : 'Playlists'} •{' '}
                  <Text style={{ color: Palette.white, fontFamily: FontFamily.bold }}>
                    {followedArtists.length} Following
                  </Text>
                  {likedTrackIds.length > 0 ? ` • ${likedTrackIds.length} Liked` : ''}
                </Text>
              </View>
            </View>
          </LinearGradient>

          {/* Minimal Action Icons Row (Gear + Three Dots) */}
          <View style={styles.desktopActionStrip}>
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={8}
              accessibilityLabel="Settings"
            >
              {({ hovered }: { hovered?: boolean }) => (
                <Ionicons
                  name="settings-outline"
                  size={24}
                  color={hovered ? Palette.white : '#B3B3B3'}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => {
                setDraftName(profile.name);
                setEditing(true);
              }}
              hitSlop={8}
              accessibilityLabel="Edit profile"
            >
              {({ hovered }: { hovered?: boolean }) => (
                <Ionicons
                  name="ellipsis-horizontal"
                  size={24}
                  color={hovered ? Palette.white : '#B3B3B3'}
                />
              )}
            </Pressable>

            {Boolean(profile.avatarUri) && (
              <Pressable
                onPress={handleAdjustCurrentPhoto}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopAdjustBtn,
                  hovered && { borderColor: Palette.white },
                ]}
                accessibilityLabel="Adjust profile photo"
              >
                <Ionicons name="crop-outline" size={14} color={Palette.white} />
                <Text style={styles.desktopAdjustBtnText}>Adjust photo</Text>
              </Pressable>
            )}
          </View>

          {/* Top Artists This Month */}
          {topArtists.length > 0 && (
            <View style={styles.desktopSection}>
              <View style={styles.desktopSectionHead}>
                <Text style={styles.desktopSectionTitle}>Top artists this month</Text>
                <Text style={styles.desktopPrivateNote}>Only visible to you</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 14 }}
              >
                {topArtists.map((artist) => (
                  <PlaylistCard
                    key={artist.id}
                    title={artist.name}
                    subtitle="Artist"
                    artworkUrl={artist.artworkUrl}
                    localArtworkUri={artist.localArtworkUri}
                    dominantColor={artist.color}
                    size={156}
                    circular
                    onPress={() =>
                      router.push({
                        pathname: '/artist/[id]',
                        params: { id: artist.id, name: artist.name },
                      })
                    }
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Top Tracks This Month */}
          {topTracks.length > 0 && (
            <View style={styles.desktopSection}>
              <View style={styles.desktopSectionHead}>
                <Text style={styles.desktopSectionTitle}>Top tracks this month</Text>
                <Text style={styles.desktopPrivateNote}>Only visible to you</Text>
              </View>
              <DesktopTrackTable
                tracks={topTracks}
                contextTitle="Top tracks this month"
                showHeader={false}
                showMetaColumn={false}
              />
            </View>
          )}

          {/* Public Playlists Shelf */}
          <View style={styles.desktopSection}>
            <View style={styles.desktopSectionHead}>
              <Text style={styles.desktopSectionTitle}>Public Playlists</Text>
            </View>
            {playlists.length === 0 ? (
              <Text style={styles.desktopEmptyHint}>
                No playlists created yet. Click + Create in Your Library to start one.
              </Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 14 }}
              >
                {playlists.map((pl) => {
                  const first = pl.trackIds[0] ? tracksById[pl.trackIds[0]] : undefined;
                  return (
                    <PlaylistCard
                      key={pl.id}
                      title={pl.name}
                      subtitle={`By ${profile.name}`}
                      artworkUrl={pl.artworkUrl ?? first?.artworkUrl}
                      localArtworkUri={first?.localArtworkUri}
                      size={156}
                      onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
                    />
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Compact Minimal Cloud & Backup Footer Row */}
          <View style={styles.desktopFooterRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.desktopFooterHeading}>
                {authUser ? `Signed in as ${authUser.email}` : 'Cloud Sync & Library Backup'}
              </Text>
              <Text style={styles.desktopFooterSub}>
                {authUser
                  ? isSyncing
                    ? 'Syncing library...'
                    : lastSyncedAt
                      ? 'Synced · Portable JSON backups also supported'
                      : 'Cloud sync enabled'
                  : 'Sign in to sync across devices or export a portable JSON backup.'}
              </Text>
            </View>

            <View style={styles.desktopFooterBtns}>
              {authUser ? (
                <Pressable
                  onPress={() => void syncNow()}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.desktopOutlinePill,
                    hovered && { borderColor: Palette.white },
                  ]}
                >
                  <Text style={styles.desktopOutlinePillText}>
                    {isSyncing ? 'Syncing...' : 'Sync now'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => router.push('/auth' as never)}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.desktopOutlinePill,
                    hovered && { borderColor: Palette.white },
                  ]}
                >
                  <Text style={styles.desktopOutlinePillText}>Sign in</Text>
                </Pressable>
              )}

              <Pressable
                onPress={handleExportBackup}
                disabled={busyBackup}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopOutlinePill,
                  hovered && { borderColor: Palette.white },
                ]}
              >
                <Text style={styles.desktopOutlinePillText}>Export backup</Text>
              </Pressable>

              <Pressable
                onPress={handleRestoreBackup}
                disabled={busyBackup}
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.desktopOutlinePill,
                  hovered && { borderColor: Palette.white },
                ]}
              >
                <Text style={styles.desktopOutlinePillText}>Restore</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>

        {editModal}
        {cropModal}
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[theme.surfaceElevated, theme.background]}
          style={[styles.hero, { paddingTop: insets.top + 8 }]}
        >
          <View style={styles.topRow}>
            <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Go back">
              <Ionicons name="chevron-back" size={24} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={10}
              accessibilityLabel="Open settings"
            >
              <Ionicons name="settings-outline" size={22} color={theme.text} />
            </Pressable>
          </View>

          <View style={styles.centerBlock}>
            <ProfileAvatar
              size={116}
              onPress={() => void handlePickPhoto()}
              accessibilityLabel="Change profile photo"
            />
            <Text style={[styles.userName, { color: theme.text }]}>{profile.name}</Text>
            <Text style={[styles.profileBadge, { color: theme.textSecondary }]}>
              {authUser
                ? `${authUser.email} · Cloud Synced`
                : profile.isGuest
                  ? 'Guest Profile · Stored on device'
                  : 'Local Profile · Stored on device'}
            </Text>
            <View style={styles.actionPills}>
              <Pressable
                onPress={() => {
                  setDraftName(profile.name);
                  setEditing(true);
                }}
                style={[styles.editPill, { borderColor: hexWithAlpha(theme.text, 0.35) }]}
              >
                <Text style={[styles.editPillText, { color: theme.text }]}>Edit Profile</Text>
              </Pressable>
              <Pressable
                onPress={() => void handlePickPhoto()}
                style={[styles.editPill, { borderColor: hexWithAlpha(theme.text, 0.35) }]}
              >
                <Text style={[styles.editPillText, { color: theme.text }]}>Change Photo</Text>
              </Pressable>
              {Boolean(profile.avatarUri) && (
                <Pressable
                  onPress={handleAdjustCurrentPhoto}
                  style={[styles.editPill, { borderColor: hexWithAlpha(theme.text, 0.35) }]}
                >
                  <Text style={[styles.editPillText, { color: theme.text }]}>Crop</Text>
                </Pressable>
              )}
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <Text style={[styles.statValue, { color: theme.text }]}>{playlists.length}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>PLAYLISTS</Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statValue, { color: theme.text }]}>{likedTrackIds.length}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>LIKED SONGS</Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statValue, { color: theme.text }]}>
                {recentlyPlayedIds.length}
              </Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                RECENTLY PLAYED
              </Text>
            </View>
          </View>
        </LinearGradient>

        {profile.favoriteArtists.length > 0 && (
          <View style={styles.genresSection}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Favorite Genres</Text>
            <View style={styles.genreChips}>
              {profile.favoriteArtists.map((genre) => (
                <View
                  key={genre}
                  style={[styles.genreChip, { backgroundColor: theme.surfaceElevated }]}
                >
                  <Text style={[styles.genreChipText, { color: theme.text }]}>{genre}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={styles.backupCardWrap}>
          <View style={[styles.backupCard, { backgroundColor: theme.surfaceElevated }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons
                name={authUser ? 'cloud-done' : 'cloud-outline'}
                size={19}
                color={Palette.brandGreen}
              />
              <Text style={[styles.backupTitle, { color: theme.text }]}>
                {authUser ? 'Musify Cloud Account' : 'Sign In & Sync Everywhere'}
              </Text>
            </View>
            <Text style={[styles.backupSub, { color: theme.textSecondary }]}>
              {authUser
                ? `Signed in as ${authUser.email}. ${
                    isSyncing
                      ? 'Syncing changes...'
                      : syncError
                        ? `Sync notice: ${syncError}`
                        : lastSyncedAt
                          ? `Last synced at ${new Date(lastSyncedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}.`
                          : 'Your playlists, likes & followed artists sync automatically.'
                  }`
                : 'Sign in or create a free account to keep your playlists, liked songs, and followed artists synced across Mobile & Desktop.'}
            </Text>
            <View style={styles.backupActions}>
              {authUser ? (
                <>
                  <Pressable
                    onPress={() => void syncNow()}
                    disabled={isSyncing}
                    style={[styles.backupBtn, { backgroundColor: Palette.brandGreen }]}
                  >
                    <Ionicons name="sync-outline" size={16} color="#121212" />
                    <Text style={styles.backupBtnPrimaryText}>
                      {isSyncing ? 'Syncing...' : 'Sync Now'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      Alert.alert(
                        'Sign Out',
                        `Sign out of ${authUser.email}? Local & downloaded songs stay safe on this device.`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Sign Out',
                            style: 'destructive',
                            onPress: () => {
                              void signOut();
                            },
                          },
                        ]
                      )
                    }
                    style={[
                      styles.backupBtn,
                      { borderWidth: 1, borderColor: hexWithAlpha(theme.text, 0.3) },
                    ]}
                  >
                    <Ionicons name="log-out-outline" size={16} color={theme.text} />
                    <Text style={[styles.backupBtnText, { color: theme.text }]}>Sign Out</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => router.push('/auth' as never)}
                  style={[styles.backupBtn, { backgroundColor: Palette.brandGreen }]}
                >
                  <Ionicons name="log-in-outline" size={16} color="#121212" />
                  <Text style={styles.backupBtnPrimaryText}>Sign In or Create Account</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>

        <View style={styles.backupCardWrap}>
          <View style={[styles.backupCard, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.backupTitle, { color: theme.text }]}>Library Backup</Text>
            <Text style={[styles.backupSub, { color: theme.textSecondary }]}>
              Export or restore your playlists, liked songs, followed artists, and settings as a portable JSON file.
            </Text>
            <View style={styles.backupActions}>
              <Pressable
                onPress={handleExportBackup}
                disabled={busyBackup}
                style={[styles.backupBtn, { backgroundColor: Palette.brandGreen }]}
              >
                <Ionicons name="download-outline" size={16} color="#121212" />
                <Text style={styles.backupBtnPrimaryText}>Export Backup</Text>
              </Pressable>
              <Pressable
                onPress={handleRestoreBackup}
                disabled={busyBackup}
                style={[
                  styles.backupBtn,
                  { borderWidth: 1, borderColor: hexWithAlpha(theme.text, 0.3) },
                ]}
              >
                <Ionicons name="cloud-upload-outline" size={16} color={theme.text} />
                <Text style={[styles.backupBtnText, { color: theme.text }]}>Restore</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Playlists</Text>
        {playlists.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No custom playlists yet. Create one in Your Library!
          </Text>
        ) : (
          playlists.slice(0, 5).map((pl) => {
            const firstTrack = pl.trackIds[0] ? tracksById[pl.trackIds[0]] : undefined;
            return (
              <Pressable
                key={pl.id}
                onPress={() => router.push(`/playlist/${encodeURIComponent(pl.id)}`)}
                style={styles.plRow}
              >
                <TrackArtwork
                  artworkUrl={pl.artworkUrl ?? firstTrack?.artworkUrl}
                  size={50}
                  borderRadius={6}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.plTitle, { color: theme.text }]}>{pl.name}</Text>
                  <Text style={[styles.plSub, { color: theme.textSecondary }]}>
                    {pl.trackIds.length} songs
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </Pressable>
            );
          })
        )}

        <Pressable onPress={() => router.push('/(tabs)/library')} style={styles.seeAllRow}>
          <Text style={[styles.seeAllText, { color: theme.text }]}>Go to Your Library</Text>
          <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
        </Pressable>
      </ScrollView>

      <DockedMiniPlayerFooter />

      {editModal}
      {cropModal}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  /* Minimal Desktop Profile Styles */
  desktopHero: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
  },
  desktopHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 24,
  },
  desktopCircularAvatarWrap: {
    width: 192,
    height: 192,
    borderRadius: 96,
    overflow: 'hidden',
    flexShrink: 0,
  },
  desktopMetaCol: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 4,
  },
  desktopOverline: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Palette.white,
    marginBottom: 4,
  },
  desktopName: {
    fontFamily: FontFamily.bold,
    fontSize: 64,
    lineHeight: 72,
    color: Palette.white,
    letterSpacing: -2,
  },
  desktopSubStats: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 10,
  },
  desktopActionStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  desktopAdjustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 13,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  desktopAdjustBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Palette.white,
  },
  desktopSection: {
    marginBottom: 28,
  },
  desktopSectionHead: {
    paddingHorizontal: 24,
    marginBottom: 12,
    gap: 2,
  },
  desktopSectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.white,
    letterSpacing: -0.4,
  },
  desktopPrivateNote: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
  },
  desktopEmptyHint: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#B3B3B3',
    paddingHorizontal: 24,
  },
  desktopFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 16,
    marginHorizontal: 24,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  desktopFooterHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: Palette.white,
  },
  desktopFooterSub: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#B3B3B3',
    marginTop: 2,
  },
  desktopFooterBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  desktopOutlinePill: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: '#727272',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopOutlinePillText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Palette.white,
  },

  /* Mobile Profile Styles */
  hero: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  centerBlock: {
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  userName: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    marginTop: Spacing.md,
  },
  profileBadge: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    marginTop: 4,
  },
  genresSection: {
    marginBottom: Spacing.lg,
  },
  genreChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: Spacing.lg,
  },
  genreChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  genreChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
  },
  backupCardWrap: {
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  backupCard: {
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: 8,
  },
  backupTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
  },
  backupSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    lineHeight: 18,
  },
  backupActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  backupBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  backupBtnPrimaryText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#121212',
  },
  backupBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
  },
  actionPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  editPill: {
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  editPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: Spacing.xxl,
  },
  statCol: {
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },
  statLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  emptyText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  plRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 9,
    gap: 14,
  },
  plTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15.5,
  },
  plSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    marginTop: 2,
  },
  seeAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
  },
  seeAllText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 8,
    padding: Spacing.xl,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    marginBottom: Spacing.md,
  },
  modalInput: {
    height: 44,
    borderRadius: 4,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamily.medium,
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 18,
    marginTop: Spacing.lg,
  },
  removePhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: Spacing.md,
    paddingVertical: 4,
  },
  removePhotoText: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
  },
  modalCancel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
  },
  modalSave: {
    backgroundColor: Palette.brandGreen,
    paddingHorizontal: 22,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  modalSaveText: {
    fontFamily: FontFamily.bold,
    color: '#000000',
  },
});

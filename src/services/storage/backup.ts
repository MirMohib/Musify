import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

import {
  restoreLikedTrackIdsDb,
  savePlaylist,
  setKvJson,
  upsertTracks,
} from '@/services/storage/database';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { AppSettings, Playlist, Track, UserProfile } from '@/types/music';
import {
  isPlainObject,
  MAX_BACKUP_FILE_BYTES,
  MAX_BACKUP_PLAYLISTS,
  MAX_BACKUP_TRACKS,
  safeJsonParse,
  sanitizeAppSettings,
  sanitizeImportedPlaylist,
  sanitizeImportedTrack,
  sanitizeText,
  sanitizeUserProfile,
} from '@/utils/security';

const BACKUP_VERSION = 1;
const HIDDEN_TRACKS_KEY = 'musify_hidden_tracks_v1';
const FOLLOWED_ARTISTS_KEY = 'musify_followed_artists_v1';

export interface MusifyBackupPayload {
  version: number;
  app: 'Musify';
  exportedAt: number;
  profile: Partial<UserProfile>;
  settings: Partial<AppSettings>;
  playlists: Playlist[];
  likedTrackIds: string[];
  followedArtists: string[];
  hiddenTrackIds: string[];
  tracks: Track[];
}

export interface BackupExportResult {
  canceled: boolean;
  filename?: string;
  playlistsCount: number;
  likedCount: number;
  tracksCount: number;
}

export interface BackupImportResult {
  canceled: boolean;
  playlistsImported: number;
  likedImported: number;
  tracksImported: number;
}

function sanitizeTrackForBackup(track: Track): Track {
  const { localUri: _localUri, localArtworkUri: _localArt, artworkAsset: _asset, ...rest } = track;
  return rest;
}

export function buildMusifyBackupPayload(): MusifyBackupPayload {
  const { profile, settings } = useSettingsStore.getState();
  const {
    tracksById,
    playlists,
    likedTrackIds,
    recentlyPlayedIds,
    followedArtists,
    hiddenTrackIds,
  } = useLibraryStore.getState();

  const neededIds = new Set<string>(likedTrackIds);
  for (const pl of playlists) {
    for (const id of pl.trackIds) neededIds.add(id);
  }
  for (const id of recentlyPlayedIds) neededIds.add(id);

  const portableTracks: Track[] = [];
  for (const id of neededIds) {
    const t = tracksById[id];
    if (!t || t.sourceId === 'local' || t.sourceId === 'seeded') continue;
    portableTracks.push(sanitizeTrackForBackup(t));
  }

  const { avatarUri: _localAvatar, avatarAsset: _avatarAsset, ...portableProfile } = profile;

  return {
    version: BACKUP_VERSION,
    app: 'Musify',
    exportedAt: Date.now(),
    profile: portableProfile,
    settings,
    playlists,
    likedTrackIds,
    followedArtists,
    hiddenTrackIds,
    tracks: portableTracks,
  };
}

export function parseMusifyBackup(rawText: string): MusifyBackupPayload {
  const parsed = safeJsonParse<unknown>(rawText, MAX_BACKUP_FILE_BYTES);

  if (!isPlainObject(parsed)) {
    throw new Error('Invalid Musify backup file.');
  }

  if (parsed.app !== 'Musify' || parsed.version !== BACKUP_VERSION) {
    throw new Error('Unsupported or unrecognized Musify backup format.');
  }

  const playlists: Playlist[] = Array.isArray(parsed.playlists)
    ? parsed.playlists
        .slice(0, MAX_BACKUP_PLAYLISTS)
        .map((p) => sanitizeImportedPlaylist(p))
        .filter((p): p is Playlist => p !== null)
    : [];

  const likedTrackIds = Array.isArray(parsed.likedTrackIds)
    ? parsed.likedTrackIds
        .map((id) => sanitizeText(id, 180))
        .filter(Boolean)
        .slice(0, MAX_BACKUP_TRACKS)
    : [];

  const followedArtists = Array.isArray(parsed.followedArtists)
    ? parsed.followedArtists
        .map((a) => sanitizeText(a, 120))
        .filter(Boolean)
        .slice(0, 1000)
    : [];

  const hiddenTrackIds = Array.isArray(parsed.hiddenTrackIds)
    ? parsed.hiddenTrackIds
        .map((id) => sanitizeText(id, 180))
        .filter(Boolean)
        .slice(0, MAX_BACKUP_TRACKS)
    : [];

  const tracks: Track[] = Array.isArray(parsed.tracks)
    ? parsed.tracks
        .slice(0, MAX_BACKUP_TRACKS)
        .map((t) => sanitizeImportedTrack(t))
        .filter((t): t is Track => t !== null)
    : [];

  const profile = sanitizeUserProfile(parsed.profile, { allowLocalAvatar: false });
  const settings = sanitizeAppSettings(parsed.settings);

  return {
    version: BACKUP_VERSION,
    app: 'Musify',
    exportedAt:
      typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt)
        ? parsed.exportedAt
        : Date.now(),
    profile,
    settings,
    playlists,
    likedTrackIds,
    followedArtists,
    hiddenTrackIds,
    tracks,
  };
}

export async function applyMusifyBackupData(
  backup: MusifyBackupPayload
): Promise<Omit<BackupImportResult, 'canceled'>> {
  if (backup.tracks.length > 0) {
    await upsertTracks(backup.tracks);
  }

  const lib = useLibraryStore.getState();
  const mergedPlaylistsMap = new Map<string, Playlist>();
  for (const pl of lib.playlists) {
    mergedPlaylistsMap.set(pl.id, pl);
  }
  for (const pl of backup.playlists) {
    await savePlaylist(pl);
    mergedPlaylistsMap.set(pl.id, pl);
  }

  const mergedLiked = Array.from(new Set([...backup.likedTrackIds, ...lib.likedTrackIds]));
  await restoreLikedTrackIdsDb(mergedLiked);

  const mergedFollowed = Array.from(new Set([...lib.followedArtists, ...backup.followedArtists]));
  const mergedHidden = Array.from(new Set([...lib.hiddenTrackIds, ...backup.hiddenTrackIds]));
  await Promise.all([
    setKvJson(FOLLOWED_ARTISTS_KEY, mergedFollowed),
    setKvJson(HIDDEN_TRACKS_KEY, mergedHidden),
  ]);

  lib.registerTracks(backup.tracks);
  useLibraryStore.setState({
    playlists: Array.from(mergedPlaylistsMap.values()).sort((a, b) => b.createdAt - a.createdAt),
    likedTrackIds: mergedLiked,
    followedArtists: mergedFollowed,
    hiddenTrackIds: mergedHidden,
  });

  if (Object.keys(backup.settings).length > 0) {
    await useSettingsStore.getState().updateSettings(backup.settings);
  }

  const safeProfile: Partial<UserProfile> = {
    ...backup.profile,
    avatarUri: useSettingsStore.getState().profile.avatarUri,
    onboarded: true,
  };
  await useSettingsStore.getState().completeOnboarding(safeProfile);

  return {
    playlistsImported: backup.playlists.length,
    likedImported: backup.likedTrackIds.length,
    tracksImported: backup.tracks.length,
  };
}

export async function exportLibraryBackup(): Promise<BackupExportResult> {
  const payload = buildMusifyBackupPayload();
  const json = JSON.stringify(payload, null, 2);
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `musify-backup-${dateStr}.json`;

  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else {
      await Share.share({ message: json, title: filename });
    }
    return {
      canceled: false,
      filename,
      playlistsCount: payload.playlists.length,
      likedCount: payload.likedTrackIds.length,
      tracksCount: payload.tracks.length,
    };
  }

  if (Platform.OS === 'android') {
    try {
      const pickedDir = await Directory.pickDirectoryAsync();
      const targetFile = pickedDir.createFile(filename, 'application/json');
      await targetFile.write(json);
      return {
        canceled: false,
        filename,
        playlistsCount: payload.playlists.length,
        likedCount: payload.likedTrackIds.length,
        tracksCount: payload.tracks.length,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) {
        return {
          canceled: true,
          playlistsCount: 0,
          likedCount: 0,
          tracksCount: 0,
        };
      }
      // Fallback to share sheet if SAF directory picker isn't available
    }
  }

  const cacheFile = new File(Paths.cache, filename);
  try {
    cacheFile.create({ intermediates: true, overwrite: true });
    await cacheFile.write(json);
    await Share.share({ url: cacheFile.uri, title: filename });
  } catch {
    await Share.share({ message: json, title: filename });
  }

  return {
    canceled: false,
    filename,
    playlistsCount: payload.playlists.length,
    likedCount: payload.likedTrackIds.length,
    tracksCount: payload.tracks.length,
  };
}

export async function importLibraryBackupFromFile(): Promise<BackupImportResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    multiple: false,
    copyToCacheDirectory: true,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return {
      canceled: true,
      playlistsImported: 0,
      likedImported: 0,
      tracksImported: 0,
    };
  }

  const asset = picked.assets[0];
  if (typeof asset.size === 'number' && asset.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('File exceeds maximum allowed size (15 MB).');
  }
  let rawText = '';
  try {
    rawText = await new File(asset.uri).text();
  } catch {
    const res = await fetch(asset.uri);
    rawText = await res.text();
  }

  const backup = parseMusifyBackup(rawText);
  const stats = await applyMusifyBackupData(backup);
  return {
    canceled: false,
    ...stats,
  };
}

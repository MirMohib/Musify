import {
  restoreLikedTrackIdsDb,
  savePlaylist,
  setKvJson,
  upsertTracks,
} from '@/services/storage/database';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { AppSettings, Playlist, Track, UserProfile } from '@/types/music';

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
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid Musify backup file.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'Musify' || obj.version !== BACKUP_VERSION) {
    throw new Error('Unsupported or unrecognized Musify backup format.');
  }

  const playlists = Array.isArray(obj.playlists)
    ? (obj.playlists as Playlist[]).filter(
        (p) => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.trackIds)
      )
    : [];

  const likedTrackIds = Array.isArray(obj.likedTrackIds)
    ? obj.likedTrackIds.filter((id): id is string => typeof id === 'string')
    : [];

  const followedArtists = Array.isArray(obj.followedArtists)
    ? obj.followedArtists.filter((a): a is string => typeof a === 'string')
    : [];

  const hiddenTrackIds = Array.isArray(obj.hiddenTrackIds)
    ? obj.hiddenTrackIds.filter((id): id is string => typeof id === 'string')
    : [];

  const tracks = Array.isArray(obj.tracks)
    ? (obj.tracks as Track[]).filter(
        (t) => t && typeof t.id === 'string' && typeof t.title === 'string' && typeof t.sourceId === 'string'
      )
    : [];

  const profile =
    obj.profile && typeof obj.profile === 'object' ? (obj.profile as Partial<UserProfile>) : {};
  const settings =
    obj.settings && typeof obj.settings === 'object' ? (obj.settings as Partial<AppSettings>) : {};

  return {
    version: BACKUP_VERSION,
    app: 'Musify',
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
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

  if (typeof window !== 'undefined' && window.electronAPI?.files?.saveJsonBackup) {
    const res = await window.electronAPI.files.saveJsonBackup(filename, json);
    if (res.canceled) {
      return { canceled: true, playlistsCount: 0, likedCount: 0, tracksCount: 0 };
    }
    return {
      canceled: false,
      filename,
      playlistsCount: payload.playlists.length,
      likedCount: payload.likedTrackIds.length,
      tracksCount: payload.tracks.length,
    };
  }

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
  if (typeof window !== 'undefined' && window.electronAPI?.files?.pickJsonBackup) {
    const res = await window.electronAPI.files.pickJsonBackup();
    if (res.canceled || !res.content) {
      return { canceled: true, playlistsImported: 0, likedImported: 0, tracksImported: 0 };
    }
    const backup = parseMusifyBackup(res.content);
    const stats = await applyMusifyBackupData(backup);
    return { canceled: false, ...stats };
  }

  if (typeof document === 'undefined') {
    return { canceled: true, playlistsImported: 0, likedImported: 0, tracksImported: 0 };
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,text/plain';
    input.onchange = async () => {
      try {
        const file = input.files?.[0];
        if (!file) {
          resolve({ canceled: true, playlistsImported: 0, likedImported: 0, tracksImported: 0 });
          return;
        }
        const rawText = await file.text();
        const backup = parseMusifyBackup(rawText);
        const stats = await applyMusifyBackupData(backup);
        resolve({ canceled: false, ...stats });
      } catch (err) {
        reject(err);
      }
    };
    input.click();
  });
}

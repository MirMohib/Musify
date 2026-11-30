import * as DocumentPicker from 'expo-document-picker';
import { Directory } from 'expo-file-system';
import { Platform, Share } from 'react-native';

import {
  applyMusifyBackupData,
  buildMusifyBackupPayload,
  exportLibraryBackup,
  importLibraryBackupFromFile,
  parseMusifyBackup,
} from '@/services/storage/backup';
import * as db from '@/services/storage/database';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

const REMOTE_TRACK: Track = {
  id: 'audius:backup-1',
  sourceId: 'audius',
  sourceTrackId: 'backup-1',
  title: 'Portable Song',
  artist: 'Open Artist',
  durationMs: 180000,
  streamUrl: 'https://discovery.audius.co/v1/tracks/backup-1/stream',
  artworkUrl: 'https://img.audius.co/backup-1.jpg',
  localUri: 'file:///mock-documents/musify_downloads/backup-1.mp3',
  localArtworkUri: 'file:///mock-documents/musify_artwork/backup-1.jpg',
  isDownloadable: true,
};

const LOCAL_ONLY_TRACK: Track = {
  id: 'local:device-only',
  sourceId: 'local',
  sourceTrackId: 'device-only',
  title: 'Phone Recording',
  artist: 'Device Audio',
  durationMs: 90000,
  localUri: 'file:///storage/emulated/0/Music/memo.mp3',
  isDownloadable: false,
};

describe('Musify library backup & restore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS, themeMode: 'amoled', customApiUrl: 'https://api.test' },
      profile: {
        ...db.DEFAULT_PROFILE,
        name: 'Ali',
        avatarUri: 'file:///mock-documents/profile_avatar/me.jpg',
        favoriteArtists: ['Jazz', 'Lo-Fi Beats'],
        onboarded: true,
      },
      isHydrated: true,
    });

    useLibraryStore.setState({
      tracksById: {
        [REMOTE_TRACK.id]: REMOTE_TRACK,
        [LOCAL_ONLY_TRACK.id]: LOCAL_ONLY_TRACK,
      },
      playlists: [
        {
          id: 'pl-backup-1',
          name: 'Night Drive',
          owner: 'You',
          trackIds: [REMOTE_TRACK.id, LOCAL_ONLY_TRACK.id],
          createdAt: 100,
          updatedAt: 100,
        },
      ],
      likedTrackIds: [REMOTE_TRACK.id],
      recentlyPlayedIds: [REMOTE_TRACK.id],
      followedArtists: ['Open Artist'],
      hiddenTrackIds: ['archive:hid-1'],
    });
  });

  it('builds portable payload stripping device-specific file URIs and local-only tracks', () => {
    const payload = buildMusifyBackupPayload();

    expect(payload.app).toBe('Musify');
    expect(payload.version).toBe(1);
    expect(payload.profile.name).toBe('Ali');
    expect(payload.profile.avatarUri).toBeUndefined();
    expect(payload.settings.customApiUrl).toBe('https://api.test');
    expect(payload.playlists).toHaveLength(1);
    expect(payload.likedTrackIds).toEqual([REMOTE_TRACK.id]);
    expect(payload.followedArtists).toEqual(['Open Artist']);
    expect(payload.hiddenTrackIds).toEqual(['archive:hid-1']);

    // Local-only file omitted, remote track stripped of device localUri/localArtworkUri
    expect(payload.tracks).toHaveLength(1);
    expect(payload.tracks[0].id).toBe(REMOTE_TRACK.id);
    expect(payload.tracks[0].localUri).toBeUndefined();
    expect(payload.tracks[0].localArtworkUri).toBeUndefined();
    expect(payload.tracks[0].streamUrl).toBe(REMOTE_TRACK.streamUrl);
  });

  it('parses valid backup JSON and rejects invalid files', () => {
    const raw = JSON.stringify(buildMusifyBackupPayload());
    const parsed = parseMusifyBackup(raw);
    expect(parsed.profile.name).toBe('Ali');
    expect(parsed.playlists[0].name).toBe('Night Drive');

    expect(() => parseMusifyBackup('not json')).toThrow(/not valid json/i);
    expect(() => parseMusifyBackup(JSON.stringify({ app: 'Other', version: 1 }))).toThrow(
      /unrecognized/i
    );
  });

  it('applies backup data to empty stores and persists to SQLite', async () => {
    const payload = buildMusifyBackupPayload();

    // Reset stores to clean state
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS },
      profile: { ...db.DEFAULT_PROFILE },
    });
    useLibraryStore.setState({
      tracksById: {},
      playlists: [],
      likedTrackIds: [],
      followedArtists: [],
      hiddenTrackIds: [],
    });

    const summary = await applyMusifyBackupData(payload);
    expect(summary).toEqual({
      playlistsImported: 1,
      likedImported: 1,
      tracksImported: 1,
    });

    expect(useSettingsStore.getState().profile.name).toBe('Ali');
    expect(useSettingsStore.getState().profile.onboarded).toBe(true);
    expect(useSettingsStore.getState().settings.themeMode).toBe('amoled');
    expect(useSettingsStore.getState().settings.customApiUrl).toBe('https://api.test');
    expect(useLibraryStore.getState().playlists).toHaveLength(1);
    expect(useLibraryStore.getState().likedTrackIds).toEqual([REMOTE_TRACK.id]);
    expect(useLibraryStore.getState().followedArtists).toEqual(['Open Artist']);
    expect(useLibraryStore.getState().hiddenTrackIds).toEqual(['archive:hid-1']);
    expect(useLibraryStore.getState().tracksById[REMOTE_TRACK.id]?.title).toBe('Portable Song');
  });

  it('exports on iOS via Share and on Android via Directory.pickDirectoryAsync, and handles canceled import', async () => {
    const originalOs = Platform.OS;
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    try {
      Platform.OS = 'ios';
      const iosRes = await exportLibraryBackup();
      expect(iosRes.canceled).toBe(false);
      expect(shareSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringMatching(/musify-backup-.*\.json$/) })
      );

      Platform.OS = 'android';
      const androidRes = await exportLibraryBackup();
      expect(androidRes.canceled).toBe(false);
      expect(androidRes.playlistsCount).toBe(1);
      expect(Directory.pickDirectoryAsync).toHaveBeenCalled();
    } finally {
      Platform.OS = originalOs;
      shareSpy.mockRestore();
    }

    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
      canceled: true,
      assets: [],
    });
    const imp = await importLibraryBackupFromFile();
    expect(imp.canceled).toBe(true);
  });
});

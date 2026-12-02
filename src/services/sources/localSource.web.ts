import type { MusicSourceProvider } from '@/services/sources/types';
import { getLocalTracks, upsertTrack } from '@/services/storage/database';
import type { Track } from '@/types/music';
import { normalizeDesktopLocalAudioUri } from '@/utils/security';

export function parseFilenameMetadata(filename: string): {
  title: string;
  artist: string;
  album?: string;
} {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').trim();
  const cleaned = withoutExt.replace(/^\d+[\s._-]+/, '').trim();

  if (cleaned.includes(' - ')) {
    const parts = cleaned.split(' - ').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3) {
      return { artist: parts[0], album: parts[1], title: parts.slice(2).join(' - ') };
    }
    if (parts.length === 2) {
      return { artist: parts[0], title: parts[1] };
    }
  }

  return {
    title: withoutExt || 'Untitled Track',
    artist: 'Local Audio',
  };
}

export interface DeviceScanResult {
  tracks: Track[];
  permissionGranted: boolean;
  newlyIndexedCount: number;
  message?: string;
}

function buildLocalTrack(name: string, uri: string, indexOffset = 0): Track {
  const { title, artist, album } = parseFilenameMetadata(name);
  const safeId = `${name.replace(/[^a-zA-Z0-9._-]+/g, '_')}_${indexOffset}_${Date.now()}`;
  return {
    id: `local:${safeId}`,
    sourceId: 'local',
    sourceTrackId: safeId,
    title,
    artist,
    artistId: `local_artist:${encodeURIComponent(artist)}`,
    album: album || 'Local Files',
    albumId: `local_album:${encodeURIComponent(album || 'Local Files')}`,
    durationMs: 0,
    localUri: uri,
    streamUrl: uri,
    isDownloadable: false,
    license: 'Local Desktop File',
  };
}

export async function importDeviceAudioFiles(): Promise<{
  imported: Track[];
  canceled: boolean;
}> {
  if (typeof window !== 'undefined' && window.electronAPI?.files?.pickAudioFiles) {
    const picked = await window.electronAPI.files.pickAudioFiles();
    if (picked.canceled || picked.files.length === 0) {
      return { imported: [], canceled: true };
    }
    const imported: Track[] = [];
    for (let i = 0; i < picked.files.length; i++) {
      const f = picked.files[i];
      const track = buildLocalTrack(f.name, f.fileUrl, i);
      await upsertTrack(track);
      imported.push(track);
    }
    return { imported, canceled: false };
  }

  if (typeof document === 'undefined') {
    return { imported: [], canceled: true };
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac';
    input.multiple = true;
    input.onchange = async () => {
      const fileList = Array.from(input.files ?? []);
      if (fileList.length === 0) {
        resolve({ imported: [], canceled: true });
        return;
      }
      const imported: Track[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const f = fileList[i];
        const blobUrl = URL.createObjectURL(f);
        const track = buildLocalTrack(f.name, blobUrl, i);
        await upsertTrack(track);
        imported.push(track);
      }
      resolve({ imported, canceled: false });
    };
    input.click();
  });
}

export async function scanDeviceAudio(promptForPermission = true): Promise<DeviceScanResult> {
  const existing = await getLocalTracks();

  if (
    promptForPermission &&
    typeof window !== 'undefined' &&
    window.electronAPI?.files?.scanMusicFolder
  ) {
    const scan = await window.electronAPI.files.scanMusicFolder();
    if (scan.canceled) {
      return {
        tracks: existing,
        permissionGranted: true,
        newlyIndexedCount: 0,
        message: 'Folder selection canceled.',
      };
    }

    const existingUris = new Set(existing.map((t) => t.localUri).filter(Boolean));
    const added: Track[] = [];
    for (let i = 0; i < scan.files.length; i++) {
      const f = scan.files[i];
      if (existingUris.has(f.fileUrl)) continue;
      const track = buildLocalTrack(f.name, f.fileUrl, i);
      await upsertTrack(track);
      added.push(track);
    }

    const combined = [...existing, ...added];
    return {
      tracks: combined,
      permissionGranted: true,
      newlyIndexedCount: added.length,
      message: `Scanned ${scan.files.length} audio files from ${scan.folderPath ?? 'folder'}.`,
    };
  }

  return {
    tracks: existing,
    permissionGranted: true,
    newlyIndexedCount: 0,
    message:
      typeof window !== 'undefined' && window.electronAPI?.isElectron
        ? 'Click Scan Folder or Import Music to add audio files from your computer.'
        : 'Use Import Local Music to add audio files from your computer.',
  };
}

export const localSourceProvider: MusicSourceProvider = {
  id: 'local',
  label: 'Computer Music',
  supportsDownload: false,

  isConfigured() {
    return true;
  },

  async search(query: string, limit = 25): Promise<Track[]> {
    const tracks = await getLocalTracks();
    const q = query.trim().toLowerCase();
    if (!q) return tracks.slice(0, limit);
    return tracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album ?? '').toLowerCase().includes(q)
      )
      .slice(0, limit);
  },

  async getTrack(sourceTrackId: string): Promise<Track | null> {
    const tracks = await getLocalTracks();
    return tracks.find((t) => t.sourceTrackId === sourceTrackId) ?? null;
  },

  async getStreamUrl(track: Track): Promise<string | null> {
    const raw = track.localUri ?? track.streamUrl ?? null;
    return raw ? normalizeDesktopLocalAudioUri(raw) : null;
  },

  isDownloadable(): boolean {
    return false;
  },
};

/**
 * Internet Archive / Free Music Archive public-domain & Creative Commons audio provider.
 * Requires no API key. Uses advancedsearch.php to locate unrestricted audio items and
 * /metadata/:id to resolve fast direct CDN (`d1`/`d2`) MP3/M4A/OGG stream URLs.
 */

import type { MusicSourceProvider } from '@/services/sources/types';
import type { Track } from '@/types/music';
import { sanitizeHttpUrl } from '@/utils/security';

const ARCHIVE_TIMEOUT_MS = 15000;
const ARCHIVE_PROBE_TIMEOUT_MS = 4500;

async function fetchWithTimeout(url: string, timeoutMs = ARCHIVE_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface ArchiveDoc {
  identifier: string;
  title?: string;
  creator?: string | string[];
  year?: string;
  licenseurl?: string;
}

interface ArchiveFileEntry {
  name: string;
  format?: string;
  length?: string;
  size?: string | number;
  private?: boolean | string;
  title?: string;
  artist?: string;
}

interface ArchiveMetadataResponse {
  d1?: string;
  d2?: string;
  dir?: string;
  files?: ArchiveFileEntry[];
}

function normalizeCreator(creator?: string | string[]): string {
  if (Array.isArray(creator)) return creator[0] || 'Internet Archive';
  return creator || 'Internet Archive';
}

function parseLengthToMs(length?: string): number {
  if (!length) return 0;
  if (length.includes(':')) {
    const parts = length.split(':').map((n) => Number(n) || 0);
    if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
    if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  const secs = Number(length);
  return Number.isFinite(secs) ? Math.round(secs * 1000) : 0;
}

/** Encodes each path segment individually so subdirectory `/` slashes are preserved. */
export function encodeArchiveFilePath(fileName: string): string {
  return fileName
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function isPublicPlayableFile(file: ArchiveFileEntry): boolean {
  if (!file?.name || file.name.startsWith('_')) return false;
  if (file.private === true || file.private === 'true') return false;
  const sizeNum = Number(file.size ?? 0);
  if (sizeNum > 0 && sizeNum < 4096) return false;
  return true;
}

function pickBestArchiveAudioFile(files: ArchiveFileEntry[]): ArchiveFileEntry | undefined {
  const publicFiles = files.filter(isPublicPlayableFile);
  const mp3s = publicFiles.filter((f) => f.name.toLowerCase().endsWith('.mp3'));

  if (mp3s.length > 0) {
    // Prefer fast-loading compressed MP3 derivatives (64/128Kbps or VBR MP3) over huge archival masters
    const derivative = mp3s.find((f) => {
      const fmt = (f.format || '').toLowerCase();
      return fmt.includes('vbr mp3') || fmt.includes('128kbps') || fmt.includes('64kbps');
    });
    if (derivative) return derivative;
    return mp3s[0];
  }

  return (
    publicFiles.find((f) => f.name.toLowerCase().endsWith('.m4a')) ??
    publicFiles.find((f) => f.name.toLowerCase().endsWith('.ogg'))
  );
}

async function probeArchiveCandidate(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARCHIVE_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-1' },
      redirect: 'follow',
      signal: controller.signal,
    });
    const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
    const ok =
      (res.status === 200 || res.status === 206) &&
      !ct.includes('text/html') &&
      !ct.includes('application/json');
    try {
      await res.body?.cancel?.();
    } catch {
      // ignore
    }
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveArchiveAudioFile(identifier: string): Promise<{
  streamUrl: string | null;
  durationMs: number;
}> {
  try {
    const res = await fetchWithTimeout(
      `https://archive.org/metadata/${encodeURIComponent(identifier)}`
    );
    if (!res.ok) return { streamUrl: null, durationMs: 0 };
    const json = (await res.json()) as ArchiveMetadataResponse;
    const chosen = pickBestArchiveAudioFile(json.files ?? []);
    if (!chosen) return { streamUrl: null, durationMs: 0 };

    const encodedPath = encodeArchiveFilePath(chosen.name);
    const fallbackDownloadUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;
    const durationMs = parseLengthToMs(chosen.length);

    const cdnCandidates: string[] = [];
    const cleanDir = typeof json.dir === 'string' && json.dir.startsWith('/') ? json.dir : null;
    if (cleanDir) {
      for (const host of [json.d1, json.d2]) {
        if (host && /^[a-zA-Z0-9.-]+$/.test(host)) {
          const direct = sanitizeHttpUrl(`https://${host}${cleanDir}/${encodedPath}`);
          if (direct && !cdnCandidates.includes(direct)) {
            cdnCandidates.push(direct);
          }
        }
      }
    }

    for (const candidate of cdnCandidates) {
      if (await probeArchiveCandidate(candidate)) {
        return { streamUrl: candidate, durationMs };
      }
    }

    return {
      streamUrl: fallbackDownloadUrl,
      durationMs,
    };
  } catch {
    return { streamUrl: null, durationMs: 0 };
  }
}

export function mapArchiveDoc(doc: ArchiveDoc): Track {
  const artistName = normalizeCreator(doc.creator);
  return {
    id: `archive:${doc.identifier}`,
    sourceId: 'archive',
    sourceTrackId: doc.identifier,
    title: doc.title || doc.identifier,
    artist: artistName,
    artistId: `archive_artist:${encodeURIComponent(artistName)}`,
    album: 'Internet Archive Audio',
    albumId: `archive_album:${encodeURIComponent(doc.identifier)}`,
    year: doc.year ? Number(doc.year) || undefined : undefined,
    durationMs: 0,
    artworkUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
    isDownloadable: true,
    license: doc.licenseurl ? 'Creative Commons / Public Domain' : 'Internet Archive Audio',
  };
}

export const archiveSourceProvider: MusicSourceProvider = {
  id: 'archive',
  label: 'Internet Archive',
  supportsDownload: true,

  isConfigured() {
    return true;
  },

  async search(query: string, limit = 10): Promise<Track[]> {
    const q = query.trim();
    if (!q) return [];

    const searchQuery = `(${q}) AND mediatype:audio AND (format:MP3 OR format:"VBR MP3") AND NOT access-restricted-item:true`;
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(searchQuery)}` +
      `&fl[]=identifier,title,creator,year,licenseurl&sort[]=downloads+desc&rows=${limit}&page=1&output=json`;

    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Internet Archive search failed (${res.status})`);
    }
    const json = (await res.json()) as { response?: { docs?: ArchiveDoc[] } };
    return (json.response?.docs ?? []).map(mapArchiveDoc);
  },

  async getTrending(limit = 10): Promise<Track[]> {
    const searchQuery =
      'mediatype:audio AND (collection:freemusicarchive OR collection:netlabels OR collection:audio_music) AND (format:MP3 OR format:"VBR MP3") AND NOT access-restricted-item:true';
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(searchQuery)}` +
      `&fl[]=identifier,title,creator,year,licenseurl&sort[]=downloads+desc&rows=${limit}&page=1&output=json`;

    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const json = (await res.json()) as { response?: { docs?: ArchiveDoc[] } };
    return (json.response?.docs ?? []).map(mapArchiveDoc);
  },

  async getTrack(sourceTrackId: string): Promise<Track | null> {
    const resolved = await resolveArchiveAudioFile(sourceTrackId);
    if (!resolved.streamUrl) return null;
    return {
      id: `archive:${sourceTrackId}`,
      sourceId: 'archive',
      sourceTrackId,
      title: sourceTrackId,
      artist: 'Internet Archive',
      artistId: 'archive_artist:Internet%20Archive',
      album: 'Internet Archive Audio',
      albumId: `archive_album:${encodeURIComponent(sourceTrackId)}`,
      durationMs: resolved.durationMs,
      artworkUrl: `https://archive.org/services/img/${encodeURIComponent(sourceTrackId)}`,
      streamUrl: resolved.streamUrl,
      isDownloadable: true,
      license: 'Internet Archive Audio',
    };
  },

  async getStreamUrl(track: Track): Promise<string | null> {
    // Re-resolve if missing or if cached URL had `%2F`-encoded subdirectory slashes
    if (track.streamUrl && !track.streamUrl.includes('%2F')) {
      return track.streamUrl;
    }
    const resolved = await resolveArchiveAudioFile(track.sourceTrackId);
    return resolved.streamUrl;
  },

  isDownloadable(): boolean {
    return true;
  },
};

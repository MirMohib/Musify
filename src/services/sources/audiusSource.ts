/**
 * Audius public discovery API provider (no API key required).
 * Uses https://api.audius.co to pick a healthy discovery node, resolves signed
 * `cidstream` URLs from track metadata, and fails over across Audius content mirrors
 * when a primary validator node returns 404/503.
 */

import type { MusicSourceProvider } from '@/services/sources/types';
import type { Track } from '@/types/music';
import {
  sanitizeCustomApiBaseUrl,
  sanitizeHttpUrl,
  setBoundedCache,
} from '@/utils/security';

const APP_NAME = 'Musify';
const FALLBACK_HOST = 'https://api.audius.co';
const REQUEST_TIMEOUT_MS = 10000;
const STREAM_PROBE_TIMEOUT_MS = 3500;
const STREAM_CACHE_TTL_MS = 12 * 60 * 1000;

interface CachedAudiusStream {
  url: string;
  mirrors: string[];
  fetchedAt: number;
}

const audiusStreamCache = new Map<string, CachedAudiusStream>();

let cachedHost: string | null = null;
let cachedHostAt = 0;

async function fetchWithTimeout(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getDiscoveryHost(): Promise<string> {
  if (cachedHost && Date.now() - cachedHostAt < 10 * 60 * 1000) {
    return cachedHost;
  }
  try {
    const res = await fetchWithTimeout('https://api.audius.co', 5000);
    if (res.ok) {
      const json = (await res.json()) as { data?: unknown[] };
      if (Array.isArray(json.data)) {
        for (const entry of json.data) {
          const clean = sanitizeCustomApiBaseUrl(entry);
          if (clean && clean.startsWith('https://')) {
            cachedHost = clean;
            cachedHostAt = Date.now();
            return cachedHost;
          }
        }
      }
    }
  } catch {
    // Fallback below
  }
  return FALLBACK_HOST;
}

export interface AudiusTrackDto {
  id: string;
  title: string;
  duration?: number;
  genre?: string;
  is_downloadable?: boolean;
  downloadable?: boolean;
  release_date?: string;
  artwork?: {
    '150x150'?: string;
    '480x480'?: string;
    '1000x1000'?: string;
    mirrors?: string[];
  };
  stream?: {
    url?: string;
    mirrors?: string[];
  };
  user?: {
    id?: string;
    name?: string;
    handle?: string;
  };
}

function cacheStreamInfo(trackId: string, stream?: AudiusTrackDto['stream']): string | undefined {
  const primary = sanitizeHttpUrl(stream?.url);
  if (!primary) return undefined;
  const mirrors = Array.isArray(stream?.mirrors)
    ? stream.mirrors
        .map((m) => sanitizeCustomApiBaseUrl(m))
        .filter((m): m is string => Boolean(m && m.startsWith('https://')))
    : [];
  setBoundedCache(
    audiusStreamCache,
    trackId,
    { url: primary, mirrors, fetchedAt: Date.now() },
    500
  );
  return primary;
}

export function buildAudiusMirrorCandidates(primaryUrl: string, mirrors: string[]): string[] {
  const candidates: string[] = [primaryUrl];
  try {
    const parsed = new URL(primaryUrl);
    for (const mirror of mirrors) {
      const cleanMirror = sanitizeCustomApiBaseUrl(mirror);
      if (!cleanMirror) continue;
      const candidate = sanitizeHttpUrl(`${cleanMirror}${parsed.pathname}${parsed.search}`);
      if (candidate && !candidates.includes(candidate)) {
        candidates.push(candidate);
      }
    }
  } catch {
    // Return primary URL if parsing fails
  }
  return candidates;
}

async function probeAudioStreamCandidate(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STREAM_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-1' },
      redirect: 'follow',
      signal: controller.signal,
    });
    const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
    const okAudio =
      (res.status === 200 || res.status === 206) &&
      !contentType.includes('application/json') &&
      !contentType.includes('text/html');
    try {
      await res.body?.cancel?.();
    } catch {
      // ignore body cancel errors
    }
    return okAudio;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function isAudiusManagedStreamUrl(url?: string): boolean {
  if (!url) return true;
  return (
    url.includes('/v1/tracks/') ||
    url.includes('/tracks/cidstream/') ||
    url.includes('audius.co')
  );
}

export function mapAudiusTrack(item: AudiusTrackDto, host: string): Track {
  const artworkUrl = sanitizeHttpUrl(
    item.artwork?.['480x480'] ?? item.artwork?.['1000x1000'] ?? item.artwork?.['150x150']
  );
  const directSignedStream = cacheStreamInfo(item.id, item.stream);
  const fallbackStream = `${host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=${APP_NAME}`;
  const downloadable = Boolean(item.is_downloadable || item.downloadable);
  const year = item.release_date ? Number(item.release_date.slice(0, 4)) || undefined : undefined;
  const artistName = item.user?.name || item.user?.handle || 'Audius Artist';
  const albumName = item.genre ? `${item.genre} · Audius` : 'Audius Releases';

  return {
    id: `audius:${item.id}`,
    sourceId: 'audius',
    sourceTrackId: item.id,
    title: item.title || 'Untitled',
    artist: artistName,
    artistId: item.user?.id
      ? `audius:${item.user.id}`
      : `audius_artist:${encodeURIComponent(artistName)}`,
    album: albumName,
    albumId: `audius_album:${encodeURIComponent(albumName)}`,
    year,
    durationMs: Math.round((item.duration || 0) * 1000),
    artworkUrl,
    streamUrl: directSignedStream ?? fallbackStream,
    isDownloadable: downloadable,
    license: downloadable ? 'Artist Download Enabled (Audius)' : 'Streaming Only (Audius)',
    genre: item.genre,
  };
}

export const audiusSourceProvider: MusicSourceProvider = {
  id: 'audius',
  label: 'Audius',
  supportsDownload: true,

  isConfigured() {
    return true;
  },

  async search(query: string, limit = 15): Promise<Track[]> {
    const q = query.trim();
    if (!q) return [];
    const host = await getDiscoveryHost();
    const url = `${host}/v1/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&app_name=${APP_NAME}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Audius search failed (${res.status})`);
    }
    const json = (await res.json()) as { data?: AudiusTrackDto[] };
    return (json.data ?? []).map((item) => mapAudiusTrack(item, host));
  },

  async getTrending(limit = 12): Promise<Track[]> {
    const host = await getDiscoveryHost();
    const url = `${host}/v1/tracks/trending?limit=${limit}&app_name=${APP_NAME}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Audius trending failed (${res.status})`);
    }
    const json = (await res.json()) as { data?: AudiusTrackDto[] };
    return (json.data ?? []).map((item) => mapAudiusTrack(item, host));
  },

  async getTrack(sourceTrackId: string): Promise<Track | null> {
    const host = await getDiscoveryHost();
    const res = await fetchWithTimeout(
      `${host}/v1/tracks/${encodeURIComponent(sourceTrackId)}?app_name=${APP_NAME}`
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: AudiusTrackDto };
    return json.data ? mapAudiusTrack(json.data, host) : null;
  },

  async getStreamUrl(track: Track): Promise<string | null> {
    // Preserve non-Audius direct URLs (e.g., unit-test fixtures) without network calls
    if (track.streamUrl && !isAudiusManagedStreamUrl(track.streamUrl) && !audiusStreamCache.has(track.sourceTrackId)) {
      return track.streamUrl;
    }

    let cached = audiusStreamCache.get(track.sourceTrackId);
    const isLegacyRedirect = Boolean(track.streamUrl && track.streamUrl.includes('/v1/tracks/'));
    const isExpired = !cached || Date.now() - cached.fetchedAt > STREAM_CACHE_TTL_MS;

    if (isExpired || isLegacyRedirect) {
      try {
        await this.getTrack(track.sourceTrackId);
        cached = audiusStreamCache.get(track.sourceTrackId);
      } catch {
        // Proceed with cached or existing track.streamUrl below
      }
    }

    if (cached) {
      const candidates = buildAudiusMirrorCandidates(cached.url, cached.mirrors);
      for (const candidate of candidates) {
        if (await probeAudioStreamCandidate(candidate)) {
          return candidate;
        }
      }
      // Refresh metadata once more if cached primary + mirrors all failed
      if (Date.now() - cached.fetchedAt > 15000) {
        try {
          await this.getTrack(track.sourceTrackId);
          const refreshed = audiusStreamCache.get(track.sourceTrackId);
          if (refreshed) {
            for (const candidate of buildAudiusMirrorCandidates(refreshed.url, refreshed.mirrors)) {
              if (await probeAudioStreamCandidate(candidate)) {
                return candidate;
              }
            }
            return refreshed.url;
          }
        } catch {
          // ignore
        }
      }
      return cached.url;
    }

    if (track.streamUrl) return track.streamUrl;
    const host = await getDiscoveryHost();
    return `${host}/v1/tracks/${encodeURIComponent(track.sourceTrackId)}/stream?app_name=${APP_NAME}`;
  },

  isDownloadable(track: Track): boolean {
    return track.isDownloadable;
  },
};

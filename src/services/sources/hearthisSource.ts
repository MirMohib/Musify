/**
 * HearThis.at API v2 provider (free independent tracks & DJ mixes).
 * Always uses `stream_url` (`/listen/`) for reliable MP3 playback because `download_url`
 * without a `?secret=` token returns an HTML landing page instead of audio.
 */

import type { MusicSourceProvider } from '@/services/sources/types';
import type { Track } from '@/types/music';
import { sanitizeHttpUrl } from '@/utils/security';

const HEARTHIS_BASE = 'https://api-v2.hearthis.at';
const HEARTHIS_TIMEOUT_MS = 12000;

async function fetchWithTimeout(url: string, timeoutMs = HEARTHIS_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    if (typeof res.text === 'function') {
      const text = await res.text();
      if (!text.trim()) return null;
      return JSON.parse(text) as T;
    }
    if (typeof res.json === 'function') {
      return (await res.json()) as T;
    }
  } catch {
    // Ignore malformed or truncated payloads
  }
  return null;
}

export interface HearThisTrackDto {
  id: string;
  title?: string;
  duration?: string | number;
  genre?: string;
  artwork_url?: string;
  thumb?: string;
  stream_url?: string;
  download_url?: string;
  downloadable?: string | number | boolean;
  release_date?: string;
  license?: string;
  user?: {
    id?: string;
    username?: string;
  };
}

function isDirectAudioDownloadUrl(url?: string): boolean {
  if (!url) return false;
  return (
    /[?&]secret=/i.test(url) ||
    /\.(?:mp3|m4a|wav|flac|ogg|aac)(?:$|\?)/i.test(url)
  );
}

export function mapHearThisTrack(item: HearThisTrackDto): Track {
  const downloadable =
    item.downloadable === true ||
    item.downloadable === 1 ||
    item.downloadable === '1';

  const durationSec = Number(item.duration ?? 0);
  const artistName = item.user?.username?.trim() || 'HearThis Artist';
  const artworkUrl = sanitizeHttpUrl(item.artwork_url || item.thumb);
  const year = item.release_date ? Number(item.release_date.slice(0, 4)) || undefined : undefined;

  // Always prefer `stream_url` (`/listen/`) for streaming; HearThis `/download/` URLs
  // without `?secret=` serve an HTML page that causes MediaError code 4 in <audio>.
  const streamUrl = sanitizeHttpUrl(
    item.stream_url || (isDirectAudioDownloadUrl(item.download_url) ? item.download_url : undefined)
  );

  return {
    id: `hearthis:${item.id}`,
    sourceId: 'hearthis',
    sourceTrackId: String(item.id),
    title: item.title?.trim() || 'Untitled Mix',
    artist: artistName,
    artistId: item.user?.id
      ? `hearthis:${item.user.id}`
      : `hearthis_artist:${encodeURIComponent(artistName)}`,
    album: item.genre ? `${item.genre} · HearThis` : 'HearThis.at',
    albumId: `hearthis_album:${encodeURIComponent(item.genre || 'HearThis.at')}`,
    year,
    durationMs: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1000) : 0,
    artworkUrl,
    streamUrl,
    isDownloadable: Boolean(downloadable && streamUrl),
    license:
      item.license ||
      (downloadable ? 'Artist Download Enabled (HearThis)' : 'Streaming Only (HearThis)'),
    genre: item.genre || undefined,
  };
}

function isStaleHtmlDownloadUrl(url?: string): boolean {
  if (!url) return true;
  return url.includes('/download/') && !isDirectAudioDownloadUrl(url);
}

export const hearthisSourceProvider: MusicSourceProvider = {
  id: 'hearthis',
  label: 'HearThis',
  supportsDownload: true,

  isConfigured() {
    return true;
  },

  async search(query: string, limit = 12): Promise<Track[]> {
    const q = query.trim();
    if (!q) return [];
    const url = `${HEARTHIS_BASE}/search/?t=${encodeURIComponent(q)}&page=1&count=${limit}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`HearThis search failed (${res.status})`);
    }
    const json = await parseJsonSafe<HearThisTrackDto[]>(res);
    if (!Array.isArray(json)) return [];
    return json.map(mapHearThisTrack).filter((t) => Boolean(t.streamUrl));
  },

  async getTrending(limit = 10): Promise<Track[]> {
    const url = `${HEARTHIS_BASE}/feed/?type=popular&page=1&count=${limit}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const json = await parseJsonSafe<HearThisTrackDto[]>(res);
    if (!Array.isArray(json)) return [];
    return json.map(mapHearThisTrack).filter((t) => Boolean(t.streamUrl));
  },

  async getTrack(sourceTrackId: string): Promise<Track | null> {
    const res = await fetchWithTimeout(`${HEARTHIS_BASE}/${encodeURIComponent(sourceTrackId)}/`);
    if (!res.ok) return null;
    const item = await parseJsonSafe<HearThisTrackDto>(res);
    return item?.id ? mapHearThisTrack(item) : null;
  },

  async getStreamUrl(track: Track): Promise<string | null> {
    // Automatically heal any previously cached `/download/` HTML landing URLs
    if (track.streamUrl && !isStaleHtmlDownloadUrl(track.streamUrl)) {
      return track.streamUrl;
    }
    const fresh = await this.getTrack(track.sourceTrackId);
    return fresh?.streamUrl ?? track.streamUrl ?? null;
  },

  isDownloadable(track: Track): boolean {
    return track.isDownloadable;
  },
};

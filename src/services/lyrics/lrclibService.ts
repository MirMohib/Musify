import { cleanSearchPhrase, isMeaningfulAlbumName, isMeaningfulArtistName } from '@/services/recommendations/listeningRecommendations';
import { getKvJson, setKvJson } from '@/services/storage/database';
import type { Track } from '@/types/music';

const LRCLIB_BASE = 'https://lrclib.net/api';
const LYRICS_TIMEOUT_MS = 8000;
const NEGATIVE_CACHE_TTL_MS = 60 * 60 * 1000;

export interface SyncedLyricLine {
  timeMs: number;
  text: string;
}

export interface TrackLyricsResult {
  trackId: string;
  syncedLines: SyncedLyricLine[];
  plainLyrics: string | null;
  instrumental: boolean;
  source: 'lrclib' | 'embedded' | 'none';
  cachedAt?: number;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

function normalizeForMatch(value?: string): string {
  return cleanSearchPhrase(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parses standard LRC `[mm:ss.xx]` timestamps and optional `[offset:...]` metadata. */
export function parseLrcTimestamps(lrcText: string): SyncedLyricLine[] {
  if (!lrcText || typeof lrcText !== 'string') return [];

  let offsetMs = 0;
  const lines: SyncedLyricLine[] = [];
  const rawLines = lrcText.split(/\r?\n/);

  for (const rawLine of rawLines) {
    const offsetMatch = rawLine.match(/^\[offset:([+-]?\d+)\]/i);
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]) || 0;
      continue;
    }

    const timestampMatches = Array.from(
      rawLine.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)
    );
    if (timestampMatches.length === 0) continue;

    const text = rawLine
      .replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, '')
      .trim();
    if (!text) continue;

    for (const match of timestampMatches) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const millis =
        fracRaw.length === 3
          ? Number(fracRaw)
          : fracRaw.length === 2
            ? Number(fracRaw) * 10
            : Number(fracRaw) * 100;

      if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || !Number.isFinite(millis)) {
        continue;
      }

      const rawTimeMs = minutes * 60000 + seconds * 1000 + millis;
      lines.push({
        timeMs: Math.max(0, rawTimeMs - offsetMs),
        text,
      });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

/** Binary-searches the active lyric line index for the current playback position. */
export function findActiveLyricIndex(lines: SyncedLyricLine[], positionMs: number): number {
  if (lines.length === 0 || positionMs < lines[0].timeMs) return -1;

  let low = 0;
  let high = lines.length - 1;
  let answer = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].timeMs <= positionMs) {
      answer = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return answer;
}

async function fetchLrcJson(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LYRICS_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Musify/1.0 (https://github.com/MirMohib/Musify)',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function buildResultFromRecord(trackId: string, record: LrcLibRecord): TrackLyricsResult {
  const syncedLines = record.syncedLyrics ? parseLrcTimestamps(record.syncedLyrics) : [];
  const plainLyrics = record.plainLyrics?.trim() || null;
  const instrumental = Boolean(record.instrumental);

  if (syncedLines.length === 0 && !plainLyrics && !instrumental) {
    return {
      trackId,
      syncedLines: [],
      plainLyrics: null,
      instrumental: false,
      source: 'none',
      cachedAt: Date.now(),
    };
  }

  return {
    trackId,
    syncedLines,
    plainLyrics,
    instrumental,
    source: 'lrclib',
    cachedAt: Date.now(),
  };
}

function pickBestSearchMatch(records: LrcLibRecord[], track: Track): LrcLibRecord | null {
  if (!Array.isArray(records) || records.length === 0) return null;

  const targetTitle = normalizeForMatch(track.title);
  const targetArtist = normalizeForMatch(track.artist);

  let bestRecord: LrcLibRecord | null = null;
  let bestScore = -1;

  for (const item of records) {
    if (!item.syncedLyrics && !item.plainLyrics && !item.instrumental) continue;
    const itemTitle = normalizeForMatch(item.trackName);
    const itemArtist = normalizeForMatch(item.artistName);

    let score = 0;
    if (targetTitle && itemTitle === targetTitle) score += 6;
    else if (targetTitle && (itemTitle.includes(targetTitle) || targetTitle.includes(itemTitle))) {
      score += 3;
    }

    if (isMeaningfulArtistName(track.artist) && targetArtist) {
      if (itemArtist === targetArtist) score += 6;
      else if (itemArtist.includes(targetArtist) || targetArtist.includes(itemArtist)) score += 3;
    }

    if (item.syncedLyrics) score += 4;
    else if (item.plainLyrics) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestRecord = item;
    }
  }

  return bestScore >= 4 ? bestRecord : null;
}

/** Fetches synced or plain lyrics from LRCLIB with local SQLite caching. */
export async function fetchTrackLyrics(
  track: Track,
  options?: { offlineOnly?: boolean; forceRefresh?: boolean }
): Promise<TrackLyricsResult> {
  const cacheKey = `lyrics_v1:${track.id}`;

  if (!options?.forceRefresh) {
    const cached = await getKvJson<TrackLyricsResult>(cacheKey).catch(() => null);
    if (cached && cached.trackId === track.id) {
      if (cached.source !== 'none') {
        return cached;
      }
      if (
        options?.offlineOnly ||
        (cached.cachedAt && Date.now() - cached.cachedAt < NEGATIVE_CACHE_TTL_MS)
      ) {
        return cached;
      }
    }
  }

  if (options?.offlineOnly) {
    if (track.lyricsPreview) {
      return {
        trackId: track.id,
        syncedLines: [],
        plainLyrics: track.lyricsPreview,
        instrumental: false,
        source: 'embedded',
      };
    }
    return {
      trackId: track.id,
      syncedLines: [],
      plainLyrics: null,
      instrumental: false,
      source: 'none',
    };
  }

  const cleanTitle = cleanSearchPhrase(track.title) || track.title.trim();
  const cleanArtist = isMeaningfulArtistName(track.artist)
    ? cleanSearchPhrase(track.artist) || track.artist.trim()
    : '';

  try {
    if (cleanTitle && cleanArtist) {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (isMeaningfulAlbumName(track.album)) {
        params.set('album_name', track.album!.trim());
      }
      if (track.durationMs > 0) {
        params.set('duration', String(Math.round(track.durationMs / 1000)));
      }

      const exactRes = await fetchLrcJson(`${LRCLIB_BASE}/get?${params.toString()}`);
      if (exactRes.ok) {
        const record = (await exactRes.json()) as LrcLibRecord;
        const parsed = buildResultFromRecord(track.id, record);
        if (parsed.source !== 'none') {
          await setKvJson(cacheKey, parsed).catch(() => {});
          return parsed;
        }
      }
    }

    const searchQuery = cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
    if (searchQuery) {
      const searchRes = await fetchLrcJson(
        `${LRCLIB_BASE}/search?q=${encodeURIComponent(searchQuery)}`
      );
      if (searchRes.ok) {
        const list = (await searchRes.json()) as LrcLibRecord[];
        const best = pickBestSearchMatch(list, track);
        if (best) {
          const parsed = buildResultFromRecord(track.id, best);
          if (parsed.source !== 'none') {
            await setKvJson(cacheKey, parsed).catch(() => {});
            return parsed;
          }
        }
      }
    }
  } catch {
    // Degrade gracefully when offline or LRCLIB is unreachable.
  }

  if (track.lyricsPreview) {
    return {
      trackId: track.id,
      syncedLines: [],
      plainLyrics: track.lyricsPreview,
      instrumental: false,
      source: 'embedded',
    };
  }

  const miss: TrackLyricsResult = {
    trackId: track.id,
    syncedLines: [],
    plainLyrics: null,
    instrumental: false,
    source: 'none',
    cachedAt: Date.now(),
  };
  await setKvJson(cacheKey, miss).catch(() => {});
  return miss;
}

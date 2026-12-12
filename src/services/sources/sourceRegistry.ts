/**
 * Unified MusicSource registry aggregating Local, Audius, Jamendo, Internet Archive,
 * HearThis.at, and Custom Audio Endpoint.
 * Resolves playable URIs with offline-first priority (downloaded file -> local URI -> stream URL).
 */

import { logHealth } from '@/services/analytics/eventLogger';
import { archiveSourceProvider } from '@/services/sources/archiveSource';
import { audiusSourceProvider } from '@/services/sources/audiusSource';
import { customApiSourceProvider } from '@/services/sources/customApiSource';
import { hearthisSourceProvider } from '@/services/sources/hearthisSource';
import { jamendoSourceProvider } from '@/services/sources/jamendoSource';
import { localSourceProvider } from '@/services/sources/localSource';
import type { MusicSourceProvider } from '@/services/sources/types';
import { upsertTracks } from '@/services/storage/database';
import { checkLocalFileExists } from '@/services/storage/localFileUtils';
import {
  areDownloadsEnabledRemotely,
  isSourceEnabledRemotely,
} from '@/store/useRemoteConfigStore';
import type { AppSettings, DownloadRecord, MusicSourceId, Track } from '@/types/music';
import { sanitizeHttpUrl, sanitizeMediaUri } from '@/utils/security';

const PROVIDERS: Record<Exclude<MusicSourceId, 'seeded' | 'radio'>, MusicSourceProvider> = {
  local: localSourceProvider,
  audius: audiusSourceProvider,
  jamendo: jamendoSourceProvider,
  archive: archiveSourceProvider,
  hearthis: hearthisSourceProvider,
  custom: customApiSourceProvider,
};

export function getProvider(sourceId: MusicSourceId): MusicSourceProvider | null {
  if (sourceId === 'seeded' || sourceId === 'radio') return null;
  return PROVIDERS[sourceId] ?? null;
}

export function getAllProviders(): MusicSourceProvider[] {
  return Object.values(PROVIDERS);
}

export class OfflineModeError extends Error {
  constructor(message = 'Offline only mode is enabled. Download this track to listen offline.') {
    super(message);
    this.name = 'OfflineModeError';
  }
}

/**
 * Resolves a playable URI for a track, preferring downloaded/local files first.
 */
export async function resolvePlayableUri(
  track: Track,
  settings: AppSettings,
  downloadRecord?: DownloadRecord
): Promise<string> {
  if (downloadRecord?.status === 'completed' && downloadRecord.localUri) {
    const safeDownloaded = sanitizeMediaUri(downloadRecord.localUri, { allowLocal: true });
    if (safeDownloaded && checkLocalFileExists(safeDownloaded)) {
      return safeDownloaded;
    }
  }

  if (track.sourceId === 'local' && track.localUri) {
    const safeLocal = sanitizeMediaUri(track.localUri, { allowLocal: true });
    if (safeLocal) {
      return safeLocal;
    }
  }

  if (settings.offlineOnly) {
    throw new OfflineModeError();
  }

  const effectiveQuality = settings.dataSaver ? 'low' : settings.audioQuality;
  const provider = getProvider(track.sourceId);

  if (
    provider &&
    (track.sourceId === 'custom' ||
      track.sourceId === 'jamendo' ||
      track.sourceId === 'audius' ||
      track.sourceId === 'hearthis' ||
      track.sourceId === 'archive')
  ) {
    const qualityAware = sanitizeHttpUrl(await provider.getStreamUrl(track, effectiveQuality));
    if (qualityAware) return qualityAware;
  }

  const cleanDirect = sanitizeHttpUrl(track.streamUrl);
  if (cleanDirect) {
    return cleanDirect;
  }

  if (provider) {
    const resolved = sanitizeHttpUrl(await provider.getStreamUrl(track, effectiveQuality));
    if (resolved) return resolved;
  }

  throw new Error(`No playable stream URL available for "${track.title}".`);
}

export function isTrackDownloadable(track: Track): boolean {
  if (track.sourceId === 'local' || track.sourceId === 'seeded') return false;
  if (!areDownloadsEnabledRemotely()) return false;
  const provider = getProvider(track.sourceId);
  return provider ? provider.isDownloadable(track) : false;
}

export interface TrackFilterOptions {
  explicitContent?: boolean;
  hiddenTrackIds?: string[];
  excludeSourceIds?: MusicSourceId[];
}

export function filterVisibleTracks(
  tracks: Track[],
  options?: TrackFilterOptions
): Track[] {
  const hiddenSet = options?.hiddenTrackIds?.length ? new Set(options.hiddenTrackIds) : null;
  const allowExplicit = options?.explicitContent ?? true;

  return tracks.filter((t) => {
    if (t.sourceId === 'radio') return false;
    if (hiddenSet?.has(t.id)) return false;
    if (!allowExplicit && t.explicit) return false;
    return true;
  });
}

export interface UnifiedSearchOutput {
  tracks: Track[];
  errors: { sourceId: MusicSourceId; message: string }[];
}

function normalizeSearchText(value?: string): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Ranks search results by exact title/artist match first, with Custom Server and Local priority. */
export function rankSearchResults(tracks: Track[], query: string): Track[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return tracks;

  const queryTokens = normQuery.split(' ').filter((tok) => tok.length >= 2);
  const seenIds = new Set<string>();
  const scored: { track: Track; score: number; index: number }[] = [];

  tracks.forEach((track, index) => {
    if (seenIds.has(track.id)) return;
    seenIds.add(track.id);

    const normTitle = normalizeSearchText(track.title);
    const normArtist = normalizeSearchText(track.artist);
    let score = 0;

    if (normTitle === normQuery) {
      score += 40;
    } else if (normTitle.startsWith(normQuery)) {
      score += 26;
    } else if (normTitle.includes(normQuery)) {
      score += 18;
    }

    if (normArtist === normQuery) {
      score += 28;
    } else if (normArtist.includes(normQuery)) {
      score += 16;
    }

    if (queryTokens.length > 0) {
      const combined = `${normTitle} ${normArtist}`;
      const matched = queryTokens.filter((tok) => combined.includes(tok)).length;
      score += Math.round((matched / queryTokens.length) * 14);
    }

    if (track.sourceId === 'custom') {
      score += 12;
    } else if (track.sourceId === 'local') {
      score += 6;
    }

    scored.push({ track, score, index });
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((entry) => entry.track);
}

/**
 * Searches across all enabled music sources in parallel.
 * When offlineOnly is true, only searches local device & cached/downloaded tracks.
 */
export async function searchAllSources(
  query: string,
  offlineOnly: boolean,
  sourceFilter?: MusicSourceId | 'all',
  filterOptions?: TrackFilterOptions
): Promise<UnifiedSearchOutput> {
  const q = query.trim();
  if (!q) return { tracks: [], errors: [] };

  const excluded = filterOptions?.excludeSourceIds?.length
    ? new Set(filterOptions.excludeSourceIds)
    : null;

  const activeProviders: MusicSourceProvider[] = offlineOnly
    ? [localSourceProvider]
    : getAllProviders().filter((p) => {
        if (excluded?.has(p.id)) return false;
        if (sourceFilter && sourceFilter !== 'all' && p.id !== sourceFilter) return false;
        if (!isSourceEnabledRemotely(p.id)) return false;
        return p.isConfigured();
      });

  const errors: UnifiedSearchOutput['errors'] = [];
  const results = await Promise.all(
    activeProviders.map(async (provider) => {
      try {
        const found = await provider.search(q, 12);
        logHealth(provider.id, 'search_ok');
        return found;
      } catch (err) {
        logHealth(provider.id, 'search_fail');
        errors.push({
          sourceId: provider.id,
          message: err instanceof Error ? err.message : `${provider.label} search failed`,
        });
        return [];
      }
    })
  );

  // Interleave results across sources so users see diverse sources together
  const merged: Track[] = [];
  const maxLen = Math.max(0, ...results.map((r) => r.length));
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of results) {
      if (bucket[i]) merged.push(bucket[i]);
    }
  }

  const filtered = rankSearchResults(filterVisibleTracks(merged, filterOptions), q);

  if (filtered.length > 0) {
    upsertTracks(filtered).catch(() => {});
  }

  return { tracks: filtered, errors };
}

export interface DiscoveryFeed {
  audiusTracks: Track[];
  jamendoTracks: Track[];
  archiveTracks: Track[];
  hearthisTracks: Track[];
  customTracks: Track[];
  recommendedTracks: Track[];
  allTracks: Track[];
}

export async function fetchDiscoveryFeed(
  filterOptions?: TrackFilterOptions & { dataSaver?: boolean; favoriteGenres?: string[] }
): Promise<DiscoveryFeed> {
  const limitMain = filterOptions?.dataSaver ? 6 : 10;
  const limitSecondary = filterOptions?.dataSaver ? 5 : 8;
  const primaryGenre = filterOptions?.favoriteGenres?.find((g) => g.trim().length > 0)?.trim();

  const [
    audiusTracks,
    jamendoTracks,
    archiveTracks,
    hearthisTracks,
    customTracks,
    genreMatches,
  ] = await Promise.all([
    isSourceEnabledRemotely('audius') && audiusSourceProvider.getTrending
      ? audiusSourceProvider.getTrending(limitMain).catch(() => [])
      : Promise.resolve([]),
    isSourceEnabledRemotely('jamendo') &&
    jamendoSourceProvider.isConfigured() &&
    jamendoSourceProvider.getTrending
      ? jamendoSourceProvider.getTrending(limitSecondary).catch(() => [])
      : Promise.resolve([]),
    isSourceEnabledRemotely('archive') && archiveSourceProvider.getTrending
      ? archiveSourceProvider.getTrending(limitSecondary).catch(() => [])
      : Promise.resolve([]),
    isSourceEnabledRemotely('hearthis') && hearthisSourceProvider.getTrending
      ? hearthisSourceProvider.getTrending(limitSecondary).catch(() => [])
      : Promise.resolve([]),
    isSourceEnabledRemotely('custom') &&
    customApiSourceProvider.isConfigured() &&
    customApiSourceProvider.getTrending
      ? customApiSourceProvider.getTrending(limitMain).catch(() => [])
      : Promise.resolve([]),
    primaryGenre
      ? searchAllSources(primaryGenre, false, 'all', filterOptions)
          .then((r) => r.tracks.slice(0, 12))
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const filter = (list: Track[]) => filterVisibleTracks(list, filterOptions);
  const fAudius = filter(audiusTracks);
  const fJamendo = filter(jamendoTracks);
  const fArchive = filter(archiveTracks);
  const fHearthis = filter(hearthisTracks);
  const fCustom = filter(customTracks);

  // Merge explicit search hits for user's top picked genre with matching genres in trending
  const genreKeywords = (filterOptions?.favoriteGenres ?? []).map((g) => g.toLowerCase());
  const seenRec = new Set<string>();
  const fRecommended: Track[] = [];
  for (const t of genreMatches) {
    if (!seenRec.has(t.id)) {
      seenRec.add(t.id);
      fRecommended.push(t);
    }
  }
  if (genreKeywords.length > 0) {
    for (const t of [...fCustom, ...fAudius, ...fHearthis, ...fJamendo]) {
      if (seenRec.has(t.id)) continue;
      const hay = `${t.genre ?? ''} ${t.title} ${t.album ?? ''}`.toLowerCase();
      if (genreKeywords.some((kw) => hay.includes(kw))) {
        seenRec.add(t.id);
        fRecommended.push(t);
      }
    }
  }

  const dedupAllMap = new Map<string, Track>();
  for (const t of [...fCustom, ...fAudius, ...fHearthis, ...fJamendo, ...fArchive, ...fRecommended]) {
    if (!dedupAllMap.has(t.id)) dedupAllMap.set(t.id, t);
  }
  const allTracks = Array.from(dedupAllMap.values());
  if (allTracks.length > 0) {
    upsertTracks(allTracks).catch(() => {});
  }

  return {
    audiusTracks: fAudius,
    jamendoTracks: fJamendo,
    archiveTracks: fArchive,
    hearthisTracks: fHearthis,
    customTracks: fCustom,
    recommendedTracks: fRecommended.slice(0, 12),
    allTracks,
  };
}
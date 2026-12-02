import {
  filterVisibleTracks,
  searchAllSources,
  type TrackFilterOptions,
} from '@/services/sources/sourceRegistry';
import type { Track } from '@/types/music';

export interface RelatedAlbumItem {
  id: string;
  title: string;
  artist: string;
  trackCount: number;
  artworkUrl?: string;
  localArtworkUri?: string;
  artworkAsset?: number;
  dominantColor?: string;
  isCollection?: boolean;
}

export interface RelatedListeningFeed {
  seedLabel: string | null;
  tracks: Track[];
  albums: RelatedAlbumItem[];
}

export interface FetchRelatedListeningResult extends RelatedListeningFeed {
  fetchedTracks: Track[];
}

const PLACEHOLDER_ARTISTS = new Set([
  '',
  'unknown',
  'unknown artist',
  'custom server artist',
  'various artists',
  'live radio',
]);

const PLACEHOLDER_ALBUMS = new Set([
  '',
  'custom server',
  'unknown',
  'unknown album',
  'single',
  'audius',
  'hearthis',
  'hearthis.at',
  'internet archive',
  'live radio',
]);

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'song',
  'songs',
  'official',
  'video',
  'audio',
  'lyric',
  'lyrics',
  'full',
  'live',
  'mix',
  'version',
  'cover',
  'new',
  'feat',
  'remix',
  'mp3',
  'track',
]);

function normalizeText(value?: string): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanSearchPhrase(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\|.*$/g, ' ')
    .replace(/\b(feat\.?|ft\.?)\b.*$/i, ' ')
    .replace(/\s+-\s+(official|lyric|audio|video|full).*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMeaningfulArtistName(artist?: string): boolean {
  const norm = normalizeText(artist);
  return norm.length > 1 && !PLACEHOLDER_ARTISTS.has(norm);
}

export function isMeaningfulAlbumName(album?: string): boolean {
  const norm = normalizeText(album);
  return norm.length > 1 && !PLACEHOLDER_ALBUMS.has(norm);
}

function extractTokens(text?: string): string[] {
  const cleaned = normalizeText(cleanSearchPhrase(text ?? ''));
  if (!cleaned) return [];
  return cleaned
    .split(' ')
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function trackSignature(track: Track): string {
  return `${normalizeText(cleanSearchPhrase(track.title))}::${normalizeText(track.artist)}`;
}

export interface ListeningSeeds {
  queries: string[];
  seedLabel: string | null;
  seedTracks: Track[];
}

/** Extracts search queries and label from the user's non-radio listening history. */
export function buildListeningSeeds(historyTracks: Track[]): ListeningSeeds {
  const musicHistory = historyTracks
    .filter((t) => t.sourceId !== 'radio' && cleanSearchPhrase(t.title).length > 0)
    .slice(0, 6);

  if (musicHistory.length === 0) {
    return { queries: [], seedLabel: null, seedTracks: [] };
  }

  const queries: string[] = [];
  const seenQueryKeys = new Set<string>();
  const addQuery = (candidate?: string) => {
    const cleaned = cleanSearchPhrase(candidate ?? '');
    const key = normalizeText(cleaned);
    if (!key || key.length < 2 || seenQueryKeys.has(key)) return;
    seenQueryKeys.add(key);
    queries.push(cleaned);
  };

  const primary = musicHistory[0];
  const primaryTitle = cleanSearchPhrase(primary.title) || primary.title;
  if (isMeaningfulArtistName(primary.artist)) {
    addQuery(primary.artist);
  }
  addQuery(primaryTitle);

  for (const track of musicHistory.slice(1)) {
    if (queries.length >= 3) break;
    if (isMeaningfulArtistName(track.artist)) {
      addQuery(track.artist);
    }
    if (queries.length < 3 && isMeaningfulAlbumName(track.album)) {
      addQuery(track.album);
    }
  }

  if (queries.length < 3 && musicHistory[1]) {
    addQuery(musicHistory[1].title);
  }

  return {
    queries: queries.slice(0, 3),
    seedLabel: primaryTitle || (isMeaningfulArtistName(primary.artist) ? primary.artist : null),
    seedTracks: musicHistory,
  };
}

/** Scores how closely a candidate track resembles the user's recently played tracks and followed artists. */
export function scoreTrackSimilarity(
  candidate: Track,
  seedTracks: Track[],
  followedArtists?: string[]
): number {
  if (candidate.sourceId === 'radio' || seedTracks.length === 0) return 0;

  const candArtist = normalizeText(candidate.artist);
  const candArtistTokens = new Set(extractTokens(candidate.artist));
  const candAlbum = normalizeText(candidate.album);
  const candGenre = normalizeText(candidate.genre);
  const candTitleTokens = new Set(extractTokens(candidate.title));

  let bestScore = 0;

  seedTracks.forEach((seed, index) => {
    const recencyWeight = index === 0 ? 1.5 : index === 1 ? 1.2 : 1;
    let pairScore = 0;

    const seedArtist = normalizeText(seed.artist);
    if (isMeaningfulArtistName(seed.artist) && isMeaningfulArtistName(candidate.artist)) {
      if (candArtist === seedArtist) {
        pairScore += 7;
      } else {
        const seedArtistTokens = extractTokens(seed.artist);
        const sharedArtistTokens = seedArtistTokens.filter((tok) => candArtistTokens.has(tok));
        if (sharedArtistTokens.length > 0) {
          pairScore += 4;
        }
      }
    }

    if (isMeaningfulAlbumName(seed.album) && isMeaningfulAlbumName(candidate.album)) {
      if (candAlbum === normalizeText(seed.album)) {
        pairScore += 4;
      }
    }

    const seedGenre = normalizeText(seed.genre);
    if (seedGenre && candGenre && (candGenre.includes(seedGenre) || seedGenre.includes(candGenre))) {
      pairScore += 2;
    }

    const seedTitleTokens = extractTokens(seed.title);
    const titleOverlap = seedTitleTokens.filter((tok) => candTitleTokens.has(tok)).length;
    if (titleOverlap > 0) {
      pairScore += Math.min(6, titleOverlap * 2);
    }

    bestScore = Math.max(bestScore, Math.round(pairScore * recencyWeight));
  });

  if (followedArtists?.length && isMeaningfulArtistName(candidate.artist)) {
    const isFollowed = followedArtists.some((a) => {
      const normA = normalizeText(a);
      return normA.length > 0 && (candArtist === normA || candArtist.includes(normA));
    });
    if (isFollowed) {
      bestScore += 5;
    }
  }

  if (bestScore > 0 && candidate.sourceId === 'custom') {
    bestScore += 1;
  }

  return bestScore;
}

/** Filters, ranks, and diversifies candidate tracks against the user's listening seeds. */
export function rankRelatedTracks(
  candidates: Track[],
  seedTracks: Track[],
  limit = 14,
  followedArtists?: string[]
): Track[] {
  if (seedTracks.length === 0) return [];

  const seedIds = new Set(seedTracks.map((t) => t.id));
  const seedSigs = new Set(seedTracks.map(trackSignature));
  const seenIds = new Set<string>();
  const seenSigs = new Set<string>();

  const scored: { track: Track; score: number }[] = [];

  for (const track of candidates) {
    if (track.sourceId === 'radio') continue;
    if (seedIds.has(track.id) || seenIds.has(track.id)) continue;

    const sig = trackSignature(track);
    if (seedSigs.has(sig) || seenSigs.has(sig)) continue;

    const score = scoreTrackSimilarity(track, seedTracks, followedArtists);
    if (score <= 0) continue;

    seenIds.add(track.id);
    seenSigs.add(sig);
    scored.push({ track, score });
  }

  scored.sort((a, b) => b.score - a.score);

  // Cap repeated identical artists initially so multiple related artists surface cleanly.
  const artistCounts = new Map<string, number>();
  const primaryPass: Track[] = [];
  const overflow: Track[] = [];

  for (const entry of scored) {
    const artistKey = normalizeText(entry.track.artist);
    const count = artistCounts.get(artistKey) ?? 0;
    if (!artistKey || count < 4) {
      if (artistKey) artistCounts.set(artistKey, count + 1);
      primaryPass.push(entry.track);
    } else {
      overflow.push(entry.track);
    }
    if (primaryPass.length >= limit) break;
  }

  for (const track of overflow) {
    if (primaryPass.length >= limit) break;
    primaryPass.push(track);
  }

  return primaryPass.slice(0, limit);
}

/** Derives related album and collection cards from related songs and listening history. */
export function buildRelatedAlbums(
  relatedTracks: Track[],
  seedTracks: Track[],
  limit = 10
): RelatedAlbumItem[] {
  if (seedTracks.length === 0) return [];

  interface AlbumBucket {
    id: string;
    title: string;
    artist: string;
    tracks: Track[];
    score: number;
    artworkUrl?: string;
    localArtworkUri?: string;
    artworkAsset?: number;
    dominantColor?: string;
  }

  const albumMap = new Map<string, AlbumBucket>();
  const seedIds = new Set(seedTracks.map((t) => t.id));
  const combined = [...relatedTracks, ...seedTracks];

  for (const track of combined) {
    if (track.sourceId === 'radio' || !isMeaningfulAlbumName(track.album)) continue;
    const rawAlbum = track.album!.trim();
    const albumKey = normalizeText(rawAlbum);
    if (!albumKey) continue;

    const trackScore = seedIds.has(track.id)
      ? 4
      : Math.max(1, scoreTrackSimilarity(track, seedTracks));

    const existing = albumMap.get(albumKey);
    if (existing) {
      if (!existing.tracks.some((t) => t.id === track.id)) {
        existing.tracks.push(track);
      }
      existing.score = Math.max(existing.score, trackScore);
      if (!existing.localArtworkUri && track.localArtworkUri) {
        existing.localArtworkUri = track.localArtworkUri;
      }
      if (!existing.artworkUrl && track.artworkUrl) {
        existing.artworkUrl = track.artworkUrl;
      }
      if (!existing.dominantColor && track.dominantColor) {
        existing.dominantColor = track.dominantColor;
      }
      continue;
    }

    albumMap.set(albumKey, {
      id: track.albumId || `album:${encodeURIComponent(rawAlbum)}`,
      title: rawAlbum,
      artist: isMeaningfulArtistName(track.artist) ? track.artist : 'Various Artists',
      tracks: [track],
      score: trackScore,
      artworkUrl: track.artworkUrl,
      localArtworkUri: track.localArtworkUri,
      artworkAsset: track.artworkAsset,
      dominantColor: track.dominantColor,
    });
  }

  const sortedAlbums = Array.from(albumMap.values())
    .sort((a, b) => b.score - a.score || b.tracks.length - a.tracks.length)
    .map<RelatedAlbumItem>((b) => ({
      id: b.id,
      title: b.title,
      artist: b.artist,
      trackCount: b.tracks.length,
      artworkUrl: b.artworkUrl,
      localArtworkUri: b.localArtworkUri,
      artworkAsset: b.artworkAsset,
      dominantColor: b.dominantColor,
    }));

  if (sortedAlbums.length >= 4) {
    return sortedAlbums.slice(0, limit);
  }

  // Supplement with artist collection albums when stream providers omit album tags (e.g. YouTube).
  const coveredArtists = new Set(sortedAlbums.map((a) => normalizeText(a.artist)));
  const artistBuckets = new Map<string, AlbumBucket>();

  for (const track of combined) {
    if (track.sourceId === 'radio' || !isMeaningfulArtistName(track.artist)) continue;
    const rawArtist = track.artist.trim();
    const key = normalizeText(rawArtist);
    if (!key || coveredArtists.has(key)) continue;

    const existing = artistBuckets.get(key);
    const score = seedIds.has(track.id)
      ? 5
      : Math.max(1, scoreTrackSimilarity(track, seedTracks));

    if (existing) {
      if (!existing.tracks.some((t) => t.id === track.id)) {
        existing.tracks.push(track);
      }
      existing.score = Math.max(existing.score, score);
      if (!existing.localArtworkUri && track.localArtworkUri) {
        existing.localArtworkUri = track.localArtworkUri;
      }
      if (!existing.artworkUrl && track.artworkUrl) {
        existing.artworkUrl = track.artworkUrl;
      }
      if (!existing.dominantColor && track.dominantColor) {
        existing.dominantColor = track.dominantColor;
      }
    } else {
      artistBuckets.set(key, {
        id: `collection:${encodeURIComponent(rawArtist)}`,
        title: `${rawArtist} Collection`,
        artist: rawArtist,
        tracks: [track],
        score,
        artworkUrl: track.artworkUrl,
        localArtworkUri: track.localArtworkUri,
        artworkAsset: track.artworkAsset,
        dominantColor: track.dominantColor,
      });
    }
  }

  const supplemental = Array.from(artistBuckets.values())
    .sort((a, b) => b.score - a.score || b.tracks.length - a.tracks.length)
    .map<RelatedAlbumItem>((b) => ({
      id: b.id,
      title: b.title,
      artist: b.artist,
      trackCount: b.tracks.length,
      artworkUrl: b.artworkUrl,
      localArtworkUri: b.localArtworkUri,
      artworkAsset: b.artworkAsset,
      dominantColor: b.dominantColor,
      isCollection: true,
    }));

  return [...sortedAlbums, ...supplemental].slice(0, limit);
}

/** Fetches related tracks and albums based on the user's recently played and liked songs. */
export async function fetchRelatedListeningFeed(params: {
  historyTracks: Track[];
  existingCatalog: Track[];
  offlineOnly: boolean;
  dataSaver?: boolean;
  followedArtists?: string[];
  filterOptions?: TrackFilterOptions;
}): Promise<FetchRelatedListeningResult> {
  const { historyTracks, existingCatalog, offlineOnly, dataSaver, followedArtists, filterOptions } =
    params;
  const { queries, seedLabel, seedTracks } = buildListeningSeeds(historyTracks);

  if (seedTracks.length === 0) {
    return { seedLabel: null, tracks: [], albums: [], fetchedTracks: [] };
  }

  const extraFollowedQuery =
    followedArtists?.find(
      (a) =>
        isMeaningfulArtistName(a) &&
        !queries.some((q) => normalizeText(q) === normalizeText(a))
    ) ?? null;
  const effectiveQueries = extraFollowedQuery
    ? [...queries.slice(0, dataSaver ? 1 : 2), extraFollowedQuery]
    : queries;

  const queryBudget = dataSaver ? 2 : 3;
  const searchOutputs =
    !offlineOnly && effectiveQueries.length > 0
      ? await Promise.all(
          effectiveQueries.slice(0, queryBudget).map((q) =>
            searchAllSources(q, false, 'all', {
              ...filterOptions,
              excludeSourceIds: ['radio'],
            }).catch(() => ({ tracks: [] as Track[], errors: [] }))
          )
        )
      : [];

  const fetchedTracks = searchOutputs.flatMap((out) => out.tracks);
  const combinedCandidates = filterVisibleTracks(
    [...fetchedTracks, ...existingCatalog],
    filterOptions
  );

  const relatedTracks = rankRelatedTracks(combinedCandidates, seedTracks, 14, followedArtists);
  const albums = buildRelatedAlbums(relatedTracks, seedTracks, 10);

  return {
    seedLabel,
    tracks: relatedTracks,
    albums,
    fetchedTracks,
  };
}

/** Picks the best unseen similar track when the active queue ends. */
export async function pickAutoplayNextTrack(params: {
  currentTrack: Track;
  queue: Track[];
  existingCatalog: Track[];
  offlineOnly: boolean;
  dataSaver?: boolean;
  allowRemoteFetch?: boolean;
  filterOptions?: TrackFilterOptions;
  isOfflineAvailable?: (track: Track) => boolean;
}): Promise<Track | null> {
  const {
    currentTrack,
    queue,
    existingCatalog,
    offlineOnly,
    dataSaver,
    allowRemoteFetch = true,
    filterOptions,
    isOfflineAvailable,
  } = params;

  const queueIds = new Set(queue.map((t) => t.id));
  queueIds.add(currentTrack.id);
  const queueSigs = new Set(queue.map(trackSignature));
  queueSigs.add(trackSignature(currentTrack));

  const isEligible = (candidate: Track): boolean => {
    if (candidate.sourceId === 'radio') return false;
    if (queueIds.has(candidate.id) || queueSigs.has(trackSignature(candidate))) return false;
    if (offlineOnly && isOfflineAvailable && !isOfflineAvailable(candidate)) return false;
    return true;
  };

  const seeds = [currentTrack, ...queue.slice(-3)];
  const visibleCatalog = filterVisibleTracks(existingCatalog, {
    ...filterOptions,
    excludeSourceIds: ['radio'],
  }).filter(isEligible);

  const localRanked = rankRelatedTracks(visibleCatalog, seeds, 10);
  if (localRanked[0]) {
    return localRanked[0];
  }

  if (!offlineOnly && allowRemoteFetch) {
    const remote = await fetchRelatedListeningFeed({
      historyTracks: seeds,
      existingCatalog: visibleCatalog,
      offlineOnly: false,
      dataSaver,
      filterOptions,
    }).catch(() => null);

    if (remote) {
      const remoteCandidate = remote.tracks.find(isEligible) ?? remote.fetchedTracks.find(isEligible);
      if (remoteCandidate) {
        return remoteCandidate;
      }
    }
  }

  // Fallback to any eligible unseen track in the local/cached catalog
  return visibleCatalog[0] ?? null;
}

export interface ArtistSearchSpotlight {
  id: string;
  name: string;
  artworkUrl?: string;
  localArtworkUri?: string;
  artworkAsset?: number;
  dominantColor?: string;
  trackCount: number;
  isFollowed: boolean;
}

function splitArtistCredits(artistValue?: string): string[] {
  if (!artistValue) return [];
  return artistValue
    .split(/\s*(?:,|&|feat\.?|ft\.?|x|×)\s*/i)
    .map((part) => part.trim())
    .filter((part) => isMeaningfulArtistName(part));
}

function isTrackByFollowedArtist(track: Track, followedSet: Set<string>, followedList: string[]): boolean {
  if (followedSet.size === 0) return false;
  const fullNormalized = normalizeText(track.artist);
  if (followedSet.has(fullNormalized)) return true;
  const credits = splitArtistCredits(track.artist);
  for (const credit of credits) {
    if (followedSet.has(normalizeText(credit))) return true;
  }
  return followedList.some((f) => f.length >= 3 && fullNormalized.includes(f));
}

/**
 * Builds a ranked feed of tracks from artists the user follows.
 */
export function buildFollowedArtistsFeed(
  catalog: Track[],
  followedArtists: string[],
  limit = 14
): Track[] {
  if (followedArtists.length === 0 || catalog.length === 0) return [];
  const normalizedFollowed = followedArtists
    .map((name) => normalizeText(name))
    .filter((name) => name.length > 0);
  if (normalizedFollowed.length === 0) return [];
  const followedSet = new Set(normalizedFollowed);

  const seen = new Set<string>();
  const matched: Track[] = [];
  for (const track of catalog) {
    if (!isTrackByFollowedArtist(track, followedSet, normalizedFollowed)) continue;
    const sig = trackSignature(track);
    if (seen.has(sig)) continue;
    seen.add(sig);
    matched.push(track);
  }

  // Prioritize custom/local sources and tracks with artwork, then keep deterministic order
  matched.sort((a, b) => {
    const aPriority = a.sourceId === 'custom' ? 2 : a.sourceId === 'local' ? 1 : 0;
    const bPriority = b.sourceId === 'custom' ? 2 : b.sourceId === 'local' ? 1 : 0;
    if (aPriority !== bPriority) return bPriority - aPriority;
    const aArt = a.localArtworkUri || a.artworkUrl ? 1 : 0;
    const bArt = b.localArtworkUri || b.artworkUrl ? 1 : 0;
    return bArt - aArt;
  });

  return matched.slice(0, limit);
}

/**
 * Aggregates and ranks matching artist spotlights for a search query.
 */
export function findArtistSearchMatches(
  tracks: Track[],
  query: string,
  followedArtists: string[],
  limit = 3
): ArtistSearchSpotlight[] {
  const normQuery = normalizeText(query);
  if (normQuery.length < 2 || tracks.length === 0) return [];

  const queryTokens = extractTokens(query);
  const followedSet = new Set(followedArtists.map((a) => normalizeText(a)));

  interface ArtistAccumulator {
    id: string;
    name: string;
    artworkUrl?: string;
    localArtworkUri?: string;
    artworkAsset?: number;
    dominantColor?: string;
    trackCount: number;
    customCount: number;
    matchScore: number;
    isFollowed: boolean;
  }

  const byKey = new Map<string, ArtistAccumulator>();

  for (const track of tracks) {
    if (!isMeaningfulArtistName(track.artist)) continue;
    const primaryNames = splitArtistCredits(track.artist);
    const candidates = primaryNames.length > 0 ? primaryNames : [track.artist.trim()];

    for (const candidate of candidates) {
      const key = normalizeText(candidate);
      if (!key || !isMeaningfulArtistName(candidate)) continue;

      let matchScore = 0;
      if (key === normQuery) matchScore = 100;
      else if (key.startsWith(normQuery)) matchScore = 75;
      else if (key.includes(normQuery)) matchScore = 55;
      else if (queryTokens.length > 0) {
        const artistTokens = new Set(extractTokens(candidate));
        const hits = queryTokens.filter((t) => artistTokens.has(t)).length;
        if (hits === queryTokens.length) matchScore = 65;
        else if (hits > 0 && hits / queryTokens.length >= 0.5) matchScore = 35;
      }

      if (matchScore === 0) continue;

      const existing = byKey.get(key);
      if (existing) {
        existing.trackCount += 1;
        if (track.sourceId === 'custom' || track.sourceId === 'local') {
          existing.customCount += 1;
        }
        if (!existing.artworkUrl && track.artworkUrl) existing.artworkUrl = track.artworkUrl;
        if (!existing.localArtworkUri && track.localArtworkUri) {
          existing.localArtworkUri = track.localArtworkUri;
        }
        if (!existing.dominantColor && track.dominantColor) {
          existing.dominantColor = track.dominantColor;
        }
        if (matchScore > existing.matchScore) existing.matchScore = matchScore;
      } else {
        const isExactSingleArtist = normalizeText(track.artist) === key;
        byKey.set(key, {
          id: isExactSingleArtist && track.artistId ? track.artistId : candidate,
          name: candidate,
          artworkUrl: track.artworkUrl,
          localArtworkUri: track.localArtworkUri,
          artworkAsset: track.artworkAsset,
          dominantColor: track.dominantColor,
          trackCount: 1,
          customCount: track.sourceId === 'custom' || track.sourceId === 'local' ? 1 : 0,
          matchScore,
          isFollowed: followedSet.has(key),
        });
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => {
      const aScore =
        a.matchScore +
        (a.isFollowed ? 12 : 0) +
        (a.customCount > 0 ? 10 : 0) +
        Math.min(10, a.trackCount);
      const bScore =
        b.matchScore +
        (b.isFollowed ? 12 : 0) +
        (b.customCount > 0 ? 10 : 0) +
        Math.min(10, b.trackCount);
      if (aScore !== bScore) return bScore - aScore;
      return b.trackCount - a.trackCount;
    })
    .slice(0, limit)
    .map(({ customCount: _c, matchScore: _m, ...spotlight }) => spotlight);
}


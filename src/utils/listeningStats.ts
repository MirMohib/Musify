import { isMeaningfulArtistName } from '@/services/recommendations/listeningRecommendations';
import type { DownloadRecord, MusicSourceId, Playlist, Track } from '@/types/music';

export interface RankedTrackStat {
  track: Track;
  plays: number;
}

export interface RankedArtistStat {
  artist: string;
  plays: number;
  artworkUrl?: string;
  localArtworkUri?: string;
  dominantColor?: string;
}

export interface RankedGenreStat {
  genre: string;
  plays: number;
  sharePct: number;
}

export interface SourceStat {
  sourceId: MusicSourceId;
  count: number;
  sharePct: number;
}

export interface ListeningRecapSummary {
  recentTracks: Track[];
  recentCount: number;
  likedCount: number;
  playlistsCount: number;
  completedDownloads: number;
  deviceTracksCount: number;
  totalPlays: number;
  totalListeningMs: number;
  uniqueArtistsCount: number;
  topTracks: RankedTrackStat[];
  topArtists: RankedArtistStat[];
  topGenres: RankedGenreStat[];
  topSources: SourceStat[];
  maxSourceCount: number;
  isRecentBreakdown: boolean;
}

/** Formats cumulative listening time concisely (e.g., `2h 15m`, `38m`, or `<1m`). */
export function formatListeningTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 1) return '<1m';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/** Computes Top Tracks, Top Artists, Genres, Listening Time, and Source breakdown from local history. */
export function buildListeningRecap(params: {
  tracksById: Record<string, Track>;
  playCountsByTrackId: Record<string, number>;
  recentlyPlayedIds: string[];
  likedTrackIds: string[];
  playlists: Playlist[];
  downloads: Record<string, DownloadRecord>;
}): ListeningRecapSummary {
  const {
    tracksById,
    playCountsByTrackId,
    recentlyPlayedIds,
    likedTrackIds,
    playlists,
    downloads,
  } = params;

  const allTracks = Object.values(tracksById).filter((t) => t.sourceId !== 'radio');
  const recentOrder = new Map<string, number>();
  const recentTracks: Track[] = [];
  recentlyPlayedIds.forEach((id, idx) => {
    const track = tracksById[id];
    if (track && track.sourceId !== 'radio') {
      recentOrder.set(id, idx);
      recentTracks.push(track);
    }
  });

  const effectivePlays = new Map<string, number>();
  for (const [trackId, count] of Object.entries(playCountsByTrackId)) {
    const track = tracksById[trackId];
    if (!track || track.sourceId === 'radio') continue;
    effectivePlays.set(trackId, Math.max(1, count));
  }
  for (const track of recentTracks) {
    if (!effectivePlays.has(track.id)) {
      effectivePlays.set(track.id, 1);
    }
  }

  let totalPlays = 0;
  let totalListeningMs = 0;
  const trackEntries: RankedTrackStat[] = [];
  const artistBuckets = new Map<string, RankedArtistStat>();
  const genreCounts = new Map<string, number>();

  for (const [trackId, plays] of effectivePlays.entries()) {
    const track = tracksById[trackId];
    if (!track) continue;

    totalPlays += plays;
    totalListeningMs += (track.durationMs || 0) * plays;
    trackEntries.push({ track, plays });

    const artist = track.artist?.trim();
    if (artist && isMeaningfulArtistName(artist)) {
      const existing = artistBuckets.get(artist);
      if (existing) {
        existing.plays += plays;
        if (!existing.localArtworkUri && track.localArtworkUri) {
          existing.localArtworkUri = track.localArtworkUri;
        }
        if (!existing.artworkUrl && track.artworkUrl) {
          existing.artworkUrl = track.artworkUrl;
        }
      } else {
        artistBuckets.set(artist, {
          artist,
          plays,
          artworkUrl: track.artworkUrl,
          localArtworkUri: track.localArtworkUri,
          dominantColor: track.dominantColor,
        });
      }
    }

    const rawGenre = track.genre?.trim();
    if (rawGenre) {
      genreCounts.set(rawGenre, (genreCounts.get(rawGenre) ?? 0) + plays);
    }
  }

  trackEntries.sort((a, b) => {
    if (b.plays !== a.plays) return b.plays - a.plays;
    const rankA = recentOrder.get(a.track.id) ?? Number.MAX_SAFE_INTEGER;
    const rankB = recentOrder.get(b.track.id) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });

  const topArtists = Array.from(artistBuckets.values())
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 6);

  const totalGenrePlays = Array.from(genreCounts.values()).reduce((sum, n) => sum + n, 0) || 1;
  const topGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre, plays]) => ({
      genre,
      plays,
      sharePct: Math.max(6, Math.round((plays / totalGenrePlays) * 100)),
    }));

  const sourceCounts = new Map<MusicSourceId, number>();
  const sourcePool = recentTracks.length > 0 ? recentTracks : allTracks;
  for (const track of sourcePool) {
    sourceCounts.set(track.sourceId, (sourceCounts.get(track.sourceId) ?? 0) + 1);
  }
  const sourceTotal = sourcePool.length || 1;
  const topSources = Array.from(sourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([sourceId, count]) => ({
      sourceId,
      count,
      sharePct: Math.max(8, Math.round((count / sourceTotal) * 100)),
    }));
  const maxSourceCount = topSources[0]?.count ?? 1;

  const completedDownloads = Object.values(downloads).filter(
    (d) => d.status === 'completed'
  ).length;
  const deviceTracksCount = allTracks.filter((t) => t.sourceId === 'local').length;

  return {
    recentTracks,
    recentCount: recentTracks.length,
    likedCount: likedTrackIds.length,
    playlistsCount: playlists.length,
    completedDownloads,
    deviceTracksCount,
    totalPlays,
    totalListeningMs,
    uniqueArtistsCount: artistBuckets.size,
    topTracks: trackEntries.slice(0, 5),
    topArtists,
    topGenres,
    topSources,
    maxSourceCount,
    isRecentBreakdown: recentTracks.length > 0,
  };
}

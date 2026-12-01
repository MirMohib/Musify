import {
  fetchTrackLyrics,
  findActiveLyricIndex,
  parseLrcTimestamps,
} from '@/services/lyrics/lrclibService';
import { pickAutoplayNextTrack } from '@/services/recommendations/listeningRecommendations';
import * as db from '@/services/storage/database';
import type { Playlist, Track } from '@/types/music';
import { buildListeningRecap, formatListeningTime } from '@/utils/listeningStats';

function makeTrack(overrides: Partial<Track> & Pick<Track, 'id' | 'title' | 'artist'>): Track {
  return {
    sourceId: 'custom',
    sourceTrackId: overrides.id.split(':')[1] ?? overrides.id,
    durationMs: 180000,
    isDownloadable: true,
    ...overrides,
  };
}

describe('lrclibService, autoplay & listeningStats', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('parses LRC timestamps including multi-tag lines & offset and finds active lyric index', () => {
    const lrc = [
      '[ti:Demo Song]',
      '[offset:500]',
      '[00:05.00]Line one',
      '[00:10.50][00:30.00]Chorus hook',
      '[00:20.000]Line two',
    ].join('\n');

    const lines = parseLrcTimestamps(lrc);
    expect(lines).toEqual([
      { timeMs: 4500, text: 'Line one' },
      { timeMs: 10000, text: 'Chorus hook' },
      { timeMs: 19500, text: 'Line two' },
      { timeMs: 29500, text: 'Chorus hook' },
    ]);

    expect(findActiveLyricIndex(lines, 2000)).toBe(-1);
    expect(findActiveLyricIndex(lines, 4500)).toBe(0);
    expect(findActiveLyricIndex(lines, 18000)).toBe(1);
    expect(findActiveLyricIndex(lines, 40000)).toBe(3);
  });

  it('fetches synced lyrics from LRCLIB /get with /search fallback and KV cache', async () => {
    const getKvSpy = jest.spyOn(db, 'getKvJson').mockResolvedValue(null);
    const setKvSpy = jest.spyOn(db, 'setKvJson').mockResolvedValue();

    global.fetch = jest.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('/api/get')) {
        return { ok: false, status: 404 };
      }
      return {
        ok: true,
        json: async () => [
          {
            id: 77,
            trackName: 'Midnight City',
            artistName: 'M83',
            syncedLyrics: '[00:01.00]Waiting in a car\n[00:05.00]Waiting for a ride in the dark',
            plainLyrics: 'Waiting in a car',
          },
        ],
      };
    }) as unknown as typeof fetch;

    const track = makeTrack({
      id: 'custom:m83',
      title: 'Midnight City (Official Audio)',
      artist: 'M83',
      durationMs: 243000,
    });

    const result = await fetchTrackLyrics(track);
    expect(getKvSpy).toHaveBeenCalledWith('lyrics_v1:custom:m83');
    expect(result.source).toBe('lrclib');
    expect(result.syncedLines).toHaveLength(2);
    expect(result.syncedLines[0]).toEqual({ timeMs: 1000, text: 'Waiting in a car' });
    expect(setKvSpy).toHaveBeenCalledWith(
      'lyrics_v1:custom:m83',
      expect.objectContaining({ source: 'lrclib' })
    );

    // Offline fallback uses embedded preview if no cache hit
    const offlineTrack = makeTrack({
      id: 'local:off1',
      sourceId: 'local',
      title: 'Local Poetry',
      artist: 'Poet',
      lyricsPreview: 'Sample embedded verse',
    });
    const offlineRes = await fetchTrackLyrics(offlineTrack, { offlineOnly: true });
    expect(offlineRes.source).toBe('embedded');
    expect(offlineRes.plainLyrics).toBe('Sample embedded verse');
  });

  it('picks unseen similar track in pickAutoplayNextTrack and respects offline filter', async () => {
    const current = makeTrack({
      id: 'custom:1',
      title: 'Hawa Par',
      artist: 'Mir Hasan Mir',
    });
    const similarOnline = makeTrack({
      id: 'custom:2',
      title: 'Abbas Naam Hai Mera',
      artist: 'Mir Hasan Mir',
    });
    const similarLocal = makeTrack({
      id: 'local:3',
      sourceId: 'local',
      title: 'Haider Haider',
      artist: 'Mir Hasan Mir',
      isDownloadable: false,
    });

    const onlineChoice = await pickAutoplayNextTrack({
      currentTrack: current,
      queue: [current],
      existingCatalog: [current, similarOnline, similarLocal],
      offlineOnly: false,
      allowRemoteFetch: false,
    });
    expect(onlineChoice?.id).toBe('custom:2');

    const offlineChoice = await pickAutoplayNextTrack({
      currentTrack: current,
      queue: [current],
      existingCatalog: [current, similarOnline, similarLocal],
      offlineOnly: true,
      allowRemoteFetch: false,
      isOfflineAvailable: (t) => t.sourceId === 'local',
    });
    expect(offlineChoice?.id).toBe('local:3');
  });

  it('builds Listening Recap summary with top tracks, artists, genres, and duration', () => {
    expect(formatListeningTime(0)).toBe('0m');
    expect(formatListeningTime(25 * 60000)).toBe('25m');
    expect(formatListeningTime(135 * 60000)).toBe('2h 15m');

    const t1 = makeTrack({
      id: 'custom:t1',
      title: 'Hawa Par',
      artist: 'Mir Hasan Mir',
      genre: 'Devotional',
      durationMs: 300000,
      artworkUrl: 'https://img/1.jpg',
    });
    const t2 = makeTrack({
      id: 'audius:t2',
      sourceId: 'audius',
      title: 'Synth Sunset',
      artist: 'Neon Pulse',
      genre: 'Electronic',
      durationMs: 180000,
    });

    const playlists: Playlist[] = [
      {
        id: 'pl1',
        name: 'Favs',
        owner: 'You',
        trackIds: [t1.id],
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const recap = buildListeningRecap({
      tracksById: { [t1.id]: t1, [t2.id]: t2 },
      playCountsByTrackId: { [t1.id]: 4, [t2.id]: 2 },
      recentlyPlayedIds: [t2.id, t1.id],
      likedTrackIds: [t1.id],
      playlists,
      downloads: {},
    });

    expect(recap.totalPlays).toBe(6);
    expect(recap.totalListeningMs).toBe(4 * 300000 + 2 * 180000);
    expect(recap.topTracks.map((x) => x.track.id)).toEqual([t1.id, t2.id]);
    expect(recap.topArtists[0]).toMatchObject({
      artist: 'Mir Hasan Mir',
      plays: 4,
      artworkUrl: 'https://img/1.jpg',
    });
    expect(recap.topGenres[0]).toMatchObject({ genre: 'Devotional', plays: 4 });
    expect(recap.topSources).toHaveLength(2);
  });
});

import {
  buildFollowedArtistsFeed,
  buildListeningSeeds,
  buildRelatedAlbums,
  cleanSearchPhrase,
  fetchRelatedListeningFeed,
  findArtistSearchMatches,
  rankRelatedTracks,
  scoreTrackSimilarity,
} from '@/services/recommendations/listeningRecommendations';
import * as sourceRegistry from '@/services/sources/sourceRegistry';
import type { Track } from '@/types/music';

function makeTrack(overrides: Partial<Track> & Pick<Track, 'id' | 'title' | 'artist'>): Track {
  return {
    sourceId: 'custom',
    sourceTrackId: overrides.id.split(':')[1] ?? overrides.id,
    durationMs: 210000,
    isDownloadable: true,
    ...overrides,
  };
}

describe('listeningRecommendations', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('cleans noisy suffixes and builds non-radio listening seeds', () => {
    expect(cleanSearchPhrase('Hawa Par (Official Video) [4K] | Live')).toBe('Hawa Par');

    const history: Track[] = [
      makeTrack({
        id: 'radio:station1',
        sourceId: 'radio',
        title: 'Radio One Live',
        artist: 'FM Stream',
      }),
      makeTrack({
        id: 'custom:hawa-par',
        title: 'Hawa Par (Official Audio)',
        artist: 'Mir Hasan Mir',
        album: 'Custom Server',
      }),
      makeTrack({
        id: 'custom:haider',
        title: 'Haider Haider',
        artist: 'Nadeem Sarwar',
        album: 'Mawla',
      }),
    ];

    const seeds = buildListeningSeeds(history);
    expect(seeds.seedLabel).toBe('Hawa Par');
    expect(seeds.seedTracks.map((t) => t.id)).toEqual(['custom:hawa-par', 'custom:haider']);
    expect(seeds.queries).toEqual(['Mir Hasan Mir', 'Hawa Par', 'Nadeem Sarwar']);
  });

  it('ranks related tracks excluding already played, duplicates, and radio streams', () => {
    const seed = makeTrack({
      id: 'custom:s1',
      title: 'Hawa Par',
      artist: 'Mir Hasan Mir',
      genre: 'Devotional',
    });

    const candidates: Track[] = [
      // Duplicate by ID
      seed,
      // Duplicate by title/artist from different source
      makeTrack({
        id: 'audius:dup',
        sourceId: 'audius',
        title: 'Hawa Par (Official Video)',
        artist: 'Mir Hasan Mir',
      }),
      // Radio should never appear
      makeTrack({
        id: 'radio:fm',
        sourceId: 'radio',
        title: 'Mir Hasan Mir FM',
        artist: 'Mir Hasan Mir',
      }),
      // Strongest match (same artist + custom source)
      makeTrack({
        id: 'custom:rel1',
        title: 'Abbas Naam Hai Mera',
        artist: 'Mir Hasan Mir',
      }),
      // Keyword + genre match
      makeTrack({
        id: 'custom:rel2',
        title: 'Hawa Par Salam',
        artist: 'Farhan Ali Waris',
        genre: 'Devotional',
      }),
      // Unrelated
      makeTrack({
        id: 'audius:unrelated',
        sourceId: 'audius',
        title: 'Electronic Techno 2026',
        artist: 'DJ Synth',
        genre: 'Techno',
      }),
    ];

    expect(scoreTrackSimilarity(candidates[3], [seed])).toBeGreaterThan(
      scoreTrackSimilarity(candidates[4], [seed])
    );

    const ranked = rankRelatedTracks(candidates, [seed]);
    expect(ranked.map((t) => t.id)).toEqual(['custom:rel1', 'custom:rel2']);
  });

  it('groups meaningful albums first and falls back to artist collections when album tags are generic', () => {
    const seed = makeTrack({
      id: 'custom:seed',
      title: 'Hawa Par',
      artist: 'Mir Hasan Mir',
      album: 'Custom Server',
    });

    const relatedWithRealAlbum = [
      makeTrack({
        id: 'custom:a1',
        title: 'Track A',
        artist: 'Mir Hasan Mir',
        album: 'Karbala E Ishq',
        albumId: 'custom_album:karbala',
        artworkUrl: 'https://example.com/a1.jpg',
      }),
      makeTrack({
        id: 'custom:a2',
        title: 'Track B',
        artist: 'Mir Hasan Mir',
        album: 'Karbala E Ishq',
        albumId: 'custom_album:karbala',
      }),
      makeTrack({
        id: 'custom:b1',
        title: 'Salam Ya Hussain',
        artist: 'Nadeem Sarwar',
        album: 'Custom Server',
      }),
    ];

    const albums = buildRelatedAlbums(relatedWithRealAlbum, [seed]);
    expect(albums[0]).toMatchObject({
      title: 'Karbala E Ishq',
      artist: 'Mir Hasan Mir',
      trackCount: 2,
      artworkUrl: 'https://example.com/a1.jpg',
    });

    // Nadeem Sarwar gets a collection card because "Custom Server" placeholder is ignored
    expect(albums.some((a) => a.id.startsWith('collection:') && a.artist === 'Nadeem Sarwar')).toBe(
      true
    );
  });

  it('fetches related songs and albums via searchAllSources excluding radio', async () => {
    const searchSpy = jest.spyOn(sourceRegistry, 'searchAllSources').mockResolvedValue({
      tracks: [
        makeTrack({
          id: 'custom:rec1',
          title: 'Fatima Kon Hai',
          artist: 'Mir Hasan Mir',
          album: 'Noha Vol 4',
          artworkUrl: 'https://example.com/fatima.jpg',
        }),
        makeTrack({
          id: 'custom:rec2',
          title: 'Maula Hassan',
          artist: 'Mir Hasan Mir',
          album: 'Noha Vol 4',
        }),
      ],
      errors: [],
    });

    const seed = makeTrack({
      id: 'custom:played',
      title: 'Hawa Par',
      artist: 'Mir Hasan Mir',
      album: 'Custom Server',
    });

    const out = await fetchRelatedListeningFeed({
      historyTracks: [seed],
      existingCatalog: [],
      offlineOnly: false,
    });

    expect(searchSpy).toHaveBeenCalled();
    expect(searchSpy.mock.calls[0][3]?.excludeSourceIds).toEqual(['radio']);
    expect(out.seedLabel).toBe('Hawa Par');
    expect(out.tracks.map((t) => t.id)).toEqual(['custom:rec1', 'custom:rec2']);
    expect(out.albums[0]).toMatchObject({
      title: 'Noha Vol 4',
      artist: 'Mir Hasan Mir',
      trackCount: 2,
    });
  });

  it('builds a ranked feed from followed artists prioritizing custom sources', () => {
    const catalog: Track[] = [
      makeTrack({
        id: 'audius:1',
        sourceId: 'audius',
        title: 'Fatima Kon Hai',
        artist: 'Mir Hasan Mir',
        artworkUrl: 'https://example.com/a.jpg',
      }),
      makeTrack({
        id: 'custom:1',
        sourceId: 'custom',
        title: 'Ya Hussain',
        artist: 'Mir Hasan Mir',
        artworkUrl: 'https://example.com/b.jpg',
      }),
      makeTrack({
        id: 'custom:dup',
        sourceId: 'custom',
        title: 'Ya Hussain',
        artist: 'Mir Hasan Mir',
      }),
      makeTrack({
        id: 'custom:other',
        sourceId: 'custom',
        title: 'Unrelated Song',
        artist: 'Another Singer',
      }),
      makeTrack({
        id: 'custom:collab',
        sourceId: 'custom',
        title: 'Khasara',
        artist: 'Abdul Hannan & Samar Jafri',
      }),
    ];

    const feed = buildFollowedArtistsFeed(catalog, ['Mir Hasan Mir', 'Abdul Hannan'], 10);
    expect(feed.map((t) => t.id)).toEqual(['custom:1', 'custom:collab', 'audius:1']);
    expect(buildFollowedArtistsFeed(catalog, [], 10)).toEqual([]);
  });

  it('matches artist spotlights for search queries and respects follow state', () => {
    const results: Track[] = [
      makeTrack({
        id: 'custom:a1',
        title: 'Track One',
        artist: 'Abdul Hannan',
        artistId: 'artist-hannan',
        artworkUrl: 'https://example.com/hannan.jpg',
      }),
      makeTrack({
        id: 'custom:a2',
        title: 'Khasara',
        artist: 'Abdul Hannan & Samar Jafri',
      }),
      makeTrack({
        id: 'audius:a3',
        sourceId: 'audius',
        title: 'Hannan Remix',
        artist: 'DJ Abdul Hannan Fan',
      }),
      makeTrack({
        id: 'custom:placeholder',
        title: 'Hannan Upload',
        artist: 'Custom Server Artist',
      }),
    ];

    const spotlights = findArtistSearchMatches(results, 'Abdul Hannan', ['Abdul Hannan'], 3);
    expect(spotlights[0]).toMatchObject({
      id: 'artist-hannan',
      name: 'Abdul Hannan',
      trackCount: 2,
      isFollowed: true,
    });
    expect(spotlights.some((s) => s.name === 'Custom Server Artist')).toBe(false);
  });

  it('boosts similarity score when track is by a followed artist', () => {
    const seed = makeTrack({
      id: 'custom:s',
      title: 'Midnight Drift',
      artist: 'Neon Echo',
      genre: 'Synthwave',
    });
    const followedTrack = makeTrack({
      id: 'custom:f',
      title: 'Evening Walk',
      artist: 'Mir Hasan Mir',
    });

    const baseScore = scoreTrackSimilarity(followedTrack, [seed]);
    const boostedScore = scoreTrackSimilarity(followedTrack, [seed], ['Mir Hasan Mir']);
    expect(boostedScore).toBeGreaterThan(baseScore);
  });
});

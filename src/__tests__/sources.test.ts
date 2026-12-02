import * as MediaLibrary from 'expo-media-library';

import {
  archiveSourceProvider,
  encodeArchiveFilePath,
  mapArchiveDoc,
} from '@/services/sources/archiveSource';
import { audiusSourceProvider, buildAudiusMirrorCandidates, mapAudiusTrack } from '@/services/sources/audiusSource';
import { customApiSourceProvider, mapCustomTrack } from '@/services/sources/customApiSource';
import { hearthisSourceProvider, mapHearThisTrack } from '@/services/sources/hearthisSource';
import { jamendoSourceProvider } from '@/services/sources/jamendoSource';
import { parseFilenameMetadata, scanDeviceAudio } from '@/services/sources/localSource';
import { fetchDiscoveryFeed, filterVisibleTracks, rankSearchResults } from '@/services/sources/sourceRegistry';
import { DEFAULT_SETTINGS } from '@/services/storage/database';
import { useSettingsStore } from '@/store/useSettingsStore';

describe('music source mappers & local scanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Audius mapper', () => {
    it('normalizes full Audius track metadata and download flag', () => {
      const track = mapAudiusTrack(
        {
          id: 'abc123',
          title: 'Neon Skyline',
          duration: 215.4,
          genre: 'Electronic',
          is_downloadable: true,
          release_date: '2025-04-12',
          artwork: {
            '150x150': 'https://img/150.jpg',
            '480x480': 'https://img/480.jpg',
          },
          user: { id: 'u9', name: 'Synth Artist' },
        },
        'https://discovery.audius.co'
      );

      expect(track.id).toBe('audius:abc123');
      expect(track.title).toBe('Neon Skyline');
      expect(track.artist).toBe('Synth Artist');
      expect(track.durationMs).toBe(215400);
      expect(track.year).toBe(2025);
      expect(track.artworkUrl).toBe('https://img/480.jpg');
      expect(track.isDownloadable).toBe(true);
      expect(track.streamUrl).toBe(
        'https://discovery.audius.co/v1/tracks/abc123/stream?app_name=Musify'
      );
    });

    it('gracefully handles missing artwork, user, and release date', () => {
      const track = mapAudiusTrack(
        {
          id: 'xyz',
          title: '',
        },
        'https://discovery.audius.co'
      );

      expect(track.title).toBe('Untitled');
      expect(track.artist).toBe('Audius Artist');
      expect(track.artworkUrl).toBeUndefined();
      expect(track.durationMs).toBe(0);
      expect(track.isDownloadable).toBe(false);
    });

    it('uses signed direct stream.url and fails over to working Audius content mirror when primary 404s', async () => {
      const signedPrimary =
        'https://dead-node.example.com/tracks/cidstream/cid123?signature=sig_ok';
      const track = mapAudiusTrack(
        {
          id: 'QV1m13',
          title: 'AIRBUS RIDDIM',
          duration: 125,
          stream: {
            url: signedPrimary,
            mirrors: ['https://v.monophonic.digital', 'https://val015.open-audio-validator.com'],
          },
        },
        'https://api.audius.co'
      );

      expect(track.streamUrl).toBe(signedPrimary);
      expect(
        buildAudiusMirrorCandidates(signedPrimary, ['https://v.monophonic.digital'])
      ).toEqual([
        signedPrimary,
        'https://v.monophonic.digital/tracks/cidstream/cid123?signature=sig_ok',
      ]);

      const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.startsWith('https://dead-node.example.com')) {
          return {
            ok: false,
            status: 404,
            headers: { get: () => 'application/json' },
            body: { cancel: jest.fn() },
          } as unknown as Response;
        }
        return {
          ok: true,
          status: 206,
          headers: { get: () => 'audio/mpeg' },
          body: { cancel: jest.fn() },
        } as unknown as Response;
      });

      try {
        const resolved = await audiusSourceProvider.getStreamUrl(track);
        expect(resolved).toBe(
          'https://v.monophonic.digital/tracks/cidstream/cid123?signature=sig_ok'
        );
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('Internet Archive mapper', () => {
    it('normalizes array creators and marks tracks downloadable', () => {
      const track = mapArchiveDoc({
        identifier: 'cc-jazz-01',
        title: 'Midnight Quartet',
        creator: ['Blue Note Ensemble', 'Archive'],
        year: '1962',
        licenseurl: 'https://creativecommons.org/licenses/by/4.0/',
      });

      expect(track.id).toBe('archive:cc-jazz-01');
      expect(track.artist).toBe('Blue Note Ensemble');
      expect(track.year).toBe(1962);
      expect(track.isDownloadable).toBe(true);
      expect(track.artworkUrl).toBe('https://archive.org/services/img/cc-jazz-01');
    });

    it('falls back cleanly when title or creator are missing and preserves subfolder slashes', () => {
      const track = mapArchiveDoc({ identifier: 'unknown-item' });
      expect(track.title).toBe('unknown-item');
      expect(track.artist).toBe('Internet Archive');
      expect(track.isDownloadable).toBe(true);
      expect(encodeArchiveFilePath('CD1/01 - Blue Note.mp3')).toBe('CD1/01%20-%20Blue%20Note.mp3');
    });
  });

  describe('Local filename parser & automatic MediaLibrary scanner', () => {
    it('parses Artist - Title and Artist - Album - Title filenames', () => {
      expect(parseFilenameMetadata('Miles Davis - Blue in Green.mp3')).toEqual({
        artist: 'Miles Davis',
        title: 'Blue in Green',
      });
      expect(parseFilenameMetadata('Daft Punk - Discovery - Harder Better.flac')).toEqual({
        artist: 'Daft Punk',
        album: 'Discovery',
        title: 'Harder Better',
      });
      expect(parseFilenameMetadata('VoiceMemo01.m4a')).toEqual({
        artist: 'Device Audio',
        title: 'VoiceMemo01',
      });
    });

    it('scans supported audio assets and skips unsupported extensions', async () => {
      const mockAssets = [
        {
          id: '101',
          getFilename: jest.fn(async () => 'Nujabes - Feather.mp3'),
          getDuration: jest.fn(async () => 176),
          getUri: jest.fn(async () => 'file:///music/feather.mp3'),
          getAlbums: jest.fn(async () => [{ getTitle: jest.fn(async () => 'Modal Soul') }]),
        },
        {
          id: '102',
          getFilename: jest.fn(async () => 'cover.jpg'),
          getDuration: jest.fn(async () => 0),
          getUri: jest.fn(async () => 'file:///music/cover.jpg'),
          getAlbums: jest.fn(async () => []),
        },
      ];

      (MediaLibrary.Query as unknown as jest.Mock).mockImplementationOnce(() => ({
        eq: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exe: jest.fn(async () => mockAssets),
      }));

      const res = await scanDeviceAudio(true);
      expect(res.permissionGranted).toBe(true);
      expect(res.newlyIndexedCount).toBe(1);
    });

    it('returns permissionGranted=false with message when permission denied', async () => {
      (MediaLibrary.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
      (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });

      const res = await scanDeviceAudio(true);
      expect(res.permissionGranted).toBe(false);
      expect(res.message).toMatch(/permission was denied/i);
    });
  });

  describe('HearThis.at mapper & provider', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('always prefers stream_url over HTML-gated download_url and heals stale /download/ URLs', async () => {
      const downloadable = mapHearThisTrack({
        id: '777',
        title: 'Deep House Set',
        duration: '360',
        genre: 'Deep House',
        downloadable: '1',
        download_url: 'https://hearthis.app/dj/deep-house/download/',
        stream_url: 'https://hearthis.app/dj/deep-house/listen/?s=abc',
        artwork_url: 'https://hearthis.at/art/777.jpg',
        user: { id: 'u1', username: 'DJ Horizon' },
      });
      expect(downloadable.id).toBe('hearthis:777');
      expect(downloadable.isDownloadable).toBe(true);
      expect(downloadable.streamUrl).toBe('https://hearthis.app/dj/deep-house/listen/?s=abc');
      expect(downloadable.durationMs).toBe(360000);

      const streamOnly = mapHearThisTrack({
        id: '778',
        title: 'Radio Rip',
        downloadable: 0,
        stream_url: 'https://hearthis.at/stream/778',
      });
      expect(streamOnly.isDownloadable).toBe(false);
      expect(streamOnly.streamUrl).toBe('https://hearthis.at/stream/778');

      // Heal previously cached track whose streamUrl pointed to HTML /download/
      global.fetch = jest.fn(async () => ({
        ok: true,
        text: async () =>
          JSON.stringify({
            id: '777',
            title: 'Deep House Set',
            stream_url: 'https://hearthis.app/dj/deep-house/listen/?s=fresh',
          }),
      })) as unknown as typeof fetch;

      const healed = await hearthisSourceProvider.getStreamUrl({
        ...downloadable,
        streamUrl: 'https://hearthis.app/dj/deep-house/download/',
      });
      expect(healed).toBe('https://hearthis.app/dj/deep-house/listen/?s=fresh');
    });

    it('searches HearThis.at search endpoint', async () => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        text: async () =>
          JSON.stringify([
            {
              id: '900',
              title: 'Ambient Mix',
              stream_url: 'https://hearthis.at/stream/900',
              user: { username: 'AmbientLab' },
            },
          ]),
      })) as unknown as typeof fetch;

      const results = await hearthisSourceProvider.search('ambient', 5);
      expect(results).toHaveLength(1);
      expect(results[0].sourceId).toBe('hearthis');
      expect(results[0].artist).toBe('AmbientLab');
    });
  });

  describe('Custom Audio API provider', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('silently skips search without throwing or fetching when customApiUrl is unset', async () => {
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;

      expect(customApiSourceProvider.isConfigured()).toBe(false);
      const tracks = await customApiSourceProvider.search('lofi');
      expect(tracks).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('maps search payloads and resolves /stream/{id} or direct streamUrl when configured', async () => {
      useSettingsStore.setState({
        settings: {
          ...DEFAULT_SETTINGS,
          customApiUrl: 'https://media.local/api/',
          customApiDownloadable: true,
        },
      });

      global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
          results: [
            { id: '42', title: 'Home Demo', artist: 'Me', duration: 95 },
            {
              id: '43',
              title: 'Direct FLV/MP3',
              streamUrl: 'https://cdn.local/audio/43.mp3',
              downloadable: false,
            },
          ],
        }),
      })) as unknown as typeof fetch;

      expect(customApiSourceProvider.isConfigured()).toBe(true);
      const tracks = await customApiSourceProvider.search('demo');
      expect(global.fetch).toHaveBeenCalledWith(
        'https://media.local/api/search?q=demo&limit=15',
        expect.objectContaining({ signal: expect.any(Object) })
      );
      expect(tracks).toHaveLength(2);
      expect(tracks[0].streamUrl).toBe('https://media.local/api/stream/42');
      expect(tracks[0].durationMs).toBe(95000);
      expect(tracks[0].isDownloadable).toBe(true);
      expect(tracks[1].streamUrl).toBe('https://cdn.local/audio/43.mp3');
      expect(tracks[1].isDownloadable).toBe(false);

      const fallbackMapped = mapCustomTrack({ id: '99' }, 'https://media.local/api', false);
      expect(fallbackMapped.isDownloadable).toBe(false);
      await expect(customApiSourceProvider.getStreamUrl(tracks[0])).resolves.toBe(
        'https://media.local/api/stream/42'
      );
      await expect(customApiSourceProvider.getStreamUrl(tracks[0], 'low')).resolves.toBe(
        'https://media.local/api/stream/42?quality=low'
      );
    });

    it('fetches /trending when configured and degrades gracefully on 404', async () => {
      useSettingsStore.setState({
        settings: {
          ...DEFAULT_SETTINGS,
          customApiUrl: 'https://media.local/api',
        },
      });

      global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
          results: [{ id: 'js_10', title: 'Trending Song', artist: 'Singer', duration: 200 }],
        }),
      })) as unknown as typeof fetch;

      const trending = await customApiSourceProvider.getTrending!(10);
      expect(trending).toHaveLength(1);
      expect(trending[0].id).toBe('custom:js_10');

      global.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
      await expect(customApiSourceProvider.getTrending!(10)).resolves.toEqual([]);
    });
  });

  describe('Quality, purity & track visibility filters', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('adjusts Jamendo audioformat for low quality and keeps Archive getStreamUrl pure', async () => {
      await expect(
        jamendoSourceProvider.getStreamUrl(
          {
            id: 'jamendo:1',
            sourceId: 'jamendo',
            sourceTrackId: '1',
            title: 'CC',
            artist: 'Art',
            durationMs: 1000,
            streamUrl: 'https://mp3d.jamendo.com/?trackid=1&format=mp32&audioformat=mp32',
            isDownloadable: true,
          },
          'low'
        )
      ).resolves.toContain('audioformat=mp31');

      global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({ files: [{ name: 'song.mp3', length: '123' }] }),
      })) as unknown as typeof fetch;

      const archiveTrack = mapArchiveDoc({ identifier: 'pure-item' });
      const resolved = await archiveSourceProvider.getStreamUrl(archiveTrack);
      expect(resolved).toBe('https://archive.org/download/pure-item/song.mp3');
      expect(archiveTrack.streamUrl).toBeUndefined();
      expect(archiveTrack.durationMs).toBe(0);
    });

    it('filters hidden, explicit, and legacy radio tracks cleanly', () => {
      const clean = mapArchiveDoc({ identifier: 'clean' });
      const explicitTrack = { ...mapArchiveDoc({ identifier: 'exp' }), explicit: true };
      const hidden = mapArchiveDoc({ identifier: 'hid' });
      const legacyRadio = { ...mapArchiveDoc({ identifier: 'rad' }), id: 'radio:rad', sourceId: 'radio' as const };

      expect(
        filterVisibleTracks([clean, explicitTrack, hidden, legacyRadio], {
          explicitContent: false,
          hiddenTrackIds: [hidden.id],
        }).map((t) => t.id)
      ).toEqual([clean.id]);
    });

    it('populates recommendedTracks in fetchDiscoveryFeed when favoriteGenres are provided', async () => {
      global.fetch = jest.fn(async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u.includes('api.audius.co')) {
          return { ok: true, json: async () => ({ data: ['https://discovery.audius.co'] }) };
        }
        if (u.includes('tracks/search') && u.includes('Synthwave')) {
          return {
            ok: true,
            json: async () => ({
              data: [{ id: 'rec-1', title: 'Neon Sunset', duration: 200, genre: 'Synthwave' }],
            }),
          };
        }
        return { ok: true, json: async () => ({ data: [], results: [], response: { docs: [] } }) };
      }) as unknown as typeof fetch;

      const feed = await fetchDiscoveryFeed({ favoriteGenres: ['Synthwave'] });
      expect(feed.recommendedTracks.some((t) => t.id === 'audius:rec-1')).toBe(true);
    });

    it('ranks exact matches and Custom Server results first in rankSearchResults', () => {
      const unrelatedAudius = {
        ...mapCustomTrack({ id: 'a1', title: '25 Sub 11.01', artist: 'Kara Hasan' }, 'https://x', false),
        id: 'audius:a1',
        sourceId: 'audius' as const,
      };
      const exactAudius = {
        ...unrelatedAudius,
        id: 'audius:a2',
        title: 'Khasara',
        artist: 'Other Artist',
      };
      const exactCustom = mapCustomTrack(
        { id: 'c1', title: 'Khasara', artist: 'Abdul Hannan' },
        'https://media.local/api',
        true
      );

      const ranked = rankSearchResults([unrelatedAudius, exactAudius, exactCustom], 'Khasara');
      expect(ranked.map((t) => t.id)).toEqual(['custom:c1', 'audius:a2', 'audius:a1']);
    });
  });
});

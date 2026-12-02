import { parseMusifyBackup } from '@/services/storage/backup';
import {
  safeJsonParse,
  sanitizeAppSettings,
  sanitizeCustomApiBaseUrl,
  sanitizeHttpUrl,
  sanitizeImportedTrack,
  sanitizeMediaUri,
  setBoundedCache,
} from '@/utils/security';

describe('Security & input sanitization utilities', () => {
  it('blocks dangerous URL schemes, embedded credentials, and control characters', () => {
    expect(sanitizeHttpUrl('https://api.audius.co/v1/tracks')).toBe(
      'https://api.audius.co/v1/tracks'
    );
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpUrl('file:///etc/passwd')).toBeUndefined();
    expect(sanitizeHttpUrl('https://user:secret@evil.example.com/stream')).toBeUndefined();
    expect(sanitizeHttpUrl('http://insecure.example.com/a.mp3', { httpsOnly: true })).toBeUndefined();
  });

  it('validates custom server base URLs strictly', () => {
    expect(sanitizeCustomApiBaseUrl('  https://music.example.com/api///  ')).toBe(
      'https://music.example.com/api'
    );
    expect(sanitizeCustomApiBaseUrl('')).toBe('');
    expect(sanitizeCustomApiBaseUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeCustomApiBaseUrl('https://music.example.com?token=leak')).toBeNull();
    expect(sanitizeCustomApiBaseUrl('https://admin:pass@music.example.com')).toBeNull();
  });

  it('allows safe local & raster data image URIs while blocking SVG/HTML data XSS', () => {
    expect(sanitizeMediaUri('file:///data/user/0/track.mp3', { allowLocal: true })).toBe(
      'file:///data/user/0/track.mp3'
    );
    expect(sanitizeMediaUri('file:///data/user/0/track.mp3', { allowLocal: false })).toBeUndefined();
    expect(
      sanitizeMediaUri('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA', { allowLocal: true })
    ).toBe('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA');
    expect(
      sanitizeMediaUri('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj4=', {
        allowLocal: true,
      })
    ).toBeUndefined();
  });

  it('strips prototype pollution keys and enforces size limits in safeJsonParse', () => {
    const malicious = '{"app":"Musify","__proto__":{"polluted":true},"nested":{"constructor":123}}';
    const parsed = safeJsonParse<Record<string, unknown>>(malicious);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect(() => safeJsonParse('{"a":1}', 3)).toThrow(/maximum allowed size/i);
  });

  it('sanitizes malicious backup payloads (local URI injection, invalid settings, local source spoofing)', () => {
    const craftedBackup = JSON.stringify({
      version: 1,
      app: 'Musify',
      exportedAt: 1700000000000,
      profile: {
        name: 'Safe\u0000User',
        avatarUri: 'javascript:alert(1)',
      },
      settings: {
        themeMode: 'invalid-theme',
        maxDownloadStorageMb: -9999,
        customApiUrl: 'javascript:evil()',
        audioQuality: 'lossless',
        injectedKey: 'should-be-dropped',
      },
      playlists: [
        {
          id: 'pl-1',
          name: 'Clean Playlist',
          owner: 'Me',
          trackIds: ['audius:ok-1', 12345, ''],
          artworkUrl: 'javascript:alert(1)',
          createdAt: 100,
          updatedAt: 100,
        },
      ],
      likedTrackIds: ['audius:ok-1'],
      followedArtists: ['Valid Artist'],
      hiddenTrackIds: [],
      tracks: [
        {
          id: 'local:spoofed',
          sourceId: 'local',
          sourceTrackId: 'spoofed',
          title: 'Spoofed Local File',
          artist: 'Attacker',
          localUri: 'file:///C:/Windows/System32/drivers/etc/hosts',
        },
        {
          id: 'audius:ok-1',
          sourceId: 'audius',
          sourceTrackId: 'ok-1',
          title: 'Legit Track',
          artist: 'Real Artist',
          streamUrl: 'https://discovery.audius.co/v1/tracks/ok-1/stream',
          artworkUrl: 'javascript:bad()',
          localUri: 'file:///attempt/to/inject.mp3',
          dominantColor: 'expression(alert(1))',
        },
      ],
    });

    const parsed = parseMusifyBackup(craftedBackup);
    expect(parsed.profile.name).toBe('SafeUser');
    expect(parsed.profile.avatarUri).toBeUndefined();
    expect(parsed.settings).toEqual({
      maxDownloadStorageMb: 128,
      audioQuality: 'lossless',
    });
    expect(parsed.playlists[0].trackIds).toEqual(['audius:ok-1']);
    expect(parsed.playlists[0].artworkUrl).toBeUndefined();

    // Local spoofed track rejected; legit track stripped of localUri, bad artworkUrl, and bad color
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].id).toBe('audius:ok-1');
    expect(parsed.tracks[0].localUri).toBeUndefined();
    expect(parsed.tracks[0].artworkUrl).toBeUndefined();
    expect(parsed.tracks[0].dominantColor).toBeUndefined();
  });

  it('clamps settings values and evicts oldest entries in bounded caches', () => {
    expect(sanitizeAppSettings({ maxDownloadStorageMb: 9999999 }).maxDownloadStorageMb).toBe(65536);
    expect(sanitizeImportedTrack({ id: 'x', title: 'y', sourceId: 'seeded' })).toBeNull();

    const cache = new Map<string, number>();
    setBoundedCache(cache, 'a', 1, 2);
    setBoundedCache(cache, 'b', 2, 2);
    setBoundedCache(cache, 'c', 3, 2);
    expect(Array.from(cache.keys())).toEqual(['b', 'c']);
  });
});

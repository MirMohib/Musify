import {
  __getQueuedAnalyticsForTests,
  __resetAnalyticsForTests,
  flushAnalytics,
  logError,
  logHealth,
  logPlay,
  logSearch,
} from '@/services/analytics/eventLogger';
import { customApiSourceProvider } from '@/services/sources/customApiSource';
import { isTrackDownloadable, searchAllSources } from '@/services/sources/sourceRegistry';
import { DEFAULT_SETTINGS } from '@/services/storage/database';
import {
  DEFAULT_REMOTE_CONFIG,
  sanitizeRemoteConfig,
  useRemoteConfigStore,
} from '@/store/useRemoteConfigStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { validateAppConfig } = require('../../admin-dashboard/api/_config.js');

const remoteTrack: Track = {
  id: 'custom:js_1',
  sourceId: 'custom',
  sourceTrackId: 'js_1',
  title: 'Ishq',
  artist: 'Faheem Abdullah',
  durationMs: 224000,
  isDownloadable: true,
  streamUrl: 'https://api.example.com/stream/js_1',
};

describe('remote app config', () => {
  afterEach(() => {
    useRemoteConfigStore.setState({ config: DEFAULT_REMOTE_CONFIG });
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
  });

  it('falls back to safe defaults for garbage input', () => {
    expect(sanitizeRemoteConfig(null)).toEqual(DEFAULT_REMOTE_CONFIG);
    expect(sanitizeRemoteConfig('nope')).toEqual(DEFAULT_REMOTE_CONFIG);
    const cfg = sanitizeRemoteConfig({
      musicApiUrl: 'javascript:alert(1)',
      disabledSources: ['audius', 'local', 'evil', 'audius'],
      downloadsEnabled: 'no',
      announcement: { enabled: true, title: '', message: '' },
      featured: { enabled: true, query: '   ' },
    });
    expect(cfg.musicApiUrl).toBe('');
    expect(cfg.disabledSources).toEqual(['audius']);
    expect(cfg.downloadsEnabled).toBe(true);
    expect(cfg.announcement.enabled).toBe(false);
    expect(cfg.featured.enabled).toBe(false);
  });

  it('rejects non-https music API URLs and link URLs', () => {
    const cfg = sanitizeRemoteConfig({
      musicApiUrl: 'http://insecure.example.com',
      announcement: { enabled: true, title: 'Hi', linkUrl: 'http://x.com' },
    });
    expect(cfg.musicApiUrl).toBe('');
    expect(cfg.announcement.linkUrl).toBeNull();
    expect(cfg.announcement.enabled).toBe(true);
  });

  it('uses the dashboard music API when the user has not set their own server', async () => {
    useRemoteConfigStore.setState({
      config: sanitizeRemoteConfig({ musicApiUrl: 'https://music.example.com/' }),
    });
    expect(customApiSourceProvider.isConfigured()).toBe(true);

    const fetchSpy = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ id: 'js_9', title: 'Remote' }] }),
    });
    const originalFetch = global.fetch;
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const tracks = await customApiSourceProvider.search('remote');
      expect(tracks[0].title).toBe('Remote');
      expect(String(fetchSpy.mock.calls[0][0])).toContain('https://music.example.com/search?q=remote');

      // The user's own server always wins.
      useSettingsStore.setState({
        settings: { ...DEFAULT_SETTINGS, customApiUrl: 'https://mine.example.com' },
      });
      await customApiSourceProvider.search('remote');
      expect(String(fetchSpy.mock.calls[1][0])).toContain('https://mine.example.com/search');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('hides disabled sources from search and blocks new downloads when turned off', async () => {
    useRemoteConfigStore.setState({
      config: sanitizeRemoteConfig({
        musicApiUrl: 'https://music.example.com',
        disabledSources: ['custom'],
        downloadsEnabled: false,
      }),
    });
    const fetchSpy = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    const originalFetch = global.fetch;
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      await searchAllSources('x', false, 'custom');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
    expect(isTrackDownloadable(remoteTrack)).toBe(false);
  });
});

describe('analytics event logger', () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;

  beforeEach(() => {
    jest.useFakeTimers();
    (global as { __DEV__?: boolean }).__DEV__ = false;
    __resetAnalyticsForTests();
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, offlineOnly: false } });
  });

  afterEach(() => {
    jest.useRealTimers();
    (global as { __DEV__?: boolean }).__DEV__ = originalDev;
    __resetAnalyticsForTests();
  });

  it('queues plays for online sources only and never includes user identity', () => {
    logPlay(remoteTrack);
    logPlay({ ...remoteTrack, id: 'local:1', sourceId: 'local' });
    const queued = __getQueuedAnalyticsForTests();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toEqual({
      type: 'play',
      key: 'custom:js_1',
      title: 'Ishq',
      artist: 'Faheem Abdullah',
      source: 'custom',
    });
    expect(JSON.stringify(queued)).not.toMatch(/email|user|device/i);
  });

  it('only records the search term the user settles on', () => {
    logSearch('i', 3);
    logSearch('is', 5);
    logSearch('ishq', 9);
    expect(__getQueuedAnalyticsForTests()).toHaveLength(0);
    jest.advanceTimersByTime(3000);
    const queued = __getQueuedAnalyticsForTests();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toEqual({ type: 'search', query: 'ishq', results: 9 });
  });

  it('dedupes repeated errors and skips everything in offline-only mode', () => {
    const boom = new Error('boom');
    logError(boom);
    logError(boom);
    logHealth('custom', 'stream_fail');
    expect(__getQueuedAnalyticsForTests().filter((e) => e.type === 'error')).toHaveLength(1);

    __resetAnalyticsForTests();
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, offlineOnly: true } });
    logPlay(remoteTrack);
    logError(new Error('offline'));
    expect(__getQueuedAnalyticsForTests()).toHaveLength(0);
  });

  it('sends batches to the log_musify_events RPC', async () => {
    const fetchSpy = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    const originalFetch = global.fetch;
    global.fetch = fetchSpy as unknown as typeof fetch;
    try {
      logPlay(remoteTrack);
      logHealth('custom', 'stream_ok');
      await flushAnalytics();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(String(url)).toContain('/rest/v1/rpc/log_musify_events');
      expect(JSON.parse(init.body).p_events).toHaveLength(2);
      expect(__getQueuedAnalyticsForTests()).toHaveLength(0);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe('admin dashboard config validation', () => {
  it('accepts a valid config and normalizes it', () => {
    const { config, error } = validateAppConfig({
      musicApiUrl: 'https://music.example.com/',
      disabledSources: ['audius', 'nope'],
      announcement: { enabled: true, title: 'Hello', level: 'weird' },
      featured: { enabled: true, query: 'qawwali', source: 'custom' },
    });
    expect(error).toBeUndefined();
    expect(config.musicApiUrl).toBe('https://music.example.com');
    expect(config.disabledSources).toEqual(['audius']);
    expect(config.announcement.level).toBe('info');
    expect(config.announcement.id).toMatch(/^a\d+$/);
    expect(config.featured.source).toBe('custom');
    expect(config.downloadsEnabled).toBe(true);
  });

  it('rejects insecure or incomplete settings with a clear message', () => {
    expect(validateAppConfig({ musicApiUrl: 'http://x.com' }).error).toMatch(/https/);
    expect(validateAppConfig({ announcement: { linkUrl: 'ftp://x' } }).error).toMatch(/https/);
    expect(validateAppConfig({ featured: { enabled: true, query: '' } }).error).toMatch(/query/);
    expect(validateAppConfig({ announcement: { enabled: true } }).error).toMatch(/title or a message/);
  });
});

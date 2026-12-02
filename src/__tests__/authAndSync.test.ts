import { buildMusifyBackupPayload } from '@/services/storage/backup';
import * as db from '@/services/storage/database';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { Track } from '@/types/music';

const SAMPLE_TRACK: Track = {
  id: 'audius:cloud-1',
  sourceId: 'audius',
  sourceTrackId: 'cloud-1',
  title: 'Cloud Horizon',
  artist: 'Synth Wave',
  durationMs: 210000,
  streamUrl: 'https://v.monophonic.digital/tracks/cidstream/cloud-1',
  isDownloadable: true,
};

describe('Supabase Auth & Dual-Layer Cloud Sync', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      session: null,
      user: null,
      isHydrated: true,
      isSyncing: false,
      lastSyncedAt: null,
      syncStorageMode: null,
      syncError: null,
    });
    useSettingsStore.setState({
      settings: { ...db.DEFAULT_SETTINGS },
      profile: { ...db.DEFAULT_PROFILE, name: 'Guest', isGuest: true, onboarded: false },
      isHydrated: true,
    });
    useLibraryStore.setState({
      tracksById: {},
      playlists: [],
      likedTrackIds: ['audius:local-like-1'],
      followedArtists: ['Local Favorite'],
      hiddenTrackIds: [],
      recentlyPlayedIds: [],
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('handles signup requiring email confirmation when mailer_autoconfirm is disabled', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          id: 'user-pending-1',
          email: 'mohib@example.com',
          user_metadata: { display_name: 'Mir Mohib' },
        }),
    })) as unknown as typeof fetch;

    const outcome = await useAuthStore
      .getState()
      .signUp('mohib@example.com', 'secret123', 'Mir Mohib');

    expect(outcome.confirmationRequired).toBe(true);
    expect(useAuthStore.getState().session).toBeNull();
    expect(useSettingsStore.getState().profile.name).toBe('Mir Mohib');
  });

  it('signs in, merges cloud library with local guest likes/follows via Postgres table, and signs out cleanly', async () => {
    const remoteBackup = buildMusifyBackupPayload();
    remoteBackup.likedTrackIds = [SAMPLE_TRACK.id];
    remoteBackup.followedArtists = ['Cloud Artist'];
    remoteBackup.tracks = [SAMPLE_TRACK];
    remoteBackup.playlists = [
      {
        id: 'pl-cloud-1',
        name: 'Cloud Mix',
        owner: 'Mir Mohib',
        trackIds: [SAMPLE_TRACK.id],
        createdAt: 500,
        updatedAt: 500,
      },
    ];

    let upsertedBody: Record<string, unknown> | null = null;

    global.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('/auth/v1/token?grant_type=password')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              access_token: 'tok-access-1',
              refresh_token: 'tok-refresh-1',
              expires_in: 3600,
              user: {
                id: 'uid-123',
                email: 'mohib@example.com',
                user_metadata: { display_name: 'Mir Mohib' },
              },
            }),
        } as unknown as Response;
      }

      if (url.includes('/rest/v1/musify_user_state') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([{ user_id: 'uid-123', payload: remoteBackup }]),
        } as unknown as Response;
      }

      if (url.includes('/rest/v1/musify_user_state') && method === 'POST') {
        upsertedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return {
          ok: true,
          status: 201,
          text: async () => '',
        } as unknown as Response;
      }

      return {
        ok: true,
        status: 200,
        text: async () => '{}',
      } as unknown as Response;
    }) as unknown as typeof fetch;

    await useAuthStore.getState().signIn('mohib@example.com', 'secret123');

    expect(useAuthStore.getState().user?.email).toBe('mohib@example.com');
    expect(useAuthStore.getState().syncStorageMode).toBe('table');
    expect(useSettingsStore.getState().profile.isGuest).toBe(false);
    expect(useSettingsStore.getState().profile.onboarded).toBe(true);

    // Local guest likes & followed artists merged with cloud data!
    expect(useLibraryStore.getState().likedTrackIds).toEqual(
      expect.arrayContaining(['audius:local-like-1', SAMPLE_TRACK.id])
    );
    expect(useLibraryStore.getState().followedArtists).toEqual(
      expect.arrayContaining(['Local Favorite', 'Cloud Artist'])
    );
    expect(useLibraryStore.getState().playlists).toHaveLength(1);
    expect(useLibraryStore.getState().playlists[0].name).toBe('Cloud Mix');
    expect(upsertedBody).not.toBeNull();

    await useAuthStore.getState().signOut();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useSettingsStore.getState().profile.isGuest).toBe(true);
  });

  it('automatically falls back to auth user_metadata when musify_user_state table is not created yet', async () => {
    let savedMetadata: Record<string, unknown> | null = null;

    global.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('/auth/v1/token?grant_type=password')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              access_token: 'tok-meta-1',
              refresh_token: 'tok-refresh-meta',
              expires_in: 3600,
              user: {
                id: 'uid-meta',
                email: 'fallback@example.com',
                user_metadata: { display_name: 'Fallback User' },
              },
            }),
        } as unknown as Response;
      }

      if (url.includes('/rest/v1/musify_user_state')) {
        return {
          ok: false,
          status: 404,
          text: async () => JSON.stringify({ code: 'PGRST205', message: 'Table not found' }),
        } as unknown as Response;
      }

      if (url.includes('/auth/v1/user') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              id: 'uid-meta',
              email: 'fallback@example.com',
              user_metadata: { display_name: 'Fallback User' },
            }),
        } as unknown as Response;
      }

      if (url.includes('/auth/v1/user') && method === 'PUT') {
        savedMetadata = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              id: 'uid-meta',
              email: 'fallback@example.com',
              user_metadata: (savedMetadata?.data as Record<string, unknown>) ?? {},
            }),
        } as unknown as Response;
      }

      return { ok: true, status: 200, text: async () => '{}' } as unknown as Response;
    }) as unknown as typeof fetch;

    await useAuthStore.getState().signIn('fallback@example.com', 'secret123');

    expect(useAuthStore.getState().syncStorageMode).toBe('metadata');
    expect(savedMetadata).not.toBeNull();
    expect(
      ((savedMetadata as unknown as { data?: Record<string, unknown> })?.data ?? {}).musify_sync_v1
    ).toBeDefined();
  });
});

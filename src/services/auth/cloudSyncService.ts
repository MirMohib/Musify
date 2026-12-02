/**
 * Dual-layer Supabase Cloud Library Sync for Musify.
 * - Primary: `public.musify_user_state` Postgres JSONB table (protected by RLS `auth.uid() = user_id`).
 * - Automatic Fallback: `auth.users.user_metadata.musify_sync_v1` so cross-device sync works
 *   100% out-of-the-box even before running `supabase/schema.sql`.
 */

import {
  fetchAuthenticatedUser,
  supabaseFetch,
  updateAuthenticatedUserMetadata,
  type SupabaseSession,
} from '@/services/auth/supabaseAuthService';
import {
  applyMusifyBackupData,
  buildMusifyBackupPayload,
  parseMusifyBackup,
  type MusifyBackupPayload,
} from '@/services/storage/backup';
import { useSettingsStore } from '@/store/useSettingsStore';
import { sanitizeHttpUrl } from '@/utils/security';

const METADATA_SYNC_KEY = 'musify_sync_v1';
const MAX_METADATA_TRACKS = 120;

interface PostgresStateRow {
  user_id: string;
  email?: string | null;
  display_name?: string | null;
  payload: unknown;
  updated_at?: string;
}

export interface CloudSyncResult {
  syncedAt: number;
  storageMode: 'table' | 'metadata';
  mergedPlaylists: number;
  mergedLikes: number;
}

function buildCompactMetadataBackup(full: MusifyBackupPayload): MusifyBackupPayload {
  return {
    ...full,
    tracks: full.tracks.slice(0, MAX_METADATA_TRACKS),
  };
}

async function readFromPostgresTable(
  session: SupabaseSession
): Promise<{ status: 'found' | 'empty' | 'missing_table'; payload: MusifyBackupPayload | null }> {
  try {
    const encodedUid = encodeURIComponent(session.user.id);
    const res = await supabaseFetch(
      `/rest/v1/musify_user_state?user_id=eq.${encodedUid}&select=payload,updated_at`,
      {
        method: 'GET',
        accessToken: session.accessToken,
      }
    );

    if (res.status === 404) {
      return { status: 'missing_table', payload: null };
    }

    const text = await res.text();
    if (!res.ok) {
      if (/musify_user_state|PGRST205|42P01|relation .* does not exist/i.test(text)) {
        return { status: 'missing_table', payload: null };
      }
      return { status: 'empty', payload: null };
    }

    if (!text.trim()) return { status: 'empty', payload: null };
    const rows = JSON.parse(text) as PostgresStateRow[];
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.payload) {
      return { status: 'empty', payload: null };
    }

    const rawJson =
      typeof rows[0].payload === 'string'
        ? rows[0].payload
        : JSON.stringify(rows[0].payload);
    return {
      status: 'found',
      payload: parseMusifyBackup(rawJson),
    };
  } catch {
    return { status: 'empty', payload: null };
  }
}

async function writeToPostgresTable(
  session: SupabaseSession,
  payload: MusifyBackupPayload
): Promise<boolean> {
  try {
    const displayName = useSettingsStore.getState().profile.name || '';
    const res = await supabaseFetch('/rest/v1/musify_user_state?on_conflict=user_id', {
      method: 'POST',
      accessToken: session.accessToken,
      extraHeaders: {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: {
        user_id: session.user.id,
        email: session.user.email,
        display_name: displayName,
        payload,
        updated_at: new Date().toISOString(),
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function readFromUserMetadata(session: SupabaseSession): Promise<MusifyBackupPayload | null> {
  try {
    const freshUser = await fetchAuthenticatedUser(session.accessToken);
    const meta = freshUser?.userMetadata ?? session.user.userMetadata;
    const rawSync = meta?.[METADATA_SYNC_KEY];
    if (!rawSync) return null;
    const rawJson = typeof rawSync === 'string' ? rawSync : JSON.stringify(rawSync);
    return parseMusifyBackup(rawJson);
  } catch {
    return null;
  }
}

async function writeToUserMetadata(
  session: SupabaseSession,
  payload: MusifyBackupPayload
): Promise<void> {
  const displayName = useSettingsStore.getState().profile.name || '';
  const compact = buildCompactMetadataBackup(payload);
  await updateAuthenticatedUserMetadata(session.accessToken, {
    display_name: displayName,
    [METADATA_SYNC_KEY]: compact,
  });
}

/**
 * Pulls remote cloud library for the authenticated user, merges with local playlists/likes/follows,
 * and pushes the unified snapshot back to Supabase.
 */
export async function syncLibraryWithCloud(session: SupabaseSession): Promise<CloudSyncResult> {
  let mergedPlaylists = 0;
  let mergedLikes = 0;

  // Apply account email & cloud/OAuth display_name + Google avatar onto local profile
  const currentProfile = useSettingsStore.getState().profile;
  const userMeta = session.user.userMetadata ?? {};
  const metaDisplayName = [userMeta.display_name, userMeta.full_name, userMeta.name]
    .find((v): v is string => typeof v === 'string' && v.trim().length > 0)
    ?.trim();
  const googleAvatarUrl = sanitizeHttpUrl(userMeta.avatar_url ?? userMeta.picture);
  const fallbackEmailPrefix = session.user.email.split('@')[0] || 'Listener';
  const resolvedName =
    metaDisplayName ||
    (currentProfile.name &&
    currentProfile.name !== 'Guest' &&
    currentProfile.name !== 'Listener'
      ? currentProfile.name
      : fallbackEmailPrefix);

  await useSettingsStore.getState().completeOnboarding({
    name: resolvedName,
    email: session.user.email,
    avatarUri: currentProfile.avatarUri || googleAvatarUrl,
    isGuest: false,
  });

  // 1. Pull remote snapshot (try dedicated Postgres table first, then auth user_metadata)
  const pgRead = await readFromPostgresTable(session);
  let remotePayload = pgRead.payload;

  if (!remotePayload) {
    remotePayload = await readFromUserMetadata(session);
  }

  // 2. Merge remote snapshot into local stores cleanly
  if (remotePayload) {
    // Keep account identity intact when applying remote backup
    remotePayload.profile = {
      ...remotePayload.profile,
      name: remotePayload.profile.name || resolvedName,
      email: session.user.email,
      isGuest: false,
    };
    const stats = await applyMusifyBackupData(remotePayload);
    mergedPlaylists = stats.playlistsImported;
    mergedLikes = stats.likedImported;
  }

  // 3. Push unified snapshot back up to cloud
  const unified = buildMusifyBackupPayload();
  unified.profile = {
    ...unified.profile,
    email: session.user.email,
    isGuest: false,
  };

  if (pgRead.status !== 'missing_table') {
    const wroteTable = await writeToPostgresTable(session, unified);
    if (wroteTable) {
      // Keep lightweight display_name updated on Auth user too
      void updateAuthenticatedUserMetadata(session.accessToken, {
        display_name: useSettingsStore.getState().profile.name,
      });
      return {
        syncedAt: Date.now(),
        storageMode: 'table',
        mergedPlaylists,
        mergedLikes,
      };
    }
  }

  await writeToUserMetadata(session, unified);
  return {
    syncedAt: Date.now(),
    storageMode: 'metadata',
    mergedPlaylists,
    mergedLikes,
  };
}

/**
 * Pushes local library & settings changes to Supabase without overwriting newer local edits.
 */
export async function pushLocalLibraryToCloud(session: SupabaseSession): Promise<'table' | 'metadata'> {
  const payload = buildMusifyBackupPayload();
  payload.profile = {
    ...payload.profile,
    email: session.user.email,
    isGuest: false,
  };

  const wroteTable = await writeToPostgresTable(session, payload);
  if (wroteTable) {
    return 'table';
  }

  await writeToUserMetadata(session, payload);
  return 'metadata';
}

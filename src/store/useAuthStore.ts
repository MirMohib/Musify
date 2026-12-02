import { create } from 'zustand';

import {
  pushLocalLibraryToCloud,
  syncLibraryWithCloud,
} from '@/services/auth/cloudSyncService';
import {
  cancelPendingGoogleSignIn,
  consumePendingWebOAuthRedirect,
  signInWithGoogleOAuth,
} from '@/services/auth/googleOAuthService';
import {
  refreshSupabaseSession,
  requestPasswordResetEmail,
  resendSignupConfirmation,
  sendEmailOtpCode,
  signInWithEmailPassword,
  signOutSupabaseSession,
  signUpWithEmailPassword,
  verifyEmailOtpCode,
  type SupabaseSession,
  type SupabaseUser,
} from '@/services/auth/supabaseAuthService';
import { getKvJson, setKvJson } from '@/services/storage/database';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useSettingsStore } from '@/store/useSettingsStore';

const AUTH_SESSION_KV_KEY = 'musify_auth_session_v1';
const PUSH_DEBOUNCE_MS = 1800;

interface AuthState {
  session: SupabaseSession | null;
  user: SupabaseUser | null;
  isHydrated: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  syncStorageMode: 'table' | 'metadata' | null;
  syncError: string | null;

  hydrate: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<boolean>;
  cancelGoogleSignIn: () => void;
  completeWebOAuthRedirect: (url: string) => Promise<boolean>;
  signUp: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ confirmationRequired: boolean }>;
  sendOtp: (email: string) => Promise<void>;
  verifyOtp: (
    email: string,
    token: string,
    type?: 'email' | 'signup'
  ) => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  syncNow: () => Promise<void>;
  signOut: () => Promise<void>;
}

let watchersRegistered = false;
let applyingRemoteSync = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let lastLibrarySignature = '';

function computeLibrarySignature(): string {
  const lib = useLibraryStore.getState();
  const { settings, profile } = useSettingsStore.getState();
  return JSON.stringify({
    pl: lib.playlists.map((p) => [p.id, p.name, p.updatedAt, p.trackIds.length]),
    lk: lib.likedTrackIds,
    fa: lib.followedArtists,
    hd: lib.hiddenTrackIds,
    pn: profile.name,
    pa: profile.favoriteArtists,
    pp: profile.favoritePodcasts,
    st: [
      settings.themeMode,
      settings.audioQuality,
      settings.downloadQuality,
      settings.autoplaySimilar,
      settings.explicitContent,
      settings.customApiUrl,
      settings.customApiDownloadable,
    ],
  });
}

function isValidStoredSession(raw: unknown): raw is SupabaseSession {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.accessToken === 'string' &&
    obj.accessToken.length > 0 &&
    typeof obj.refreshToken === 'string' &&
    obj.refreshToken.length > 0 &&
    typeof obj.expiresAt === 'number' &&
    Boolean(obj.user && typeof (obj.user as { id?: unknown }).id === 'string')
  );
}

export const useAuthStore = create<AuthState>((set, get) => {
  const persistSession = async (next: SupabaseSession | null) => {
    set({
      session: next,
      user: next?.user ?? null,
    });
    await setKvJson(AUTH_SESSION_KV_KEY, next);
  };

  const ensureValidSession = async (): Promise<SupabaseSession | null> => {
    const current = get().session;
    if (!current) return null;

    if (current.expiresAt - Date.now() > 90_000) {
      return current;
    }

    try {
      const refreshed = await refreshSupabaseSession(current.refreshToken);
      await persistSession(refreshed);
      return refreshed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/invalid|expired|revoked|not found/i.test(msg)) {
        await persistSession(null);
        return null;
      }
      return current;
    }
  };

  const scheduleBackgroundPush = () => {
    if (applyingRemoteSync) return;
    const { session } = get();
    if (!session) return;
    if (useSettingsStore.getState().settings.offlineOnly) return;

    const sig = computeLibrarySignature();
    if (sig === lastLibrarySignature) return;
    lastLibrarySignature = sig;

    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      pushTimer = null;
      const valid = await ensureValidSession();
      if (!valid || useSettingsStore.getState().settings.offlineOnly) return;
      try {
        set({ isSyncing: true, syncError: null });
        const mode = await pushLocalLibraryToCloud(valid);
        set({
          isSyncing: false,
          lastSyncedAt: Date.now(),
          syncStorageMode: mode,
          syncError: null,
        });
      } catch (err) {
        set({
          isSyncing: false,
          syncError: err instanceof Error ? err.message : 'Cloud sync paused.',
        });
      }
    }, PUSH_DEBOUNCE_MS);
  };

  const registerAutoSyncWatchers = () => {
    if (watchersRegistered) return;
    watchersRegistered = true;
    lastLibrarySignature = computeLibrarySignature();
    useLibraryStore.subscribe(() => {
      scheduleBackgroundPush();
    });
    useSettingsStore.subscribe(() => {
      scheduleBackgroundPush();
    });
  };

  const establishSessionAndSync = async (nextSession: SupabaseSession) => {
    await persistSession(nextSession);
    registerAutoSyncWatchers();
    await get().syncNow();
    if (!useSettingsStore.getState().settings.offlineOnly) {
      useLibraryStore.getState().refreshDiscovery().catch(() => {});
    }
  };

  return {
    session: null,
    user: null,
    isHydrated: false,
    isSyncing: false,
    lastSyncedAt: null,
    syncStorageMode: null,
    syncError: null,

    hydrate: async () => {
      registerAutoSyncWatchers();
      const saved = await getKvJson<unknown>(AUTH_SESSION_KV_KEY).catch(() => null);
      if (isValidStoredSession(saved)) {
        set({ session: saved, user: saved.user, isHydrated: true });
        if (!useSettingsStore.getState().settings.offlineOnly) {
          void get().syncNow().catch(() => {});
        }
      } else {
        set({ session: null, user: null, isHydrated: true });
      }
    },

    signIn: async (email, password) => {
      const nextSession = await signInWithEmailPassword(email, password);
      await establishSessionAndSync(nextSession);
    },

    signInWithGoogle: async () => {
      const nextSession = await signInWithGoogleOAuth();
      if (!nextSession) return false;
      await establishSessionAndSync(nextSession);
      return true;
    },

    cancelGoogleSignIn: () => {
      cancelPendingGoogleSignIn();
    },

    completeWebOAuthRedirect: async (url) => {
      const nextSession = await consumePendingWebOAuthRedirect(url);
      if (!nextSession) return false;
      await establishSessionAndSync(nextSession);
      return true;
    },

    signUp: async (email, password, displayName) => {
      const outcome = await signUpWithEmailPassword(email, password, displayName);
      if (displayName.trim()) {
        await useSettingsStore.getState().updateProfile({
          name: displayName.trim(),
          email: email.trim().toLowerCase(),
        });
      }
      if (outcome.session) {
        await establishSessionAndSync(outcome.session);
        return { confirmationRequired: false };
      }
      return { confirmationRequired: true };
    },

    sendOtp: async (email) => {
      await sendEmailOtpCode(email);
    },

    verifyOtp: async (email, token, type = 'email') => {
      const nextSession = await verifyEmailOtpCode(email, token, type);
      await establishSessionAndSync(nextSession);
    },

    resendConfirmation: async (email) => {
      await resendSignupConfirmation(email);
    },

    resetPassword: async (email) => {
      await requestPasswordResetEmail(email);
    },

    syncNow: async () => {
      if (useSettingsStore.getState().settings.offlineOnly) return;
      const valid = await ensureValidSession();
      if (!valid) return;

      applyingRemoteSync = true;
      set({ isSyncing: true, syncError: null });
      try {
        const res = await syncLibraryWithCloud(valid);
        lastLibrarySignature = computeLibrarySignature();
        set({
          isSyncing: false,
          lastSyncedAt: res.syncedAt,
          syncStorageMode: res.storageMode,
          syncError: null,
        });
      } catch (err) {
        set({
          isSyncing: false,
          syncError: err instanceof Error ? err.message : 'Unable to sync right now.',
        });
      } finally {
        applyingRemoteSync = false;
      }
    },

    signOut: async () => {
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
      }
      const prev = get().session;
      await persistSession(null);
      set({
        isSyncing: false,
        lastSyncedAt: null,
        syncStorageMode: null,
        syncError: null,
      });
      await useSettingsStore.getState().updateProfile({
        email: '',
        isGuest: true,
      });
      if (prev?.accessToken) {
        await signOutSupabaseSession(prev.accessToken);
      }
    },
  };
});

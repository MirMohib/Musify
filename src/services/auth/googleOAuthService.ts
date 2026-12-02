/**
 * Cross-platform Google Sign-In for Musify (100% Direct OTA compatible):
 * - Mobile (Android & iOS): `expo-web-browser` `openAuthSessionAsync` + `musify://auth` deep link + PKCE.
 * - Desktop (Electron Windows & macOS): Opens system browser via `window.open` (`shell.openExternal`),
 *   relays the one-time PKCE authorization code back into the Electron window over an ephemeral
 *   Supabase Realtime Broadcast channel, and exchanges it locally with `codeVerifier`.
 * - Browser Web: Standard same-tab OAuth PKCE redirect.
 */

import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import {
  createPkcePair,
  generateRandomHex,
} from '@/services/auth/pkceUtils';
import {
  fetchAuthenticatedUser,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  supabaseFetch,
  type SupabaseSession,
} from '@/services/auth/supabaseAuthService';

const MOBILE_REDIRECT_URI = 'musify://auth';
const WEB_VERIFIER_STORAGE_KEY = 'musify_pkce_verifier_v1';
const DESKTOP_OAUTH_TIMEOUT_MS = 180_000;

export interface ParsedOAuthCallback {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  errorDescription?: string;
  relayId?: string;
}

/** Extracts query (`?code=...`) and hash (`#access_token=...`) parameters from an OAuth callback URL. */
export function parseOAuthCallbackUrl(rawUrl: string): ParsedOAuthCallback {
  try {
    const parsed = new URL(rawUrl);
    const search = parsed.searchParams;
    const rawHash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    const hash = new URLSearchParams(rawHash);

    const errorDescription =
      search.get('error_description') ||
      hash.get('error_description') ||
      search.get('error') ||
      hash.get('error') ||
      undefined;

    const code = search.get('code') || hash.get('code') || undefined;
    const accessToken = hash.get('access_token') || search.get('access_token') || undefined;
    const refreshToken = hash.get('refresh_token') || search.get('refresh_token') || undefined;
    const expiresRaw = hash.get('expires_in') || search.get('expires_in');
    const expiresIn = expiresRaw ? Number(expiresRaw) || 3600 : undefined;
    const relayId = search.get('oauth_relay') || undefined;

    return {
      code,
      accessToken,
      refreshToken,
      expiresIn,
      errorDescription,
      relayId,
    };
  } catch {
    return {};
  }
}

/** Verifies that Google OAuth is enabled in Supabase Auth settings before opening an external browser. */
export async function ensureGoogleProviderEnabled(): Promise<void> {
  const res = await supabaseFetch('/auth/v1/settings', { method: 'GET' });
  if (!res.ok) return;
  try {
    const json = (await res.json()) as { external?: { google?: boolean } };
    if (json?.external && json.external.google === false) {
      throw new Error(
        'Google Sign-In is not enabled in Supabase yet. Enable Google under Supabase Dashboard → Authentication → Sign In / Providers → Google.'
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Supabase Dashboard')) {
      throw err;
    }
  }
}

/** Exchanges a PKCE authorization code + verifier for a full `SupabaseSession`. */
export async function exchangePkceCodeForSession(
  authCode: string,
  codeVerifier: string
): Promise<SupabaseSession> {
  const res = await supabaseFetch('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: {
      auth_code: authCode,
      code_verifier: codeVerifier,
    },
  });

  const text = await res.text();
  const payload = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : null;
  if (!res.ok || !payload) {
    const msg =
      (payload?.error_description as string) ||
      (payload?.msg as string) ||
      (payload?.message as string) ||
      `Google sign-in failed (${res.status})`;
    throw new Error(msg);
  }

  const accessToken = typeof payload.access_token === 'string' ? payload.access_token : '';
  const refreshToken = typeof payload.refresh_token === 'string' ? payload.refresh_token : '';
  if (!accessToken || !refreshToken) {
    throw new Error('Incomplete Google session response.');
  }

  const user = await fetchAuthenticatedUser(accessToken);
  if (!user) {
    throw new Error('Unable to fetch Google account profile.');
  }

  const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : 3600;
  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() + expiresIn * 1000,
    user,
  };
}

/** Builds a `SupabaseSession` from implicit `#access_token` + `#refresh_token` callback parameters. */
export async function buildSessionFromImplicitTokens(
  accessToken: string,
  refreshToken: string,
  expiresIn = 3600
): Promise<SupabaseSession> {
  const user = await fetchAuthenticatedUser(accessToken);
  if (!user) {
    throw new Error('Unable to verify Google account token.');
  }
  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() + expiresIn * 1000,
    user,
  };
}

function buildGoogleAuthorizeUrl(redirectTo: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: redirectTo,
    code_challenge: codeChallenge,
    code_challenge_method: 's256',
  });
  return `${SUPABASE_URL}/auth/v1/authorize?${params.toString()}`;
}

/**
 * Broadcasts OAuth callback parameters from the system browser tab back to the waiting
 * Musify Desktop (Electron) window via an ephemeral Supabase Realtime topic.
 */
export async function broadcastDesktopOAuthRelay(
  relayId: string,
  callbackData: Omit<ParsedOAuthCallback, 'relayId'>
): Promise<void> {
  await supabaseFetch('/realtime/v1/api/broadcast', {
    method: 'POST',
    body: {
      messages: [
        {
          topic: `musify_oauth_${relayId}`,
          event: 'oauth_callback',
          payload: callbackData,
        },
      ],
    },
  });
}

async function resolveCallbackToSession(
  parsed: ParsedOAuthCallback,
  codeVerifier: string
): Promise<SupabaseSession> {
  if (parsed.errorDescription) {
    throw new Error(parsed.errorDescription);
  }
  if (parsed.code) {
    return exchangePkceCodeForSession(parsed.code, codeVerifier);
  }
  if (parsed.accessToken && parsed.refreshToken) {
    return buildSessionFromImplicitTokens(
      parsed.accessToken,
      parsed.refreshToken,
      parsed.expiresIn
    );
  }
  throw new Error('Google sign-in was canceled or did not return an authorization code.');
}

let activeDesktopCancel: (() => void) | null = null;

export function cancelPendingGoogleSignIn(): void {
  activeDesktopCancel?.();
  activeDesktopCancel = null;
}

/**
 * Launches Google Sign-In across Mobile (iOS/Android), Desktop (Electron), and Web.
 * Returns the authenticated `SupabaseSession`, or `null` if the user navigated away on Web.
 */
export async function signInWithGoogleOAuth(): Promise<SupabaseSession | null> {
  await ensureGoogleProviderEnabled();

  const { codeVerifier, codeChallenge } = createPkcePair();

  // 1. Mobile (Android & iOS) via Expo WebBrowser + `musify://auth`
  if (Platform.OS !== 'web') {
    const authUrl = buildGoogleAuthorizeUrl(MOBILE_REDIRECT_URI, codeChallenge);
    const result = await WebBrowser.openAuthSessionAsync(authUrl, MOBILE_REDIRECT_URI);
    if (result.type !== 'success' || !result.url) {
      throw new Error('Google sign-in was canceled.');
    }
    const parsed = parseOAuthCallbackUrl(result.url);
    return resolveCallbackToSession(parsed, codeVerifier);
  }

  // 2. Desktop Electron (`http://127.0.0.1:<port>`) via System Browser + Ephemeral Realtime PKCE Relay
  if (typeof window !== 'undefined' && window.electronAPI?.isElectron) {
    cancelPendingGoogleSignIn();
    const relayId = generateRandomHex(16);
    const topic = `musify_oauth_${relayId}`;
    const redirectTo = `${window.location.origin}/auth?oauth_relay=${relayId}`;
    const authUrl = buildGoogleAuthorizeUrl(redirectTo, codeChallenge);
    const wsBase = SUPABASE_URL.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(
      SUPABASE_PUBLISHABLE_KEY
    )}&vsn=1.0.0`;

    return new Promise<SupabaseSession>((resolve, reject) => {
      let settled = false;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
      let ws: WebSocket | null = null;

      const cleanup = () => {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        if (timeoutTimer) clearTimeout(timeoutTimer);
        heartbeatTimer = null;
        timeoutTimer = null;
        activeDesktopCancel = null;
        if (ws) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          ws = null;
        }
      };

      activeDesktopCancel = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Google sign-in was canceled.'));
      };

      timeoutTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Google sign-in timed out. Please try again.'));
      }, DESKTOP_OAUTH_TIMEOUT_MS);

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        settled = true;
        cleanup();
        reject(new Error('Unable to open realtime sign-in channel.'));
        return;
      }

      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            topic: `realtime:${topic}`,
            event: 'phx_join',
            payload: { config: { broadcast: { self: false, ack: false } } },
            ref: '1',
          })
        );
        heartbeatTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                topic: 'phoenix',
                event: 'heartbeat',
                payload: {},
                ref: String(Date.now()),
              })
            );
          }
        }, 25_000);

        // Open Google Sign-In in the user's default OS browser once channel is ready
        window.open(authUrl, '_blank', 'noopener,noreferrer');
      };

      ws.onmessage = async (event) => {
        if (settled) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            event?: string;
            payload?: { event?: string; payload?: ParsedOAuthCallback };
          };
          if (msg.event === 'broadcast' && msg.payload?.event === 'oauth_callback') {
            settled = true;
            const callbackPayload = msg.payload.payload ?? {};
            cleanup();
            const session = await resolveCallbackToSession(callbackPayload, codeVerifier);
            resolve(session);
          }
        } catch (err) {
          settled = true;
          cleanup();
          reject(err instanceof Error ? err : new Error('Failed to complete Google sign-in.'));
        }
      };

      ws.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Network error while waiting for Google sign-in.'));
      };
    });
  }

  // 3. Standard Web Browser — store PKCE verifier in sessionStorage and redirect same tab
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage?.setItem(WEB_VERIFIER_STORAGE_KEY, codeVerifier);
    } catch {
      // ignore storage restrictions
    }
    const redirectTo = `${window.location.origin}/auth`;
    const authUrl = buildGoogleAuthorizeUrl(redirectTo, codeChallenge);
    window.location.assign(authUrl);
  }
  return null;
}

/** Completes a pending same-tab Web Google OAuth redirect when returning to `/auth?code=...`. */
export async function consumePendingWebOAuthRedirect(
  currentUrl: string
): Promise<SupabaseSession | null> {
  const parsed = parseOAuthCallbackUrl(currentUrl);
  if (!parsed.code && !parsed.accessToken && !parsed.errorDescription) {
    return null;
  }

  let verifier = '';
  try {
    verifier = window.sessionStorage?.getItem(WEB_VERIFIER_STORAGE_KEY) || '';
    window.sessionStorage?.removeItem(WEB_VERIFIER_STORAGE_KEY);
  } catch {
    // ignore
  }

  return resolveCallbackToSession(parsed, verifier);
}

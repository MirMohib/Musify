/**
 * Pure-JS Supabase Auth (GoTrue) & Cloud Sync client for Musify.
 * Uses standard HTTPS `fetch` with zero native dependencies so updates ship 100% via Direct OTA
 * across Android, iOS, Windows, and macOS.
 */

export const SUPABASE_URL = (
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://mtffvepdheekpzgxifto.supabase.co'
)
  .trim()
  .replace(/\/+$/, '');

export const SUPABASE_PUBLISHABLE_KEY = (
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  'sb_publishable_2vwu7vheIUkalra4Hr2EQw_NqzWdnWI'
).trim();

const AUTH_TIMEOUT_MS = 12000;

export interface SupabaseUser {
  id: string;
  email: string;
  emailConfirmedAt?: string | null;
  userMetadata: Record<string, unknown>;
}

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  user: SupabaseUser;
}

export interface SignUpOutcome {
  user: SupabaseUser | null;
  session: SupabaseSession | null;
  confirmationRequired: boolean;
}

interface RawSupabaseUser {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

interface RawAuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: RawSupabaseUser;
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
  msg?: string;
  message?: string;
  error_description?: string;
  error?: string;
  code?: string;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL.startsWith('https://') && SUPABASE_PUBLISHABLE_KEY.length > 10);
}

function mapUser(raw?: RawSupabaseUser | null): SupabaseUser | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    email: typeof raw.email === 'string' ? raw.email : '',
    emailConfirmedAt: raw.email_confirmed_at ?? raw.confirmed_at ?? null,
    userMetadata:
      raw.user_metadata && typeof raw.user_metadata === 'object' ? raw.user_metadata : {},
  };
}

function mapSession(raw: RawAuthResponse): SupabaseSession | null {
  if (!raw.access_token || !raw.refresh_token) return null;
  const user = mapUser(raw.user);
  if (!user) return null;

  const expiresAtMs =
    typeof raw.expires_at === 'number' && raw.expires_at > 0
      ? raw.expires_at * 1000
      : Date.now() + (typeof raw.expires_in === 'number' ? raw.expires_in : 3600) * 1000;

  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: expiresAtMs,
    user,
  };
}

function extractAuthErrorMessage(payload: RawAuthResponse | null, status: number): string {
  const raw =
    payload?.msg ||
    payload?.error_description ||
    payload?.message ||
    payload?.error ||
    `Authentication failed (${status})`;

  if (/invalid login credentials/i.test(raw)) {
    return 'Incorrect email or password. Please try again.';
  }
  if (/email not confirmed/i.test(raw)) {
    return 'Please confirm your email first (check your inbox for the verification link or code).';
  }
  if (/user already registered/i.test(raw)) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (/rate limit|too many requests/i.test(raw) || status === 429) {
    return 'Too many attempts. Please wait a minute before trying again.';
  }
  return raw;
}

async function supabaseFetch(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    accessToken?: string;
    extraHeaders?: Record<string, string>;
  } = {}
): Promise<Response> {
  if (!isSupabaseConfigured()) {
    throw new Error('Cloud accounts are not configured.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);

  const headers: Record<string, string> = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json',
    ...options.extraHeaders,
  };

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    return await fetch(`${SUPABASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseAuthJson(res: Response): Promise<RawAuthResponse | null> {
  try {
    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text) as RawAuthResponse;
  } catch {
    return null;
  }
}

export async function signUpWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
): Promise<SignUpOutcome> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = (displayName ?? '').trim();

  const res = await supabaseFetch('/auth/v1/signup', {
    method: 'POST',
    body: {
      email: cleanEmail,
      password,
      data: cleanName ? { display_name: cleanName } : {},
    },
  });

  const payload = await parseAuthJson(res);
  if (!res.ok) {
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }

  const session = payload ? mapSession(payload) : null;
  const user =
    session?.user ??
    mapUser(payload?.user) ??
    (payload?.id ? mapUser(payload as unknown as RawSupabaseUser) : null);

  return {
    user,
    session,
    confirmationRequired: !session,
  };
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<SupabaseSession> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await supabaseFetch('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: {
      email: cleanEmail,
      password,
    },
  });

  const payload = await parseAuthJson(res);
  if (!res.ok || !payload) {
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }

  const session = mapSession(payload);
  if (!session) {
    throw new Error('Unable to establish account session.');
  }
  return session;
}

export async function sendEmailOtpCode(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await supabaseFetch('/auth/v1/otp', {
    method: 'POST',
    body: {
      email: cleanEmail,
      create_user: true,
    },
  });

  if (!res.ok) {
    const payload = await parseAuthJson(res);
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }
}

export async function verifyEmailOtpCode(
  email: string,
  token: string,
  type: 'email' | 'signup' = 'email'
): Promise<SupabaseSession> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.trim();

  let res = await supabaseFetch('/auth/v1/verify', {
    method: 'POST',
    body: {
      type,
      email: cleanEmail,
      token: cleanToken,
    },
  });

  // If user entered a signup confirmation token on OTP tab (or vice versa), try fallback type once
  if (!res.ok) {
    const altType = type === 'email' ? 'signup' : 'email';
    const altRes = await supabaseFetch('/auth/v1/verify', {
      method: 'POST',
      body: {
        type: altType,
        email: cleanEmail,
        token: cleanToken,
      },
    });
    if (altRes.ok) {
      res = altRes;
    }
  }

  const payload = await parseAuthJson(res);
  if (!res.ok || !payload) {
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }

  const session = mapSession(payload);
  if (!session) {
    throw new Error('Verification succeeded, please sign in with your password.');
  }
  return session;
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await supabaseFetch('/auth/v1/resend', {
    method: 'POST',
    body: {
      type: 'signup',
      email: cleanEmail,
    },
  });
  if (!res.ok) {
    const payload = await parseAuthJson(res);
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }
}

export async function requestPasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await supabaseFetch('/auth/v1/recover', {
    method: 'POST',
    body: { email: cleanEmail },
  });
  if (!res.ok) {
    const payload = await parseAuthJson(res);
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }
}

export async function refreshSupabaseSession(refreshToken: string): Promise<SupabaseSession> {
  const res = await supabaseFetch('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: { refresh_token: refreshToken },
  });

  const payload = await parseAuthJson(res);
  if (!res.ok || !payload) {
    throw new Error(extractAuthErrorMessage(payload, res.status));
  }

  const session = mapSession(payload);
  if (!session) {
    throw new Error('Session expired. Please sign in again.');
  }
  return session;
}

export async function fetchAuthenticatedUser(accessToken: string): Promise<SupabaseUser | null> {
  const res = await supabaseFetch('/auth/v1/user', {
    method: 'GET',
    accessToken,
  });
  if (!res.ok) return null;
  const payload = await parseAuthJson(res);
  return mapUser(payload as unknown as RawSupabaseUser);
}

export async function updateAuthenticatedUserMetadata(
  accessToken: string,
  metadataPatch: Record<string, unknown>
): Promise<SupabaseUser | null> {
  const res = await supabaseFetch('/auth/v1/user', {
    method: 'PUT',
    accessToken,
    body: { data: metadataPatch },
  });
  if (!res.ok) return null;
  const payload = await parseAuthJson(res);
  return mapUser(payload as unknown as RawSupabaseUser);
}

export async function signOutSupabaseSession(accessToken: string): Promise<void> {
  try {
    await supabaseFetch('/auth/v1/logout', {
      method: 'POST',
      accessToken,
    });
  } catch {
    // Ignore network failures during local sign-out
  }
}

export { supabaseFetch };

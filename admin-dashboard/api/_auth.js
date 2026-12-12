const crypto = require('node:crypto');

/**
 * Admin console auth + Supabase admin client.
 *
 * Everything secret comes from environment variables (Vercel -> Project -> Settings ->
 * Environment Variables, or admin-dashboard/.env.local for `npm run dev`):
 *
 *   ADMIN_USERNAME             e.g. you@yourmail.com
 *   ADMIN_PASSWORD             at least 12 characters
 *   ADMIN_SESSION_SECRET       optional, any long random string
 *   SUPABASE_URL               https://<project>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY  Supabase "service_role" / "secret" key (never ship this in the app)
 *   MUSIC_API_URL              optional fallback for the API health check
 *
 * No credentials are hardcoded here any more.
 */

const MIN_PASSWORD_LENGTH = 12;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const HTTPS_COOKIE_NAME = '__Host-ops_session';
const LOCAL_COOKIE_NAME = 'ops_session';
const DEFAULT_SUPABASE_URL = 'https://mtffvepdheekpzgxifto.supabase.co';
const SUPABASE_TIMEOUT_MS = 12000;

function env(name) {
  return String(process.env[name] || '').trim();
}

function getAdminCredentials() {
  const username = env('ADMIN_USERNAME').toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  return {
    username,
    password,
    configured: Boolean(username) && password.length >= MIN_PASSWORD_LENGTH,
  };
}

function getSessionSecret() {
  const explicit = env('ADMIN_SESSION_SECRET');
  if (explicit) return explicit;
  const { username, password } = getAdminCredentials();
  // Derived from the password, so changing the password signs everyone out.
  return crypto
    .createHash('sha256')
    .update(`musify-console::${username}::${password}`)
    .digest('hex');
}

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAdminLoginConfigured() {
  return getAdminCredentials().configured;
}

function verifyAdminLogin(username, password) {
  const creds = getAdminCredentials();
  if (!creds.configured) return false;
  const cleanUser = String(username ?? '').trim().toLowerCase();
  const cleanPass = String(password ?? '');
  // Evaluate both comparisons so timing doesn't reveal which one failed.
  const userOk = safeTimingEqual(cleanUser, creds.username);
  const passOk = safeTimingEqual(cleanPass, creds.password);
  return userOk && passOk;
}

function createSessionToken() {
  const payload = JSON.stringify({
    sub: getAdminCredentials().username,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (!isAdminLoginConfigured()) return false;
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!safeTimingEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return parsed.sub === getAdminCredentials().username;
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req) {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim() === 'https';
  }
  return Boolean(req.socket && req.socket.encrypted);
}

function isAuthenticatedRequest(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[HTTPS_COOKIE_NAME] || cookies[LOCAL_COOKIE_NAME];
  return verifySessionToken(token);
}

function buildSessionCookieHeader(req, token) {
  const https = isHttpsRequest(req);
  const name = https ? HTTPS_COOKIE_NAME : LOCAL_COOKIE_NAME;
  const attrs = [
    `${name}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (https) attrs.push('Secure');
  return attrs.join('; ');
}

function buildClearCookieHeaders(req) {
  const headers = [`${LOCAL_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`];
  if (isHttpsRequest(req)) {
    headers.push(`${HTTPS_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
  }
  return headers;
}

function checkSameOriginRequest(req, res) {
  res.setHeader('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') {
    sendJson(res, 403, { error: 'Cross-site requests are forbidden.' });
    return false;
  }
  return true;
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

/** Same-origin + signed-in check for admin API routes. Sends the error response itself. */
function requireAdmin(req, res) {
  if (!checkSameOriginRequest(req, res)) return false;
  if (!isAuthenticatedRequest(req)) {
    sendJson(res, 401, { error: 'Unauthorized.' });
    return false;
  }
  return true;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body);
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getQuery(req) {
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams;
  } catch {
    return new URLSearchParams();
  }
}

function clampDays(raw, fallback, min, max) {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// ---------------------------------------------------------------------------
// Supabase admin client (service role). Server-side only.
// ---------------------------------------------------------------------------

function getSupabaseAdminConfig() {
  return {
    url: (env('SUPABASE_URL') || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    key: env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY'),
  };
}

class AdminApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function supabaseAdmin(path, { method = 'GET', body, prefer } = {}) {
  const { url, key } = getSupabaseAdminConfig();
  if (!key) {
    throw new AdminApiError(
      'SUPABASE_SERVICE_ROLE_KEY is not set in the dashboard environment variables.',
      503,
      'missing_service_key'
    );
  }

  const headers = {
    apikey: key,
    Accept: 'application/json',
  };
  // Legacy JWT keys also go in Authorization; new sb_secret_ keys only use apikey.
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(`${url}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    throw new AdminApiError(
      err && err.name === 'AbortError' ? 'Database request timed out.' : 'Database is unreachable.',
      502,
      'network'
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message =
      (parsed && (parsed.message || parsed.error || parsed.hint)) ||
      `Database request failed (${response.status})`;
    throw new AdminApiError(message, response.status, parsed && parsed.code);
  }
  return parsed;
}

function adminRpc(name, params = {}) {
  return supabaseAdmin(`/rest/v1/rpc/${name}`, { method: 'POST', body: params });
}

function isSchemaMissingError(err) {
  const text = `${err && err.code ? err.code : ''} ${err && err.message ? err.message : ''}`;
  return /PGRST202|PGRST205|42883|42P01|schema cache|does not exist|Could not find the (function|table)/i.test(
    text
  );
}

/** Uniform error response for admin API routes. */
function sendAdminError(res, err, fallbackMessage) {
  if (isSchemaMissingError(err)) {
    sendJson(res, 200, {
      schemaMissing: true,
      setupHint: 'Run supabase/dashboard_features.sql once in the Supabase SQL Editor.',
    });
    return;
  }
  const status = err && err.status === 503 ? 503 : 502;
  sendJson(res, status, { error: (err && err.message) || fallbackMessage });
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  isAdminLoginConfigured,
  verifyAdminLogin,
  createSessionToken,
  verifySessionToken,
  isAuthenticatedRequest,
  buildSessionCookieHeader,
  buildClearCookieHeaders,
  checkSameOriginRequest,
  requireAdmin,
  sendJson,
  readJsonBody,
  getQuery,
  clampDays,
  getSupabaseAdminConfig,
  supabaseAdmin,
  adminRpc,
  isSchemaMissingError,
  sendAdminError,
  AdminApiError,
};

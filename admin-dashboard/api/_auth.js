const crypto = require('node:crypto');

/**
 * Hardcoded Super Admin Credentials & Supabase Connection Config.
 * You can either edit the defaults right here (and match `supabase/schema.sql`)
 * OR override via Vercel Environment Variables (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`).
 */
const SUPER_ADMIN_USERNAME = (
  process.env.ADMIN_USERNAME || 'admin@console.dev'
).trim();

const SUPER_ADMIN_PASSWORD =
  process.env.ADMIN_PASSWORD || 'Ops@Console2026';

const LEGACY_DB_USERNAME = 'mohib@musify.admin';
const LEGACY_DB_PASSWORD = 'Musify@Admin2026';

const SESSION_SIGNING_SECRET =
  process.env.ADMIN_SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update(`ops-console::${SUPER_ADMIN_USERNAME}::${SUPER_ADMIN_PASSWORD}`)
    .digest('hex');

const SUPABASE_URL = (
  process.env.SUPABASE_URL || 'https://mtffvepdheekpzgxifto.supabase.co'
)
  .trim()
  .replace(/\/+$/, '');

const SUPABASE_PUBLISHABLE_KEY = (
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_2vwu7vheIUkalra4Hr2EQw_NqzWdnWI'
).trim();

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const HTTPS_COOKIE_NAME = '__Host-ops_session';
const LOCAL_COOKIE_NAME = 'ops_session';

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyHardcodedLogin(username, password) {
  const cleanUser = String(username ?? '').trim().toLowerCase();
  const cleanPass = String(password ?? '');

  const primaryMatch =
    safeTimingEqual(cleanUser, SUPER_ADMIN_USERNAME.toLowerCase()) &&
    safeTimingEqual(cleanPass, SUPER_ADMIN_PASSWORD);

  const legacyMatch =
    safeTimingEqual(cleanUser, LEGACY_DB_USERNAME.toLowerCase()) &&
    safeTimingEqual(cleanPass, LEGACY_DB_PASSWORD);

  return primaryMatch || legacyMatch;
}

function createSessionToken() {
  const payload = JSON.stringify({
    sub: SUPER_ADMIN_USERNAME.toLowerCase(),
    exp: Date.now() + SESSION_TTL_MS,
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  if (!safeTimingEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return false;
    }
    return parsed.sub === SUPER_ADMIN_USERNAME.toLowerCase();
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
    out[key] = decodeURIComponent(val);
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
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = [
    `${name}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) attrs.push('Secure');
  return attrs.join('; ');
}

function buildClearCookieHeaders(req) {
  const https = isHttpsRequest(req);
  const headers = [
    `${LOCAL_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
  ];
  if (https) {
    headers.push(`${HTTPS_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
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

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body);
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 32 * 1024) {
        reject(new Error('Payload too large'));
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

async function callSupabaseRpc(rpcName, payload) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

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
      `Supabase RPC ${rpcName} failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  return parsed;
}

async function callAdminSupabaseRpc(rpcName, extraParams = {}) {
  try {
    return await callSupabaseRpc(rpcName, {
      p_username: SUPER_ADMIN_USERNAME,
      p_password: SUPER_ADMIN_PASSWORD,
      ...extraParams,
    });
  } catch (err) {
    if (/Invalid Super Admin credentials/i.test(String(err?.message || ''))) {
      return callSupabaseRpc(rpcName, {
        p_username: LEGACY_DB_USERNAME,
        p_password: LEGACY_DB_PASSWORD,
        ...extraParams,
      });
    }
    throw err;
  }
}

module.exports = {
  SUPER_ADMIN_USERNAME,
  SUPER_ADMIN_PASSWORD,
  verifyHardcodedLogin,
  createSessionToken,
  isAuthenticatedRequest,
  buildSessionCookieHeader,
  buildClearCookieHeaders,
  checkSameOriginRequest,
  sendJson,
  readJsonBody,
  callSupabaseRpc,
  callAdminSupabaseRpc,
};

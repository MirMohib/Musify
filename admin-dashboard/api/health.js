const {
  requireAdmin,
  sendJson,
  getQuery,
  clampDays,
  adminRpc,
  supabaseAdmin,
  isSchemaMissingError,
  sendAdminError,
} = require('./_auth');
const { httpsUrl } = require('./_config');

const PROBE_TIMEOUT_MS = 8000;
const DEFAULT_MUSIC_API_URL = 'https://earthy-lightgoldenrodyellow-lion-09.hostingersite.com';

async function timedFetch(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' });
    return { res, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function extractItems(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    for (const key of ['results', 'tracks', 'data']) {
      if (Array.isArray(payload[key])) return payload[key];
    }
  }
  return [];
}

async function probeJson(name, url) {
  try {
    const { res, ms } = await timedFetch(url, { headers: { Accept: 'application/json' } });
    let count = 0;
    let firstItem = null;
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const items = extractItems(json);
      count = items.length;
      firstItem = items[0] || null;
    } else {
      res.body?.cancel?.().catch(() => {});
    }
    return {
      check: { name, ok: res.ok && count > 0, status: res.status, ms, items: count },
      firstItem,
    };
  } catch (err) {
    return {
      check: {
        name,
        ok: false,
        status: 0,
        ms: null,
        error: err && err.name === 'AbortError' ? 'Timed out' : 'Unreachable',
      },
      firstItem: null,
    };
  }
}

async function probeStream(baseUrl, item) {
  if (!item) return { name: 'Stream', ok: false, status: 0, ms: null, error: 'No track to test' };
  let streamUrl = typeof item.streamUrl === 'string' ? item.streamUrl : '';
  if (streamUrl.startsWith('/')) streamUrl = `${baseUrl}${streamUrl}`;
  if (!streamUrl && item.id !== undefined) {
    streamUrl = `${baseUrl}/stream/${encodeURIComponent(String(item.id))}`;
  }
  if (!httpsUrl(streamUrl)) {
    return { name: 'Stream', ok: false, status: 0, ms: null, error: 'Stream URL is not https' };
  }
  try {
    const { res, ms } = await timedFetch(streamUrl, { headers: { Range: 'bytes=0-1023' } });
    const type = String(res.headers.get('content-type') || '');
    res.body?.cancel?.().catch(() => {});
    const ok = (res.status === 200 || res.status === 206) && /audio|octet-stream|mpeg|mp4/i.test(type);
    return { name: 'Stream', ok, status: res.status, ms, contentType: type.slice(0, 60) };
  } catch (err) {
    return {
      name: 'Stream',
      ok: false,
      status: 0,
      ms: null,
      error: err && err.name === 'AbortError' ? 'Timed out' : 'Unreachable',
    };
  }
}

async function resolveMusicApiUrl(override) {
  const fromQuery = httpsUrl(override || '', { stripPath: true });
  if (fromQuery) return fromQuery;
  try {
    const rows = await supabaseAdmin('/rest/v1/musify_app_config?id=eq.1&select=config');
    const configured = rows && rows[0] && rows[0].config && rows[0].config.musicApiUrl;
    const clean = httpsUrl(configured || '', { stripPath: true });
    if (clean) return clean;
  } catch {
    // fall back below
  }
  return httpsUrl(process.env.MUSIC_API_URL || '', { stripPath: true }) || DEFAULT_MUSIC_API_URL;
}

async function runProbe(override) {
  const baseUrl = await resolveMusicApiUrl(override);
  const [trending, search] = await Promise.all([
    probeJson('Trending', `${baseUrl}/trending?limit=1`),
    probeJson('Search', `${baseUrl}/search?q=love&limit=1`),
  ]);
  const stream = await probeStream(baseUrl, trending.firstItem || search.firstItem);
  const checks = [trending.check, search.check, stream];
  return {
    url: baseUrl,
    ok: checks.every((c) => c.ok),
    checks,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const query = getQuery(req);

  // ?probe=only -> just test the music API (used by the "Test" button in Control).
  if (query.get('probe') === 'only') {
    sendJson(res, 200, { probe: await runProbe(query.get('url')) });
    return;
  }

  const days = clampDays(query.get('days'), 7, 1, 90);
  const [healthResult, probe] = await Promise.all([
    adminRpc('admin_musify_health', { p_days: days }).then(
      (data) => ({ data }),
      (err) => ({ err })
    ),
    query.get('probe') === '1' ? runProbe() : Promise.resolve(null),
  ]);

  if (healthResult.err && !isSchemaMissingError(healthResult.err)) {
    sendAdminError(res, healthResult.err, 'Failed to load health data.');
    return;
  }
  sendJson(res, 200, {
    health: healthResult.data || null,
    schemaMissing: Boolean(healthResult.err),
    probe,
    fetchedAt: new Date().toISOString(),
  });
};

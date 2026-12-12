const {
  MIN_PASSWORD_LENGTH,
  isAdminLoginConfigured,
  verifyAdminLogin,
  createSessionToken,
  isAuthenticatedRequest,
  buildSessionCookieHeader,
  checkSameOriginRequest,
  sendJson,
  readJsonBody,
} = require('./_auth');

const FAILED_LOGIN_DELAY_MS = 800;

module.exports = async function handler(req, res) {
  if (!checkSameOriginRequest(req, res)) return;

  if (req.method === 'GET') {
    sendJson(res, 200, {
      authenticated: isAuthenticatedRequest(req),
      configured: isAdminLoginConfigured(),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  if (!isAdminLoginConfigured()) {
    sendJson(res, 503, {
      error: `Admin login is not set up. Add ADMIN_USERNAME and ADMIN_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters) to the dashboard environment variables.`,
    });
    return;
  }

  try {
    const body = await readJsonBody(req);
    if (!verifyAdminLogin(body?.username || '', body?.password || '')) {
      // Slow down password guessing.
      await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
      sendJson(res, 401, { error: 'Invalid credentials.' });
      return;
    }
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, createSessionToken()));
    sendJson(res, 200, { authenticated: true });
  } catch {
    sendJson(res, 400, { error: 'Malformed sign-in request.' });
  }
};

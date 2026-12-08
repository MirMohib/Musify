const {
  SUPER_ADMIN_USERNAME,
  verifyHardcodedLogin,
  createSessionToken,
  isAuthenticatedRequest,
  buildSessionCookieHeader,
  checkSameOriginRequest,
  sendJson,
  readJsonBody,
} = require('./_auth');

module.exports = async function handler(req, res) {
  if (!checkSameOriginRequest(req, res)) return;

  if (req.method === 'GET') {
    if (isAuthenticatedRequest(req)) {
      sendJson(res, 200, {
        authenticated: true,
        admin: SUPER_ADMIN_USERNAME,
      });
    } else {
      sendJson(res, 200, { authenticated: false });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const username = body?.username || '';
    const password = body?.password || '';

    if (!verifyHardcodedLogin(username, password)) {
      sendJson(res, 401, {
        error: 'Invalid Super Admin username or password.',
      });
      return;
    }

    const token = createSessionToken();
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, token));
    sendJson(res, 200, {
      authenticated: true,
      admin: SUPER_ADMIN_USERNAME,
    });
  } catch {
    sendJson(res, 400, { error: 'Malformed sign-in request.' });
  }
};

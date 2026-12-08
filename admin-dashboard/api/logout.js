const {
  buildClearCookieHeaders,
  checkSameOriginRequest,
  sendJson,
} = require('./_auth');

module.exports = async function handler(req, res) {
  if (!checkSameOriginRequest(req, res)) return;

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  res.setHeader('Set-Cookie', buildClearCookieHeaders(req));
  res.setHeader('Clear-Site-Data', '"cookies", "storage", "cache"');
  sendJson(res, 200, { ok: true });
};

const { requireAdmin, sendJson, getQuery, clampDays, adminRpc, sendAdminError } = require('./_auth');

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  try {
    const days = clampDays(getQuery(req).get('days'), 30, 7, 180);
    const data = await adminRpc('admin_musify_analytics', { p_days: days });
    sendJson(res, 200, { analytics: data, fetchedAt: new Date().toISOString() });
  } catch (err) {
    sendAdminError(res, err, 'Failed to load analytics.');
  }
};

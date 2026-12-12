const { requireAdmin, sendJson, getQuery, clampDays, adminRpc, sendAdminError } = require('./_auth');

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  try {
    const days = clampDays(getQuery(req).get('days'), 7, 1, 90);
    const data = await adminRpc('admin_musify_insights', { p_days: days });
    sendJson(res, 200, { insights: data, fetchedAt: new Date().toISOString() });
  } catch (err) {
    sendAdminError(res, err, 'Failed to load insights.');
  }
};

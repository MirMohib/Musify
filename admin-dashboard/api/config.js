const { requireAdmin, sendJson, readJsonBody, supabaseAdmin, sendAdminError } = require('./_auth');
const { validateAppConfig } = require('./_config');

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;

  if (req.method === 'GET') {
    try {
      const rows = await supabaseAdmin(
        '/rest/v1/musify_app_config?id=eq.1&select=config,updated_at'
      );
      const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
      sendJson(res, 200, {
        config: validateAppConfig(row ? row.config : {}).config,
        updatedAt: row ? row.updated_at : null,
      });
    } catch (err) {
      sendAdminError(res, err, 'Failed to load app config.');
    }
    return;
  }

  if (req.method === 'PUT') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'Malformed request.' });
      return;
    }
    const result = validateAppConfig(body?.config);
    if (result.error) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    try {
      const rows = await supabaseAdmin('/rest/v1/musify_app_config', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: { id: 1, config: result.config, updated_at: new Date().toISOString() },
      });
      const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
      sendJson(res, 200, { ok: true, config: result.config, updatedAt: row ? row.updated_at : null });
    } catch (err) {
      sendAdminError(res, err, 'Failed to save app config.');
    }
    return;
  }

  res.setHeader('Allow', 'GET, PUT');
  sendJson(res, 405, { error: 'Method not allowed' });
};

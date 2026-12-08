const {
  SUPER_ADMIN_USERNAME,
  SUPER_ADMIN_PASSWORD,
  isAuthenticatedRequest,
  checkSameOriginRequest,
  sendJson,
  readJsonBody,
  callSupabaseRpc,
} = require('./_auth');

module.exports = async function handler(req, res) {
  if (!checkSameOriginRequest(req, res)) return;

  if (!isAuthenticatedRequest(req)) {
    sendJson(res, 401, { error: 'Unauthorized. Please sign in as Super Admin.' });
    return;
  }

  if (req.method === 'GET') {
    try {
      const rows = await callSupabaseRpc('admin_list_musify_devices', {
        p_username: SUPER_ADMIN_USERNAME,
        p_password: SUPER_ADMIN_PASSWORD,
      });

      sendJson(res, 200, {
        devices: Array.isArray(rows) ? rows : [],
        fetchedAt: new Date().toISOString(),
        schemaMissing: false,
      });
    } catch (err) {
      const msg = String(err?.message || '');
      const schemaMissing =
        /admin_list_musify_devices|musify_devices|schema cache|42883|PGRST202/i.test(msg);

      if (schemaMissing) {
        sendJson(res, 200, {
          devices: [],
          fetchedAt: new Date().toISOString(),
          schemaMissing: true,
          setupHint:
            'Run supabase/schema.sql once in Supabase Dashboard -> SQL Editor to activate the musify_devices telemetry table.',
        });
        return;
      }

      sendJson(res, 502, {
        error: msg || 'Failed to fetch device fleet from Supabase.',
      });
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const body = await readJsonBody(req);
      const deviceId = String(body?.deviceId || '').trim();
      if (!deviceId) {
        sendJson(res, 400, { error: 'deviceId is required.' });
        return;
      }

      const deleted = await callSupabaseRpc('admin_remove_musify_device', {
        p_username: SUPER_ADMIN_USERNAME,
        p_password: SUPER_ADMIN_PASSWORD,
        p_device_id: deviceId,
      });

      sendJson(res, 200, { ok: true, deleted: Boolean(deleted) });
    } catch (err) {
      sendJson(res, 502, {
        error: String(err?.message || 'Failed to remove device.'),
      });
    }
    return;
  }

  res.setHeader('Allow', 'GET, DELETE');
  sendJson(res, 405, { error: 'Method not allowed' });
};

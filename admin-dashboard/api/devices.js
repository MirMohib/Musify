const { requireAdmin, sendJson, readJsonBody, supabaseAdmin, sendAdminError } = require('./_auth');

function normalizeOsName(osName, platform) {
  const raw = String(osName || '').trim();
  const plat = String(platform || '').toLowerCase();
  if (!raw || raw.includes('/')) {
    if (plat === 'android') return 'Android';
    if (plat === 'ios') return 'iOS';
    if (plat === 'windows') return 'Windows';
    if (plat === 'macos') return 'macOS';
    if (plat === 'linux') return 'Linux';
  }
  return raw;
}

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;

  if (req.method === 'GET') {
    try {
      const rows = await supabaseAdmin(
        '/rest/v1/musify_devices?select=*&order=last_seen_at.desc&limit=1000'
      );
      const cleanRows = (Array.isArray(rows) ? rows : []).map((row) => ({
        ...row,
        display_id: String(row.device_id || '').replace(/^msfy_/, ''),
        os_name: normalizeOsName(row.os_name, row.platform),
        device_name: String(row.device_name || '').replace(/\bmusify\s*/gi, '').trim(),
        device_model: row.device_model
          ? String(row.device_model).replace(/\bmusify\s*/gi, '').trim()
          : null,
      }));
      sendJson(res, 200, {
        devices: cleanRows,
        fetchedAt: new Date().toISOString(),
        schemaMissing: false,
      });
    } catch (err) {
      sendAdminError(res, err, 'Failed to load devices.');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const body = await readJsonBody(req);
      const deviceId = String(body?.deviceId || '').trim().slice(0, 128);
      if (!deviceId) {
        sendJson(res, 400, { error: 'deviceId is required.' });
        return;
      }
      const deleted = await supabaseAdmin(
        `/rest/v1/musify_devices?device_id=eq.${encodeURIComponent(deviceId)}`,
        { method: 'DELETE', prefer: 'return=representation' }
      );
      sendJson(res, 200, { ok: true, deleted: Array.isArray(deleted) && deleted.length > 0 });
    } catch (err) {
      sendAdminError(res, err, 'Failed to remove device.');
    }
    return;
  }

  res.setHeader('Allow', 'GET, DELETE');
  sendJson(res, 405, { error: 'Method not allowed' });
};

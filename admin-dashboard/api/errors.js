const { requireAdmin, sendJson, readJsonBody, supabaseAdmin, sendAdminError } = require('./_auth');

function cleanFingerprint(raw) {
  const fp = String(raw || '').trim();
  return /^[a-f0-9]{32}$/i.test(fp) ? fp.toLowerCase() : '';
}

module.exports = async function handler(req, res) {
  if (!requireAdmin(req, res)) return;

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Malformed request.' });
    return;
  }

  try {
    if (req.method === 'PATCH') {
      const fp = cleanFingerprint(body?.fingerprint);
      if (!fp) {
        sendJson(res, 400, { error: 'fingerprint is required.' });
        return;
      }
      await supabaseAdmin(`/rest/v1/musify_error_reports?fingerprint=eq.${fp}`, {
        method: 'PATCH',
        body: { resolved: body?.resolved !== false },
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'DELETE') {
      if (body?.scope === 'resolved') {
        await supabaseAdmin('/rest/v1/musify_error_reports?resolved=is.true', { method: 'DELETE' });
        sendJson(res, 200, { ok: true });
        return;
      }
      const fp = cleanFingerprint(body?.fingerprint);
      if (!fp) {
        sendJson(res, 400, { error: 'fingerprint is required.' });
        return;
      }
      await supabaseAdmin(`/rest/v1/musify_error_reports?fingerprint=eq.${fp}`, {
        method: 'DELETE',
      });
      sendJson(res, 200, { ok: true });
      return;
    }
  } catch (err) {
    sendAdminError(res, err, 'Failed to update crash report.');
    return;
  }

  res.setHeader('Allow', 'PATCH, DELETE');
  sendJson(res, 405, { error: 'Method not allowed' });
};

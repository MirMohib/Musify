/**
 * Zero-dependency local preview server for `admin-dashboard/`
 * Mirrors Vercel static `public/` + `/api/*` Serverless Functions on http://localhost:4173
 */

import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

// Load admin-dashboard/.env.local (gitignored) for local development.
const ENV_FILE = path.join(__dirname, '.env.local');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const apiHandlers = {
  '/api/login': require('./api/login.js'),
  '/api/logout': require('./api/logout.js'),
  '/api/devices': require('./api/devices.js'),
  '/api/config': require('./api/config.js'),
  '/api/analytics': require('./api/analytics.js'),
  '/api/insights': require('./api/insights.js'),
  '/api/health': require('./api/health.js'),
  '/api/errors': require('./api/errors.js'),
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const PORT = Number(process.env.PORT || 4173);

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');

  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  if (apiHandlers[pathname]) {
    try {
      await apiHandlers[pathname](req, res);
    } catch {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
    return;
  }

  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, relPath);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    const targetFile =
      !err && stat.isFile() ? resolved : path.join(PUBLIC_DIR, 'index.html');
    const ext = path.extname(targetFile).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(targetFile).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Console running at http://localhost:${PORT}`);
});

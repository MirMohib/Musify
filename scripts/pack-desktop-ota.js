/**
 * Packs the exported Expo Web `dist/` folder into a single gzipped JSON bundle
 * (`musify-desktop-ota.json.gz`) plus a lightweight `desktop-ota-manifest.json`
 * for instant Electron Desktop Direct OTA updates (no .exe/.dmg reinstall needed).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUT_DIR = path.join(ROOT_DIR, 'ota-out');
const APP_JSON_PATH = path.join(ROOT_DIR, 'app.json');

function readAppVersion() {
  try {
    const appJson = JSON.parse(fs.readFileSync(APP_JSON_PATH, 'utf8'));
    return appJson?.expo?.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function collectFilesRecursive(baseDir, currentDir = baseDir, filesMap = {}) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(baseDir, fullPath, filesMap);
    } else if (entry.isFile()) {
      const relPosix = path.relative(baseDir, fullPath).split(path.sep).join('/');
      if (relPosix === 'ota-build-meta.json') continue;
      filesMap[relPosix] = fs.readFileSync(fullPath).toString('base64');
    }
  }
  return filesMap;
}

function writeBuildMetaOnly() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html not found. Run `npm run desktop:build:web` first.');
  }
  const appVersion = readAppVersion();
  const updateId =
    (process.env.GITHUB_SHA || process.env.MUSIFY_OTA_ID || '').trim() ||
    crypto.randomBytes(12).toString('hex');
  const meta = {
    updateId,
    appVersion,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(DIST_DIR, 'ota-build-meta.json'), JSON.stringify(meta, null, 2));
  console.log(`Wrote dist/ota-build-meta.json (updateId=${updateId.slice(0, 8)}, v${appVersion})`);
}

function packDesktopOta() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html not found. Run `npm run desktop:build:web` first.');
  }

  const appVersion = readAppVersion();
  const repo = (process.env.GITHUB_REPOSITORY || 'MirMohib/Musify').trim();
  const releaseTag = (process.env.MUSIFY_DESKTOP_OTA_TAG || 'desktop-ota-latest').trim();
  const createdAt = new Date().toISOString();
  const message = (process.env.MUSIFY_OTA_MESSAGE || 'Latest Musify Desktop update').trim();

  const filesMap = collectFilesRecursive(DIST_DIR);
  const contentHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(filesMap))
    .digest('hex')
    .slice(0, 16);
  const updateId = (process.env.GITHUB_SHA || process.env.MUSIFY_OTA_ID || contentHash).trim();

  const bundlePayload = {
    formatVersion: 1,
    updateId,
    appVersion,
    createdAt,
    files: filesMap,
  };

  const gzipped = zlib.gzipSync(Buffer.from(JSON.stringify(bundlePayload), 'utf8'), { level: 9 });
  const sha256 = crypto.createHash('sha256').update(gzipped).digest('hex');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const bundleFilename = 'musify-desktop-ota.json.gz';
  const bundlePath = path.join(OUT_DIR, bundleFilename);
  fs.writeFileSync(bundlePath, gzipped);

  const manifest = {
    formatVersion: 1,
    updateId,
    appVersion,
    createdAt,
    message,
    sha256,
    sizeBytes: gzipped.length,
    fileCount: Object.keys(filesMap).length,
    bundleUrl: `https://github.com/${repo}/releases/download/${releaseTag}/${bundleFilename}`,
  };

  const manifestPath = path.join(OUT_DIR, 'desktop-ota-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  fs.writeFileSync(
    path.join(DIST_DIR, 'ota-build-meta.json'),
    JSON.stringify({ updateId, appVersion, createdAt }, null, 2)
  );

  console.log(
    `Packed Desktop OTA: ${Object.keys(filesMap).length} files -> ${(gzipped.length / (1024 * 1024)).toFixed(2)} MB (id=${updateId.slice(0, 8)}, sha256=${sha256.slice(0, 12)})`
  );
}

if (process.argv.includes('--meta-only')) {
  writeBuildMetaOnly();
} else {
  packDesktopOta();
}

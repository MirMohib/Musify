const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const zlib = require('zlib');

const DESKTOP_OTA_MANIFEST_URL =
  process.env.MUSIFY_DESKTOP_OTA_MANIFEST_URL ||
  'https://github.com/MirMohib/Musify/releases/download/desktop-ota-latest/desktop-ota-manifest.json';

const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.flac', '.ogg', '.aac', '.opus']);
const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
};

let serverPort = 0;
let mainWindow = null;
const allowedAudioPaths = new Set();
let taskbarIcons = null;
let taskbarMediaState = {
  hasTrack: false,
  isPlaying: false,
  canPrev: false,
  canNext: false,
  title: '',
  artist: '',
};

if (process.platform === 'win32') {
  app.setAppUserModelId('com.mohib.musify.desktop');
}

function createBitmapIcon(drawPixelAlpha) {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);
  const samples = [-0.25, 0.25];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cov = 0;
      for (const sy of samples) {
        for (const sx of samples) {
          if (drawPixelAlpha(x + 0.5 + sx, y + 0.5 + sy)) {
            cov += 0.25;
          }
        }
      }
      if (cov > 0) {
        const idx = (y * size + x) * 4;
        buf[idx] = 255; // B
        buf[idx + 1] = 255; // G
        buf[idx + 2] = 255; // R
        buf[idx + 3] = Math.round(cov * 255); // A
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2.0 });
}

function getTaskbarIcons() {
  if (taskbarIcons) return taskbarIcons;

  // Play triangle |>
  const play = createBitmapIcon((x, y) => {
    if (x < 9 || x > 25) return false;
    const halfH = ((25 - x) / 16) * 10;
    return Math.abs(y - 16) <= halfH;
  });

  // Pause bars ||
  const pause = createBitmapIcon((x, y) => {
    if (y < 6 || y > 26) return false;
    return (x >= 9 && x <= 13.8) || (x >= 18.2 && x <= 23);
  });

  // Previous |<
  const prev = createBitmapIcon((x, y) => {
    if (y < 7 || y > 25) return false;
    if (x >= 7 && x <= 10.2) return true;
    if (x >= 11 && x <= 24.5) {
      const halfH = ((x - 11) / 13.5) * 9;
      return Math.abs(y - 16) <= halfH;
    }
    return false;
  });

  // Next >|
  const next = createBitmapIcon((x, y) => {
    if (y < 7 || y > 25) return false;
    if (x >= 21.8 && x <= 25) return true;
    if (x >= 7.5 && x <= 21) {
      const halfH = ((21 - x) / 13.5) * 9;
      return Math.abs(y - 16) <= halfH;
    }
    return false;
  });

  taskbarIcons = { play, pause, prev, next };
  return taskbarIcons;
}

function sendMediaCommand(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('media:command', command);
  }
}

function applyTaskbarThumbBar() {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  try {
    const icons = getTaskbarIcons();
    const { hasTrack, isPlaying, canPrev, canNext, title, artist } = taskbarMediaState;

    mainWindow.setThumbarButtons([
      {
        tooltip: 'Previous',
        icon: icons.prev,
        flags: hasTrack && canPrev ? [] : ['disabled'],
        click: () => sendMediaCommand('previous'),
      },
      {
        tooltip: isPlaying ? 'Pause' : 'Play',
        icon: isPlaying ? icons.pause : icons.play,
        flags: hasTrack ? [] : ['disabled'],
        click: () => sendMediaCommand('togglePlayPause'),
      },
      {
        tooltip: 'Next',
        icon: icons.next,
        flags: hasTrack && canNext ? [] : ['disabled'],
        click: () => sendMediaCommand('next'),
      },
    ]);

    const nextWindowTitle =
      hasTrack && isPlaying && title
        ? `${title}${artist ? ` - ${artist}` : ''}`
        : 'Musify';
    mainWindow.setTitle(nextWindowTitle);
  } catch {
    // Ignore taskbar toolbar errors when window handle is not yet visible
  }
}

function getDataFilePath() {
  return path.join(app.getPath('userData'), 'musify-db.json');
}

function getDownloadsDir() {
  const dir = path.join(app.getPath('userData'), 'downloads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getEmbeddedWebDistRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web-dist');
  }
  return path.resolve(__dirname, '..', 'dist');
}

function getOtaRootDir() {
  const dir = path.join(app.getPath('userData'), 'ota-bundles');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getOtaActiveStatePath() {
  return path.join(app.getPath('userData'), 'ota-active.json');
}

function readEmbeddedBuildMeta() {
  try {
    const metaPath = path.join(getEmbeddedWebDistRoot(), 'ota-build-meta.json');
    if (!fs.existsSync(metaPath)) return null;
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}

function readActiveOtaState() {
  try {
    const statePath = getOtaActiveStatePath();
    if (!fs.existsSync(statePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (
      parsed &&
      parsed.appVersion === app.getVersion() &&
      typeof parsed.activeDir === 'string' &&
      fs.existsSync(path.join(parsed.activeDir, 'index.html'))
    ) {
      const embeddedMeta = readEmbeddedBuildMeta();
      if (
        embeddedMeta &&
        embeddedMeta.createdAt &&
        parsed.createdAt &&
        Date.parse(embeddedMeta.createdAt) >= Date.parse(parsed.createdAt)
      ) {
        return null;
      }
      return parsed;
    }
  } catch {
    // Fall back safely to embedded web-dist
  }
  return null;
}

function getWebDistRoot() {
  const activeOta = readActiveOtaState();
  if (activeOta) {
    return activeOta.activeDir;
  }
  return getEmbeddedWebDistRoot();
}

function getOtaMetadata() {
  const appVersion = app.getVersion() || '1.0.0';
  const activeOta = readActiveOtaState();
  const embeddedMeta = readEmbeddedBuildMeta();
  const updateId = activeOta?.updateId || embeddedMeta?.updateId || null;
  const createdAt = activeOta?.createdAt || embeddedMeta?.createdAt || null;
  return {
    appVersion,
    enabled: true,
    channel: 'desktop',
    runtimeVersion: appVersion,
    updateId,
    shortUpdateId: updateId ? String(updateId).slice(0, 8) : null,
    createdAt,
    isEmbeddedLaunch: !activeOta,
  };
}

function fetchBufferWithRedirects(urlString, timeoutMs = 20000, redirectDepth = 0) {
  if (redirectDepth > 6) {
    return Promise.reject(new Error('Too many redirects while fetching Desktop OTA update.'));
  }
  return new Promise((resolve, reject) => {
    const client = urlString.startsWith('https') ? https : http;
    const req = client.get(
      urlString,
      {
        headers: {
          'User-Agent': `Musify-Desktop/${app.getVersion() || '1.0.0'}`,
          Accept: '*/*',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlString).toString();
          fetchBufferWithRedirects(nextUrl, timeoutMs, redirectDepth + 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} while checking Desktop OTA`));
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Desktop OTA request timed out.'));
    });
    req.on('error', reject);
  });
}

async function fetchDesktopOtaManifest() {
  const raw = await fetchBufferWithRedirects(DESKTOP_OTA_MANIFEST_URL, 10000);
  const manifest = JSON.parse(raw.toString('utf8'));
  if (!manifest || typeof manifest.updateId !== 'string' || typeof manifest.bundleUrl !== 'string') {
    throw new Error('Invalid Desktop OTA manifest format.');
  }
  return manifest;
}

async function checkDesktopOtaUpdate() {
  try {
    const manifest = await fetchDesktopOtaManifest();
    const current = getOtaMetadata();
    if (manifest.appVersion && manifest.appVersion !== current.appVersion) {
      return {
        status: 'up-to-date',
        isUpdateAvailable: false,
        isRollback: false,
        updateId: current.updateId,
        createdAt: current.createdAt,
        message: `Newer desktop binary v${manifest.appVersion} requires installer update.`,
      };
    }

    if (
      manifest.createdAt &&
      current.createdAt &&
      Date.parse(manifest.createdAt) <= Date.parse(current.createdAt)
    ) {
      return {
        status: 'up-to-date',
        isUpdateAvailable: false,
        isRollback: false,
        updateId: current.updateId,
        createdAt: current.createdAt,
        message: 'Musify Desktop is up to date.',
      };
    }

    if (manifest.updateId && manifest.updateId !== current.updateId) {
      return {
        status: 'available',
        isUpdateAvailable: true,
        isRollback: false,
        updateId: manifest.updateId,
        createdAt: manifest.createdAt || null,
        message: manifest.message || 'A new Musify Desktop update is ready to install.',
      };
    }

    return {
      status: 'up-to-date',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: current.updateId,
      createdAt: current.createdAt,
      message: 'Musify Desktop is up to date.',
    };
  } catch (err) {
    return {
      status: 'error',
      isUpdateAvailable: false,
      isRollback: false,
      updateId: null,
      createdAt: null,
      message: err instanceof Error ? err.message : 'Unable to check for Desktop updates.',
    };
  }
}

async function downloadAndApplyDesktopOta(reloadImmediately = true) {
  try {
    const manifest = await fetchDesktopOtaManifest();
    const current = getOtaMetadata();
    if (manifest.appVersion && manifest.appVersion !== current.appVersion) {
      return {
        status: 'up-to-date',
        applied: false,
        updateId: current.updateId,
        message: `Desktop update targets v${manifest.appVersion}.`,
      };
    }
    if (
      manifest.updateId === current.updateId ||
      (manifest.createdAt &&
        current.createdAt &&
        Date.parse(manifest.createdAt) <= Date.parse(current.createdAt))
    ) {
      return {
        status: 'up-to-date',
        applied: false,
        updateId: current.updateId,
        message: 'Musify Desktop is already on the latest update.',
      };
    }

    const gzippedBuf = await fetchBufferWithRedirects(manifest.bundleUrl, 60000);
    if (manifest.sha256) {
      const actualHash = crypto.createHash('sha256').update(gzippedBuf).digest('hex');
      if (actualHash !== manifest.sha256) {
        throw new Error('Desktop OTA bundle checksum verification failed.');
      }
    }

    const decompressed = zlib.gunzipSync(gzippedBuf).toString('utf8');
    const payload = JSON.parse(decompressed);
    if (!payload || typeof payload.files !== 'object' || !payload.files['index.html']) {
      throw new Error('Desktop OTA bundle is incomplete (missing index.html).');
    }

    const safeFolder = String(manifest.updateId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || `${Date.now()}`;
    const otaRoot = getOtaRootDir();
    const targetDir = path.resolve(otaRoot, `ota_${safeFolder}_${Date.now()}`);
    fs.mkdirSync(targetDir, { recursive: true });

    for (const [relPath, b64] of Object.entries(payload.files)) {
      const cleanRel = String(relPath).replace(/^\/+/, '');
      const destFile = path.resolve(targetDir, cleanRel);
      if (!destFile.startsWith(targetDir + path.sep)) {
        throw new Error(`Unsafe file path in Desktop OTA bundle: ${relPath}`);
      }
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      fs.writeFileSync(destFile, Buffer.from(String(b64), 'base64'));
    }

    if (!fs.existsSync(path.join(targetDir, 'index.html'))) {
      throw new Error('Extracted Desktop OTA bundle missing index.html.');
    }

    const nextState = {
      updateId: manifest.updateId,
      appVersion: current.appVersion,
      createdAt: manifest.createdAt || new Date().toISOString(),
      activeDir: targetDir,
    };
    const tmpStatePath = `${getOtaActiveStatePath()}.tmp`;
    fs.writeFileSync(tmpStatePath, JSON.stringify(nextState, null, 2), 'utf8');
    fs.renameSync(tmpStatePath, getOtaActiveStatePath());

    // Prune older OTA bundle folders in background
    try {
      for (const entry of fs.readdirSync(otaRoot)) {
        const candidate = path.resolve(otaRoot, entry);
        if (candidate !== targetDir) {
          fs.rmSync(candidate, { recursive: true, force: true });
        }
      }
    } catch {
      // ignore cleanup failures
    }

    if (reloadImmediately && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          void mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
        }
      }, 250);
    }

    return {
      status: 'ready',
      applied: true,
      updateId: manifest.updateId,
      message: 'Desktop update installed. Reloading Musify...',
    };
  } catch (err) {
    return {
      status: 'error',
      applied: false,
      updateId: null,
      message: err instanceof Error ? err.message : 'Failed to install Desktop OTA update.',
    };
  }
}

function registerAllowedAudio(filePath) {
  const resolved = path.resolve(filePath);
  allowedAudioPaths.add(resolved);
  return `http://127.0.0.1:${serverPort}/__local_audio__?p=${encodeURIComponent(resolved)}`;
}

function seedExistingLocalPathsFromDb() {
  try {
    const dbPath = getDataFilePath();
    if (!fs.existsSync(dbPath)) return;
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    const tracks = parsed && parsed.tracks ? Object.values(parsed.tracks) : [];
    const downloads = parsed && parsed.downloads ? Object.values(parsed.downloads) : [];
    for (const item of [...tracks, ...downloads]) {
      if (item && typeof item.localUri === 'string' && item.localUri.includes('/__local_audio__?p=')) {
        const idx = item.localUri.indexOf('?p=');
        if (idx !== -1) {
          const decoded = decodeURIComponent(item.localUri.slice(idx + 3));
          if (fs.existsSync(decoded)) {
            allowedAudioPaths.add(path.resolve(decoded));
          }
        }
      }
    }
  } catch {
    // ignore corrupted cache on startup
  }
}

function collectAudioFilesRecursive(dirPath, acc = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectAudioFilesRecursive(full, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) {
        acc.push({ name: entry.name, filePath: full });
      }
    }
  }
  return acc;
}

function streamAudioFileWithRange(req, res, targetPath) {
  let stat;
  try {
    stat = fs.statSync(targetPath);
  } catch {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'audio/mpeg';
  const total = stat.size;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    const start = match ? Math.min(total - 1, Number(match[1])) : 0;
    const end = match && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(targetPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
    });
    fs.createReadStream(targetPath).pipe(res);
  }
}

function startInternalStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const webRoot = getWebDistRoot();
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

      if (reqUrl.pathname === '/__local_audio__') {
        const requested = reqUrl.searchParams.get('p');
        if (!requested) {
          res.writeHead(400);
          res.end('Missing path');
          return;
        }
        const resolved = path.resolve(requested);
        if (!allowedAudioPaths.has(resolved)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        streamAudioFileWithRange(req, res, resolved);
        return;
      }

      const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      let candidate = path.resolve(webRoot, relPath || 'index.html');
      if (!candidate.startsWith(path.resolve(webRoot))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
        candidate = path.join(webRoot, 'index.html');
      }

      fs.readFile(candidate, (err, content) => {
        if (err) {
          res.writeHead(404);
          res.end('Missing web bundle (run npm run desktop:build:web first)');
          return;
        }
        const ext = path.extname(candidate).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
        res.end(content);
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      serverPort = typeof address === 'object' && address ? address.port : 0;
      resolve(serverPort);
    });
  });
}

function downloadToFile(urlString, destPath, redirectDepth = 0) {
  if (redirectDepth > 5) {
    return Promise.reject(new Error('Too many redirects during download.'));
  }
  return new Promise((resolve, reject) => {
    const client = urlString.startsWith('https') ? https : http;
    const req = client.get(urlString, (response) => {
      if (
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.headers.location
      ) {
        response.resume();
        const nextUrl = new URL(response.headers.location, urlString).toString();
        downloadToFile(nextUrl, destPath, redirectDepth + 1).then(resolve).catch(reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`Download failed with HTTP ${response.statusCode}`));
        return;
      }

      const totalBytes = Number(response.headers['content-length'] || 0);
      let bytesWritten = 0;
      const out = fs.createWriteStream(destPath);
      response.on('data', (chunk) => {
        bytesWritten += chunk.length;
      });
      response.pipe(out);
      out.on('finish', () => {
        out.close(() => resolve({ bytesWritten, totalBytes: totalBytes || bytesWritten }));
      });
      out.on('error', (err) => {
        try {
          fs.unlinkSync(destPath);
        } catch {
          // ignore
        }
        reject(err);
      });
    });
    req.on('error', reject);
  });
}

function registerIpcHandlers() {
  ipcMain.handle('db:load', async () => {
    try {
      const dbPath = getDataFilePath();
      if (!fs.existsSync(dbPath)) return null;
      return fs.readFileSync(dbPath, 'utf8');
    } catch {
      return null;
    }
  });

  ipcMain.handle('db:save', async (_event, serialized) => {
    const dbPath = getDataFilePath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, String(serialized || '{}'), 'utf8');
  });

  ipcMain.handle('files:pickAudio', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Music Files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'aac'] }],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true, files: [] };
    }
    return {
      canceled: false,
      files: res.filePaths.map((p) => ({
        name: path.basename(p),
        fileUrl: registerAllowedAudio(p),
      })),
    };
  });

  ipcMain.handle('files:scanFolder', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Music Folder to Scan',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true, files: [] };
    }
    const folderPath = res.filePaths[0];
    const discovered = collectAudioFilesRecursive(folderPath);
    return {
      canceled: false,
      folderPath,
      files: discovered.map((item) => ({
        name: item.name,
        fileUrl: registerAllowedAudio(item.filePath),
      })),
    };
  });

  ipcMain.handle('files:pickJsonBackup', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Musify Backup',
      properties: ['openFile'],
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths[0]) {
      return { canceled: true };
    }
    const content = fs.readFileSync(res.filePaths[0], 'utf8');
    return { canceled: false, content };
  });

  ipcMain.handle('files:saveJsonBackup', async (_event, filename, content) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Musify Backup',
      defaultPath: path.join(app.getPath('documents'), filename || 'musify-backup.json'),
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    fs.writeFileSync(res.filePath, String(content || '{}'), 'utf8');
    return { canceled: false, filePath: res.filePath };
  });

  ipcMain.handle('files:pickAvatarImage', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Profile Picture',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (res.canceled || !res.filePaths[0]) {
      return { canceled: true };
    }
    const imgPath = res.filePaths[0];
    const ext = path.extname(imgPath).toLowerCase().replace('.', '') || 'jpeg';
    const b64 = fs.readFileSync(imgPath).toString('base64');
    return { canceled: false, dataUrl: `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b64}` };
  });

  ipcMain.handle('downloads:track', async (_event, url, filename, trackId) => {
    const safeName = `${String(trackId || 'track').replace(/[^a-zA-Z0-9_-]/g, '_')}_${path.basename(filename || 'track.mp3')}`;
    const destPath = path.join(getDownloadsDir(), safeName);
    const stats = await downloadToFile(url, destPath);
    return {
      localUri: registerAllowedAudio(destPath),
      bytesWritten: stats.bytesWritten,
      totalBytes: stats.totalBytes,
    };
  });

  ipcMain.handle('downloads:remove', async (_event, localUri) => {
    try {
      const idx = String(localUri || '').indexOf('?p=');
      if (idx === -1) return;
      const targetPath = path.resolve(decodeURIComponent(localUri.slice(idx + 3)));
      if (targetPath.startsWith(path.resolve(getDownloadsDir())) && fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    } catch {
      // ignore missing file
    }
  });

  ipcMain.handle('downloads:totalBytes', async () => {
    try {
      const dir = getDownloadsDir();
      let total = 0;
      for (const name of fs.readdirSync(dir)) {
        const st = fs.statSync(path.join(dir, name));
        if (st.isFile()) total += st.size;
      }
      return total;
    } catch {
      return 0;
    }
  });

  ipcMain.on('ota:getMetadataSync', (event) => {
    event.returnValue = getOtaMetadata();
  });

  ipcMain.handle('ota:check', async () => checkDesktopOtaUpdate());

  ipcMain.handle('ota:downloadAndApply', async (_event, reloadImmediately) =>
    downloadAndApplyDesktopOta(reloadImmediately !== false)
  );

  ipcMain.on('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });

  ipcMain.on('window:toggleMaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.on('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  });

  ipcMain.on('media:updateState', (_event, nextState) => {
    if (!nextState || typeof nextState !== 'object') return;
    taskbarMediaState = {
      hasTrack: Boolean(nextState.hasTrack),
      isPlaying: Boolean(nextState.isPlaying),
      canPrev: Boolean(nextState.canPrev),
      canNext: Boolean(nextState.canNext),
      title: typeof nextState.title === 'string' ? nextState.title.slice(0, 120) : '',
      artist: typeof nextState.artist === 'string' ? nextState.artist.slice(0, 120) : '',
    };
    applyTaskbarThumbBar();
  });
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  const isWin = process.platform === 'win32';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#000000',
    title: 'Musify',
    titleBarStyle: isMac ? 'hiddenInset' : isWin ? 'hidden' : 'default',
    ...(isWin
      ? {
          titleBarOverlay: {
            color: '#000000',
            symbolColor: '#B3B3B3',
            height: 56,
          },
        }
      : {}),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!isMac) {
    Menu.setApplicationMenu(null);
  }

  mainWindow.once('ready-to-show', () => {
    applyTaskbarThumbBar();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    applyTaskbarThumbBar();
  });

  mainWindow.on('show', () => {
    applyTaskbarThumbBar();
  });

  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error('Preload error:', preloadPath, error);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1:')) {
      return { action: 'allow' };
    }
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.MUSIFY_DEV_URL;
  if (devUrl && !app.isPackaged) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
  }
}

app.whenReady().then(async () => {
  await startInternalStaticServer();
  seedExistingLocalPathsFromDb();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

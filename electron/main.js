const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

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

function getDataFilePath() {
  return path.join(app.getPath('userData'), 'musify-db.json');
}

function getDownloadsDir() {
  const dir = path.join(app.getPath('userData'), 'downloads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getWebDistRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web-dist');
  }
  return path.resolve(__dirname, '..', 'dist');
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
  const webRoot = getWebDistRoot();
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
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
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#000000',
    title: 'Musify',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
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

'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
const IS_DEV =
  !app.isPackaged &&
  (process.env.ELECTRON_DEV === '1' ||
    process.env.NODE_ENV === 'development' ||
    Boolean(process.env.VITE_DEV_SERVER_URL));
const API_PROXY_TARGET = (
  process.env.KINGDOM_API_URL || 'http://127.0.0.1:3001'
).replace(/\/+$/, '');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

let mainWindow = null;
let staticServer = null;

function resolveDistDir() {
  return path.resolve(__dirname, '..', 'dist');
}

function resolveWindowIcon() {
  const candidates = [
    path.join(resolveDistDir(), 'assets', 'icons', 'shield.png'),
    path.resolve(__dirname, '..', 'public', 'assets', 'icons', 'shield.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function proxyApiRequest(req, res) {
  let targetUrl;
  try {
    targetUrl = new URL(req.url || '/api', API_PROXY_TARGET);
  } catch {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'INVALID_API_URL', message: 'Invalid KINGDOM_API_URL' }));
    return;
  }

  const transport = targetUrl.protocol === 'https:' ? https : http;
  const headers = { ...req.headers, host: targetUrl.host };
  delete headers['content-length'];

  const proxyReq = transport.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      headers,
      timeout: 6500,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    if (!res.headersSent) {
      res.writeHead(504, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'GATEWAY_TIMEOUT', message: 'Backend API timed out' }));
    }
  });

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          error: 'BACKEND_UNAVAILABLE',
          message: 'Local/remote API server is unreachable (offline mode active)',
        }),
      );
    }
  });

  req.pipe(proxyReq);
}

/**
 * Serves Vite's `dist/` build over loopback HTTP so root-relative `/assets/*`
 * paths, Web Audio, and localStorage work identically to Web/Capacitor builds.
 */
function startStaticDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const resolvedRoot = path.resolve(distDir);
    const indexPath = path.join(resolvedRoot, 'index.html');

    if (!fs.existsSync(indexPath)) {
      reject(
        new Error(
          `Built client not found at ${indexPath}. Run "npm run build --workspace=@kingdom-bastion/client" first.`,
        ),
      );
      return;
    }

    const server = http.createServer((req, res) => {
      const rawUrl = req.url || '/';

      // Forward /api/* requests to configured backend server
      if (rawUrl === '/api' || rawUrl.startsWith('/api/')) {
        proxyApiRequest(req, res);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      let pathname = '/';
      try {
        pathname = decodeURIComponent(new URL(rawUrl, 'http://127.0.0.1').pathname);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let filePath = path.resolve(resolvedRoot, relPath);

      // Guard against directory traversal
      if (!filePath.startsWith(resolvedRoot)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // SPA fallback for client routes; return 404 for missing asset files
        if (path.extname(relPath)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        filePath = indexPath;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        res.end('Internal Server Error');
      });
      stream.pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind loopback server port'));
        return;
      }
      resolve({
        server,
        url: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

async function createMainWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    title: 'Kingdom Bastion TD',
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#0f1419',
    autoHideMenuBar: true,
    show: false,
    icon: resolveWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // F11 (and Alt+Enter) fullscreen toggle
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const isF11 = input.key === 'F11';
    const isAltEnter = input.key === 'Enter' && input.alt && !input.control && !input.shift;

    if (isF11 || isAltEnter) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // Open external links in the OS default browser instead of spawning Electron windows
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  mainWindow = win;

  if (IS_DEV) {
    await win.loadURL(DEV_SERVER_URL);
    return;
  }

  if (process.env.ELECTRON_LOAD_FILE === '1') {
    await win.loadFile(path.join(resolveDistDir(), 'index.html'));
    return;
  }

  const started = await startStaticDistServer(resolveDistDir());
  staticServer = started.server;
  await win.loadURL(started.url);
}

ipcMain.handle('kingdom:toggle-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('kingdom:is-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isFullScreen();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app
    .whenReady()
    .then(createMainWindow)
    .catch((err) => {
      console.error('[Kingdom Bastion Electron] Failed to launch:', err);
      app.quit();
    });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow().catch((err) => {
        console.error('[Kingdom Bastion Electron] Failed to recreate window:', err);
      });
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
  });
}

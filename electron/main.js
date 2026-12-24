// Electron desktop shell (secure defaults).
//
// The app itself is the same web build + backend used in the browser:
// this main process starts the backend server (server/server.mjs) on a
// local port with the SQLite database inside the OS user-data folder,
// then loads the served app. In development (VITE_DEV=1) it loads the
// Vite dev server instead, which proxies /api to the same backend.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, shell } = require('electron');

let backend = null;
let mainWindow = null;

async function startBackend(userDataDir) {
  try {
    const serverUrl = pathToFileURL(path.join(__dirname, '..', 'server', 'server.mjs')).href;
    const { startServer } = await import(serverUrl);
    backend = await startServer({
      host: '127.0.0.1',
      port: 0, // ephemeral — the window loads whatever port we got
      dbPath: path.join(userDataDir, 'school.db'),
      staticDir: path.join(__dirname, '..', 'dist'),
    });
    return backend.port;
  } catch (err) {
    console.error('[school-management] backend failed to start:', err);
    backend = null;
    return null;
  }
}

function createWindow(appUrl) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    title: 'School Management',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Keep navigation inside our own local app; open external links in the OS browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(appUrl)) return { action: 'allow' };
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(appUrl)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  mainWindow.loadURL(appUrl);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  const devUrl = process.env.VITE_DEV ? 'http://127.0.0.1:5173' : null;
  const backendPort = await startBackend(app.getPath('userData'), devUrl ? 5174 : 0);
  const port = backendPort;
  const appUrl = devUrl || (port ? `http://127.0.0.1:${port}` : null);
  if (!appUrl) {
    app.quit();
    return;
  }
  createWindow(appUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(appUrl);
  });
});

app.on('window-all-closed', async () => {
  if (backend) {
    try {
      await backend.close();
    } catch {}
    backend = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

const { app, BrowserWindow, Tray, Menu, ipcMain, session, nativeImage } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

const BACKEND_DIR = path.resolve(__dirname, '../backend');
const BACKEND_PORT = Number(process.env.PORT) || 5000;
const BACKEND_ORIGIN = `http://127.0.0.1:${BACKEND_PORT}`;
const DEV_FRONTEND_ORIGIN = 'http://localhost:5173';
const TRUSTED_ORIGINS = new Set([
  BACKEND_ORIGIN,
  `http://localhost:${BACKEND_PORT}`,
  DEV_FRONTEND_ORIGIN,
]);

// Allow welcome audio to speak immediately after Windows login without waiting for a click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let tray = null;
let backendProcess = null;
let isQuitting = false;

const createTrayIcon = () => {
  // 16x16 PNG icon (dark navy background with cyan core)
  const base64Png =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVR4nGNgGAWjYBQMI0CCgYGBgZGBgYGRgYGBkQj9TAwMDIwMDAyMDIwMjMSoZ2JgYGBkYGBgZGBgYCRGPROUzcjAwMDIwMDAyMzAwMBIjHoW0twAAABJ3A4R9K8G/wAAAABJRU5ErkJggg==';
  return nativeImage.createFromDataURL(`data:image/png;base64,${base64Png}`);
};

const checkUrlReachable = (url, timeoutMs = 1200) =>
  new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });

const waitForBackend = async (maxWaitMs = 15000) => {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (await checkUrlReachable(`${BACKEND_ORIGIN}/api/health`, 800)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
};

const ensureBackendRunning = async () => {
  if (await checkUrlReachable(`${BACKEND_ORIGIN}/api/health`, 1000)) {
    return true;
  }

  backendProcess = spawn(process.execPath.includes('electron') ? 'node' : process.execPath, ['server.js'], {
    cwd: BACKEND_DIR,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      PORT: String(BACKEND_PORT),
      SERVE_FRONTEND: 'true',
      CLIENT_URL: `${DEV_FRONTEND_ORIGIN},${BACKEND_ORIGIN},http://localhost:${BACKEND_PORT}`,
    },
  });

  backendProcess.on('exit', () => {
    backendProcess = null;
  });

  return waitForBackend(15000);
};

const isOriginTrusted = (originUrl) => {
  if (!originUrl) return false;
  try {
    const parsed = new URL(originUrl);
    return TRUSTED_ORIGINS.has(parsed.origin);
  } catch {
    return false;
  }
};

const configurePermissions = () => {
  const allowedPermissions = new Set(['media', 'audioCapture', 'notifications']);
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (allowedPermissions.has(permission) && isOriginTrusted(requestingOrigin)) {
      return true;
    }
    return false;
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    if (allowedPermissions.has(permission) && isOriginTrusted(url)) {
      callback(true);
      return;
    }
    callback(false);
  });
};

const getLoginItemConfig = () => {
  if (app.isPackaged) {
    return { path: process.execPath, args: [] };
  }
  return {
    path: process.execPath,
    args: [path.resolve(__dirname)],
  };
};

const createTray = () => {
  if (tray) return;
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Personal Assistant — Active Voice Assistant');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Personal Assistant',
      click: () => {
        if (!mainWindow) return;
        mainWindow.show();
        mainWindow.focus();
      },
    },
    {
      label: 'Mute / Unmute Microphone',
      click: () => mainWindow?.webContents.send('nexus:tray-toggle-mute'),
    },
    {
      label: 'Welcome & Restart Voice',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.webContents.send('nexus:tray-restart-voice');
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Personal Assistant',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  });
};

const createMainWindow = async () => {
  const devReachable = await checkUrlReachable(DEV_FRONTEND_ORIGIN, 700);
  const startUrl = `${devReachable ? DEV_FRONTEND_ORIGIN : BACKEND_ORIGIN}/voice?autostart=1`;

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 820,
    minHeight: 600,
    title: 'Personal Assistant',
    backgroundColor: '#070B14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      partition: 'persist:nexus-ai',
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Allow Firebase Google Sign-In OAuth popups cleanly inside Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (
        parsed.hostname === 'accounts.google.com' ||
        parsed.hostname.endsWith('.firebaseapp.com') ||
        parsed.hostname.endsWith('.google.com')
      ) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 500,
            height: 660,
            autoHideMenuBar: true,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              partition: 'persist:nexus-ai',
            },
          },
        };
      }
    } catch {
      // ignore invalid URL
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(startUrl);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
};

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

ipcMain.handle('nexus:get-autostart', () => {
  const settings = app.getLoginItemSettings(getLoginItemConfig());
  return Boolean(settings.openAtLogin);
});

ipcMain.handle('nexus:set-autostart', (_event, enabled) => {
  const config = getLoginItemConfig();
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    path: config.path,
    args: config.args,
  });
  return Boolean(enabled);
});

app.whenReady().then(async () => {
  configurePermissions();
  await ensureBackendRunning();
  createTray();
  await createMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
    backendProcess = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});

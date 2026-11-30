import { app, BrowserWindow, Menu, dialog, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(desktopDir, '../..');
const appUrl = 'http://127.0.0.1:3000';
const iconPath = path.join(desktopDir, 'icon.png');
const nodeHome = path.join(root, '.tools', 'node');
const nodeBin = fs.existsSync(path.join(nodeHome, 'node.exe'))
  ? path.join(nodeHome, 'node.exe')
  : 'node';

let splash;
let mainWindow;
let backend;
let quitting = false;

app.setName('SmartPark');
app.setAppUserModelId('local.smartpark.app');

function logLine(message) {
  const dir = path.join(root, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'desktop.log'), `${new Date().toISOString()} ${message}\n`);
}

function setSplash(text) {
  if (!splash || splash.isDestroyed()) return;
  const safe = JSON.stringify(text);
  splash.webContents.executeJavaScript(`document.getElementById('status').textContent = ${safe}`).catch(() => undefined);
}

function waitForUrl(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        reject(new Error('Программа не успела запуститься. Проверьте data/desktop.log'));
        return;
      }
      setTimeout(tick, 400);
    };
    tick();
  });
}

function startBackend() {
  const env = {
    ...process.env,
    PATH: `${nodeHome};${process.env.PATH ?? ''}`,
  };
  for (const key of Object.keys(env)) {
    if (key.startsWith('ELECTRON')) delete env[key];
  }
  backend = spawn(nodeBin, [path.join(root, 'scripts', 'desktop-backend.mjs')], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const onData = (chunk) => {
    const text = chunk.toString();
    logLine(text.trimEnd());
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('STATUS ')) setSplash(line.slice(7));
    }
  };
  backend.stdout?.on('data', onData);
  backend.stderr?.on('data', onData);
  backend.on('exit', (code) => {
    logLine(`backend exited ${code}`);
    if (!quitting && code) {
      dialog.showErrorBox('SmartPark', `Фоновые службы остановились (код ${code}). Подробности в data/desktop.log`);
    }
  });
}

function stopBackend() {
  if (!backend || backend.killed) return;
  if (process.platform === 'win32' && backend.pid) {
    spawn('taskkill', ['/pid', String(backend.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  backend.kill('SIGTERM');
}

function createMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        {
          label: 'Обновить',
          accelerator: 'F5',
          click: () => mainWindow?.reload(),
        },
        { type: 'separator' },
        {
          label: 'Выход',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'О программе',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: 'SmartPark',
              message: 'SmartPark',
              detail: 'Касса билетов SmartPark. Локальный вход: admin@smartpark.local / admin123',
            });
          },
        },
      ],
    },
  ];
  if (process.env.SMARTPARK_DEBUG) {
    template[0].submenu.splice(1, 0, { role: 'toggleDevTools', label: 'Отладка' });
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'SmartPark',
    backgroundColor: '#f3efe7',
    autoHideMenuBar: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(desktopDir, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
    mainWindow?.setTitle('SmartPark');
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  return mainWindow;
}

async function boot() {
  splash = new BrowserWindow({
    width: 420,
    height: 280,
    resizable: false,
    maximizable: false,
    minimizable: false,
    frame: false,
    center: true,
    show: true,
    title: 'SmartPark',
    backgroundColor: '#1e2a32',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: { sandbox: true },
  });
  await splash.loadFile(path.join(desktopDir, 'splash.html'));
  startBackend();
  try {
    await waitForUrl(`${appUrl}/login`, 180000);
    createMenu();
    const window = createMainWindow();
    await window.loadURL(appUrl);
    window.show();
    splash.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logLine(message);
    if (splash && !splash.isDestroyed()) setSplash(message);
    dialog.showErrorBox('SmartPark', message);
    app.quit();
  }
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  stopBackend();
});
app.whenReady().then(() => void boot());

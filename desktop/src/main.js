// Ledgerly for Windows. A small Electron shell around the Ledgerly web app:
//
//   - By default it starts the Ledgerly server inside the app, on this computer only, and opens it
//     in a window. Nothing else needs installing and no internet is needed.
//   - If LEDGERLY_SERVER_URL is set in the settings file, it opens that server instead.
//
// Everything the person saves (agents, history, settings) lives in the app's data folder
// (%APPDATA%\Ledgerly on Windows).
import { app, BrowserWindow, dialog, Menu, nativeTheme, shell } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBackend } from './backend.js';
import {
  buildServerEnv,
  codeFromMessage,
  parseSettings,
  PREFERRED_PORT,
  resolveServerUrl,
  SETTINGS_TEMPLATE,
} from './settings.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..'); // the repository, or the staged copy of it
const serverDir = path.join(root, 'server', 'src');
const webDir = path.join(root, 'client', 'dist');
const iconFile = path.join(here, '..', 'build', 'icon.png');

app.setName('Ledgerly');
// Tests (and a second copy of the app on one computer) can keep their data somewhere else.
// The same folder whether the app is installed or run from the repository: %APPDATA%\\Ledgerly.
app.setPath(
  'userData',
  process.env.LEDGERLY_USER_DATA || path.join(app.getPath('appData'), 'Ledgerly'),
);
const dataDir = app.getPath('userData');
const settingsFile = path.join(dataDir, 'settings.env');
const logFile = path.join(dataDir, 'logs', 'ledgerly.log');

// ---- Log: the same lines the server prints in a terminal, kept in a file --------------------
mkdirSync(path.dirname(logFile), { recursive: true });
function write(level, args) {
  const line = args.map((a) => (typeof a === 'string' ? a : String(a?.stack ?? a))).join(' ');
  try {
    appendFileSync(logFile, `${new Date().toISOString()} ${level} ${line}\n`);
  } catch {
    // A log that cannot be written must never stop the app.
  }
}
// A Windows app has no console, so writing to it can fail; that must never stop the app.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});
function out(stream, level, args) {
  try {
    stream.write(args.join(' ') + '\n');
  } catch {
    // no console to write to
  }
  write(level, args);
}
console.log = (...a) => out(process.stdout, 'info', a);
console.warn = (...a) => out(process.stderr, 'warn', a);
console.error = (...a) => out(process.stderr, 'error', a);
const log = console;

// ---- One copy of the app ---------------------------------------------------------------------
let mainWindow = null;
let backend = null;
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
}
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

// ---- Sign-in codes -----------------------------------------------------------------------------
// In the demo setup no text message is sent: the code is shown in a small pop-up instead. It is
// not attached to the main window, so the person can keep it open while typing the code.
let lastCode = null;
function showCode(phone, body) {
  const code = codeFromMessage(body);
  if (!code) return;
  lastCode = code;
  if (process.env.LEDGERLY_NO_POPUP) return; // automated tests read the log instead
  dialog.showMessageBox({
    type: 'info',
    title: 'Ledgerly sign-in code',
    message: `Your sign-in code is ${code}`,
    detail:
      `For ${phone}. This is a demo: no text message is sent, the code is shown here instead.\n\n` +
      'Type it into Ledgerly. It works for 5 minutes.',
    buttons: ['OK'],
    noLink: true,
  });
}

// ---- Window ------------------------------------------------------------------------------------
function appUrl() {
  return backend?.url ?? serverUrlSetting.url;
}

function createWindow(url) {
  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 360,
    minHeight: 520,
    show: false,
    title: 'Ledgerly',
    icon: iconFile,
    autoHideMenuBar: true,
    // The same background the page paints first, so there is no white flash in dark mode.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1C0F16' : '#FFF7FA',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());

  const origin = new URL(url).origin;
  // A picture dropped anywhere the app does not handle would otherwise make the window open the
  // file itself and leave the app. Stay on the app's own pages; send real links to the browser.
  win.webContents.on('will-navigate', (event, target) => {
    if (new URL(target).origin !== origin) {
      event.preventDefault();
      if (/^https?:/.test(target)) shell.openExternal(target);
    }
  });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:/.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false),
  );
  win.webContents.on('did-fail-load', (_e, code, description) => {
    if (code === -3) return; // a load that was cancelled by the next one
    showFailurePage(win, `The page could not be loaded (${description}).`);
  });

  win.loadURL(url);
  return win;
}

function showFailurePage(win, message) {
  const html = `<!doctype html><meta charset="utf-8"><title>Ledgerly</title>
<body style="font:16px system-ui;margin:12vh auto;max-width:34rem;padding:0 1rem;color:#2B1020;background:#FFF7FA">
<h1 style="color:#C2185B">Ledgerly cannot open</h1><p>${message.replace(/</g, '&lt;')}</p>
<p>Settings file: <code>${settingsFile.replace(/</g, '&lt;')}</code></p></body>`;
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
}

// ---- Menu --------------------------------------------------------------------------------------
function buildMenu() {
  const dev = !app.isPackaged;
  return Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'Open settings file', click: () => shell.openPath(settingsFile) },
        { label: 'Open data folder', click: () => shell.openPath(dataDir) },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(dev ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Where is my sign-in code?',
          click: () =>
            dialog.showMessageBox({
              type: 'info',
              title: 'Sign-in code',
              message: lastCode
                ? `Your latest code is ${lastCode}`
                : 'No code has been requested yet',
              detail:
                'In the demo setup no text message is sent: the code appears in a pop-up window as soon as you press "Send code". To send real text messages, see the settings file (File, Open settings file).',
              buttons: ['OK'],
              noLink: true,
            }),
        },
        {
          label: `About Ledgerly ${app.getVersion()}`,
          click: () =>
            dialog.showMessageBox({
              type: 'info',
              title: 'About Ledgerly',
              message: `Ledgerly ${app.getVersion()}`,
              detail: `Data folder: ${dataDir}`,
              buttons: ['OK'],
              noLink: true,
            }),
        },
      ],
    },
  ]);
}

// ---- Start -------------------------------------------------------------------------------------
let serverUrlSetting = { url: '' };

async function start() {
  if (!existsSync(settingsFile)) writeFileSync(settingsFile, SETTINGS_TEMPLATE);
  const settings = parseSettings(readFileSync(settingsFile, 'utf8'));
  serverUrlSetting = resolveServerUrl(
    process.env.LEDGERLY_SERVER_URL ?? settings.LEDGERLY_SERVER_URL,
  );
  Menu.setApplicationMenu(buildMenu());

  if (serverUrlSetting.error) {
    mainWindow = new BrowserWindow({ width: 640, height: 420, title: 'Ledgerly', icon: iconFile });
    showFailurePage(mainWindow, serverUrlSetting.error);
    return;
  }

  if (!serverUrlSetting.url) {
    backend = await startBackend({
      serverDir,
      env: buildServerEnv({ dataDir, webDir, settings, env: process.env }),
      preferredPort: Number(process.env.LEDGERLY_PORT) || PREFERRED_PORT,
      onCode: showCode,
      log,
    });
    log.log(`Ledgerly is running at ${backend.url} (data: ${dataDir})`);
  } else {
    log.log(`Opening the Ledgerly server at ${serverUrlSetting.url}`);
  }

  mainWindow = createWindow(appUrl());
  mainWindow.on('closed', () => (mainWindow = null));
  if (process.env.LEDGERLY_SMOKE) smokeTest(mainWindow);
}

// `Ledgerly.exe` with LEDGERLY_SMOKE=1 opens the app, checks the page really loaded, writes one
// line to the log and exits. CI uses it on the installed app. Exit code 0 means it worked.
function smokeTest(win) {
  const fail = (why) => {
    console.error(`LEDGERLY_SMOKE_FAIL ${why}`);
    app.exit(1);
  };
  const timer = setTimeout(() => fail('timed out'), 60_000);
  win.webContents.once('did-finish-load', async () => {
    try {
      const health = await (await fetch(`${appUrl()}/api/health`)).json();
      const heading = await win.webContents.executeJavaScript(
        'new Promise((r) => { const t = setInterval(() => { const h = document.querySelector("h1"); if (h) { clearInterval(t); r(h.textContent); } }, 100); })',
      );
      clearTimeout(timer);
      console.log(`LEDGERLY_SMOKE_OK ${JSON.stringify({ health, heading })}`);
      app.exit(0);
    } catch (err) {
      fail(String(err?.message ?? err));
    }
  });
}

app
  .whenReady()
  .then(start)
  .catch((err) => {
    log.error('Could not start Ledgerly:', err);
    dialog.showErrorBox('Ledgerly could not start', String(err?.message ?? err));
    app.exit(1);
  });

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  backend?.close().catch(() => {});
});

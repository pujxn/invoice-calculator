import { _electron as electron, expect } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(here, '..', '..');
export const DEMO_SUPERADMIN = '+91 99999 00000';
export const demoInvoice = (name) => path.join(repo, 'docs', 'demo', name);

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Starts the app with its own empty data folder (or an existing one, to test a restart).
// Returns { app, page, dataDir, close }.
export async function launch({ dataDir, env = {}, size } = {}) {
  dataDir ??= await mkdtemp(path.join(tmpdir(), 'ledgerly-desktop-'));
  const exe = process.env.LEDGERLY_EXE;
  const app = await electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: [path.join(repo, 'desktop')] }),
    env: {
      ...process.env,
      LEDGERLY_USER_DATA: dataDir,
      LEDGERLY_PORT: String(await freePort()),
      LEDGERLY_NO_POPUP: '1',
      // Linux CI and containers run as root without a sandbox; Windows does not need this.
      ...(process.platform === 'linux' ? { ELECTRON_DISABLE_SANDBOX: '1' } : {}),
      ...env,
    },
  });
  const page = await app.firstWindow();
  if (size) {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        BrowserWindow.getAllWindows()[0].setContentSize(w, h);
      },
      [size.width, size.height],
    );
  }
  return { app, page, dataDir, close: () => app.close() };
}

// The newest sign-in code the app has "sent". In the demo setup it is written to the log.
export async function latestCode(dataDir, after = 0) {
  const logFile = path.join(dataDir, 'logs', 'ledgerly.log');
  let code;
  await expect
    .poll(
      async () => {
        const text = await readFile(logFile, 'utf8').catch(() => '');
        const all = [...text.matchAll(/Your Ledgerly code is (\d{6})/g)];
        code = all.length > after ? all.at(-1)[1] : undefined;
        return code;
      },
      { message: 'the sign-in code was never logged' },
    )
    .toBeTruthy();
  return code;
}

// Signs in through the real sign-in page: asks for the code, reads it from the log, types it.
export async function signIn(win, phone, dataDir) {
  const text = await readFile(path.join(dataDir, 'logs', 'ledgerly.log'), 'utf8').catch(() => '');
  const before = [...text.matchAll(/Your Ledgerly code is (\d{6})/g)].length;
  await win.getByLabel('Mobile number').fill(phone);
  await win.getByRole('button', { name: 'Send code' }).click();
  const code = await latestCode(dataDir, before);
  await win.getByLabel('6-digit code').fill(code);
  await win.getByRole('button', { name: 'Sign in' }).click();
}

// Drops files onto an element the way the operating system does (the page cannot tell the
// difference), so the test needs no real mouse drag.
export async function dropFiles(target, files) {
  const { readFile: read } = await import('node:fs/promises');
  const payload = await Promise.all(
    files.map(async (file) => ({
      name: path.basename(file),
      type: file.endsWith('.png') ? 'image/png' : 'image/jpeg',
      b64: (await read(file)).toString('base64'),
    })),
  );
  await target.evaluate((zone, list) => {
    const data = new DataTransfer();
    for (const f of list) {
      data.items.add(
        new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }),
      );
    }
    for (const type of ['dragenter', 'dragover', 'drop']) {
      zone.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }
  }, payload);
}

// For reviewing the screens: with SCREENSHOT_DIR set, saves the page as a desktop-sized and a
// phone-sized picture. Does nothing otherwise.
export async function shot(app, win, name) {
  const dir = process.env.SCREENSHOT_DIR;
  if (!dir) return;
  const sizes = [
    ['desktop', 1180, 760],
    ['phone', 390, 780],
  ];
  for (const [label, width, height] of sizes) {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        BrowserWindow.getAllWindows()[0].setContentSize(w, h);
      },
      [width, height],
    );
    await win.waitForTimeout(250);
    await win.screenshot({ path: path.join(dir, label, `${name}.png`), fullPage: true });
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1180, 760);
  });
}

import { expect, test } from '@playwright/test';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startBackend } from '../src/backend.js';
import { buildServerEnv } from '../src/settings.js';
import { DEMO_SUPERADMIN, demoInvoice, dropFiles, launch, repo, shot, signIn } from './helpers.js';

// These tests start the real Ledgerly desktop app (Electron) and drive its window. Nothing is
// mocked: the server inside the app is the real server and pictures are read with the real local
// OCR. The sign-in code is read from the app's log, because the demo setup sends no text message.
const AGENT = '+91 98765 43210';
const upload = (win) => win.getByRole('region', { name: 'Upload your invoice' });

let session;
test.afterEach(async () => {
  await session?.close().catch(() => {});
  session = undefined;
});

async function signInAsAgent(win, dataDir) {
  await signIn(win, DEMO_SUPERADMIN, dataDir);
  await expect(win.getByRole('heading', { name: 'Add an agent' })).toBeVisible();
  await win.getByLabel('Name').fill('Asha Rao');
  await win.getByLabel('Mobile number').fill(AGENT);
  await win.getByRole('button', { name: 'Add agent' }).click();
  await expect(win.getByText('Asha Rao was added.')).toBeVisible();
  await win.getByRole('button', { name: 'Sign out' }).click();
  await signIn(win, AGENT, dataDir);
  await expect(upload(win)).toBeVisible();
}

test('opens in its own window with the Ledgerly sign-in page, served from this computer', async () => {
  session = await launch();
  const { app, page } = session;
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await page.title()).toMatch(/Ledgerly/);
  expect(page.url()).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);
  expect(await app.evaluate(({ app: a }) => a.getName())).toBe('Ledgerly');
  await shot(app, page, 'desktop-01-sign-in');
});

test('sign in with the code from the pop-up, add an agent, then drop a picture on the window', async () => {
  session = await launch();
  const { app, page, dataDir } = session;
  await signInAsAgent(page, dataDir);
  await shot(app, page, 'desktop-02-upload');

  // The first sign-in wrote the settings file the person can edit later.
  expect(await readFile(path.join(dataDir, 'settings.env'), 'utf8')).toContain('SUPERADMIN_PHONES');

  // Drag a picture onto the upload area (a real file from the demo kit).
  await dropFiles(upload(page), [demoInvoice('demo-1-net-debit.png')]);
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await shot(app, page, 'desktop-03-dropped');

  // The free reader on this computer (no internet, no key) finds the two amounts.
  await page.getByRole('button', { name: 'Read amounts' }).click();
  await expect(page.getByRole('heading', { name: 'Amounts we found' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByLabel(/^Debit/)).toHaveValue('125050.00');
  await expect(page.getByLabel(/^Credit/)).toHaveValue('40000.00');
  await shot(app, page, 'desktop-04-amounts');

  await page.getByRole('button', { name: 'Calculate final amount' }).click();
  const final = page.getByTestId('final');
  await expect(final).toContainText('Net Debit');
  await expect(final.locator('.final-amount')).toHaveText('₹85,050.00');
  await shot(app, page, 'desktop-05-final-amount');
});

test('dropping several pictures at once reads them all and shows one combined total', async () => {
  session = await launch();
  const { app, page, dataDir } = session;
  await signInAsAgent(page, dataDir);

  await dropFiles(upload(page), [
    demoInvoice('demo-1-net-debit.png'),
    demoInvoice('demo-2-net-credit.png'),
    demoInvoice('demo-3-balanced.png'),
  ]);
  await expect(page.getByRole('heading', { name: 'Several invoices at once' })).toBeVisible();
  await expect(page.getByText(/All 3 finished/)).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('batch-final')).toContainText('₹2,475.00');
  await shot(app, page, 'desktop-06-batch-total');
});

test('a picture dropped where the app has no drop area cannot take the window away', async () => {
  session = await launch();
  const { page } = session;
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  const home = page.url();
  // What the window does when the system hands it a file to open: it must stay on the app.
  await page.evaluate(() => {
    window.location.href = 'file:///dropped-invoice.png';
  });
  await page.waitForTimeout(800);
  expect(page.url()).toBe(home);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('an added agent is kept when the app is closed and opened again', async () => {
  session = await launch();
  const { page, dataDir } = session;
  await signInAsAgent(page, dataDir);
  await session.close();

  session = await launch({ dataDir });
  const again = session.page;
  await signIn(again, DEMO_SUPERADMIN, dataDir);
  await expect(again.getByTestId('agent').filter({ hasText: 'Asha Rao' })).toBeVisible();
  // Everything lives in the person's own data folder.
  expect((await stat(path.join(dataDir, 'data', 'agents.json'))).isFile()).toBe(true);
});

test('with LEDGERLY_SERVER_URL set it opens that server and starts none of its own', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'ledgerly-remote-'));
  const remote = await startBackend({
    serverDir: path.join(repo, 'server', 'src'),
    env: buildServerEnv({ dataDir, webDir: path.join(repo, 'client', 'dist') }),
    log: { log() {}, warn() {}, error() {} },
  });
  try {
    session = await launch({ env: { LEDGERLY_SERVER_URL: `${remote.url}/` } });
    const { page } = session;
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(page.url()).toBe(`${remote.url}/login`);
    const log = await readFile(path.join(session.dataDir, 'logs', 'ledgerly.log'), 'utf8');
    expect(log).toContain(`Opening the Ledgerly server at ${remote.url}`);
    expect(log).not.toContain('Ledgerly is running at');
  } finally {
    await session?.close().catch(() => {});
    session = undefined;
    await remote.close();
  }
});

test('a bad LEDGERLY_SERVER_URL says what is wrong instead of showing a blank window', async () => {
  session = await launch({ env: { LEDGERLY_SERVER_URL: 'ftp://nope' } });
  await expect(session.page.getByText(/must start with http:\/\/ or https:\/\//)).toBeVisible();
});

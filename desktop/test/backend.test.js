import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBackend } from '../src/backend.js';
import { buildServerEnv } from '../src/settings.js';

const serverDir = fileURLToPath(new URL('../../server/src', import.meta.url));
const quiet = { log() {}, warn() {}, error() {} };

async function start(options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ledgerly-backend-'));
  const webDir = path.join(dir, 'web');
  await mkdir(webDir);
  await writeFile(path.join(webDir, 'index.html'), '<!doctype html><title>Ledgerly app</title>');
  const env = buildServerEnv({ dataDir: dir, webDir });
  return startBackend({ serverDir, env, log: quiet, ...options });
}

test('the built-in server listens on this computer only and serves the app and the API', async (t) => {
  const backend = await start();
  t.after(() => backend.close());
  assert.match(backend.url, /^http:\/\/127\.0\.0\.1:\d+$/);

  const page = await fetch(`${backend.url}/login`);
  assert.match(await page.text(), /Ledgerly app/);
  const health = await (await fetch(`${backend.url}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.providers.sms, 'console');
  assert.equal(health.providers.vision, 'ocr');
});

test('in the demo setup the sign-in code goes to the pop-up callback, not a text message', async (t) => {
  const codes = [];
  const backend = await start({ onCode: (phone, body) => codes.push({ phone, body }) });
  t.after(() => backend.close());

  // The demo superadmin can sign in without being added first.
  const res = await fetch(`${backend.url}/api/auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '+919999900000' }),
  });
  assert.equal(res.status, 200);
  assert.equal(codes.length, 1);
  assert.equal(codes[0].phone, '+919999900000');
  assert.match(codes[0].body, /\b\d{6}\b/);
});

test('if the preferred port is busy it quietly uses another one', async (t) => {
  const blocker = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => blocker.once('listening', resolve));
  t.after(() => blocker.close());
  const busy = blocker.address().port;

  const backend = await start({ preferredPort: busy });
  t.after(() => backend.close());
  assert.notEqual(backend.port, busy);
  assert.equal((await fetch(`${backend.url}/api/health`)).status, 200);
});

test('close stops the server', async () => {
  const backend = await start();
  await backend.close();
  await assert.rejects(fetch(`${backend.url}/api/health`));
});

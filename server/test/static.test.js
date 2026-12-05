import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { startTestApp } from './helpers.js';

async function webFolder() {
  const dir = await mkdtemp(path.join(tmpdir(), 'ledgerly-web-'));
  await mkdir(path.join(dir, 'assets'));
  await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>Ledgerly app</title>');
  await writeFile(path.join(dir, 'assets', 'app.js'), 'console.log(1)');
  return dir;
}

test('config: STATIC_DIR is off unless set', () => {
  assert.equal(loadConfig({}).staticDir, '');
  assert.equal(loadConfig({ STATIC_DIR: '/tmp/web' }).staticDir, path.resolve('/tmp/web'));
});

test('without STATIC_DIR the server serves no web pages', async (t) => {
  const app = await startTestApp();
  t.after(app.close);
  const res = await fetch(`${app.base}/`);
  assert.equal(res.status, 404);
});

test('with STATIC_DIR the server serves the web app and falls back to index.html', async (t) => {
  const app = await startTestApp({ env: { STATIC_DIR: await webFolder() } });
  t.after(app.close);

  const home = await fetch(`${app.base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Ledgerly app/);

  // A page route that only exists in the browser (reloading /history) still gets the app.
  const deep = await fetch(`${app.base}/history`);
  assert.equal(deep.status, 200);
  assert.match(await deep.text(), /Ledgerly app/);

  const asset = await fetch(`${app.base}/assets/app.js`);
  assert.equal(asset.status, 200);
  assert.equal(await asset.text(), 'console.log(1)');

  // A missing file is a 404, not the app.
  assert.equal((await fetch(`${app.base}/assets/missing.js`)).status, 404);
});

test('with STATIC_DIR the API still answers in JSON and unknown /api paths are 404 JSON', async (t) => {
  const app = await startTestApp({ env: { STATIC_DIR: await webFolder() } });
  t.after(app.close);
  const health = await app.call('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  const unknown = await app.call('GET', '/api/nope');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'Not found.');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createHistoryStore } from '../src/history/store.js';
import { startTestApp } from './helpers.js';
import { firstEvents, withEdit, MERGE_WINDOW_MS, MAX_EVENTS } from '../src/history/audit.js';
import { createReadingLog } from '../src/history/readings.js';

const ME = '+447700900123';
const OTHER = '+447700900456';
const PIC = 'c'.repeat(32);

// ---- audit.js on its own ----------------------------------------------------------------

const at = (ms) => new Date(1_700_000_000_000 + ms).toISOString();

test('typed by hand: one "entered" line with both amounts', () => {
  const events = firstEvents({
    at: at(0),
    by: ME,
    worked: { debit: '10', credit: '0' },
    reading: null,
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'entered');
  assert.equal(events[0].by, ME);
  assert.deepEqual(events[0].changes, [
    { field: 'debit', from: null, to: '10.00' },
    { field: 'credit', from: null, to: '0.00' },
  ]);
});

test('read then saved unchanged: only the reader line, nothing counted as an edit', () => {
  const reading = { provider: 'ocr', at: at(-5000), debit: '1,250.50', credit: null };
  const events = firstEvents({
    at: at(0),
    by: ME,
    worked: { debit: '1250.50', credit: '0' }, // blank credit saved as 0 is not a change
    reading,
  });
  assert.deepEqual(
    events.map((e) => e.kind),
    ['read'],
  );
  assert.equal(events[0].by, null);
  assert.equal(events[0].source, 'ocr');
  assert.equal(events[0].at, reading.at);
  assert.deepEqual(events[0].changes, [{ field: 'debit', from: null, to: '1250.50' }]);
});

test('read then corrected before saving: reader line plus a before-save edit with old and new', () => {
  const reading = { provider: 'claude', at: at(-1000), debit: '1250', credit: '400' };
  const events = firstEvents({
    at: at(0),
    by: ME,
    worked: { debit: '1520', credit: '400' },
    reading,
  });
  assert.deepEqual(
    events.map((e) => [e.kind, e.stage]),
    [
      ['read', null],
      ['edited', 'before_save'],
    ],
  );
  assert.deepEqual(events[1].changes, [{ field: 'debit', from: '1250.00', to: '1520.00' }]);
  assert.equal(events[1].by, ME);
  assert.equal(events[1].source, 'claude');
});

test('an amount the reader missed and the person filled in shows as from nothing', () => {
  const reading = { provider: 'ocr', at: at(-1), debit: '5', credit: null };
  const events = firstEvents({ at: at(0), by: ME, worked: { debit: '5', credit: '2' }, reading });
  assert.deepEqual(events[1].changes, [{ field: 'credit', from: null, to: '2.00' }]);
});

test('later corrections add lines; the old list is never changed', () => {
  const before = { debit: '10', credit: '0' };
  const audit = firstEvents({ at: at(0), by: ME, worked: before, reading: null });
  const frozen = JSON.stringify(audit);
  const next = withEdit(audit, {
    at: at(MERGE_WINDOW_MS + 1),
    by: ME,
    before,
    after: { debit: '12', credit: '0' },
    nowMs: 1_700_000_000_000 + MERGE_WINDOW_MS + 1,
  });
  assert.equal(JSON.stringify(audit), frozen);
  assert.equal(next.length, 2);
  assert.equal(next[1].stage, 'after_save');
  assert.deepEqual(next[1].changes, [{ field: 'debit', from: '10.00', to: '12.00' }]);
});

test('no change (same value in another spelling) adds nothing', () => {
  const audit = firstEvents({
    at: at(0),
    by: ME,
    worked: { debit: '10', credit: '0' },
    reading: null,
  });
  const same = withEdit(audit, {
    at: at(1),
    by: ME,
    before: { debit: '10', credit: '0' },
    after: { debit: '10.00', credit: '' },
    nowMs: 1_700_000_000_001,
  });
  assert.equal(same, audit);
});

test('quick corrections by one person merge into one line from the first value to the last', () => {
  const start = { debit: '1', credit: '0' };
  let audit = firstEvents({ at: at(0), by: ME, worked: start, reading: null });
  const t0 = MERGE_WINDOW_MS + 10_000;
  let current = start;
  for (const [i, debit] of ['12', '125', '1250'].entries()) {
    const ms = t0 + i * 1000;
    audit = withEdit(audit, {
      at: at(ms),
      by: ME,
      before: current,
      after: { debit, credit: '0' },
      nowMs: 1_700_000_000_000 + ms,
    });
    current = { debit, credit: '0' };
  }
  assert.equal(audit.length, 2);
  assert.deepEqual(audit[1].changes, [{ field: 'debit', from: '1.00', to: '1250.00' }]);
  // Going back to the starting value leaves no line at all.
  const back = withEdit(audit, {
    at: at(t0 + 5000),
    by: ME,
    before: current,
    after: start,
    nowMs: 1_700_000_000_000 + t0 + 5000,
  });
  assert.equal(back.length, 1);
});

test('a different person, or a long pause, starts a new line', () => {
  const start = { debit: '1', credit: '0' };
  const base = firstEvents({ at: at(0), by: ME, worked: start, reading: null });
  const t = MERGE_WINDOW_MS + 5000;
  const one = withEdit(base, {
    at: at(t),
    by: ME,
    before: start,
    after: { debit: '2', credit: '0' },
    nowMs: 1_700_000_000_000 + t,
  });
  const other = withEdit(one, {
    at: at(t + 1000),
    by: OTHER,
    before: { debit: '2', credit: '0' },
    after: { debit: '3', credit: '0' },
    nowMs: 1_700_000_000_000 + t + 1000,
  });
  assert.equal(other.length, 3);
  const later = withEdit(one, {
    at: at(t + MERGE_WINDOW_MS + 1),
    by: ME,
    before: { debit: '2', credit: '0' },
    after: { debit: '3', credit: '0' },
    nowMs: 1_700_000_000_000 + t + MERGE_WINDOW_MS + 1,
  });
  assert.equal(later.length, 3);
});

test('the trail stops growing at its cap but keeps its first two lines', () => {
  let audit = firstEvents({
    at: at(0),
    by: ME,
    worked: { debit: '1', credit: '0' },
    reading: { provider: 'ocr', at: at(-1), debit: '0', credit: '0' },
  });
  let current = { debit: '1', credit: '0' };
  for (let i = 0; i < MAX_EVENTS + 20; i += 1) {
    const ms = (i + 1) * (MERGE_WINDOW_MS + 1);
    const after = { debit: String(i + 2), credit: '0' };
    audit = withEdit(audit, {
      at: at(ms),
      by: ME,
      before: current,
      after,
      nowMs: 1_700_000_000_000 + ms,
    });
    current = after;
  }
  assert.equal(audit.length, MAX_EVENTS);
  assert.equal(audit[0].kind, 'read');
  assert.equal(audit[1].stage, 'before_save');
});

test('the reading log forgets old readings and is private to its owner', () => {
  const clock = { t: 1_700_000_000_000 };
  const log = createReadingLog({ now: () => clock.t, ttlMs: 1000, max: 2 });
  log.record(ME, PIC, { provider: 'ocr', debit: '5', credit: null });
  assert.equal(log.get(ME, PIC).debit, '5');
  assert.equal(log.get(OTHER, PIC), null);
  clock.t += 1001;
  assert.equal(log.get(ME, PIC), null);
  for (const id of ['1', '2', '3']) log.record(ME, id, { provider: 'ocr', debit: id });
  assert.equal(log.get(ME, '1'), null, 'over the cap, the oldest goes');
  assert.equal(log.get(ME, '3').debit, '3');
});

// ---- through the HTTP API ---------------------------------------------------------------

const png = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();

const fakeVision = (answer) => ({
  name: 'fake',
  model: 'fake-1',
  async extract() {
    return answer;
  },
});

async function readPicture(app, token) {
  const up = await app.upload(token, await png(), { filename: 'inv.png', type: 'image/png' });
  assert.equal(up.status, 201);
  const read = await app.call('POST', `/api/invoices/${up.body.id}/extract`, { token });
  assert.equal(read.status, 200);
  return read.body;
}

const READ = { readable: true, debit: '1,250.50', credit: '400', confidence: 'high', notes: '' };

test('what the reader found is kept; a correction before saving shows old and new', async () => {
  const app = await startTestApp({ vision: fakeVision(READ) });
  try {
    const token = await app.signIn(ME);
    const read = await readPicture(app, token);
    const saved = await app.call('POST', '/api/history', {
      token,
      body: { debit: '1520.50', credit: '400', imageRef: read.invoiceId, method: 'ocr' },
    });
    assert.equal(saved.status, 201);
    const { audit } = saved.body;
    assert.deepEqual(
      audit.map((e) => [e.kind, e.stage, e.by]),
      [
        ['read', null, null],
        ['edited', 'before_save', ME],
      ],
    );
    assert.deepEqual(
      audit[0].changes.map((c) => c.to),
      ['1250.50', '400.00'],
    );
    assert.deepEqual(audit[1].changes, [{ field: 'debit', from: '1250.50', to: '1520.50' }]);

    // A later correction (a long enough pause later) adds a third line.
    app.advance(MERGE_WINDOW_MS + 1000);
    const patched = await app.call('PATCH', `/api/history/${saved.body.id}`, {
      token,
      body: { debit: '1520.50', credit: '450' },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.audit.length, 3);
    assert.deepEqual(patched.body.audit[2].changes, [
      { field: 'credit', from: '400.00', to: '450.00' },
    ]);
    assert.equal(patched.body.audit[2].stage, 'after_save');
    assert.equal(patched.body.audit[2].at, new Date(app.clock.t).toISOString());

    // The same trail comes back when the invoice is opened or listed.
    const opened = await app.call('GET', `/api/history/${saved.body.id}`, { token });
    assert.deepEqual(opened.body.audit, patched.body.audit);
    const listed = await app.call('GET', '/api/history', { token });
    assert.deepEqual(listed.body.entries[0].audit, patched.body.audit);
  } finally {
    await app.close();
  }
});

test('an invoice saved exactly as read has only the reader line', async () => {
  const app = await startTestApp({ vision: fakeVision(READ) });
  try {
    const token = await app.signIn(ME);
    const read = await readPicture(app, token);
    const saved = await app.call('POST', '/api/history', {
      token,
      body: {
        debit: read.debit,
        credit: read.credit,
        imageRef: read.invoiceId,
        method: 'ocr',
      },
    });
    assert.deepEqual(
      saved.body.audit.map((e) => e.kind),
      ['read'],
    );
  } finally {
    await app.close();
  }
});

test('typed by hand with no reading: an "entered" line, and edits are attributed to the signed-in agent', async () => {
  const app = await startTestApp();
  try {
    const token = await app.signIn(ME);
    const saved = await app.call('POST', '/api/history', {
      token,
      body: { debit: '10', credit: '', method: 'manual' },
    });
    assert.deepEqual(
      saved.body.audit.map((e) => [e.kind, e.by]),
      [['entered', ME]],
    );
    app.advance(MERGE_WINDOW_MS + 1000);
    const patched = await app.call('PATCH', `/api/history/${saved.body.id}`, {
      token,
      body: { debit: '12', credit: '' },
    });
    assert.equal(patched.body.audit.at(-1).by, ME);
  } finally {
    await app.close();
  }
});

test('the browser cannot make up what was "read": a reading field in the request is ignored', async () => {
  const app = await startTestApp();
  try {
    const token = await app.signIn(ME);
    const saved = await app.call('POST', '/api/history', {
      token,
      body: { debit: '10', method: 'manual', reading: { provider: 'ocr', debit: '99' }, audit: [] },
    });
    assert.deepEqual(
      saved.body.audit.map((e) => e.kind),
      ['entered'],
    );
  } finally {
    await app.close();
  }
});

test("another agent's picture reading is not used for my invoice", async () => {
  const app = await startTestApp({ vision: fakeVision(READ) });
  try {
    const mine = await app.signIn(ME);
    const read = await readPicture(app, mine);
    const other = await app.signIn(OTHER);
    const saved = await app.call('POST', '/api/history', {
      token: other,
      body: { debit: '1', imageRef: read.invoiceId, method: 'manual' },
    });
    assert.deepEqual(
      saved.body.audit.map((e) => e.kind),
      ['entered'],
    );
  } finally {
    await app.close();
  }
});

test('invoices saved before the audit trail existed open with an empty trail and can start one', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ledgerly-legacy-'));
  const file = path.join(dir, 'history.json');
  const id = 'd'.repeat(32);
  const legacy = {
    id,
    owner: ME,
    agentId: ME,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    debit: '5.00',
    credit: '0.00',
    net: '5.00',
    netRounded: '5.00',
    type: 'debit',
    imageRef: null,
    method: 'manual',
  };
  await writeFile(file, JSON.stringify({ version: 1, entries: [legacy] }));
  try {
    const store = createHistoryStore({ file, now: () => 1_700_000_000_000 });
    assert.deepEqual((await store.get(ME, id)).audit, []);
    assert.deepEqual((await store.list(ME))[0].audit, []);
    const changed = await store.update(ME, id, { debit: '6', credit: '0' });
    assert.deepEqual(
      changed.audit.map((e) => [e.kind, e.stage, e.by]),
      [['edited', 'after_save', ME]],
    );
    assert.deepEqual(changed.audit[0].changes, [{ field: 'debit', from: '5.00', to: '6.00' }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

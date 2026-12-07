import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryStore } from '../src/history/store.js';
import { summarize } from '../src/agents/totals.js';
import sharp from 'sharp';
import { startTestApp } from './helpers.js';

const ME = '+919876543210';
const PIC = 'a'.repeat(32);

// The whiteboard's marks: what the reader found is crossed out when the person corrected it, and
// ticked when it was kept. The store works the marks out from the audit trail (the reading the
// server remembered, never one sent by the browser); nobody can send them.
const reading = (debit, credit) => ({
  provider: 'ocr',
  at: '2026-11-10T11:59:00.000Z',
  debit,
  credit,
});

test('an amount left as read is ticked, a changed one is corrected', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '5000',
    credit: '7000',
    imageRef: PIC,
    method: 'ocr',
    reading: reading('5060', '7000.00'),
  });
  assert.deepEqual(entry.read, { debit: '5060.00', credit: '7000.00' });
  assert.deepEqual(entry.marks, { debit: 'corrected', credit: 'ticked' });
});

test('a side with no amount before or after has no mark; a typed-in amount counts as corrected', async () => {
  const store = createHistoryStore();
  const none = (await store.save(ME, { debit: '900', reading: reading('900', null) })).entry;
  assert.deepEqual(none.marks, { debit: 'ticked', credit: null });
  const typed = (
    await store.save(ME, { debit: '900', credit: '40', reading: reading('900', null) })
  ).entry;
  assert.deepEqual(typed.marks, { debit: 'ticked', credit: 'corrected' });
  assert.equal(typed.read.credit, '');
});

test('typing the reading another way (commas, trailing zeros) is still ticked', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '1,25,000.0',
    credit: '0',
    reading: reading('125000', null),
  });
  assert.deepEqual(entry.marks, { debit: 'ticked', credit: null });
});

test('no reading (typed by hand, or saved before marks) means no marks', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, { debit: '10', method: 'manual' });
  assert.equal(entry.read, null);
  assert.equal(entry.marks, null);
  // Nothing the browser sends can make a reading or marks appear.
  const sent = (
    await store.save(ME, { debit: '10', read: { debit: '1' }, marks: { debit: 'ticked' } })
  ).entry;
  assert.equal(sent.read, null);
  assert.equal(sent.marks, null);
});

test('a later correction updates the marks but keeps the first reading', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '5060',
    credit: '0',
    imageRef: PIC,
    reading: reading('5060', null),
  });
  assert.equal(entry.marks.debit, 'ticked');
  const fixed = await store.update(ME, entry.id, { debit: '5000', credit: '0' });
  assert.deepEqual(fixed.read, { debit: '5060.00', credit: '' });
  assert.equal(fixed.marks.debit, 'corrected');
  const back = await store.update(ME, entry.id, { debit: '5060', credit: '0' });
  assert.equal(back.marks.debit, 'ticked', 'putting the reading back ticks it again');
  // Saving the same picture again does not replace what was first read.
  const again = await store.save(ME, {
    debit: '5000',
    credit: '0',
    imageRef: PIC,
    reading: reading('1', null),
  });
  assert.equal(again.created, false);
  assert.equal(again.entry.read.debit, '5060.00');
  assert.equal(again.entry.marks.debit, 'corrected');
});

test('totals count the invoices where something was corrected', () => {
  const s = summarize([
    { debit: '1', credit: '0', marks: { debit: 'corrected', credit: null } },
    { debit: '1', credit: '0', marks: { debit: 'ticked', credit: null } },
    { debit: '1', credit: '0', marks: null },
    { debit: '1', credit: '0' },
  ]);
  assert.equal(s.count, 4);
  assert.equal(s.corrected, 1);
});

const png = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();

const vision = (answer) => ({
  name: 'fake',
  model: 'fake-1',
  async extract() {
    return answer;
  },
});

test('the API works the marks out from what the server read, ignores marks sent by the caller, and the superadmin sees them', async () => {
  const BOSS = '+919876500001';
  const ASHA = '+919876500002';
  const app = await startTestApp({
    env: { SUPERADMIN_PHONES: BOSS },
    vision: vision({
      readable: true,
      debit: '8800',
      credit: '9000',
      confidence: 'high',
      notes: '',
    }),
  });
  try {
    app.app.locals.store.saveAgent({ phone: ASHA, name: 'Asha' });
    const token = await app.signIn(ASHA);
    const up = await app.upload(token, await png(), { filename: 'inv.png', type: 'image/png' });
    const read = await app.call('POST', `/api/invoices/${up.body.id}/extract`, { token });
    assert.equal(read.status, 200);

    const saved = await app.call('POST', '/api/history', {
      token,
      body: {
        debit: '8500',
        credit: '9000',
        imageRef: read.body.invoiceId,
        method: 'ocr',
        read: { debit: '8500', credit: '9000' }, // ignored: only the server's own reading counts
        marks: { debit: 'ticked', credit: 'ticked' },
      },
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.marks, { debit: 'corrected', credit: 'ticked' });
    assert.deepEqual(saved.body.read, { debit: '8800.00', credit: '9000.00' });

    const patched = await app.call('PATCH', `/api/history/${saved.body.id}`, {
      token,
      body: { debit: '8800', credit: '9000' },
    });
    assert.deepEqual(patched.body.marks, { debit: 'ticked', credit: 'ticked' });
    await app.call('PATCH', `/api/history/${saved.body.id}`, {
      token,
      body: { debit: '8500', credit: '9000' },
    });
    const listed = await app.call('GET', '/api/history', { token });
    assert.deepEqual(listed.body.entries[0].marks, { debit: 'corrected', credit: 'ticked' });

    const boss = await app.signIn(BOSS);
    const detail = await app.call('GET', `/api/agents/${encodeURIComponent(ASHA)}`, {
      token: boss,
    });
    assert.deepEqual(detail.body.entries[0].marks, { debit: 'corrected', credit: 'ticked' });
    assert.equal(detail.body.agent.corrected, 1);
    const all = await app.call('GET', '/api/agents', { token: boss });
    assert.equal(all.body.total.corrected, 1);
    assert.equal(all.body.agents[0].corrected, 1);
  } finally {
    await app.close();
  }
});

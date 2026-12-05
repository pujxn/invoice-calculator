import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryStore } from '../src/history/store.js';
import { summarize } from '../src/agents/totals.js';
import { startTestApp } from './helpers.js';

const ME = '+919876543210';
const PIC = 'a'.repeat(32);
const PIC2 = 'b'.repeat(32);

// The whiteboard's marks: what the reader found is crossed out when the person corrected it, and
// ticked when it was kept. The store works the marks out; nobody can send them.

test('an amount left as read is ticked, a changed one is corrected', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '5000',
    credit: '7000',
    imageRef: PIC,
    method: 'ocr',
    read: { debit: '5060', credit: '7000.00' },
  });
  assert.deepEqual(entry.read, { debit: '5060.00', credit: '7000.00' });
  assert.deepEqual(entry.marks, { debit: 'corrected', credit: 'ticked' });
});

test('a side with no amount before or after has no mark; a typed-in amount counts as corrected', async () => {
  const store = createHistoryStore();
  const none = (await store.save(ME, { debit: '900', read: { debit: '900', credit: '' } })).entry;
  assert.deepEqual(none.marks, { debit: 'ticked', credit: null });
  const typed = (await store.save(ME, { debit: '900', credit: '40', read: { debit: '900' } }))
    .entry;
  assert.deepEqual(typed.marks, { debit: 'ticked', credit: 'corrected' });
  assert.equal(typed.read.credit, '');
});

test('typing the reading another way (commas, trailing zeros) is still ticked', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '1,25,000.0',
    credit: '0',
    read: { debit: '125000', credit: '' },
  });
  assert.deepEqual(entry.marks, { debit: 'ticked', credit: null });
});

test('no reading (typed by hand, or saved before marks) means no marks', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, { debit: '10', method: 'manual' });
  assert.equal(entry.read, null);
  assert.equal(entry.marks, null);
  const garbage = (await store.save(ME, { debit: '10', read: 'five' })).entry;
  assert.equal(garbage.read, null);
  const odd = (await store.save(ME, { debit: '10', read: { debit: 'abc', credit: -5 } })).entry;
  assert.deepEqual(odd.read, { debit: '', credit: '' }, 'an unreadable reading counts as nothing');
});

test('a later correction updates the marks but keeps the first reading', async () => {
  const store = createHistoryStore();
  const { entry } = await store.save(ME, {
    debit: '5060',
    credit: '0',
    imageRef: PIC,
    read: { debit: '5060', credit: '' },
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
    read: { debit: '1', credit: '' },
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

test('the API works the marks out, ignores marks sent by the caller, and the superadmin sees them', async () => {
  const BOSS = '+919876500001';
  const app = await startTestApp({ env: { SUPERADMIN_PHONES: BOSS } });
  try {
    const asha = '+919876500002';
    app.app.locals.store.saveAgent({ phone: asha, name: 'Asha' });
    const code = async (phone) => {
      await app.call('POST', '/api/auth/request-otp', { body: { phone } });
      const c = app.sent.filter((m) => m.to === phone).at(-1).code;
      const v = await app.call('POST', '/api/auth/verify-otp', { body: { phone, code: c } });
      app.advance(31_000);
      return v.body.token;
    };
    const token = await code(asha);
    const saved = await app.call('POST', '/api/history', {
      token,
      body: {
        debit: '8500',
        credit: '9000',
        imageRef: PIC2,
        method: 'mock',
        read: { debit: '8800', credit: '9000' },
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

    const boss = await code(BOSS);
    const detail = await app.call('GET', `/api/agents/${encodeURIComponent(asha)}`, {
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

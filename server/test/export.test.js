import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { startTestApp } from './helpers.js';
import { amountFormat, exactNumber } from '../src/export/xlsx.js';
import { buildReport, parseExportQuery, reportFilename } from '../src/export/report.js';
import { writeCsv } from '../src/export/csv.js';

const BOSS = '+919876500001';
const ASHA = '+919876500002';
const RAVI = '+919876500003';
const DAY = 24 * 60 * 60 * 1000;

// Saves straight into the store, as the agent, so the fake clock can move on without ending sessions.
const put = (app, phone, body) => app.history.save(phone, { agentId: phone, ...body });
const get = (app, path, token) => app.fetchRaw(path, token);
const text = (res) => res.bytes.toString('utf8');

// Boss, Asha (3 invoices over 3 days) and Ravi (1 invoice), signed in. Asha's name is a trap for
// spreadsheets: it starts with "=".
async function setup(opts = {}) {
  const app = await startTestApp({
    autoRegister: false,
    env: { SUPERADMIN_PHONES: BOSS },
    ...opts,
  });
  const signInAs = async (phone) => {
    await app.call('POST', '/api/auth/request-otp', { body: { phone } });
    const code = app.sent.filter((m) => m.to === phone).at(-1).code;
    const res = await app.call('POST', '/api/auth/verify-otp', { body: { phone, code } });
    app.advance(31_000);
    return res.body.token;
  };
  const setupBoss = await signInAs(BOSS);
  await app.call('POST', '/api/agents', {
    token: setupBoss,
    body: { phone: ASHA, name: '=Asha, "A" Shah' },
  });
  await app.call('POST', '/api/agents', { token: setupBoss, body: { phone: RAVI, name: 'Ravi' } });
  await put(app, ASHA, { debit: '1250.50', credit: '400', method: 'ocr' });
  app.advance(DAY);
  await put(app, ASHA, { debit: '100', credit: '900.255', method: 'manual' });
  app.advance(DAY);
  await put(app, ASHA, { debit: '50', credit: '50', method: 'mock' });
  await put(app, RAVI, { debit: '12345678', credit: '0', method: 'claude' });
  // Sign in last, so no session has run out of time while the clock moved.
  return {
    app,
    boss: await signInAs(BOSS),
    asha: await signInAs(ASHA),
    ravi: await signInAs(RAVI),
  };
}

async function readSheet(buffer, name) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  return book.getWorksheet(name);
}

test('an agent exports their own invoices as CSV, with a total row', async () => {
  const { app, asha } = await setup();
  try {
    const res = await get(app, '/api/history/export?format=csv&tz=Asia/Kolkata', asha);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/csv/);
    assert.match(
      res.headers.get('content-disposition'),
      /^attachment; filename="ledgerly-[\w-]+\.csv"$/,
    );
    const csv = text(res);
    assert.ok(csv.startsWith('﻿'), 'starts with a byte order mark for Excel');
    const lines = csv.slice(1).trim().split('\r\n');
    assert.equal(lines[0], 'Saved at,Debit (₹),Credit (₹),Net (₹),Result,Read by');
    // newest first, in the Indian time zone: the clock starts at 2023-11-14 22:13 UTC
    assert.equal(lines[1], '2023-11-17 03:43,50.00,50.00,0.00,Balanced,Demo values');
    assert.equal(lines[2], '2023-11-16 03:43,100.00,900.255,800.255,Net Credit,Typed');
    assert.equal(lines[3], '2023-11-15 03:43,1250.50,400.00,850.50,Net Debit,Local OCR');
    // exact totals, not floating point: 1400.50 - 1350.255 = 50.245 (and not Ravi's invoice)
    assert.equal(lines[4], 'Total (3 invoices),1400.50,1350.255,50.245,Net Debit,');
    assert.equal(lines.length, 5);
  } finally {
    await app.close();
  }
});

test('the dates and filters narrow what is exported, and the file says what they were', async () => {
  const { app, asha } = await setup();
  try {
    // 16 November in India, as the page sends it: exact times, from local midnight to midnight
    const range = 'from=2023-11-15T18:30:00.000Z&to=2023-11-16T18:29:59.999Z&tz=Asia/Kolkata';
    const res = await get(app, `/api/history/export?format=csv&${range}`, asha);
    const lines = text(res).slice(1).trim().split('\r\n');
    assert.equal(lines.length, 3); // heading, one invoice, total
    assert.match(lines[1], /^2023-11-16 03:43,100\.00,900\.255/);
    assert.match(lines[2], /^Total \(1 invoice\),100\.00,900\.255,800\.255,Net Credit/);
    assert.match(res.headers.get('content-disposition'), /ledgerly-2023-11-16-to-2023-11-16\.csv/);

    const credit = await get(app, '/api/history/export?format=csv&type=credit', asha);
    assert.equal(text(credit).slice(1).trim().split('\r\n').length, 3);

    const none = await get(app, '/api/history/export?format=csv&q=999999', asha);
    const noneLines = text(none).slice(1).trim().split('\r\n');
    assert.equal(noneLines.length, 2);
    assert.equal(noneLines[1], 'Total (0 invoices),0.00,0.00,0.00,,');
  } finally {
    await app.close();
  }
});

test('an export is never one page of a list: every match is in the file', async () => {
  const { app, asha } = await setup();
  try {
    for (let i = 0; i < 60; i++) await put(app, ASHA, { debit: '1', credit: '0' });
    const list = await app.call('GET', '/api/history?limit=50', { token: asha });
    assert.equal(list.body.entries.length, 50);
    const csv = text(await get(app, '/api/history/export?format=csv&limit=5', asha));
    assert.equal(csv.slice(1).trim().split('\r\n').length, 1 + 63 + 1);
  } finally {
    await app.close();
  }
});

test('an agent can only export their own invoices', async () => {
  const { app, asha, ravi } = await setup();
  try {
    const csv = text(await get(app, '/api/history/export?format=csv', ravi));
    assert.equal(csv.slice(1).trim().split('\r\n').length, 3);
    assert.match(csv, /12345678/);
    assert.doesNotMatch(csv, /1250\.50/);
    assert.doesNotMatch(text(await get(app, '/api/history/export?format=csv', asha)), /12345678/);
  } finally {
    await app.close();
  }
});

test('Excel: invoices as real numbers with lakh grouping, plus a summary sheet', async () => {
  const { app, asha, ravi } = await setup();
  try {
    const res = await get(app, '/api/history/export?format=xlsx', asha);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /spreadsheetml\.sheet$/);
    assert.match(res.headers.get('content-disposition'), /\.xlsx"$/);
    const sheet = await readSheet(res.bytes, 'Invoices');
    assert.deepEqual(sheet.getRow(1).values.slice(1), [
      'Saved at',
      'Debit (₹)',
      'Credit (₹)',
      'Net (₹)',
      'Result',
      'Read by',
    ]);
    const first = sheet.getRow(2);
    assert.ok(first.getCell(1).value instanceof Date);
    assert.equal(first.getCell(2).value, 50);
    assert.equal(sheet.getRow(3).getCell(3).value, 900.255);
    assert.equal(sheet.getRow(3).getCell(3).numFmt.endsWith('0.000'), true, 'shows all 3 decimals');
    const total = sheet.getRow(5);
    assert.match(String(total.getCell(1).value), /^Total \(3 invoices\)/);
    assert.equal(total.getCell(2).value, 1400.5);
    assert.equal(total.getCell(3).value, 1350.255);
    assert.equal(total.getCell(4).value, 50.245);
    assert.equal(total.getCell(5).value, 'Net Debit');

    const summary = await readSheet(res.bytes, 'Summary');
    const cells = [];
    summary.eachRow((row) => cells.push(...row.values.filter(Boolean).map(String)));
    assert.ok(cells.includes('Ledgerly: My invoices'));
    assert.ok(cells.includes('3 invoices'));

    const big = await readSheet(
      (await get(app, '/api/history/export?format=xlsx', ravi)).bytes,
      'Invoices',
    );
    assert.equal(big.getRow(2).getCell(2).value, 12345678);
    assert.match(big.getRow(2).getCell(2).numFmt, /^\[>=10000000\]/);
  } finally {
    await app.close();
  }
});

test('Excel writes a number it cannot hold exactly as text, so no digit changes', async () => {
  assert.equal(exactNumber('1250.50'), 1250.5);
  assert.equal(exactNumber('1250.00'), 1250);
  assert.equal(exactNumber('999999999999999'), 999999999999999);
  assert.equal(exactNumber('999999999999999.123456789012'), null);
  assert.equal(exactNumber('0.000000000001'), null); // 1e-12 prints with an exponent
  assert.match(amountFormat('1.5'), /0\.00$/);
  assert.match(amountFormat('1.123456'), /0\.000000$/);

  const { app, asha } = await setup();
  try {
    await put(app, ASHA, { debit: '999999999999999.123456789012', credit: '1' });
    const sheet = await readSheet(
      (await get(app, '/api/history/export?format=xlsx', asha)).bytes,
      'Invoices',
    );
    const row = [2, 3, 4, 5, 6]
      .map((n) => sheet.getRow(n))
      .find((r) => r.getCell(2).type === ExcelJS.ValueType.String);
    assert.equal(row.getCell(2).value, '999999999999999.123456789012');
  } finally {
    await app.close();
  }
});

test('PDF: a real PDF with a page for every screenful, and the ₹ font embedded', async () => {
  const { app, asha } = await setup();
  try {
    const small = await get(app, '/api/history/export?format=pdf', asha);
    assert.equal(small.status, 200);
    assert.match(small.headers.get('content-type'), /^application\/pdf/);
    assert.match(small.headers.get('content-disposition'), /\.pdf"$/);
    assert.equal(small.bytes.subarray(0, 5).toString(), '%PDF-');
    assert.match(small.bytes.toString('latin1'), /DejaVuSans/);
    const pages = (b) => (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    assert.equal(pages(small.bytes), 1);

    for (let i = 0; i < 80; i++) await put(app, ASHA, { debit: '1', credit: '0' });
    const big = await get(app, '/api/history/export?format=pdf', asha);
    assert.ok(pages(big.bytes) >= 3, `${pages(big.bytes)} pages`);
  } finally {
    await app.close();
  }
});

test('an empty export still works in every format', async () => {
  const app = await startTestApp();
  try {
    const token = await app.signIn('+919876500044');
    for (const format of ['csv', 'xlsx', 'pdf']) {
      const res = await get(app, `/api/history/export?format=${format}`, token);
      assert.equal(res.status, 200, format);
      assert.ok(res.bytes.length > 20, format);
    }
  } finally {
    await app.close();
  }
});

test('bad requests get a clear 400, and nobody signed out or of the wrong role gets a file', async () => {
  const { app, boss, asha } = await setup();
  try {
    const bad = async (query, field) => {
      const res = await app.call('GET', `/api/history/export?${query}`, { token: asha });
      assert.equal(res.status, 400, query);
      assert.equal(res.body.field, field, query);
    };
    await bad('', 'format');
    await bad('format=docx', 'format');
    await bad('format=csv&from=nonsense', 'from');
    await bad('format=csv&from=2023-11-20&to=2023-11-10', 'from');
    await bad('format=csv&type=refund', 'type');
    await bad('format=csv&tz=Mars/Base', 'tz');

    assert.equal((await get(app, '/api/history/export?format=csv')).status, 401);
    assert.equal((await get(app, '/api/history/export?format=csv', 'nope')).status, 401);
    // the superadmin does not process invoices, so has no list of their own to export
    assert.equal((await get(app, '/api/history/export?format=csv', boss)).status, 403);
    // an agent cannot use the superadmin's exports
    assert.equal((await get(app, '/api/agents/export?format=csv', asha)).status, 403);
    assert.equal((await get(app, `/api/agents/${ASHA}/export?format=csv`, asha)).status, 403);
    assert.equal((await get(app, '/api/agents/export?format=csv')).status, 401);
  } finally {
    await app.close();
  }
});

test('the superadmin exports one agent, naming them, in every format', async () => {
  const { app, boss } = await setup();
  try {
    const path = `/api/agents/${encodeURIComponent(ASHA)}/export`;
    const csv = await get(app, `${path}?format=csv&tz=Asia/Kolkata`, boss);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /ledgerly-asha-a-shah-/);
    const lines = text(csv).slice(1).trim().split('\r\n');
    assert.equal(
      lines[0],
      'Saved at,Agent,Agent number,Debit (₹),Credit (₹),Net (₹),Result,Read by',
    );
    // the name starts with "=", so it is defused; it has a comma and quotes, so it is quoted
    assert.match(
      lines[1],
      /^2023-11-17 03:43,"'=Asha, ""A"" Shah",\+919876500002,50\.00,50\.00,0\.00,Balanced/,
    );
    assert.equal(lines.length, 5);
    assert.match(lines[4], /^Total \(3 invoices\),,,1400\.50,1350\.255,50\.245,Net Debit/);

    const day = await get(app, `${path}?format=csv&from=2023-11-15&to=2023-11-15`, boss);
    assert.equal(text(day).slice(1).trim().split('\r\n').length, 3);

    for (const format of ['xlsx', 'pdf']) {
      const res = await get(app, `${path}?format=${format}`, boss);
      assert.equal(res.status, 200, format);
    }
    assert.equal(
      (await get(app, '/api/agents/%2B919999999999/export?format=csv', boss)).status,
      404,
    );
    assert.equal((await get(app, `${path}?format=zip`, boss)).status, 400);
  } finally {
    await app.close();
  }
});

test('the superadmin exports every agent, with each agent’s own totals on the summary', async () => {
  const { app, boss } = await setup();
  try {
    const csv = await get(app, '/api/agents/export?format=csv', boss);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /ledgerly-all-agents-/);
    const lines = text(csv).slice(1).trim().split('\r\n');
    assert.equal(lines.length, 1 + 4 + 1);
    assert.match(
      lines.at(-1),
      /^Total \(4 invoices\),,,12347078\.50,1350\.255,12345728\.245,Net Debit/,
    );

    const book = await readSheet(
      (await get(app, '/api/agents/export?format=xlsx', boss)).bytes,
      'Summary',
    );
    const rows = [];
    book.eachRow((row) => rows.push(row.values.slice(1)));
    const ravi = rows.find((r) => r[0] === 'Ravi');
    assert.deepEqual(ravi, ['Ravi', RAVI, 12345678, 0, 12345678, 'Net Debit']);
    const asha = rows.find((r) => r[1] === ASHA);
    assert.deepEqual(asha.slice(2), [1400.5, 1350.255, 50.245, 'Net Debit']);

    const pdf = await get(app, '/api/agents/export?format=pdf', boss);
    assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
  } finally {
    await app.close();
  }
});

test('a removed agent’s invoices are still in the export of everyone', async () => {
  const { app, boss } = await setup();
  try {
    await app.call('DELETE', `/api/agents/${encodeURIComponent(RAVI)}`, { token: boss });
    const csv = text(await get(app, '/api/agents/export?format=csv', boss));
    assert.match(csv, /12345678/);
    const one = await get(app, `/api/agents/${encodeURIComponent(RAVI)}/export?format=csv`, boss);
    assert.equal(one.status, 200);
  } finally {
    await app.close();
  }
});

test('too many invoices for one file is a clear 413 and sends nothing', async () => {
  const { app, asha } = await setup();
  try {
    const { runExport } = await import('../src/export/run.js');
    const res = {
      set() {
        throw new Error('nothing should be sent');
      },
    };
    await assert.rejects(
      runExport(res, {
        query: { format: 'csv' },
        scope: 'own',
        maxRows: 2,
        search: (criteria) => app.history.search(ASHA, criteria),
      }),
      (err) =>
        err.status === 413 && /3 invoices, more than one file can hold \(2\)/.test(err.message),
    );
    assert.equal((await get(app, '/api/history/export?format=csv', asha)).status, 200);
  } finally {
    await app.close();
  }
});

test('report helpers: query checks, file names and time zones', () => {
  assert.deepEqual(parseExportQuery({ format: 'CSV' }).criteria, {
    q: undefined,
    type: undefined,
    from: undefined,
    to: undefined,
  });
  assert.equal(parseExportQuery({ format: 'pdf' }).tz, 'Asia/Kolkata');
  assert.throws(() => parseExportQuery({ format: ['csv', 'pdf'] }), /Choose a format/);

  const entries = [
    {
      owner: ASHA,
      createdAt: '2026-11-19T20:00:00.000Z',
      debit: '5',
      credit: '1',
      net: '4',
      type: 'debit',
      method: 'ocr',
    },
  ];
  const kolkata = buildReport({ scope: 'own', entries, tz: 'Asia/Kolkata' });
  const newYork = buildReport({ scope: 'own', entries, tz: 'America/New_York' });
  assert.equal(kolkata.rows[0].whenText, '2026-11-20 01:30');
  assert.equal(newYork.rows[0].whenText, '2026-11-19 15:00');
  assert.equal(kolkata.rows[0].when.toISOString(), '2026-11-20T01:30:00.000Z');

  const ranged = buildReport({
    scope: 'agent',
    subject: 'Zoë Ñandú',
    entries,
    criteria: { from: '2026-11-01T00:00:00.000Z', to: '2026-11-19' },
    tz: 'Asia/Kolkata',
  });
  assert.equal(
    reportFilename(ranged, 'xlsx', { subject: 'Zoë Ñandú' }),
    'ledgerly-zoe-nandu-2026-11-01-to-2026-11-19.xlsx',
  );
  assert.ok(writeCsv(ranged).length > 0);
});

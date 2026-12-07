import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startTestApp } from './helpers.js';
import { loadConfig, configWarnings, DEMO_SUPERADMIN } from '../src/config.js';
import { createAgentStore } from '../src/agents/store.js';
import { createHistoryStore } from '../src/history/store.js';
import { summarize } from '../src/agents/totals.js';

const BOSS = '+919876500001';
const ASHA = '+919876500002';
const RAVI = '+919876500003';

// A server where only the real rule applies: nobody is added automatically.
const strict = (env = {}) =>
  startTestApp({ autoRegister: false, env: { SUPERADMIN_PHONES: BOSS, ...env } });

// Signs in a number that is allowed in, the way a person does.
async function signInAs(app, phone) {
  const res = await app.call('POST', '/api/auth/request-otp', { body: { phone } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const code = app.sent.filter((m) => m.to === phone).at(-1).code;
  const verified = await app.call('POST', '/api/auth/verify-otp', { body: { phone, code } });
  assert.equal(verified.status, 200);
  app.advance(31_000);
  return verified.body.token;
}

const addAgent = (app, token, phone, name) =>
  app.call('POST', '/api/agents', { token, body: { phone, name } });

test('a number that nobody added cannot get a code, and no text is sent', async () => {
  const app = await strict();
  try {
    const res = await app.call('POST', '/api/auth/request-otp', { body: { phone: ASHA } });
    assert.equal(res.status, 403);
    assert.match(res.body.error, /not registered/i);
    assert.equal(app.sent.length, 0);
    const verify = await app.call('POST', '/api/auth/verify-otp', {
      body: { phone: ASHA, code: '123456' },
    });
    assert.equal(verify.status, 403);
  } finally {
    await app.close();
  }
});

test('the superadmin signs in from SUPERADMIN_PHONES and /me says who and what role', async () => {
  const app = await strict({ SUPERADMIN_PHONES: `${BOSS}, +91 98765 00009, not-a-number` });
  try {
    assert.deepEqual(app.config.roles.superadmins, [BOSS, '+919876500009']);
    assert.deepEqual(app.config.roles.invalid, ['not-a-number']);
    assert.match(configWarnings(app.config).join('\n'), /not-a-number/);
    const token = await signInAs(app, BOSS);
    const me = await app.call('GET', '/api/auth/me', { token });
    assert.equal(me.body.role, 'superadmin');
    assert.equal(me.body.phone, BOSS);
    assert.equal(me.body.name, 'Superadmin');
  } finally {
    await app.close();
  }
});

test('with nothing set, a local demo has the demo superadmin; real texts and production do not', () => {
  assert.deepEqual(loadConfig({}).roles.superadmins, [DEMO_SUPERADMIN]);
  assert.deepEqual(loadConfig({ SMS_PROVIDER: 'twilio' }).roles.superadmins, []);
  assert.deepEqual(loadConfig({ NODE_ENV: 'production' }).roles.superadmins, []);
  assert.deepEqual(loadConfig({ SUPERADMIN_PHONES: BOSS }).roles.superadmins, [BOSS]);
  // A list that is all mistakes does not quietly fall back to the demo number.
  assert.deepEqual(loadConfig({ SUPERADMIN_PHONES: 'oops' }).roles.superadmins, []);
});

test('the superadmin adds an agent, who can then sign in as an agent', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    const added = await addAgent(app, boss, '+91 98765 00002', '  Asha   Rao ');
    assert.equal(added.status, 201);
    assert.equal(added.body.agent.phone, ASHA);
    assert.equal(added.body.agent.name, 'Asha Rao');
    assert.equal(added.body.agent.active, true);

    const token = await signInAs(app, ASHA);
    const me = await app.call('GET', '/api/auth/me', { token });
    assert.deepEqual([me.body.role, me.body.name], ['agent', 'Asha Rao']);
  } finally {
    await app.close();
  }
});

test('adding an agent checks the number and the name, and refuses duplicates', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    assert.equal((await addAgent(app, boss, 'abc', 'X')).status, 400);
    assert.equal((await addAgent(app, boss, ASHA, '   ')).status, 400);
    assert.equal((await addAgent(app, boss, ASHA, 'x'.repeat(61))).status, 400);
    assert.equal((await addAgent(app, boss, ASHA, 42)).status, 400);
    assert.equal(
      (await addAgent(app, boss, BOSS, 'Me')).status,
      409,
      'a superadmin is not an agent',
    );
    assert.equal((await addAgent(app, boss, ASHA, 'Asha')).status, 201);
    const twice = await addAgent(app, boss, ASHA, 'Asha again');
    assert.equal(twice.status, 409);
    assert.match(twice.body.error, /already an agent \(Asha\)/);
  } finally {
    await app.close();
  }
});

test('only the superadmin manages agents; agents and signed-out callers are refused', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    const asha = await signInAs(app, ASHA);
    for (const [method, url, body] of [
      ['GET', '/api/agents'],
      ['POST', '/api/agents', { phone: RAVI, name: 'Ravi' }],
      ['GET', `/api/agents/${ASHA}`],
      ['DELETE', `/api/agents/${ASHA}`],
    ]) {
      assert.equal((await app.call(method, url, { token: asha, body })).status, 403, url);
      assert.equal((await app.call(method, url, { body })).status, 401, url);
    }
  } finally {
    await app.close();
  }
});

test('only agents process invoices; the superadmin is refused there', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    for (const [method, url, body] of [
      ['POST', '/api/invoices/calculate', { debit: '1', credit: '1' }],
      ['GET', '/api/invoices/reading-methods'],
      ['GET', '/api/history'],
      ['POST', '/api/history', { debit: '1', credit: '1' }],
      ['GET', '/api/my-totals'],
    ]) {
      assert.equal((await app.call(method, url, { token: boss, body })).status, 403, url);
      assert.equal((await app.call(method, url, { body })).status, 401, url);
    }
  } finally {
    await app.close();
  }
});

// Saves one invoice a second apart, so "newest first" has an order to show.
const save = (app, token, body) => {
  app.advance(1000);
  return app.call('POST', '/api/history', { token, body });
};

test('an agent’s saved invoices are tagged with their number and add up exactly in /api/my-totals', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    const asha = await signInAs(app, ASHA);

    const first = await save(app, asha, { debit: '1,250.50', credit: '400', method: 'ocr' });
    assert.equal(first.status, 201);
    assert.equal(first.body.agentId, ASHA, 'set by the server');
    assert.equal(first.body.net, '850.50');
    await save(app, asha, { debit: '0.1', credit: null });
    await save(app, asha, { debit: '0.2', credit: '2000.5' });

    // A client cannot claim to be someone else's agent.
    const sneaky = await save(app, asha, { debit: '1', agentId: '+919999999999' });
    assert.equal(sneaky.body.agentId, ASHA);
    await app.call('DELETE', `/api/history/${sneaky.body.id}`, { token: asha });

    const list = await app.call('GET', '/api/history', { token: asha });
    assert.equal(list.body.total, 3);
    // Exact: 1250.50 + 0.1 + 0.2 = 1250.80, never 1250.8000000000002.
    const totals = await app.call('GET', '/api/my-totals', { token: asha });
    assert.deepEqual(totals.body, {
      count: 3,
      corrected: 0,
      debit: '1250.80',
      credit: '2400.50',
      net: '1149.70',
      signedNet: '-1149.70',
      type: 'credit',
    });

    const third = list.body.entries[0];
    assert.equal(
      (await app.call('DELETE', `/api/history/${third.id}`, { token: asha })).status,
      200,
    );
    const after = await app.call('GET', '/api/my-totals', { token: asha });
    assert.equal(after.body.count, 2);
    assert.equal(after.body.credit, '400.00');
  } finally {
    await app.close();
  }
});

test('agents see only their own list, and cannot read or delete anyone else’s', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    await addAgent(app, boss, RAVI, 'Ravi');
    const asha = await signInAs(app, ASHA);
    const ravi = await signInAs(app, RAVI);
    const mine = await save(app, asha, { debit: '10' });
    await save(app, ravi, { credit: '3' });

    assert.equal((await app.call('GET', '/api/history', { token: ravi })).body.total, 1);
    assert.equal(
      (await app.call('GET', `/api/history/${mine.body.id}`, { token: ravi })).status,
      404,
    );
    assert.equal(
      (await app.call('DELETE', `/api/history/${mine.body.id}`, { token: ravi })).status,
      404,
    );
    assert.equal((await app.call('GET', '/api/my-totals', { token: asha })).body.count, 1);
  } finally {
    await app.close();
  }
});

test('the superadmin sees each agent’s list and totals and an overall total', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    await addAgent(app, boss, RAVI, 'Ravi');
    const asha = await signInAs(app, ASHA);
    const ravi = await signInAs(app, RAVI);
    await save(app, asha, { debit: '50000', credit: '10000' });
    await save(app, asha, { debit: '1.5' });
    await save(app, ravi, { credit: '70000.25' });

    const all = await app.call('GET', '/api/agents', { token: boss });
    assert.equal(all.status, 200);
    const [a, r] = all.body.agents;
    assert.deepEqual(
      [a.name, a.count, a.debit, a.credit, a.net, a.type],
      ['Asha', 2, '50001.50', '10000.00', '40001.50', 'debit'],
    );
    assert.deepEqual(
      [r.name, r.count, r.debit, r.credit, r.net, r.type],
      ['Ravi', 1, '0.00', '70000.25', '70000.25', 'credit'],
    );
    assert.deepEqual(all.body.total, {
      count: 3,
      corrected: 0,
      debit: '50001.50',
      credit: '80000.25',
      net: '29998.75',
      signedNet: '-29998.75',
      type: 'credit',
    });

    const detail = await app.call('GET', `/api/agents/${encodeURIComponent(ASHA)}`, {
      token: boss,
    });
    assert.equal(detail.body.agent.name, 'Asha');
    assert.equal(detail.body.entries.length, 2);
    assert.equal(detail.body.total, 2);
    assert.equal(detail.body.entries[1].debit, '50000.00');
    assert.equal(detail.body.entries[1].owner, undefined, 'the owner’s number is not repeated');
    assert.equal(detail.body.agent.net, '40001.50');
    // Pages: the totals still cover everything.
    const page = await app.call('GET', `/api/agents/${encodeURIComponent(ASHA)}?limit=1&offset=1`, {
      token: boss,
    });
    assert.equal(page.body.entries.length, 1);
    assert.equal(page.body.total, 2);
    assert.equal(page.body.agent.count, 2);
    assert.equal(
      (await app.call('GET', '/api/agents/%2B919999999999', { token: boss })).status,
      404,
    );
    assert.equal((await app.call('GET', '/api/agents/nope', { token: boss })).status, 404);
  } finally {
    await app.close();
  }
});

test('the superadmin searches every agent’s invoices at once, or one agent’s, and nobody else can', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    await addAgent(app, boss, RAVI, 'Ravi');
    const asha = await signInAs(app, ASHA);
    const ravi = await signInAs(app, RAVI);
    await save(app, asha, { debit: '50000', credit: '10000' }); // Asha, net debit 40000
    await save(app, asha, { debit: '100', credit: '100' }); // Asha, balanced
    await save(app, ravi, { credit: '70000.25' }); // Ravi, net credit 70000.25
    await save(app, ravi, { debit: '900' }); // Ravi, net debit 900
    const find = (query = '', token = boss) =>
      app.call('GET', `/api/all-invoices${query}`, { token });
    const nets = (res) => res.body.entries.map((e) => e.net);

    const everyone = await find();
    assert.equal(everyone.status, 200);
    assert.deepEqual(nets(everyone), ['900.00', '70000.25', '0.00', '40000.00']);
    assert.deepEqual(
      everyone.body.entries.map((e) => [e.agentName, e.agentPhone]),
      [
        ['Ravi', RAVI],
        ['Ravi', RAVI],
        ['Asha', ASHA],
        ['Asha', ASHA],
      ],
    );
    assert.equal(everyone.body.entries[0].owner, undefined, 'the owner field is not repeated');
    assert.equal(everyone.body.total, 4);

    assert.deepEqual(nets(await find('?agent=' + encodeURIComponent(ASHA))), ['0.00', '40000.00']);
    assert.deepEqual(nets(await find('?type=debit')), ['900.00', '40000.00']);
    assert.deepEqual(nets(await find('?sort=largest')), ['70000.25', '40000.00', '900.00', '0.00']);
    assert.deepEqual(
      nets(await find(`?agent=${encodeURIComponent(RAVI)}&type=debit&sort=smallest`)),
      ['900.00'],
    );
    // The summary adds up every match.
    const ashaOnly = await find('?agent=' + encodeURIComponent(ASHA));
    assert.deepEqual(
      [
        ashaOnly.body.summary.count,
        ashaOnly.body.summary.debit,
        ashaOnly.body.summary.net,
        ashaOnly.body.summary.type,
      ],
      [2, '50100.00', '40000.00', 'debit'],
    );

    // A removed agent's invoices can still be searched, and keep their name.
    await app.call('DELETE', `/api/agents/${encodeURIComponent(RAVI)}`, { token: boss });
    const removed = await find('?agent=' + encodeURIComponent(RAVI));
    assert.deepEqual(nets(removed), ['900.00', '70000.25']);
    assert.equal(removed.body.entries[0].agentName, 'Ravi');

    // Bad filters are a 400, an unknown agent a 404.
    assert.equal((await find('?agent=abc')).status, 400);
    assert.equal((await find('?agent=%2B919876599999')).status, 404);
    assert.equal((await find('?sort=sideways')).body.field, 'sort');
    assert.equal((await find('?from=2026-02-02&to=2026-01-01')).status, 400);

    // Agents and signed-out callers are refused.
    assert.equal((await find('', asha)).status, 403);
    assert.equal((await app.call('GET', '/api/all-invoices')).status, 401);
  } finally {
    await app.close();
  }
});

test('removing an agent signs them out at once, keeps their list in the totals, and adding them back restores it', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    const asha = await signInAs(app, ASHA);
    await save(app, asha, { debit: '100' });

    const removed = await app.call('DELETE', `/api/agents/${encodeURIComponent(ASHA)}`, {
      token: boss,
    });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.agent.active, false);
    assert.ok(removed.body.agent.removedAt);
    // The session she already had stops working, and she cannot sign in again.
    assert.equal((await app.call('GET', '/api/auth/me', { token: asha })).status, 401);
    assert.equal(
      (await app.call('POST', '/api/auth/request-otp', { body: { phone: ASHA } })).status,
      403,
    );
    // Her saved invoices stay on file and in the overall total.
    const all = await app.call('GET', '/api/agents', { token: boss });
    assert.equal(all.body.agents[0].active, false);
    assert.equal(all.body.total.debit, '100.00');
    assert.equal(
      (await app.call('DELETE', `/api/agents/${encodeURIComponent(ASHA)}`, { token: boss })).status,
      409,
    );

    const back = await addAgent(app, boss, ASHA, 'Asha R');
    assert.equal(back.status, 200);
    assert.equal(back.body.restored, true);
    assert.equal(back.body.agent.count, 1, 'her earlier list is back');
    assert.equal((await signInAs(app, ASHA)).length > 10, true);
  } finally {
    await app.close();
  }
});

test('agents and saved invoices survive a restart', async () => {
  const app = await strict();
  try {
    const boss = await signInAs(app, BOSS);
    await addAgent(app, boss, ASHA, 'Asha');
    const asha = await signInAs(app, ASHA);
    await save(app, asha, { debit: '12.345' });

    const again = createAgentStore({ file: app.config.agents.file });
    assert.equal(again.getAgent(ASHA).name, 'Asha');
    const kept = await createHistoryStore({ file: app.config.history.file }).list(ASHA);
    assert.equal(kept[0].debit, '12.345');
    assert.equal(kept[0].agentId, ASHA);
  } finally {
    await app.close();
  }
});

test('a damaged or unknown agents file stops the server instead of being overwritten', async () => {
  const app = await strict();
  try {
    const file = path.join(app.dataDir, 'bad.json');
    await writeFile(file, '{ not json');
    assert.throws(() => createAgentStore({ file }), /not valid JSON/);
    await writeFile(file, JSON.stringify({ version: 99, agents: {}, entries: [] }));
    assert.throws(() => createAgentStore({ file }), /not one this version/);
    assert.equal(
      await readFile(file, 'utf8'),
      JSON.stringify({ version: 99, agents: {}, entries: [] }),
    );
  } finally {
    await app.close();
  }
});

test('totals add exactly and keep every decimal', () => {
  const s = summarize([
    { debit: '0.10', credit: '0.00' },
    { debit: '0.20', credit: '0.00' },
    { debit: '12.345', credit: '0.001' },
  ]);
  assert.deepEqual([s.debit, s.credit, s.net, s.type], ['12.645', '0.001', '12.644', 'debit']);
  assert.deepEqual(summarize([]), {
    count: 0,
    corrected: 0,
    debit: '0.00',
    credit: '0.00',
    net: '0.00',
    signedNet: '0.00',
    type: 'balanced',
  });
});

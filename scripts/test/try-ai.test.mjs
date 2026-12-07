import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startStub } from '../../server/test/anthropicStub.js';
import { estimateCost, judge, parseArgs, redact, summarize } from '../try-ai-lib.mjs';

const run = promisify(execFile);
const repo = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const fixture = (n) =>
  JSON.parse(readFileSync(path.join(repo, 'server/test/fixtures/claude', n), 'utf8'));
const script = (args, env) =>
  run('node', [path.join(repo, 'scripts/try-ai.mjs'), ...args], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
  }).then(
    (r) => ({ code: 0, out: r.stdout, err: r.stderr }),
    (e) => ({ code: e.code, out: e.stdout, err: e.stderr }),
  );

test('arguments', () => {
  assert.deepEqual(parseArgs([]).files, []);
  const a = parseArgs([
    'a.jpg',
    '--save-dir',
    'out',
    '--model',
    'm',
    '--effort',
    'high',
    '--offline',
  ]);
  assert.deepEqual(
    [a.files, a.saveDir, a.model, a.effort, a.offline],
    [['a.jpg'], 'out', 'm', 'high', true],
  );
  assert.match(parseArgs(['--save-dir']).error, /needs a value/);
  assert.match(parseArgs(['--wat']).error, /Unknown option/);
  assert.match(parseArgs(['--effort', 'huge']).error, /must be one of/);
});

test('judging a reading against the invoice, and the dangerous case', () => {
  const read = (debit, credit, d, c) => ({
    debit,
    credit,
    amountConfidence: { debit: d, credit: c },
  });
  const want = { debit: '10.00', credit: '5.00' };
  assert.equal(judge(read('10.00', '5.00', 'high', 'high'), want).verdict, 'pass');
  assert.equal(judge(read('10.00', '5.00', 'high', 'high'), null).verdict, 'unchecked');
  const low = judge(read('10.00', '6.00', 'high', 'low'), want);
  assert.deepEqual([low.verdict, low.dangerous], ['wrong', false]);
  const bad = judge(read('10.00', '6.00', 'high', 'high'), want);
  assert.deepEqual([bad.verdict, bad.dangerous], ['wrong', true]);
  assert.match(bad.problems.join('\n'), /Credit is WRONG but marked High/);
  assert.equal(judge(read(null, '5.00', null, 'high'), want).dangerous, false); // empty is honest
});

test('cost estimate, summary and key hiding', () => {
  const usage = { input_tokens: 4000, output_tokens: 1000 };
  assert.ok(Math.abs(estimateCost('claude-opus-5-5', usage) - 0.036) < 1e-9);
  assert.equal(estimateCost('some-new-model', usage), null);
  const all = summarize([
    { verdict: 'pass', dangerous: false, cost: 0.01 },
    { verdict: 'pass', dangerous: false, cost: null },
  ]);
  assert.equal(all.ok, true);
  assert.match(all.lines[0], /2 of 2 sample invoices read exactly right/);
  const some = summarize([
    { verdict: 'pass', dangerous: false, cost: 0 },
    { verdict: 'wrong', dangerous: true, cost: 0 },
    { verdict: 'error', dangerous: false, cost: 0 },
  ]);
  assert.equal(some.ok, false);
  assert.match(some.lines.join('\n'), /1 of 3.*\n.*1 could not be read.*\n.*WARNING/);
  assert.equal(redact('bad key sk-ant-xyz here', 'sk-ant-xyz'), 'bad key *** here');
});

test('--offline replays the recorded answers with no key and no network', async () => {
  const r = await script(['--offline'], { ANTHROPIC_API_KEY: '' });
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /OFFLINE replay/);
  assert.match(r.out, /4 of 4 sample invoices read exactly right/);
  assert.match(r.out, /demo-4-tricky-blurry\.jpg[\s\S]*Credit 91500\.00 \(Low\)/);
});

test('without a key it explains what to do and exits 2', async () => {
  const r = await script([], { ANTHROPIC_API_KEY: '' });
  assert.equal(r.code, 2);
  assert.match(r.err, /No ANTHROPIC_API_KEY/);
  assert.match(r.err, /export ANTHROPIC_API_KEY/);
});

test('against a fake API: reads, passes, saves answers; and exits 1 on a wrong High amount', async () => {
  const stub = await startStub();
  const env = { ANTHROPIC_API_KEY: 'sk-ant-test-key', ANTHROPIC_BASE_URL: stub.url };
  try {
    const names = [
      '01-demo-1-clean.json',
      '02-demo-2-lakh-grouping-returned.json',
      '03-demo-3-currency-marks-returned.json',
      '04-demo-4-blurry-one-low.json',
    ];
    stub.enqueue(...names.map((n) => ({ body: fixture(n).response })));
    const dir = mkdtempSync(path.join(tmpdir(), 'try-ai-'));
    const r = await script(['--save-dir', dir], env);
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /4 of 4 sample invoices read exactly right/);
    assert.match(r.out, /Cost of this run: about \$0\.\d+/);
    assert.doesNotMatch(r.out + r.err, /sk-ant-test-key/);
    assert.equal(stub.requests.length, 4);
    assert.equal(stub.requests[0].headers.authorization, 'Bearer sk-ant-test-key');

    // The saved files have the fixture shape, so they can be dropped into the replay tests.
    const saved = readdirSync(dir).sort();
    assert.equal(saved.length, 4);
    const one = JSON.parse(readFileSync(path.join(dir, saved[0]), 'utf8'));
    assert.deepEqual(Object.keys(one), ['what', 'image', 'response', 'expect']);
    assert.equal(one.image, 'docs/demo/demo-1-net-debit.png');
    assert.equal(one.expect.debit, '125050.00');
    assert.equal(one.response.usage.output_tokens, 380);

    // A wrong amount the model is "sure" of is the worst case: reported loudly, exit code 1.
    stub.clear();
    const wrong = fixture('01-demo-1-clean.json').response;
    wrong.content = [
      {
        type: 'text',
        text: JSON.stringify({
          readable: true,
          debit: '125060.00',
          credit: '40000.00',
          debit_confidence: 'high',
          credit_confidence: 'high',
          confidence: 'high',
          notes: '',
        }),
      },
    ];
    stub.enqueue({ body: wrong });
    const bad = await script([path.join(repo, 'docs/demo/demo-1-net-debit.png')], env);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /WRONG {2}demo-1-net-debit\.png/);
    assert.match(bad.out, /Debit is WRONG but marked High confidence/);
    assert.match(bad.out, /WARNING: 1 wrong amount was marked High/);

    // A service failure is reported per picture, without the key, and the rest carry on.
    stub.clear();
    stub.enqueue({
      status: 401,
      body: {
        type: 'error',
        error: { type: 'authentication_error', message: 'invalid x-api-key sk-ant-test-key' },
      },
    });
    const refused = await script([path.join(repo, 'docs/demo/demo-1-net-debit.png')], env);
    assert.equal(refused.code, 1);
    assert.match(refused.out, /ERROR {2}demo-1-net-debit\.png[\s\S]*ANTHROPIC_API_KEY/);
    assert.doesNotMatch(refused.out + refused.err, /sk-ant-test-key/);
  } finally {
    await stub.close();
  }
});

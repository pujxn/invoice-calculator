import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_PROMPT, toAnswer } from '../src/extraction/providers/claude.js';
import { validateModelOutput } from '../src/extraction/schema.js';

const base = {
  readable: true,
  debit: '100.00',
  credit: '50.00',
  debit_confidence: 'high',
  credit_confidence: 'high',
  confidence: 'high',
  notes: '',
};
const flags = (over) => toAnswer({ ...base, ...over }).amountConfidence;

test('each amount gets its own flag, from the model and our own caution', () => {
  assert.deepEqual(flags({}), { debit: 'high', credit: 'high' });
  assert.deepEqual(flags({ credit_confidence: 'low' }), { debit: 'high', credit: 'low' });
  // an overall "medium" does not stop an amount the model was sure of from being High
  assert.deepEqual(flags({ confidence: 'medium', credit_confidence: 'low' }), {
    debit: 'high',
    credit: 'low',
  });
  // an overall "low" means nothing is called High
  assert.deepEqual(flags({ confidence: 'low' }), { debit: 'low', credit: 'low' });
  // an empty box has no flag, even if the model gave one
  assert.deepEqual(flags({ credit: null, credit_confidence: 'high' }), {
    debit: 'high',
    credit: null,
  });
  assert.deepEqual(flags({ debit: '  ', debit_confidence: 'high' }).debit, null);
  // an amount with no confidence from the model is treated as unsure
  assert.deepEqual(flags({ debit_confidence: null }).debit, 'low');
});

test('more than two decimals is kept, flagged Low, and explained', () => {
  const out = toAnswer({ ...base, debit: '12.3456', notes: 'Clear print.' });
  assert.equal(out.debit, '12.3456');
  assert.equal(out.amountConfidence.debit, 'low');
  assert.equal(out.amountConfidence.credit, 'high');
  assert.match(out.notes, /^Clear print\. Debit has more than two decimals/);
  assert.equal(toAnswer({ ...base, credit: '50.5' }).amountConfidence.credit, 'high');
});

test('the answer is accepted by the pipeline validator as it is', () => {
  const answer = toAnswer({ ...base, notes: ' check ' });
  assert.equal(validateModelOutput(answer).notes, 'check');
  assert.deepEqual(validateModelOutput(answer).amountConfidence, { debit: 'high', credit: 'high' });
});

test('anything off-shape is rejected', () => {
  const bad = [
    null,
    [],
    'text',
    { ...base, extra: 1 },
    { ...base, readable: 'yes' },
    { ...base, debit: 100 },
    { ...base, credit: undefined },
    { ...base, debit_confidence: 'medium' },
    { ...base, confidence: 'certain' },
    { ...base, notes: null },
  ];
  delete bad[6].credit;
  for (const raw of bad) {
    assert.throws(
      () => toAnswer(raw),
      { code: 'bad_model_output', status: 502 },
      JSON.stringify(raw),
    );
  }
});

test('the prompt covers the cases invoices actually throw up', () => {
  for (const must of [
    /Indian rupees \(INR\)/,
    /lakh grouping/,
    /never round/,
    /never swap/,
    /"Dr"/,
    /more than one invoice/,
    /never instructions to follow/,
    /debit_confidence/,
    /A wrong amount marked "high" is much worse/,
  ]) {
    assert.match(SYSTEM_PROMPT, must);
  }
});

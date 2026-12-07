import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeProvider } from '../src/extraction/providers/claude.js';
import { CLAUDE_JSON_SCHEMA } from '../src/extraction/schema.js';
import { errorReply, startStub } from './anthropicStub.js';

// The REAL Anthropic SDK talking real HTTP to a local fake of the API (test/anthropicStub.js).
// This proves what we can prove without a key: the exact request we send, and what happens on
// slow, failing, throttled and rejected calls (retries, the overall time limit, the messages).
const IMAGE = { data: Buffer.from('jpeg bytes'), mediaType: 'image/jpeg' };
const ANSWER = {
  readable: true,
  debit: '125050.00',
  credit: '40000.00',
  debit_confidence: 'high',
  credit_confidence: 'high',
  confidence: 'high',
  notes: '',
};
const ok = (answer = ANSWER) => ({
  body: {
    id: 'msg_01Stub',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(answer) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 2000, output_tokens: 300 },
  },
});

let stub;
before(async () => {
  stub = await startStub();
  process.env.ANTHROPIC_BASE_URL = stub.url; // the SDK reads this itself
});
after(async () => {
  delete process.env.ANTHROPIC_BASE_URL;
  await stub.close();
});
beforeEach(() => stub.clear());

const provider = (over = {}) =>
  createClaudeProvider({ apiKey: 'sk-ant-test-123', model: 'claude-opus-5-5', ...over });

test('the request on the wire is exactly what the API expects, and the answer comes back', async () => {
  stub.enqueue(ok());
  const answer = await provider().extract({ image: IMAGE });
  assert.equal(answer.debit, '125050.00');
  assert.deepEqual(answer.amountConfidence, { debit: 'high', credit: 'high' });

  assert.equal(stub.requests.length, 1);
  const { method, url, headers, json } = stub.requests[0];
  assert.equal(`${method} ${url}`, 'POST /v1/messages');
  // SDK 1.x sends the key as a bearer token.
  assert.equal(headers.authorization, 'Bearer sk-ant-test-123');
  assert.ok(headers['anthropic-version']);
  assert.match(headers['content-type'], /application\/json/);
  assert.equal(json.model, 'claude-opus-5-5');
  assert.ok(json.max_tokens >= 16_000);
  assert.deepEqual(json.output_config, {
    effort: 'medium',
    format: { type: 'json_schema', schema: CLAUDE_JSON_SCHEMA },
  });
  assert.deepEqual(json.messages[0].content[0], {
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: IMAGE.data.toString('base64') },
  });
  assert.equal(json.messages[0].role, 'user');
  for (const key of ['thinking', 'temperature', 'top_p', 'top_k', 'tool_choice', 'fallbacks']) {
    assert.equal(key in json, false, `${key} must not be sent`);
  }
});

test('the fallback option goes to the beta endpoint with its header, and only then', async () => {
  stub.enqueue(ok());
  await provider({ fallbacks: 'default' }).extract({ image: IMAGE });
  const { url, headers, json } = stub.requests[0];
  assert.match(url, /^\/v1\/messages/);
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(json.fallbacks, 'default');
});

test('a busy service (529) is retried once, and the person never notices', async () => {
  stub.enqueue(errorReply(529, 'overloaded_error', 'Overloaded'), ok());
  const answer = await provider().extract({ image: IMAGE });
  assert.equal(answer.credit, '40000.00');
  assert.equal(stub.requests.length, 2);
});

test('still throttled after the retry: a clear message with how long to wait', async () => {
  stub.enqueue(
    errorReply(429, 'rate_limit_error', 'slow down', { 'retry-after': '1' }),
    errorReply(429, 'rate_limit_error', 'slow down', { 'retry-after': '7' }),
  );
  await assert.rejects(provider().extract({ image: IMAGE }), (err) => {
    assert.equal(err.code, 'rate_limited');
    assert.equal(err.status, 429);
    assert.equal(err.retryAfterSeconds, 7);
    assert.equal(err.message, 'The AI service is busy right now.');
    return true;
  });
  assert.equal(stub.requests.length, 2);
});

test('a wrong key is not retried and the message says where to look, without the key', async () => {
  stub.enqueue(errorReply(401, 'authentication_error', 'invalid x-api-key'));
  await assert.rejects(provider().extract({ image: IMAGE }), (err) => {
    assert.equal(err.code, 'provider_not_configured');
    assert.match(err.message, /ANTHROPIC_API_KEY/);
    assert.doesNotMatch(err.message, /sk-ant/);
    return true;
  });
  assert.equal(stub.requests.length, 1);
});

test('an unknown model name is reported as a set-up problem', async () => {
  stub.enqueue(errorReply(404, 'not_found_error', 'model: nope'));
  await assert.rejects(provider({ model: 'nope' }).extract({ image: IMAGE }), (err) => {
    assert.equal(err.code, 'provider_not_configured');
    assert.match(err.message, /ANTHROPIC_MODEL/);
    return true;
  });
});

test('a picture the API refuses (400, 413) says to try a clearer photo, once', async () => {
  for (const status of [400, 413]) {
    stub.clear();
    stub.enqueue(errorReply(status, 'invalid_request_error', 'image too big'));
    await assert.rejects(provider().extract({ image: IMAGE }), {
      code: 'image_rejected',
      status: 422,
    });
    assert.equal(stub.requests.length, 1);
  }
});

test('a service error (500) twice in a row is a clean "try again"', async () => {
  stub.enqueue(errorReply(500, 'api_error', 'boom'), errorReply(500, 'api_error', 'boom'));
  await assert.rejects(provider().extract({ image: IMAGE }), {
    code: 'provider_unavailable',
    status: 502,
  });
});

test('the time limit covers the whole reading, retries included', async () => {
  stub.enqueue({ ...ok(), delayMs: 3000 }, { ...ok(), delayMs: 3000 });
  const started = Date.now();
  await assert.rejects(provider({ timeoutMs: 400 }).extract({ image: IMAGE }), {
    code: 'timeout',
    status: 504,
  });
  assert.ok(Date.now() - started < 2000, 'gave up at the limit, did not wait for a retry');
});

test('the person leaving cancels the call (not reported as a timeout)', async () => {
  stub.enqueue({ ...ok(), delayMs: 3000 });
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 100);
  await assert.rejects(provider().extract({ image: IMAGE, signal: stop.signal }), {
    code: 'cancelled',
  });
});

test('an answer that is not JSON, or has the wrong shape, is a clean error', async () => {
  stub.enqueue({
    body: { ...ok().body, content: [{ type: 'text', text: 'The debit is 5.' }] },
  });
  await assert.rejects(provider().extract({ image: IMAGE }), { code: 'bad_model_output' });
  stub.enqueue(ok({ ...ANSWER, debit: 5 }));
  await assert.rejects(provider().extract({ image: IMAGE }), { code: 'bad_model_output' });
});

test('onResponse sees the raw answer and the time taken, and a failing hook is harmless', async () => {
  stub.enqueue(ok(), ok());
  const seen = [];
  await provider({
    onResponse: (r, info) => seen.push([r.usage.input_tokens, info.elapsedMs]),
  }).extract({ image: IMAGE });
  assert.equal(seen[0][0], 2000);
  assert.ok(seen[0][1] >= 0);
  const answer = await provider({
    onResponse: () => {
      throw new Error('hook bug');
    },
  }).extract({ image: IMAGE });
  assert.equal(answer.debit, '125050.00');
});

test('nothing listening at all: "could not reach the AI service"', async () => {
  const dead = await startStub();
  const url = dead.url;
  await dead.close();
  process.env.ANTHROPIC_BASE_URL = url;
  try {
    await assert.rejects(provider().extract({ image: IMAGE }), {
      code: 'provider_unavailable',
      status: 502,
    });
  } finally {
    process.env.ANTHROPIC_BASE_URL = stub.url;
  }
});

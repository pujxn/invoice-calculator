/* global process, console, Buffer */
// A fake Anthropic API for the AI UI tests (e2e/ai.spec.js): the real app server, with the real
// SDK, talks real HTTP to this instead of api.anthropic.com. No key, no cost.
//   :4199  the fake API (POST /v1/messages), answers whatever the test queued
//   :4198  control: POST /reset, POST /enqueue {replies:[...]}, GET /requests, GET /health
import http from 'node:http';
import { startStub } from '../server/test/anthropicStub.js';

const API_PORT = 4199;
const CONTROL_PORT = 4198;

const stub = await startStub({ port: API_PORT });

const read = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        resolve({});
      }
    });
  });

http
  .createServer(async (req, res) => {
    const send = (json) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(json));
    };
    if (req.url === '/health') return send({ ok: true });
    if (req.url === '/reset') {
      stub.clear();
      return send({ ok: true });
    }
    if (req.url === '/enqueue') {
      stub.enqueue(...((await read(req)).replies ?? []));
      return send({ ok: true });
    }
    if (req.url === '/requests') {
      // A summary only: never the key, and the picture as its size.
      return send(
        stub.requests.map((r) => ({
          url: r.url,
          model: r.json?.model,
          effort: r.json?.output_config?.effort,
          imageBytes: r.json?.messages?.[0]?.content?.[0]?.source?.data?.length ?? 0,
          hasKey: Boolean(r.headers.authorization),
        })),
      );
    }
    res.writeHead(404).end();
  })
  .listen(CONTROL_PORT, '127.0.0.1', () => console.log(`fake Anthropic API on :${API_PORT}`));

process.on('SIGTERM', () => process.exit(0));

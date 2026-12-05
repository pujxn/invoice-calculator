import http from 'node:http';

// A tiny fake of the Anthropic API for tests that use the REAL SDK client over real HTTP.
//   const stub = await startStub();            // listens on 127.0.0.1, any free port
//   stub.enqueue({ body: {...} });             // the next request gets this reply
//   stub.enqueue({ status: 529, ... });        // and the one after that this
//   stub.requests                              // every request received (method, url, headers, json)
// A reply is { status = 200, headers = {}, body (object or string), delayMs = 0 }. With nothing
// queued the stub answers 400 so a test that forgot to queue a reply fails loudly.
export function startStub({ port = 0 } = {}) {
  const queue = [];
  const requests = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      requests.push({ method: req.method, url: req.url, headers: req.headers, json });
      const reply = queue.shift() ?? {
        status: 400,
        body: {
          type: 'error',
          error: { type: 'invalid_request_error', message: 'stub: no reply queued' },
        },
      };
      setTimeout(() => {
        if (res.destroyed) return;
        const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {});
        res.writeHead(reply.status ?? 200, {
          'content-type': 'application/json',
          ...reply.headers,
        });
        res.end(body);
      }, reply.delayMs ?? 0);
    });
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        requests,
        enqueue: (...replies) => queue.push(...replies),
        clear: () => {
          queue.length = 0;
          requests.length = 0;
        },
        close: () =>
          new Promise((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

// Anthropic's error body, for building replies.
export const errorReply = (status, type, message = 'stub error', headers = {}) => ({
  status,
  headers,
  body: { type: 'error', error: { type, message } },
});

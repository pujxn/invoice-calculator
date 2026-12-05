// Starts the Ledgerly server inside the desktop app, on this computer only (127.0.0.1).
//
// `serverDir` is the folder holding the server's source (server/src). It is passed in so the same
// code works from the repository (desktop/src -> ../../server/src) and from the installed app.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

// `onCode(phone, body)` is called instead of printing the text message when the sign-in provider
// is "console" (the demo setup). With a real SMS provider it is never called.
export async function startBackend({ serverDir, env, preferredPort = 0, onCode, log = console }) {
  const load = (file) => import(pathToFileURL(path.join(serverDir, file)).href);
  const [{ loadConfig, configWarnings, DEMO_SUPERADMIN }, { createApp }] = await Promise.all([
    load('config.js'),
    load('app.js'),
  ]);

  const config = loadConfig(env);
  for (const warning of configWarnings(config)) log.warn(`WARNING: ${warning}`);
  if (config.roles.demoSuperadmin) {
    log.log(`Demo setup: sign in as the superadmin with ${DEMO_SUPERADMIN}.`);
  }

  const deps = {};
  if (config.sms.provider === 'console') {
    deps.sms = {
      name: 'desktop',
      async send(to, body) {
        log.log(`[sms:console] to ${to}: ${body}`);
        onCode?.(to, body);
      },
    };
  }

  const app = createApp(config, deps);
  // http.Server is created by app.listen; make it ourselves so we can retry on another port.
  const { createServer } = await import('node:http');
  const server = createServer(app);
  try {
    await listen(server, preferredPort);
  } catch (err) {
    if (err.code !== 'EADDRINUSE' || preferredPort === 0) throw err;
    log.log(`Port ${preferredPort} is busy; using another one.`);
    await listen(server, 0);
  }
  const { port } = server.address();

  return {
    port,
    url: `http://127.0.0.1:${port}`,
    config,
    async close() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections?.();
      await closed;
      await app.locals.close();
    },
  };
}

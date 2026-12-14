import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../web/src/sim/world.js';
import { TICK } from '../web/src/sim/wire.js';
import { createStore } from './store.js';
import { createVisitors } from './visitors.js';
import { createRecords } from './records.js';
import { createHistory } from './history.js';
import { createStream } from './stream.js';
import { createApi } from './api.js';
import { createStatic } from './static.js';

const WEB_ROOT = fileURLToPath(new URL('../web', import.meta.url));
const STEP = 0.05;          // seconds of pool time per simulation step
const SAVE_EVERY = 30_000;  // ms
const CATCH_UP = 3600;      // at most this many seconds of pool life are replayed after the server was down

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
  "img-src 'self' data:", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
].join('; ');

// Behind a proxy the socket address is the proxy's. Cloudflare (in front of Render) replaces
// CF-Connecting-IP with the real visitor on every request; otherwise the last X-Forwarded-For
// entry is the one the proxy added, and earlier ones can be made up.
export function clientAddress(req, trustProxy) {
  if (trustProxy) {
    const cloudflare = req.headers['cf-connecting-ip'];
    if (typeof cloudflare === 'string' && isIP(cloudflare.trim())) return cloudflare.trim();
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return forwarded.split(',').at(-1).trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/**
 * Runs the shared pool and serves it: the page, the live stream and the API. The pool, its
 * records and visitor limits are saved to dataDir now and then and when the server stops.
 */
export async function startServer({ port = 8080, host = '0.0.0.0', dataDir, trustProxy = false, production = false, log = console.log } = {}) {
  const store = createStore(dataDir);
  const visitors = createVisitors(store.read('visitors.json'));
  const saved = store.read('pool.json');
  let records = null, stream = null;
  const world = createWorld({
    saved,
    onEvent(e) {
      records.onEvent(e, world.day());
      stream?.event(e);
    },
  });
  records = createRecords(store.read('records.json'), (id) => world.families.find((f) => f.id === id)?.alive ?? 0);
  const history = createHistory(store.read('history.json'));

  // Replay the time the server was down, so the pool did not simply stop.
  if (world.restored && typeof saved.savedAt === 'number') {
    const away = Math.min(Math.max(0, (Date.now() - saved.savedAt) / 1000), CATCH_UP);
    for (let t = 0; t < away; t += 0.1) {
      world.simulate(0.1);
      history.observe(world.families, world.day());
    }
    log(`Restored the pool and caught up ${Math.round(away)} s.`);
  } else {
    log('Started a new pool.');
  }

  stream = createStream({ world });
  const api = createApi({ world, records, history, visitors, stream });
  const serveStatic = createStatic(WEB_ROOT);

  function save() {
    try {
      store.write('pool.json', world.snapshot());
      store.write('records.json', records.toJSON());
      store.write('history.json', history.toJSON());
      store.write('visitors.json', visitors.toJSON());
    } catch (err) {
      console.error('Saving failed:', err.message);
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    try {
      const url = new URL(req.url, 'http://petri.local');
      if (!(await api(req, res, url, clientAddress(req, trustProxy)))) serveStatic(req, res, url);
    } catch (err) {
      console.error(`${req.method} ${req.url} failed:`, err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Something went wrong.');
    }
  });

  // Slow or stalled request uploads are cut off; the live stream is a response, so it is not affected.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;

  let last = performance.now();
  const timers = [
    setInterval(() => {
      const now = performance.now();
      // A stalled process does not try to replay more than a second at once.
      for (let left = Math.min(1, (now - last) / 1000); left > 1e-6; left -= STEP) world.simulate(Math.min(STEP, left));
      last = now;
    }, STEP * 1000),
    setInterval(() => {
      stream.broadcast();
      records.observe(world.families, world.day());
      history.observe(world.families, world.day());
    }, TICK * 1000),
    setInterval(save, SAVE_EVERY),
  ];

  await new Promise((resolve) => server.listen(port, host, resolve));
  const { port: bound } = server.address();
  log(`Petri is running at http://localhost:${bound}`);

  return {
    url: `http://127.0.0.1:${bound}`,
    async close() {
      timers.forEach(clearInterval);
      stream.close();
      save();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

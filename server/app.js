import { createServer } from 'node:http';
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
import { clientAddress, networkOf } from './address.js';

const WEB_ROOT = fileURLToPath(new URL('../web', import.meta.url));
const STEP = 0.05;          // seconds of pool time per simulation step
const SAVE_EVERY = 30_000;  // ms
const CATCH_UP = 3600;      // at most this many seconds of pool life are replayed after the server was down
const CATCH_UP_STEP = 0.1;  // seconds of pool time per step while replaying
const SLICE = 25;           // ms of replaying between chances to answer requests
const REPORT_EVERY = 500;   // ms between progress reports to viewers waiting on a replay

// inlineScripts allows the page's import map, which the static server writes.
const csp = (inlineScripts) => [
  "default-src 'self'", `script-src 'self' ${inlineScripts}`, "style-src 'self'", "font-src 'self'",
  "img-src 'self' data:", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
].join('; ');

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Runs the shared pool and serves it: the page, the live stream and the API. The pool, its
 * records and visitor limits are saved to dataDir now and then and when the server stops.
 * It answers as soon as it listens; a restored pool first replays the time the server was down,
 * a slice at a time, and `ready` settles once it is live.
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
  stream = createStream({ world });

  // Seconds of the time the server was down still to replay, so the pool did not simply stop.
  const away = world.restored && typeof saved.savedAt === 'number' ? Math.min(Math.max(0, (Date.now() - saved.savedAt) / 1000), CATCH_UP) : 0;
  let behind = away, live = false, stopping = false;
  const api = createApi({ world, records, history, visitors, stream, isLive: () => live });
  const site = createStatic(WEB_ROOT), policy = csp(site.inlineScripts);

  // Unreplayed time is kept: the saved pool says it is that far behind.
  const save = () => store.save({
    'pool.json': world.snapshot(Date.now() - behind * 1000),
    'records.json': records.toJSON(),
    'history.json': history.toJSON(),
    'visitors.json': visitors.toJSON(),
  }).catch((err) => console.error('Saving failed:', err.message));

  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    try {
      const url = new URL(req.url, 'http://petri.local');
      if (!(await api(req, res, url, networkOf(clientAddress(req, trustProxy))))) site.serve(req, res, url);
    } catch (err) {
      console.error(`${req.method} ${req.url} failed:`, err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Something went wrong.');
    }
  });

  // Slow or stalled request uploads are cut off; the live stream is a response, so it is not affected.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;

  const timers = [];
  function goLive() {
    live = true;
    stream.start();
    let last = performance.now();
    timers.push(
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
    );
  }

  async function catchUp() {
    const began = performance.now();
    let reported = began;
    while (behind > 1e-9) {
      if (stopping) return;
      for (const end = performance.now() + SLICE; behind > 1e-9 && performance.now() < end; behind -= CATCH_UP_STEP) {
        world.simulate(Math.min(CATCH_UP_STEP, behind));
        history.observe(world.families, world.day());
      }
      if (performance.now() - reported > REPORT_EVERY) {
        reported = performance.now();
        stream.progress(1 - behind / away);
      }
      await nextTurn();
    }
    behind = 0;
    log(`Caught up ${Math.round(away)} s of pool life in ${((performance.now() - began) / 1000).toFixed(1)} s.`);
  }

  await new Promise((resolve) => server.listen(port, host, resolve));
  const { port: bound } = server.address();
  log(`${world.restored ? 'Restored the pool' : 'Started a new pool'}; Petri is running at http://localhost:${bound}`);
  const ready = (away ? catchUp() : Promise.resolve())
    .catch((err) => {
      behind = 0; // not left owing, or every restart would try again
      console.error('Replaying the downtime failed; the pool carries on from where it got to.', err);
    })
    .then(() => { if (!stopping) goLive(); });

  return {
    url: `http://127.0.0.1:${bound}`,
    ready,
    async close() {
      stopping = true;
      await ready; // a replay stops after its current slice
      timers.forEach(clearInterval);
      stream.close();
      await save();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

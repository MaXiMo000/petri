import { TREATS, isTreat, untilNextTreatDay } from '../web/src/sim/treats.js';
import { cleanName, epithet, isGenus, randomGenus } from '../web/src/sim/names.js';
import { hashKey } from './visitors.js';
import { isBlocked } from './blocklist.js';
import { createLimiter } from './limiter.js';

const BODY_LIMIT = 8 * 1024;
const RECORDS_FOR = 5000; // ms a records board is reused before it is worked out again
const API_PER_MINUTE = 300; // requests to /api/ from one network, stream connections included
const POOL_FULL = 'The pool is full right now. Try again in a minute.';
const WAKING = 'The pool is catching up on the time it was offline. Try again in a moment.';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

// Reads a small JSON body. Only same-site scripts can send this content type with a custom
// header, so it also keeps other sites from posting on a visitor's behalf.
async function readJson(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413, 'That request is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // falls through to the error below
  }
  throw new HttpError(400, 'That request could not be read.');
}

const released = (c) => ({ family: c.fam.id, creature: c.id, genus: c.fam.genus, species: c.fam.species, hue: c.fam.base.hue });

function visitor(req) {
  const hash = hashKey(req.headers['x-petri-key']);
  if (!hash) throw new HttpError(400, 'Your browser did not send its visitor key. Reload the page and try again.');
  return hash;
}

/**
 * The JSON API next to the live stream. Returns false for paths it does not own. Until isLive(),
 * while a restarted pool catches up, nothing can be added to it.
 */
export function createApi({ world, records, history, visitors, stream, isLive }) {
  let board = null, boardAt = 0;
  const allowed = createLimiter({ limit: API_PER_MINUTE, windowMs: 60_000 });

  const routes = {
    'GET /api/stream': (req, res, { network }) => stream.connect(req, res, network),

    'GET /health': (req, res) => send(res, 200, { ok: true, live: isLive(), creatures: world.creatures.length, watching: stream.watching() }),

    'GET /api/me': (req, res) => {
      const hash = hashKey(req.headers['x-petri-key']);
      send(res, 200, { handle: hash && visitors.handleOf(hash), treats: visitors.treatsLeft(hash ?? ''), resetIn: untilNextTreatDay() });
    },

    'POST /api/release': async (req, res, { network }) => {
      const hash = visitor(req), body = await readJson(req);
      const handle = cleanName(body.handle);
      if (!handle) throw new HttpError(400, 'Add your name so people know who designed it.');
      if (isBlocked(handle)) throw new HttpError(400, 'That name is not allowed here. Pick another one.');
      const limited = visitors.checkRelease(hash, network);
      if (limited) throw new HttpError(429, limited);
      const taken = visitors.claim(hash, handle);
      if (taken) throw new HttpError(409, taken);
      const genus = isGenus(body.genus) ? body.genus : randomGenus();
      const c = world.release(body.genome, `@${handle}`, genus, epithet(handle));
      if (!c) throw new HttpError(503, POOL_FULL);
      visitors.noteRelease(hash, network);
      send(res, 200, released(c));
    },

    // Brings back one of the visitor's own families that died out. It counts as a release.
    'POST /api/return': async (req, res, { network }) => {
      const hash = visitor(req), body = await readJson(req);
      const rec = records.returnable(body.family);
      if (!rec) throw new HttpError(409, 'That family cannot come back.');
      if (![rec.by, rec.partner].some((by) => by && visitors.owns(hash, by.slice(1)))) throw new HttpError(403, 'Only its designer can bring a family back.');
      const limited = visitors.checkRelease(hash, network);
      if (limited) throw new HttpError(429, limited);
      const c = world.bringBack(rec);
      if (!c) throw new HttpError(503, POOL_FULL);
      visitors.noteRelease(hash, network);
      send(res, 200, released(c));
    },

    'POST /api/feed': async (req, res, { network }) => {
      const hash = visitor(req), body = await readJson(req);
      const { treat } = body, x = Number(body.x), y = Number(body.y);
      if (!isTreat(treat) || !Number.isFinite(x) || !Number.isFinite(y)) throw new HttpError(400, 'That treat could not be dropped.');
      const used = visitors.useTreat(hash, network, treat);
      if (used) throw new HttpError(429, used);
      world.feed(treat, x, y);
      const handle = visitors.handleOf(hash);
      stream.event({ kind: 'drop', parts: [`${handle ? `@${handle}` : 'Someone'} dropped ${TREATS[treat].a} into the pool.`], at: [Math.round(x), Math.round(y)] });
      send(res, 200, { treats: visitors.treatsLeft(hash) });
    },

    'GET /api/records': (req, res) => {
      const now = Date.now();
      if (!board || now - boardAt > RECORDS_FOR) {
        board = { day: world.day(), ...records.board(world.families) };
        boardAt = now;
      }
      send(res, 200, board);
    },

    'GET /api/history': (req, res) => send(res, 200, history.view()),

    'GET /api/families': (req, res, { url }) => {
      const ids = (url.searchParams.get('ids') ?? '').split(',').slice(0, 24).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      send(res, 200, { families: records.lookup(ids) });
    },
  };

  // network is the visitor's network (see networkOf), which every limit counts against.
  return async function handle(req, res, url, network) {
    const designer = url.pathname.match(/^\/api\/designers\/([^/]{1,40})$/);
    const route = designer ? null : routes[`${req.method} ${url.pathname}`];
    if (!designer && !route) {
      if (!url.pathname.startsWith('/api/')) return false;
      send(res, 404, { error: 'Nothing here.' });
      return true;
    }
    if (!allowed(network)) {
      send(res, 429, { error: 'Too many requests from this network. Wait a minute and try again.' }, { 'Retry-After': '60' });
      return true;
    }
    if (req.method === 'POST' && !isLive()) {
      send(res, 503, { error: WAKING }, { 'Retry-After': '5' });
      return true;
    }
    try {
      if (designer) {
        if (req.method !== 'GET') throw new HttpError(405, 'Use GET.');
        const page = records.designer(designer[1]);
        if (!page) throw new HttpError(404, 'Nobody designs under that name yet.');
        send(res, 200, page);
      } else {
        await route(req, res, { network, url });
      }
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      if (!res.headersSent) send(res, err.status, { error: err.message });
    }
    return true;
  };
}

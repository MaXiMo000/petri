import { encodeFamily, encodeCreature, encodeFood, encodePoses } from '../web/src/sim/wire.js';

const MAX_BUFFER = 512 * 1024; // a viewer this far behind is dropped; their browser reconnects and starts fresh

const frame = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const encodeEvent = (e) => ({ kind: e.kind, tier: e.tier, fam: e.fam?.id, c: e.creature?.id, parts: e.parts, at: e.at });

/**
 * The live view of the pool, sent as server-sent events. A new viewer gets the whole pool once
 * ("init"), then every viewer gets the same small update ("tick") a few times a second. Until
 * start(), while a restarted pool catches up, viewers are told how far along it is ("wait") and
 * get the pool once it is ready.
 */
export function createStream({ world, maxViewers = 500, maxPerNetwork = 20 }) {
  const viewers = new Set();
  const perNetwork = new Map();
  let creatureIds = new Set(), foodIds = new Set(), familyIds = new Set();
  let events = [], lastWatching = -1, lastWeather = world.weather(), live = false, waiting = frame('wait', { p: 0 });

  const init = (watching) => frame('init', {
    t: world.time(), w: watching, wx: world.weather(), sc: world.scenery(),
    families: world.families.map(encodeFamily), creatures: world.creatures.map(encodeCreature), food: world.food.map(encodeFood),
  });

  function connect(req, res, network) {
    if (viewers.size >= maxViewers || (perNetwork.get(network) ?? 0) >= maxPerNetwork) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' }).end('The pool is busy. Try again soon.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    res.write(live ? init(viewers.size + 1) : waiting);
    const viewer = { res };
    viewers.add(viewer);
    perNetwork.set(network, (perNetwork.get(network) ?? 0) + 1);
    res.on('close', () => {
      viewers.delete(viewer);
      const n = perNetwork.get(network) - 1;
      if (n > 0) perNetwork.set(network, n);
      else perNetwork.delete(network);
    });
  }

  const event = (e) => { if (live) events.push(encodeEvent(e)); };

  // How far a restarted pool has caught up, from 0 to 1, for the viewers waiting on it.
  function progress(done) {
    waiting = frame('wait', { p: Math.round(done * 100) / 100 });
    for (const { res } of viewers) res.write(waiting);
  }

  // The pool is ready: everyone waiting gets it, and ticks carry what changes from here on.
  function start() {
    live = true;
    creatureIds = new Set(world.creatures.map((c) => c.id));
    foodIds = new Set(world.food.map((f) => f.id));
    familyIds = new Set(world.families.map((f) => f.id));
    lastWeather = world.weather();
    const data = init(viewers.size);
    for (const { res } of viewers) res.write(data);
  }

  // Works out what changed since the last tick and sends it to everyone watching.
  function broadcast() {
    if (!live) return;
    const msg = { t: world.time(), p: encodePoses(world.creatures) };

    const nowCreatures = new Set(), born = [];
    for (const c of world.creatures) {
      nowCreatures.add(c.id);
      if (!creatureIds.has(c.id)) born.push(c);
    }
    const gone = [...creatureIds].filter((id) => !nowCreatures.has(id));
    creatureIds = nowCreatures;

    const newFamilies = [];
    for (const c of born) {
      if (!familyIds.has(c.fam.id)) {
        familyIds.add(c.fam.id);
        newFamilies.push(encodeFamily(c.fam));
      }
    }
    // Only families still here: one that dies out and is brought back must be sent again.
    familyIds = new Set(world.families.map((f) => f.id));

    const nowFood = new Set(), added = [];
    for (const f of world.food) {
      nowFood.add(f.id);
      if (!foodIds.has(f.id)) added.push(encodeFood(f));
    }
    const eaten = [...foodIds].filter((id) => !nowFood.has(id));
    foodIds = nowFood;

    if (newFamilies.length) msg.f = newFamilies;
    if (born.length) msg.b = born.map(encodeCreature);
    if (gone.length) msg.g = gone;
    if (added.length) msg.fa = added;
    if (eaten.length) msg.fe = eaten;
    if (events.length) msg.e = events;
    events = [];
    if (viewers.size !== lastWatching) msg.w = lastWatching = viewers.size;
    if (world.weather() !== lastWeather) msg.wx = lastWeather = world.weather();
    if (!viewers.size) return;

    const data = frame('tick', msg);
    for (const { res } of viewers) {
      if (res.writableLength > MAX_BUFFER) res.destroy();
      else res.write(data);
    }
  }

  function close() {
    for (const { res } of viewers) res.end();
  }

  return { connect, event, progress, start, broadcast, close, watching: () => viewers.size };
}

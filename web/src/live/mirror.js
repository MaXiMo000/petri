import { TAU, angleDiff } from '../util.js';
import { sanitizeGenome } from '../sim/genome.js';
import { DAY, POOL_RADIUS, makeSpine, followSpine } from '../sim/world.js';
import { TICK, readPoses, phaseStep } from '../sim/wire.js';
import { isWeather } from '../sim/weather.js';
import { sanitizeScenery } from '../sim/scenery.js';

const EXTRAPOLATE = 1.3; // a late tick lets motion run on a little past the last pose instead of stopping dead
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * This browser's copy of the shared pool, built from the server's stream. It has the same
 * shape the renderer and panels read from a simulation (creatures with spines, food, families)
 * and eases every creature from one tick's pose to the next, so motion stays smooth.
 * isMine(familyId) marks the families this browser released. onEvent receives news.
 */
export function createMirror({ isMine, onEvent }) {
  const creatures = [], food = [], families = [];
  const creatureById = new Map(), familyById = new Map(), foodById = new Map();
  let time = 0, since = 0, watching = 0, weather = 'calm', scenery = { rocks: [], kelp: [] }, received = false;

  function addFamily(d) {
    if (familyById.has(d.id)) return;
    const fam = { id: d.id, genus: d.genus, species: d.species, by: d.by, partner: typeof d.partner === 'string' ? d.partner : null, startDay: num(d.startDay), base: sanitizeGenome(d.base), gen: num(d.gen, 1), alive: 0, mine: isMine(d.id) };
    families.push(fam);
    familyById.set(fam.id, fam);
  }

  function addCreature(d) {
    const fam = familyById.get(d.f);
    if (!fam || creatureById.has(d.id)) return;
    const g = sanitizeGenome(d.g), x = num(d.x), y = num(d.y), heading = num(d.h), phase = num(d.ph);
    const c = {
      id: d.id, fam, g, generation: num(d.generation, 1), age: num(d.age), note: typeof d.note === 'string' ? d.note : null,
      heading, phase, alive: true, spine: makeSpine(x, y, heading, g.len),
      from: { x, y, heading, phase }, to: { x, y, heading, phase },
    };
    creatures.push(c);
    creatureById.set(c.id, c);
    fam.alive++;
    if (c.generation > fam.gen) fam.gen = c.generation;
  }

  function removeCreature(id) {
    const c = creatureById.get(id);
    if (!c) return;
    c.alive = false;
    creatures.splice(creatures.indexOf(c), 1);
    creatureById.delete(id);
    if (--c.fam.alive === 0) {
      families.splice(families.indexOf(c.fam), 1);
      familyById.delete(c.fam.id);
    }
  }

  function addFood([id, x, y, kind]) {
    if (foodById.has(id)) return;
    const f = { id, x: num(x), y: num(y), kind: num(kind), spin: Math.random() * TAU, eaten: false };
    food.push(f);
    foodById.set(id, f);
  }

  function removeFood(id) {
    const f = foodById.get(id);
    if (!f) return;
    f.eaten = true;
    food.splice(food.indexOf(f), 1);
    foodById.delete(id);
  }

  // Resolves an event's family and creature ids so the panels can treat it like local news.
  function deliver(e) {
    onEvent({ ...e, fam: familyById.get(e.fam), creature: creatureById.get(e.c) });
  }

  function init(msg) {
    for (const c of creatures) c.alive = false;
    creatures.length = food.length = families.length = 0;
    creatureById.clear();
    familyById.clear();
    foodById.clear();
    received = true;
    time = num(msg.t);
    watching = num(msg.w);
    weather = isWeather(msg.wx) ? msg.wx : 'calm';
    scenery = sanitizeScenery(msg.sc, POOL_RADIUS) ?? { rocks: [], kelp: [] };
    since = 0;
    msg.families.forEach(addFamily);
    msg.creatures.forEach(addCreature);
    msg.food.forEach(addFood);
  }

  function tick(msg) {
    msg.f?.forEach(addFamily);
    msg.b?.forEach(addCreature);
    // Each creature eases from where it is drawn now to its new pose over the next tick.
    readPoses(msg.p ?? [], (id, x, y, heading, phase) => {
      const c = creatureById.get(id);
      if (!c) return;
      const head = c.spine[0];
      c.from = { x: head.x, y: head.y, heading: c.heading, phase: c.phase };
      c.to = { x, y, heading: c.heading + angleDiff(heading, c.heading), phase: c.phase + phaseStep(c.phase, phase) };
    });
    msg.e?.forEach(deliver);
    msg.g?.forEach(removeCreature);
    msg.fa?.forEach(addFood);
    msg.fe?.forEach(removeFood);
    if (typeof msg.w === 'number') watching = msg.w;
    if (isWeather(msg.wx)) weather = msg.wx;
    time = Math.max(time, num(msg.t, time));
    since = 0;
  }

  function advance(dt) {
    time += dt;
    since += dt;
    const k = Math.min(EXTRAPOLATE, since / TICK);
    for (const c of creatures) {
      const { from, to } = c, head = c.spine[0];
      head.x = from.x + (to.x - from.x) * k;
      head.y = from.y + (to.y - from.y) * k;
      c.heading = from.heading + (to.heading - from.heading) * k;
      c.phase = from.phase + (to.phase - from.phase) * k;
      c.age += dt;
      followSpine(c.spine, c.g.len);
    }
  }

  function relativeNear(c) {
    let best = null, bestD = Infinity;
    const h = c.spine[0];
    for (const o of creatures) {
      if (o.fam !== c.fam) continue;
      const d = Math.hypot(o.spine[0].x - h.x, o.spine[0].y - h.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  return {
    creatures, food, families, init, tick, advance, relativeNear,
    creature: (id) => creatureById.get(id),
    // A family's youngest member, where its story is going; null when none are alive.
    youngest(famId) {
      let best = null;
      for (const c of creatures) if (c.fam.id === famId && (!best || c.generation > best.generation)) best = c;
      return best;
    },
    family: (id) => familyById.get(id),
    livingFamilies: () => families.length,
    day: () => Math.floor(time / DAY),
    time: () => time,
    weather: () => weather,
    scenery: () => scenery,
    watching: () => watching,
    // Whether the server has sent the pool yet.
    ready: () => received,
    // Marks a family as this browser's once the server confirms the release.
    claim(id) { const fam = familyById.get(id); if (fam) fam.mine = true; },
  };
}

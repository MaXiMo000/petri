import { TAU, rand, gauss, clamp, angleDiff } from '../util.js';
import { SPINE_POINTS as N, JELLY, randomGenome, sanitizeGenome, mutate, changes } from './genome.js';
import { inheritTraits, traitById } from './traits.js';
import { HANDLES, randomGenus, epithet, binomial, cleanName } from './names.js';

export const POOL_RADIUS = 420; // world units; creatures are 20 to 56 long
export const DAY = 20;          // real seconds per world day
const R = POOL_RADIUS;
const CAP = 64;
const FOOD_MAX = 190;    // natural food stops growing here
const FOOD_LIMIT = 320;  // treats can add food past FOOD_MAX, up to this
const MINE_KEPT = 8;     // your families that are remembered after they die out
const SEED_BOOST = 40;   // the first families have lived long enough to pick up some traits
const PEARL_BOOST = 30;  // how much a moon pearl raises the odds of new traits
const PEARL_BIRTHS = 3;  // how many young a moon pearl affects
const SAVE_VERSION = 1;
const MIN_FAMILIES = 6;  // below this, or below 26 creatures, new designs arrive
const FAMILY_MAX = 26;   // a family stops breeding at this size, so no single design takes over the pool

// Food kinds. Treats are noticed from farther away and chased before plain food.
const PLAIN = 0, KRILL = 1, PEARL = 2;
const PULL2 = [1, 1.8 ** 2, 2.6 ** 2];
export const TREAT_FOOD = {
  bloom: { kind: PLAIN, count: 46, spread: 55 },
  krill: { kind: KRILL, count: 8, spread: 24 },
  pearl: { kind: PEARL, count: 1, spread: 0 },
};

export function ageText(age) {
  const hours = (age / DAY) * 24;
  if (hours < 24) {
    const n = Math.max(1, Math.round(hours));
    return `${n} hour${n === 1 ? '' : 's'}`;
  }
  const d = Math.floor(hours / 24);
  return `${d} day${d === 1 ? '' : 's'}`;
}

export function makeSpine(x, y, heading, len) {
  const seg = len / (N - 1);
  return Array.from({ length: N }, (_, i) => ({ x: x - Math.cos(heading) * seg * i, y: y - Math.sin(heading) * seg * i }));
}

// Drag every spine point after the head so segments keep their length.
export function followSpine(spine, len) {
  const seg = len / (N - 1);
  for (let k = 1; k < N; k++) {
    const a = spine[k - 1], b = spine[k];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    b.x = a.x + (dx / l) * seg;
    b.y = a.y + (dy / l) * seg;
  }
}

// A jelly's bell squeezes as it pushes off: 0 when relaxed, 1 at full squeeze.
export const jellyPulse = (phase) => Math.max(0, Math.sin(phase * 0.5));

function randomPoint(r) {
  const a = rand(TAU), d = r * Math.sqrt(Math.random());
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

// Pulls a point back inside the water, clear of the rocky rim.
function inPool(x, y) {
  const d = Math.hypot(x, y), max = R * 0.9;
  return d > max ? { x: (x * max) / d, y: (y * max) / d } : { x, y };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Saved values are untrusted: anything that is not a finite number in range falls back.
const num = (v, lo, hi, fallback = lo) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const word = (v, pattern, fallback) => (typeof v === 'string' && pattern.test(v) ? v : fallback);

/**
 * The pool simulation. Restores from `saved` (an earlier snapshot()) when it is valid,
 * otherwise starts a new pool. onEvent receives births, deaths, releases and other news.
 */
export function createWorld({ onEvent, saved = null }) {
  const families = [];
  const creatures = [];
  const food = [];
  const patches = Array.from({ length: 4 }, () => ({ a: rand(TAU), r: rand(R * 0.15, R * 0.65), w: rand(-0.06, 0.06) }));
  let time = 41 * DAY;
  let foodClock = 0;
  let releaseClock = 0;
  let nextId = 1;

  const day = () => Math.floor(time / DAY);

  function newFamily({ by, startDay, genus = randomGenus(), species = epithet(by.replace('@', '')), base = randomGenome(), mine = false, gone = false, gen = 0 }) {
    const fam = { genus, species, by, startDay, base, mine, gone, gen, alive: 0 };
    families.push(fam);
    return fam;
  }

  // Extinct families are dropped, except your own most recent ones.
  function forget(fam) {
    if (!fam.mine) {
      families.splice(families.indexOf(fam), 1);
      return;
    }
    const mine = families.filter((f) => f.mine);
    const oldest = mine.length > MINE_KEPT && mine.find((f) => f.gone);
    if (oldest) families.splice(families.indexOf(oldest), 1);
  }

  function spawn(fam, g, parentG, x, y, generation, age, heading = rand(TAU)) {
    const c = {
      id: nextId++, fam, g, generation, age,
      life: rand(4.5, 7) * DAY,
      energy: rand(0.55, 0.9),
      repro: rand(0.3, 1) * DAY,
      blessed: 0,
      note: parentG ? changes(parentG, g) : null,
      heading, wander: 0, phase: rand(TAU), think: 0, target: null, alive: true,
      spine: makeSpine(x, y, heading, g.len),
    };
    fam.alive++;
    if (generation > fam.gen) fam.gen = generation;
    creatures.push(c);
    return c;
  }

  function eat(c, f) {
    f.eaten = true;
    c.target = null;
    if (f.kind === PLAIN) {
      c.energy = Math.min(1.5, c.energy + 0.32);
      return;
    }
    c.energy = 1.5;
    if (f.kind === KRILL) c.repro = Math.min(c.repro, 0);
    else {
      c.blessed = PEARL_BIRTHS;
      onEvent({ kind: 'pearl', fam: c.fam, creature: c, parts: ['A ', { i: binomial(c.fam) }, ' swallowed the moon pearl. Its next young may be unusual.'] });
    }
  }

  function step(c, dt) {
    const g = c.g, head = c.spine[0];
    c.age += dt;
    c.repro -= dt;
    // Speed, size and sight all cost energy. Jellies swim slowly but burn far less, as real ones do.
    c.energy -= dt * 0.012 * (0.5 + g.speed * 0.5 + g.len / 90 + g.sight / 400) * (g.form === JELLY ? 0.85 : 1);

    if (c.target && c.target.eaten) c.target = null;
    c.think -= dt;
    if (c.think <= 0) {
      c.think = 0.3 + rand(0.2);
      let best = null, bestD = g.sight * g.sight;
      for (const f of food) {
        const dx = f.x - head.x, dy = f.y - head.y, d = (dx * dx + dy * dy) / PULL2[f.kind];
        if (d < bestD) { bestD = d; best = f; }
      }
      c.target = best;
    }

    c.wander = clamp(c.wander * (1 - dt * 0.3) + rand(-1, 1) * dt * 2.5, -1, 1);
    if (Math.hypot(head.x, head.y) > R * 0.82) c.heading += clamp(angleDiff(Math.atan2(-head.y, -head.x), c.heading), -1.8 * dt, 1.8 * dt);
    else if (c.target) c.heading += clamp(angleDiff(Math.atan2(c.target.y - head.y, c.target.x - head.x), c.heading), -2.4 * dt, 2.4 * dt);
    else c.heading += c.wander * 0.9 * dt;

    c.phase += dt * (3.5 + g.speed * 3.5);
    // Jellies move in pushes; everything else swims in a steady wave.
    const stroke = g.form === JELLY ? 0.25 + 1.5 * jellyPulse(c.phase) : 0.8 + 0.2 * Math.sin(c.phase);
    const speed = g.speed * 34 * (c.target ? 1.2 : 0.75) * stroke;
    head.x += Math.cos(c.heading) * speed * dt;
    head.y += Math.sin(c.heading) * speed * dt;
    followSpine(c.spine, g.len);

    if (c.target) {
      const dx = c.target.x - head.x, dy = c.target.y - head.y, reach = g.len * 0.25 + 4;
      if (dx * dx + dy * dy < reach * reach) eat(c, c.target);
    }
  }

  function giveBirth(c) {
    c.repro = rand(0.7, 1.1) * DAY;
    c.energy -= 0.5;
    const blessed = c.blessed > 0;
    const g = mutate(c.g, blessed ? PEARL_BOOST : 1, c.blessed === PEARL_BIRTHS);
    if (blessed) c.blessed--;
    const tail = c.spine[N - 1];
    const child = spawn(c.fam, g, c.g, tail.x, tail.y, c.generation + 1, 0, c.heading + Math.PI + rand(-1, 1));
    child.energy = 0.6;
    // Traits are listed from most to least common, so the last new one is the rarest.
    const fresh = g.traits.filter((id) => !c.g.traits.includes(id)).map(traitById).pop();
    const parts = fresh
      ? [{ tier: fresh.tier }, ' A ', { i: binomial(c.fam) }, ` was born with ${fresh.gain}.`]
      : ['A ', { i: binomial(c.fam) }, ` was born, generation ${child.generation}.`];
    onEvent({ kind: 'birth', tier: fresh?.tier, fam: c.fam, creature: child, parts });
  }

  function growFood(dt) {
    for (const p of patches) p.a += p.w * dt;
    // Blooms come and go over a few days, so the population rises and falls without emptying the pool.
    foodClock += dt * (3.8 + 1.4 * Math.sin(time / (DAY * 2.5)));
    while (foodClock >= 1) {
      foodClock -= 1;
      if (food.length >= FOOD_MAX) continue;
      const p = patches[Math.floor(rand(patches.length))];
      const at = inPool(Math.cos(p.a) * p.r + gauss() * 115, Math.sin(p.a) * p.r + gauss() * 115);
      food.push({ x: at.x, y: at.y, eaten: false, spin: rand(TAU), kind: PLAIN });
    }
  }

  function simulate(dt) {
    time += dt;
    growFood(dt);
    for (const f of families) f.alive = 0;
    for (const c of creatures) c.fam.alive++;

    for (let i = creatures.length - 1; i >= 0; i--) {
      const c = creatures[i];
      step(c, dt);
      if (c.energy > 1.05 && c.repro <= 0 && c.age > 1.2 * DAY && creatures.length < CAP && c.fam.alive < FAMILY_MAX) giveBirth(c);
      if (c.energy <= 0 || c.age > c.life) {
        c.alive = false;
        creatures.splice(i, 1);
        c.fam.alive--;
        if (c.age > c.life) onEvent({ kind: 'death', fam: c.fam, parts: ['A ', { i: binomial(c.fam) }, ` died at ${ageText(c.age)} old.`] });
        if (c.fam.alive === 0 && !c.fam.gone) {
          c.fam.gone = true;
          onEvent({ kind: 'extinct', fam: c.fam, parts: ['The ', { i: binomial(c.fam) }, ` family died out after ${plural(c.fam.gen, 'generation')}.`] });
          forget(c.fam);
        }
      }
    }

    for (let i = food.length - 1; i >= 0; i--) {
      if (food[i].eaten) { food[i] = food[food.length - 1]; food.pop(); }
    }

    // Stand-in for other people's designs until the shared server exists.
    releaseClock -= dt;
    if (releaseClock <= 0 && creatures.length < CAP && (creatures.length < 26 || livingFamilies() < MIN_FAMILIES)) {
      releaseClock = 10;
      const p = randomPoint(R * 0.6);
      const fam = newFamily({ by: HANDLES[Math.floor(rand(HANDLES.length))], startDay: day() });
      spawn(fam, fam.base, null, p.x, p.y, 1, 0);
      onEvent({ kind: 'release', fam, parts: [`${fam.by} released a new creature, `, { i: binomial(fam) }, '.'] });
    }
  }

  function release(genome, by, genus, species) {
    const fam = newFamily({ by, genus, species, base: genome, mine: true, startDay: day() });
    const p = randomPoint(R * 0.45);
    const c = spawn(fam, genome, null, p.x, p.y, 1, 0);
    c.energy = 1;
    onEvent({ kind: 'release', fam, parts: ['You released ', { i: binomial(fam) }, ' into the pool.'] });
    return c;
  }

  // Drops a treat (a key of TREAT_FOOD) into the water around a point.
  function feed(treat, x, y) {
    const t = TREAT_FOOD[treat];
    for (let k = 0; k < t.count && food.length < FOOD_LIMIT; k++) {
      const at = inPool(x + gauss() * t.spread, y + gauss() * t.spread);
      food.push({ x: at.x, y: at.y, eaten: false, spin: rand(TAU), kind: t.kind });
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

  function livingFamilies() {
    let n = 0;
    for (const f of families) if (f.alive > 0) n++;
    return n;
  }

  // Everything needed to bring the pool back on the next visit, as plain JSON-safe data.
  function snapshot() {
    const index = new Map(families.map((f, i) => [f, i]));
    return {
      v: SAVE_VERSION, savedAt: Date.now(), time, foodClock, releaseClock,
      patches: patches.map(({ a, r, w }) => ({ a, r, w })),
      families: families.map(({ genus, species, by, startDay, base, mine, gone, gen }) => ({ genus, species, by, startDay, base, mine, gone, gen })),
      creatures: creatures.map((c) => ({
        f: index.get(c.fam), g: c.g, generation: c.generation, age: c.age, life: c.life, energy: c.energy,
        repro: c.repro, blessed: c.blessed, note: c.note, heading: c.heading, x: c.spine[0].x, y: c.spine[0].y,
      })),
      food: food.map((f) => [f.x, f.y, f.kind]),
    };
  }

  // Rebuilds the pool from a snapshot, checking every value. Returns false if nothing usable is in it.
  function restore(s) {
    if (!s || s.v !== SAVE_VERSION || !Array.isArray(s.families) || !Array.isArray(s.creatures)) return false;
    time = num(s.time, 0, 1e9, time);
    foodClock = num(s.foodClock, 0, 1);
    releaseClock = num(s.releaseClock, 0, 10);
    if (Array.isArray(s.patches) && s.patches.length === patches.length) {
      s.patches.forEach((p, i) => { patches[i] = { a: num(p?.a, -1e6, 1e6), r: num(p?.r, R * 0.15, R * 0.65), w: num(p?.w, -0.06, 0.06) }; });
    }
    const fams = s.families.slice(0, 400).map((f) => {
      if (!f || typeof f !== 'object') return null;
      const mine = f.mine === true, handle = cleanName(f.by);
      return newFamily({
        by: mine && f.by === 'you' ? 'you' : handle ? `@${handle}` : 'someone',
        startDay: Math.floor(num(f.startDay, 0, 1e7)),
        genus: word(f.genus, /^[A-Z][a-z]{1,23}$/, randomGenus()),
        species: word(f.species, /^[a-z]{1,24}$/, 'ignoti'),
        base: sanitizeGenome(f.base), mine, gone: f.gone === true, gen: Math.floor(num(f.gen, 0, 1e7)),
      });
    });
    for (const c of s.creatures.slice(0, CAP)) {
      const fam = fams[c?.f];
      if (!fam) continue;
      const at = inPool(num(c.x, -R, R, 0), num(c.y, -R, R, 0));
      const g = sanitizeGenome(c.g);
      const k = spawn(fam, g, null, at.x, at.y, Math.floor(num(c.generation, 1, 1e7, 1)), num(c.age, 0, 1e6), num(c.heading, -1e6, 1e6, 0));
      k.life = num(c.life, DAY, 7 * DAY, k.life);
      k.energy = num(c.energy, 0.05, 1.5, k.energy);
      k.repro = num(c.repro, -1e6, 2 * DAY, k.repro);
      k.blessed = Math.round(num(c.blessed, 0, PEARL_BIRTHS));
      k.note = typeof c.note === 'string' && c.note.length < 200 ? c.note : null;
    }
    if (Array.isArray(s.food)) {
      for (const f of s.food.slice(0, FOOD_LIMIT)) {
        if (!Array.isArray(f)) continue;
        const at = inPool(num(f[0], -R, R, 0), num(f[1], -R, R, 0));
        food.push({ x: at.x, y: at.y, eaten: false, spin: rand(TAU), kind: Math.round(num(f[2], PLAIN, PEARL)) });
      }
    }
    // Families that came back with no living members are only kept if they are yours.
    for (const fam of [...families]) if (!fam.alive && !fam.mine) families.splice(families.indexOf(fam), 1);
    return creatures.length > 0;
  }

  // Seed the pool with eight families that have been evolving for a while.
  function seed() {
    const handles = [...HANDLES];
    for (let f = 0; f < 8; f++) {
      const by = handles.splice(Math.floor(rand(handles.length)), 1)[0];
      const fam = newFamily({ by, startDay: Math.floor(rand(3, 38)) });
      fam.base.traits = inheritTraits([], SEED_BOOST);
      const generation = Math.floor(rand(14, 230)), count = 5 + Math.floor(rand(4));
      for (let k = 0; k < count; k++) {
        const parent = mutate(mutate(fam.base)), p = randomPoint(R * 0.8);
        spawn(fam, mutate(parent), parent, p.x, p.y, generation + Math.floor(rand(6)), rand(0, 3.5) * DAY);
      }
    }
  }

  const restored = restore(saved);
  if (!restored) {
    families.length = creatures.length = food.length = 0;
    time = 41 * DAY;
    seed();
  }

  return { creatures, food, families, restored, simulate, release, feed, relativeNear, livingFamilies, day, snapshot };
}

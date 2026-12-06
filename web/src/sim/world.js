import { TAU, rand, gauss, clamp, angleDiff, plural } from '../util.js';
import { SPINE_POINTS as N, JELLY, SQUID, SCHOOLS, LURKS, randomGenome, sanitizeGenome, mutate, changes } from './genome.js';
import { inheritTraits, traitById } from './traits.js';
import { WILD, randomGenus, wildSpecies, binomial, cleanName } from './names.js';
import { TREATS, PLAIN, PEARL, KRILL } from './treats.js';

export const POOL_RADIUS = 560; // world units; creatures are 20 to 56 long
export const DAY = 20;          // real seconds per world day
const R = POOL_RADIUS;
const CAP = 100;
export const MAX_CREATURES = CAP + 24; // small families may still breed past CAP, up to here
const SMALL_FAMILY = 5;  // families below this size count as small
const FOOD_MAX = 330;    // natural food stops growing here
const FOOD_LIMIT = 520;  // treats can add food past FOOD_MAX, up to this
const SEED_BOOST = 40;   // the first families have lived long enough to pick up some traits
const PEARL_BOOST = 30;  // how much a moon pearl raises the odds of new traits
const PEARL_BIRTHS = 3;  // how many young a moon pearl affects
const SAVE_VERSION = 2;
const MIN_FAMILIES = 5;  // below this, or below FEW_CREATURES, wild families drift in
const FEW_CREATURES = 40;
const FAMILY_MAX = 30;   // no family breeds past this; with many families the limit is lower, so none takes over
const FOUNDER_MATURES = 0.4 * DAY; // a family's first creature breeds early; later generations wait a day or more
const MATURES = 1.2 * DAY;
const CROWDING = 10;     // a family this size burns energy twice as fast as a lone creature

// Energy burned by each body form, relative to a fish: jellies drift cheaply, eels are lean.
const FORM_BURN = [1, 1, 0.85, 0.92, 1];
const SCHOOL_RANGE = 70; // schoolmates this close swim in each other's wake and burn less

// How much farther away each food kind is noticed, squared.
const PULL2 = [1, 1.8 ** 2, 2.6 ** 2];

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

// Saved values are untrusted: anything that is not a finite number in range falls back.
const num = (v, lo, hi, fallback = lo) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const word = (v, pattern, fallback) => (typeof v === 'string' && pattern.test(v) ? v : fallback);

/**
 * The pool simulation. Restores from `saved` (an earlier snapshot()) when it is valid,
 * otherwise starts a new pool. onEvent receives births, deaths, releases and other news.
 * Families keep their id for good; creature and food ids are only unique while the pool runs.
 */
export function createWorld({ onEvent, saved = null }) {
  const families = [];
  const creatures = [];
  const food = [];
  const patches = Array.from({ length: 6 }, () => ({ a: rand(TAU), r: rand(R * 0.15, R * 0.65), w: rand(-0.06, 0.06) }));
  let time = 41 * DAY;
  let foodClock = 0;
  let releaseClock = 0;
  let familyLimit = FAMILY_MAX;
  let nextId = 1, nextFamilyId = 1, nextFoodId = 1;

  const day = () => Math.floor(time / DAY);

  function newFamily({ by = WILD, startDay, genus = randomGenus(), species = wildSpecies(), base = randomGenome(), gen = 0, id = nextFamilyId }) {
    const fam = { id, genus, species, by, startDay, base, gone: false, gen, alive: 0 };
    nextFamilyId = Math.max(nextFamilyId, id + 1);
    families.push(fam);
    return fam;
  }

  const addFood = (x, y, kind) => {
    const at = inPool(x, y);
    food.push({ id: nextFoodId++, x: at.x, y: at.y, eaten: false, spin: rand(TAU), kind });
  };

  function spawn(fam, g, parentG, x, y, generation, age, heading = rand(TAU)) {
    const c = {
      id: nextId++, fam, g, generation, age,
      life: rand(4.5, 7) * DAY,
      energy: rand(0.55, 0.9),
      repro: rand(0.3, 1) * DAY,
      blessed: 0,
      note: parentG ? changes(parentG, g) : null,
      heading, wander: 0, phase: rand(TAU), think: 0, target: null, kin: null, kinD: Infinity, alive: true,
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

  // The nearest other member of c's family, and how far away its head is.
  function nearestKin(c) {
    let best = null, bestD = Infinity;
    const h = c.spine[0];
    for (const o of creatures) {
      if (o === c || o.fam !== c.fam) continue;
      const d = Math.hypot(o.spine[0].x - h.x, o.spine[0].y - h.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return { kin: best, d: bestD };
  }

  function step(c, dt) {
    const g = c.g, head = c.spine[0], idle = !c.target;
    c.age += dt;
    c.repro -= dt;
    // Speed, size and sight all cost energy. Kin compete for the same food, so big families pay
    // more and small ones can hold on. Schoolmates swim in each other's wake; lurkers rest.
    let burn = 0.012 * (0.5 + g.speed * 0.5 + g.len / 90 + g.sight / 400) * FORM_BURN[g.form] * (1 + c.fam.alive / CROWDING);
    if (g.habit === SCHOOLS && c.kinD < SCHOOL_RANGE) burn *= 0.88;
    else if (g.habit === LURKS && idle) burn *= 0.75;
    c.energy -= dt * burn;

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
      if (g.habit === SCHOOLS) ({ kin: c.kin, d: c.kinD } = nearestKin(c));
    }

    c.wander = clamp(c.wander * (1 - dt * 0.3) + rand(-1, 1) * dt * 2.5, -1, 1);
    const turn = (a, rate) => { c.heading += clamp(angleDiff(a, c.heading), -rate * dt, rate * dt); };
    const kin = c.kin?.alive ? c.kin : null;
    if (Math.hypot(head.x, head.y) > R * 0.82) turn(Math.atan2(-head.y, -head.x), 1.8);
    else if (c.target) turn(Math.atan2(c.target.y - head.y, c.target.x - head.x), 2.4);
    // A schooler closes on its nearest kin, then swims alongside it.
    else if (kin && c.kinD > 36) turn(Math.atan2(kin.spine[0].y - head.y, kin.spine[0].x - head.x), 1.6);
    else if (kin) turn(kin.heading + c.wander * 0.3, 1.2);
    else c.heading += c.wander * 0.9 * dt;

    c.phase += dt * (3.5 + g.speed * 3.5);
    // Jellies and squid move in pushes; everything else swims in a steady wave.
    const stroke = g.form === JELLY ? 0.25 + 1.5 * jellyPulse(c.phase)
      : g.form === SQUID ? 0.3 + 1.6 * jellyPulse(c.phase)
      : 0.8 + 0.2 * Math.sin(c.phase);
    const cruise = g.habit === LURKS ? 0.3 : 0.75;
    const speed = g.speed * 34 * (c.target ? 1.2 : cruise) * stroke;
    head.x += Math.cos(c.heading) * speed * dt;
    head.y += Math.sin(c.heading) * speed * dt;
    followSpine(c.spine, g.len);

    if (c.target) {
      const dx = c.target.x - head.x, dy = c.target.y - head.y, reach = g.len * 0.25 + 4;
      if (dx * dx + dy * dy < reach * reach) eat(c, c.target);
    }
  }

  function giveBirth(c) {
    c.repro = rand(0.7, 1.1) * DAY * (c.fam.alive < SMALL_FAMILY ? 0.6 : 1);
    c.energy -= 0.55;
    const blessed = c.blessed > 0;
    const g = mutate(c.g, blessed ? PEARL_BOOST : 1, c.blessed === PEARL_BIRTHS);
    if (blessed) c.blessed--;
    const tail = c.spine[N - 1];
    const child = spawn(c.fam, g, c.g, tail.x, tail.y, c.generation + 1, 0, c.heading + Math.PI + rand(-1, 1));
    child.energy = 0.8;
    // Traits are listed from most to least common, so the last new one is the rarest.
    const fresh = g.traits.filter((id) => !c.g.traits.includes(id)).map(traitById).pop();
    const parts = fresh
      ? [{ tier: fresh.tier }, ' A ', { i: binomial(c.fam) }, ` was born with ${fresh.gain}.`]
      : ['A ', { i: binomial(c.fam) }, ` was born, generation ${child.generation}.`];
    onEvent({ kind: 'birth', tier: fresh?.tier, trait: fresh?.id, fam: c.fam, creature: child, parts });
  }

  // A full pool still has room for small families, so a new design can take hold.
  // Small families breed sooner and on less food, as a dwindling line would.
  function canBreed(c) {
    const small = c.fam.alive < SMALL_FAMILY;
    if (c.energy <= (small ? 1 : 1.2) || c.repro > 0 || c.age < (c.generation === 1 ? FOUNDER_MATURES : MATURES)) return false;
    if (c.fam.alive >= familyLimit) return false;
    return creatures.length < (small ? MAX_CREATURES : CAP);
  }

  function growFood(dt) {
    for (const p of patches) p.a += p.w * dt;
    // Blooms come and go over a few days, so the population rises and falls without emptying the pool.
    foodClock += dt * (13 + 3 * Math.sin(time / (DAY * 2.5)));
    while (foodClock >= 1) {
      foodClock -= 1;
      if (food.length >= FOOD_MAX) continue;
      const p = patches[Math.floor(rand(patches.length))];
      addFood(Math.cos(p.a) * p.r + gauss() * 150, Math.sin(p.a) * p.r + gauss() * 150, PLAIN);
    }
  }

  function simulate(dt) {
    time += dt;
    growFood(dt);
    for (const f of families) f.alive = 0;
    for (const c of creatures) c.fam.alive++;
    familyLimit = clamp(Math.round((CAP * 1.6) / Math.max(1, livingFamilies())), 6, FAMILY_MAX);

    for (let i = creatures.length - 1; i >= 0; i--) {
      const c = creatures[i];
      step(c, dt);
      if (canBreed(c)) giveBirth(c);
      if (c.energy <= 0 || c.age > c.life) {
        c.alive = false;
        creatures.splice(i, 1);
        c.fam.alive--;
        if (c.age > c.life) onEvent({ kind: 'death', fam: c.fam, parts: ['A ', { i: binomial(c.fam) }, ` died at ${ageText(c.age)} old.`] });
        if (c.fam.alive === 0 && !c.fam.gone) {
          c.fam.gone = true;
          onEvent({ kind: 'extinct', fam: c.fam, parts: ['The ', { i: binomial(c.fam) }, ` family died out after ${plural(c.fam.gen, 'generation')}.`] });
          families.splice(families.indexOf(c.fam), 1);
        }
      }
    }

    for (let i = food.length - 1; i >= 0; i--) {
      if (food[i].eaten) { food[i] = food[food.length - 1]; food.pop(); }
    }

    // When the pool runs low on families, a wild one drifts in so it never empties.
    releaseClock -= dt;
    if (releaseClock <= 0 && creatures.length < CAP && (creatures.length < FEW_CREATURES || livingFamilies() < MIN_FAMILIES)) {
      releaseClock = 10;
      const p = randomPoint(R * 0.6);
      const fam = newFamily({ startDay: day() });
      const c = spawn(fam, fam.base, null, p.x, p.y, 1, 0);
      onEvent({ kind: 'release', fam, creature: c, parts: ['A wild ', { i: binomial(fam) }, ' drifted in on the tide.'] });
    }
  }

  // A designer's creature starts a new family. Returns null when the pool is full.
  function release(genome, by, genus, species) {
    if (creatures.length >= MAX_CREATURES) return null; // designs are still accepted past CAP
    const g = sanitizeGenome(genome);
    const fam = newFamily({ by, genus, species, base: g, startDay: day() });
    const p = randomPoint(R * 0.45);
    const c = spawn(fam, g, null, p.x, p.y, 1, 0);
    // A design arrives well fed, beside a patch of plankton, so its family gets a fair start.
    c.energy = 1.5;
    c.repro = 0;
    for (let k = 0; k < 8; k++) addFood(p.x + gauss() * 30, p.y + gauss() * 30, PLAIN);
    onEvent({ kind: 'release', fam, creature: c, parts: [`${by} released `, { i: binomial(fam) }, ' into the pool.'] });
    return c;
  }

  // Drops a treat (a key of TREATS) into the water around a point.
  function feed(treat, x, y) {
    const t = TREATS[treat].food;
    for (let k = 0; k < t.count && food.length < FOOD_LIMIT; k++) addFood(x + gauss() * t.spread, y + gauss() * t.spread, t.kind);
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
      v: SAVE_VERSION, savedAt: Date.now(), time, foodClock, releaseClock, nextFamilyId,
      patches: patches.map(({ a, r, w }) => ({ a, r, w })),
      families: families.map(({ id, genus, species, by, startDay, base, gen }) => ({ id, genus, species, by, startDay, base, gen })),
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
    nextFamilyId = Math.floor(num(s.nextFamilyId, 1, 1e12, 1));
    if (Array.isArray(s.patches) && s.patches.length === patches.length) {
      s.patches.forEach((p, i) => { patches[i] = { a: num(p?.a, -1e6, 1e6), r: num(p?.r, R * 0.15, R * 0.65), w: num(p?.w, -0.06, 0.06) }; });
    }
    const ids = new Set();
    const fams = s.families.slice(0, 400).map((f) => {
      if (!f || typeof f !== 'object') return null;
      const handle = cleanName(f.by), saved = Math.floor(num(f.id, 1, 1e12, 0));
      const id = saved && !ids.has(saved) ? saved : nextFamilyId;
      ids.add(id);
      return newFamily({
        id,
        by: f.by !== WILD && handle ? `@${handle}` : WILD,
        startDay: Math.floor(num(f.startDay, 0, 1e7)),
        genus: word(f.genus, /^[A-Z][a-z]{1,23}$/, randomGenus()),
        species: word(f.species, /^[a-z]{1,24}$/, 'ignoti'),
        base: sanitizeGenome(f.base), gen: Math.floor(num(f.gen, 0, 1e7)),
      });
    });
    for (const c of s.creatures.slice(0, MAX_CREATURES)) {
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
        if (Array.isArray(f)) addFood(num(f[0], -R, R, 0), num(f[1], -R, R, 0), Math.round(num(f[2], PLAIN, PEARL)));
      }
    }
    // Families that came back with no living members are gone.
    for (const fam of [...families]) if (!fam.alive) families.splice(families.indexOf(fam), 1);
    return creatures.length > 0;
  }

  // Seed a new pool with eight wild families that have been evolving for a while.
  function seed() {
    for (let f = 0; f < 8; f++) {
      const fam = newFamily({ startDay: Math.floor(rand(3, 38)) });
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
    nextFamilyId = 1;
    seed();
  }

  return { creatures, food, families, restored, simulate, release, feed, livingFamilies, day, time: () => time, snapshot };
}

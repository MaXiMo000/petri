import { TAU, rand, gauss, clamp, angleDiff, plural, pick } from '../util.js';
import { SPINE_POINTS as N, JELLY, SQUID, SCHOOLS, LURKS, HUNTS, LIMITS, PROFILES, bellRadius, randomGenome, sanitizeGenome, mutate, cross, changes } from './genome.js';
import { inheritTraits, traitById, glows } from './traits.js';
import { WILD, randomGenus, wildSpecies, hybridGenus, HYBRID_SPECIES, isHybrid, binomial, cleanName } from './names.js';
import { TREATS, PLAIN, PEARL, KRILL } from './treats.js';
import { WEATHER, isWeather } from './weather.js';
import { createScenery, sanitizeScenery, clearOfRocks, inKelp } from './scenery.js';

export const POOL_RADIUS = 560; // world units; creatures are 20 to 56 long
export const DAY = 20;          // real seconds per world day
const NIGHT_CYCLE = 6 * DAY;    // a day and a night in the pool take two minutes
const NIGHT_SIGHT = 0.45;       // share of sight lost at the darkest hour, unless a creature glows
const R = POOL_RADIUS;
// The pool makes room for the families in it. While a few share it, big families stop breeding
// at CAP; every living family past BASE_FAMILIES adds ROOM_PER_FAMILY to that, and food to match.
const CAP = 100;
const BASE_FAMILIES = 8;
const ROOM_PER_FAMILY = 6;
const CAP_MAX = 160;     // the most that breeding fills the pool to; every viewer draws every creature
const SMALL_ROOM = 24;   // small families may still breed this far past the cap
export const MAX_CREATURES = 200; // the most the pool holds; a newcomer past it takes an old creature's place
const SMALL_FAMILY = 5;  // families below this size count as small
const FOOD_MAX = 330;    // natural food stops growing here, at CAP; a busier pool grows more
const FOOD_LIMIT = 720;  // treats and storms can add food past that, up to this
const SEED_BOOST = 40;   // the first families have lived long enough to pick up some traits
const PEARL_BOOST = 30;  // how much a moon pearl raises the odds of new traits
const PEARL_BIRTHS = 3;  // how many young a moon pearl affects
const SAVE_VERSION = 2;
const MIN_FAMILIES = 5;  // below this, or below FEW_CREATURES, wild families drift in
const FEW_CREATURES = 40;
const TIDE_CHECK = 3 * DAY; // how often the tide looks for a body form, or hunters, missing from the pool
const FAMILY_MAX = 30;   // no family breeds past this; with many families the limit is lower, so none takes over
const FOUNDER_MATURES = 0.4 * DAY; // a family's first creature breeds early; later generations wait a day or more
const MATURES = 1.2 * DAY;
const CROWDING = 10;     // a family this size burns energy twice as fast as a lone creature

// Energy burned by each body form, relative to a fish: jellies drift cheaply, eels are lean.
const FORM_BURN = [1, 1, 0.85, 0.92, 1];
const SCHOOL_RANGE = 70; // schoolmates this close swim in each other's wake and burn less
const PREY_SIZE = 0.85;  // hunters catch creatures shorter than this share of their own length
const DIGEST = DAY;       // after a catch, a hunter rests this long before hunting again
const FLEE_SIGHT = 0.7;  // prey notice a hunter within this share of their sight
const HYBRID_CHANCE = 0.012; // share of births beside another family of the same form that are hybrids
const HYBRID_RANGE = 60;
const HYBRID_FAMILIES = 10; // no new hybrids while this many families are alive
const ROCK_BERTH = 24;   // creatures steer around a rock once they come this close to it
const GAP = 4;           // water creatures keep between their bodies
const LOOK = 12;         // how far beyond that gap a creature starts turning from a body ahead
const CELL = 90;         // side of a grid cell for finding neighbours, wider than any creature's reach
const SIDE = Math.ceil((2 * R) / CELL) + 3;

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

// How dark the pool is at a time: 0 in daylight, 1 at the darkest hour. Night takes the last
// third of each cycle, with a short dusk and dawn either side.
export function darkness(time) {
  const p = (time / NIGHT_CYCLE) % 1;
  const dusk = clamp((p - 0.62) / 0.08, 0, 1), dawn = clamp((1 - p) / 0.06, 0, 1);
  const d = Math.min(dusk, dawn);
  return d * d * (3 - 2 * d);
}

// A jelly's bell squeezes as it pushes off: 0 when relaxed, 1 at full squeeze.
export const jellyPulse = (phase) => Math.max(0, Math.sin(phase * 0.5));

function randomPoint(r) {
  const a = rand(TAU), d = r * Math.sqrt(Math.random());
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

const calmFor = () => rand(8, 14) * DAY;
const roomFor = (living) => Math.min(CAP_MAX, CAP + ROOM_PER_FAMILY * Math.max(0, living - BASE_FAMILIES));

// A body's half-width at each spine point (a jelly's bell, then its tentacles) as drawn, then
// the half-width of its front, a capsule from the head to spine point 2, and how far any part of
// it reaches from its middle. Worked out once per genome.
const shapes = new WeakMap();
function shapeOf(g) {
  let shape = shapes.get(g);
  if (shape) return shape;
  const r = new Float64Array(N + 2), bell = bellRadius(g);
  for (let k = 0; k < N; k++) r[k] = g.form === JELLY ? (k < 2 ? bell : bell * 0.3 * (1 - k / (N - 1))) : g.len * g.girth * 0.5 * PROFILES[g.form][k];
  r[N] = Math.max(r[1], r[2], r[3]);
  r[N + 1] = g.len * 0.56 + Math.max(...r.subarray(0, N));
  shapes.set(g, shape = r);
  return shape;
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
  let tideClock = TIDE_CHECK;
  let weather = 'calm', weatherClock = calmFor();
  let scenery = createScenery(R);
  let room = CAP, familyLimit = FAMILY_MAX, hunterBurn = 1, dark = 0;
  let nextId = 1, nextFamilyId = 1, nextFoodId = 1;
  // Creatures by grid cell of their middle, sorted once a step, so each one only checks its neighbours.
  const cells = Array.from({ length: SIDE * SIDE }, () => []);
  const cellOf = (v) => clamp(Math.floor((v + R) / CELL) + 1, 1, SIDE - 2);
  // Where personalSpace() leaves its answer, reused every call.
  const space = { turn: 0, strength: 0, block: 0, px: 0, py: 0 };

  const day = () => Math.floor(time / DAY);

  // `partner` is a hybrid's second designer, when its parents came from two different designers.
  function newFamily({ by = WILD, partner = null, startDay, genus = randomGenus(), species = wildSpecies(), base = randomGenome(), gen = 0, id = nextFamilyId }) {
    const fam = { id, genus, species, by, partner, startDay, base, gone: false, gen, alive: 0 };
    nextFamilyId = Math.max(nextFamilyId, id + 1);
    families.push(fam);
    return fam;
  }

  const addFood = (x, y, kind) => {
    const at = clearOfRocks(inPool(x, y), scenery.rocks, 4);
    food.push({ id: nextFoodId++, x: at.x, y: at.y, eaten: false, spin: rand(TAU), kind });
  };

  function spawn(fam, g, parentG, x, y, generation, age, heading = rand(TAU)) {
    ({ x, y } = clearOfRocks({ x, y }, scenery.rocks, g.len * 0.5));
    const c = {
      id: nextId++, fam, g, generation, age,
      life: rand(4.5, 7) * DAY,
      energy: rand(0.55, 0.9),
      repro: rand(0.3, 1) * DAY,
      blessed: 0,
      note: parentG ? changes(parentG, g) : null,
      heading, wander: 0, phase: rand(TAU), think: 0, target: null, kin: null, kinD: Infinity, prey: null, threat: null, digest: 0, alive: true,
      spine: makeSpine(x, y, heading, g.len), shape: shapeOf(g),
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

  // Hunters catch creatures well under their size, and only from families big enough to spare one,
  // so a new design is never eaten before it takes hold. Kelp hides whatever swims in it.
  const sightOf = (c) => c.g.sight * (glows(c.g.traits) ? 1 : 1 - NIGHT_SIGHT * dark);
  const canCatch = (hunter, prey) => prey.g.len < hunter.g.len * PREY_SIZE && prey.fam.alive >= SMALL_FAMILY && !prey.caught && !inKelp(prey.spine[0], scenery.kelp);

  // One look at the other creatures: the nearest kin, the nearest prey (for a hungry hunter)
  // and the nearest hungry hunter that could catch c.
  function lookAround(c) {
    const h = c.spine[0], g = c.g, hunting = g.diet === HUNTS && c.digest <= 0, sight = sightOf(c);
    let kinD = Infinity, preyD = sight * sight, threatD = (sight * FLEE_SIGHT) ** 2;
    c.kin = c.prey = c.threat = null;
    for (const o of creatures) {
      if (o === c) continue;
      const dx = o.spine[0].x - h.x, dy = o.spine[0].y - h.y, d = dx * dx + dy * dy;
      if (o.fam === c.fam) {
        if (d < kinD) { kinD = d; c.kin = o; }
      } else {
        if (hunting && d < preyD && canCatch(c, o)) { preyD = d; c.prey = o; }
        if (o.g.diet === HUNTS && o.digest <= 0 && d < threatD && canCatch(o, c)) { threatD = d; c.threat = o; }
      }
    }
    c.kinD = Math.sqrt(kinD);
  }

  function catchPrey(c, prey) {
    prey.caught = true;
    prey.energy = 0; // removed with the other deaths this step or the next
    c.prey = null;
    c.energy = Math.min(1.5, c.energy + 1);
    c.digest = DIGEST;
    onEvent({ kind: 'hunt', fam: c.fam, creature: c, parts: ['A ', { i: binomial(c.fam) }, ' caught a ', { i: binomial(prey.fam) }, '.'] });
  }

  // The way round a rock c is swimming toward (along its edge, on the side c already leans to), or null.
  function rockAhead(c) {
    const h = c.spine[0];
    for (const [x, y, r] of scenery.rocks) {
      const dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy), toward = Math.atan2(dy, dx), off = angleDiff(c.heading, toward);
      if (d < r + ROCK_BERTH && Math.abs(off) < Math.PI / 2) return toward + (off < 0 ? -1 : 1) * Math.PI / 2;
    }
    return null;
  }

  function sortIntoCells() {
    for (const cell of cells) cell.length = 0;
    for (const c of creatures) {
      const m = c.spine[N >> 1];
      cells[cellOf(m.x) * SIDE + cellOf(m.y)].push(c);
      c.shape = shapeOf(c.g);
    }
  }

  // Boids-style separation: c turns away from any body just ahead of its front, slows if one is
  // in the way, and is eased out of any it already touches, so creatures crowd round food or
  // school together without swimming through each other. A hunter may close on its prey.
  function personalSpace(c) {
    const h = c.spine[0], b = c.spine[2], f = c.spine[1], rf = c.shape[N], cos = Math.cos(c.heading), sin = Math.sin(c.heading);
    const sx = b.x - h.x, sy = b.y - h.y, sl2 = sx * sx + sy * sy || 1e-9, reach = rf + Math.sqrt(sl2) / 2 + GAP + LOOK;
    let ax = 0, ay = 0, deepest = 0;
    space.block = space.px = space.py = 0;
    const gx = cellOf(f.x), gy = cellOf(f.y);
    for (let i = gx - 1; i <= gx + 1; i++) {
      for (let j = gy - 1; j <= gy + 1; j++) {
        for (const o of cells[i * SIDE + j]) {
          if (o === c || o === c.prey || !o.alive) continue;
          const m = o.spine[N >> 1], ro = o.shape, far = ro[N + 1] + reach, mx = m.x - f.x, my = m.y - f.y;
          if (mx * mx + my * my > far * far) continue;
          for (let k = 0; k < N; k++) {
            // From the nearest point of c's front to this point of o's body.
            const p = o.spine[k];
            let t = ((p.x - h.x) * sx + (p.y - h.y) * sy) / sl2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = h.x + sx * t - p.x, dy = h.y + sy * t - p.y, d2 = dx * dx + dy * dy;
            const touch = rf + ro[k], near = touch + GAP + LOOK;
            if (d2 >= near * near) continue;
            const d = Math.sqrt(d2) || 1e-6;
            if (d < touch) {
              space.px += (dx / d) * (touch - d);
              space.py += (dy / d) * (touch - d);
              deepest = Math.max(deepest, touch - d);
            }
            const ahead = -(dx * cos + dy * sin) / d; // 1 when the point is straight ahead, -1 behind
            if (ahead < -0.2) continue;
            const w = Math.min(1, (near - d) / (GAP + LOOK));
            ax += (dx / d) * w;
            ay += (dy / d) * w;
            space.block = Math.max(space.block, w * ahead);
          }
        }
      }
    }
    space.strength = Math.min(1, Math.hypot(ax, ay));
    space.turn = Math.atan2(ay, ax);
    // Many points of a crowd can touch at once; the push still moves c no further than its deepest contact.
    const push = Math.hypot(space.px, space.py);
    if (push > deepest) { space.px *= deepest / push; space.py *= deepest / push; }
  }

  function step(c, dt) {
    const g = c.g, head = c.spine[0], idle = !c.target && !c.prey;
    c.age += dt;
    c.repro -= dt;
    c.digest -= dt;
    // Speed, size and sight all cost energy. Kin compete for the same food, so big families pay
    // more and small ones can hold on. Schoolmates swim in each other's wake; lurkers rest.
    let burn = 0.012 * (0.5 + g.speed * 0.5 + g.len / 90 + g.sight / 400) * FORM_BURN[g.form] * (1 + c.fam.alive / CROWDING) * WEATHER[weather].burn;
    if (g.diet === HUNTS) burn *= hunterBurn;
    if (g.habit === SCHOOLS && c.kinD < SCHOOL_RANGE) burn *= 0.88;
    else if (g.habit === LURKS && idle) burn *= inKelp(head, scenery.kelp) ? 0.6 : 0.75;
    c.energy -= dt * burn;

    if (c.target && c.target.eaten) c.target = null;
    if (c.prey && (!c.prey.alive || !canCatch(c, c.prey))) c.prey = null;
    if (c.threat && !c.threat.alive) c.threat = null;
    c.think -= dt;
    if (c.think <= 0) {
      c.think = 0.3 + rand(0.2);
      let best = null, bestD = sightOf(c) ** 2;
      for (const f of food) {
        const dx = f.x - head.x, dy = f.y - head.y, d = (dx * dx + dy * dy) / PULL2[f.kind];
        if (d < bestD) { bestD = d; best = f; }
      }
      c.target = best;
      lookAround(c);
    }

    c.wander = clamp(c.wander * (1 - dt * 0.3) + rand(-1, 1) * dt * 2.5, -1, 1);
    const turn = (a, rate) => { c.heading += clamp(angleDiff(a, c.heading), -rate * dt, rate * dt); };
    const kin = g.habit === SCHOOLS && c.kin?.alive ? c.kin : null, threat = c.threat?.spine[0], prey = c.prey?.spine[4];
    const rock = rockAhead(c);
    if (Math.hypot(head.x, head.y) > R * 0.82) turn(Math.atan2(-head.y, -head.x), 1.8);
    else if (rock !== null) turn(rock, 3);
    else if (threat) turn(Math.atan2(head.y - threat.y, head.x - threat.x), 3);
    else if (prey) turn(Math.atan2(prey.y - head.y, prey.x - head.x), 2.6);
    else if (c.target) turn(Math.atan2(c.target.y - head.y, c.target.x - head.x), 2.4);
    // A schooler closes on its nearest kin, then swims alongside it.
    else if (kin && c.kinD > 36) turn(Math.atan2(kin.spine[0].y - head.y, kin.spine[0].x - head.x), 1.6);
    else if (kin) turn(kin.heading + c.wander * 0.3, 1.2);
    else c.heading += c.wander * 0.9 * dt;
    personalSpace(c);
    if (space.strength > 0) turn(space.turn, 3.5 * space.strength);

    c.phase += dt * (3.5 + g.speed * 3.5);
    // Jellies and squid move in pushes; everything else swims in a steady wave.
    const stroke = g.form === JELLY ? 0.25 + 1.5 * jellyPulse(c.phase)
      : g.form === SQUID ? 0.3 + 1.6 * jellyPulse(c.phase)
      : 0.8 + 0.2 * Math.sin(c.phase);
    const cruise = g.habit === LURKS ? 0.3 : 0.75;
    const effort = threat ? 1.45 : prey ? 1.3 : c.target ? 1.2 : cruise;
    const speed = g.speed * 34 * effort * stroke * (1 - 0.6 * space.block);
    // A storm's current sweeps everyone the same way, slowly turning.
    const current = WEATHER[weather].current, flow = time * 0.05;
    head.x += (Math.cos(c.heading) * speed + Math.cos(flow) * current) * dt + space.px * 0.5;
    head.y += (Math.sin(c.heading) * speed + Math.sin(flow) * current) * dt + space.py * 0.5;
    clearOfRocks(head, scenery.rocks, 2);
    followSpine(c.spine, g.len);

    const reach = g.len * 0.25 + 4;
    if (prey && Math.hypot(prey.x - head.x, prey.y - head.y) < reach + c.prey.g.len * 0.2) catchPrey(c, c.prey);
    else if (c.target) {
      const dx = c.target.x - head.x, dy = c.target.y - head.y;
      if (dx * dx + dy * dy < reach * reach) eat(c, c.target);
    }
  }

  // A creature of another family with the same body, close enough to have young with. Hybrids
  // only breed within their own family: crossing again and again would blend the pool into one.
  function mateNear(c) {
    const h = c.spine[0];
    return creatures.find((o) => o.fam !== c.fam && o.g.form === c.g.form && !isHybrid(o.fam) && !o.caught && Math.hypot(o.spine[0].x - h.x, o.spine[0].y - h.y) < HYBRID_RANGE);
  }

  // A hybrid young starts a family of its own, credited to the designers of both parents.
  function hybridBirth(c, mate) {
    const designers = [...new Set([c.fam.by, mate.fam.by].filter((by) => by !== WILD))];
    let genus = hybridGenus(c.fam.genus, mate.fam.genus);
    while (families.some((f) => isHybrid(f) && f.genus === genus)) genus = randomGenus(); // the same pair may cross twice
    const fam = newFamily({
      by: designers[0] ?? WILD, partner: designers[1] ?? null, startDay: day(),
      genus, species: HYBRID_SPECIES, base: cross(c.g, mate.g),
    });
    const child = bornBehind(c, fam, fam.base, null, 1);
    Object.assign(child, { energy: 1, repro: 0, note: `A hybrid of ${binomial(c.fam)} and ${binomial(mate.fam)}.` });
    onEvent({ kind: 'hybrid', fam, parents: [c.fam, mate.fam], creature: child, parts: ['A ', { i: binomial(c.fam) }, ' and a ', { i: binomial(mate.fam) }, ' had a hybrid young, ', { i: binomial(fam) }, '.'] });
  }

  // A young starts out just behind its parent's tail, swimming away, clear of the parent's body.
  function bornBehind(parent, fam, g, parentG, generation) {
    const heading = parent.heading + Math.PI + rand(-1, 1), tail = parent.spine[N - 1];
    const at = inPool(tail.x + Math.cos(heading) * (g.len + GAP), tail.y + Math.sin(heading) * (g.len + GAP));
    return spawn(fam, g, parentG, at.x, at.y, generation, 0, heading);
  }

  function giveBirth(c) {
    c.repro = rand(0.7, 1.1) * DAY * (c.fam.alive < SMALL_FAMILY ? 0.6 : 1);
    c.energy -= 0.55;
    const mate = Math.random() < HYBRID_CHANCE && !isHybrid(c.fam) && livingFamilies() < HYBRID_FAMILIES ? mateNear(c) : null;
    if (mate) {
      hybridBirth(c, mate);
      return;
    }
    const blessed = c.blessed > 0;
    const g = mutate(c.g, blessed ? PEARL_BOOST : 1, c.blessed === PEARL_BIRTHS);
    if (blessed) c.blessed--;
    const child = bornBehind(c, c.fam, g, c.g, c.generation + 1);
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
    return creatures.length < (small ? room + SMALL_ROOM : room);
  }

  function growFood(dt) {
    for (const p of patches) p.a += p.w * dt;
    // Blooms come and go over a few days, so the population rises and falls without emptying the pool.
    const richness = room / CAP;
    foodClock += dt * (13 + 3 * Math.sin(time / (DAY * 2.5))) * WEATHER[weather].food * richness;
    while (foodClock >= 1) {
      foodClock -= 1;
      if (food.length >= FOOD_MAX * richness) continue;
      const p = patches[Math.floor(rand(patches.length))];
      addFood(Math.cos(p.a) * p.r + gauss() * 150, Math.sin(p.a) * p.r + gauss() * 150, PLAIN);
    }
  }

  // Calm spells last a few minutes; then a storm, bloom or red tide passes through for a day or two.
  function changeWeather(dt) {
    weatherClock -= dt;
    if (weatherClock > 0) return;
    if (weather === 'calm') {
      weather = pick(['storm', 'bloom', 'redtide']);
      weatherClock = rand(1.5, 2.5) * DAY;
      if (weather === 'storm') {
        for (let k = 0; k < 40 && food.length < FOOD_LIMIT; k++) {
          const p = randomPoint(R * 0.8);
          addFood(p.x, p.y, PLAIN);
        }
      }
      onEvent({ kind: 'weather', parts: [WEATHER[weather].start] });
    } else {
      onEvent({ kind: 'calm', parts: [WEATHER[weather].end] });
      weather = 'calm';
      weatherClock = calmFor();
    }
  }

  function simulate(dt) {
    time += dt;
    changeWeather(dt);
    const wasDark = dark >= 0.5;
    dark = darkness(time);
    if (wasDark !== dark >= 0.5) {
      onEvent(dark >= 0.5
        ? { kind: 'night', parts: ['Night falls over the pool. Creatures that glow still see well in the dark.'] }
        : { kind: 'dawn', parts: ['Dawn breaks over the pool.'] });
    }
    growFood(dt);
    for (const f of families) f.alive = 0;
    for (const c of creatures) c.fam.alive++;
    const living = livingFamilies();
    room = roomFor(living);
    familyLimit = clamp(Math.round((room * 1.6) / Math.max(1, living)), 6, FAMILY_MAX);
    // Hunters burn more for the chase, and more again the more hunters there are to share the prey.
    let hunters = 0;
    for (const c of creatures) if (c.g.diet === HUNTS) hunters++;
    hunterBurn = 1.05 + hunters / Math.max(1, creatures.length);
    sortIntoCells();

    for (let i = creatures.length - 1; i >= 0; i--) {
      const c = creatures[i];
      step(c, dt);
      if (canBreed(c)) giveBirth(c);
      if (c.energy <= 0 || c.age > c.life) {
        if (c.age > c.life) onEvent({ kind: 'death', fam: c.fam, parts: ['A ', { i: binomial(c.fam) }, ` died at ${ageText(c.age)} old.`] });
        remove(c, i);
      }
    }

    for (let i = food.length - 1; i >= 0; i--) {
      if (food[i].eaten) { food[i] = food[food.length - 1]; food.pop(); }
    }

    // When the pool runs low on families, a wild one drifts in so it never empties.
    releaseClock -= dt;
    if (releaseClock <= 0 && creatures.length < CAP && (creatures.length < FEW_CREATURES || livingFamilies() < MIN_FAMILIES)) {
      releaseClock = 10;
      driftIn(randomGenome());
    }
    // It also brings back what the pool has lost, so no body form or way of life is gone for good.
    tideClock -= dt;
    if (tideClock <= 0) {
      tideClock = TIDE_CHECK;
      const lost = whatIsMissing();
      if (lost && creatures.length < MAX_CREATURES) driftIn({ ...randomGenome(), ...lost });
    }
  }

  // Takes a creature out of the pool. A family that loses its last member dies out.
  function remove(c, i = creatures.indexOf(c)) {
    c.alive = false;
    creatures.splice(i, 1);
    c.fam.alive--;
    if (c.fam.alive === 0 && !c.fam.gone) {
      c.fam.gone = true;
      onEvent({ kind: 'extinct', fam: c.fam, last: c.g, parts: ['The ', { i: binomial(c.fam) }, ` family died out after ${plural(c.fam.gen, 'generation')}.`] });
      families.splice(families.indexOf(c.fam), 1);
    }
  }

  // A brim-full pool still takes a newcomer: the oldest member of its biggest family drifts out on
  // the tide or, if no family has two left, its oldest wild creature. False when nobody can go.
  function makeRoom() {
    let biggest = null, leaving = null;
    for (const f of families) if (f.alive >= 2 && f.alive > (biggest?.alive ?? 0)) biggest = f;
    for (const c of creatures) {
      if ((biggest ? c.fam === biggest : c.fam.by === WILD) && (!leaving || c.age > leaving.age)) leaving = c;
    }
    if (!leaving) return false;
    onEvent({ kind: 'death', fam: leaving.fam, parts: ['An old ', { i: binomial(leaving.fam) }, ' drifted out of the pool on the tide.'] });
    remove(leaving);
    return true;
  }

  function driftIn(base) {
    const fam = newFamily({ startDay: day(), base }), c = arrive(fam, base, 1);
    onEvent({ kind: 'release', fam, creature: c, parts: ['A wild ', { i: binomial(fam) }, ' drifted in on the tide.'] });
  }

  // Genes no living creature has: a missing body form first, then hunting; null when all are here.
  function whatIsMissing() {
    const lost = [];
    for (let form = LIMITS.form[0]; form <= LIMITS.form[1]; form++) if (!creatures.some((c) => c.g.form === form)) lost.push({ form });
    if (lost.length) return pick(lost);
    return creatures.some((c) => c.g.diet === HUNTS) ? null : { diet: HUNTS };
  }

  // A designer's creature starts a new family. Returns null only if the pool is full of small families.
  function release(genome, by, genus, species) {
    if (creatures.length >= MAX_CREATURES && !makeRoom()) return null;
    const g = sanitizeGenome(genome);
    const c = arrive(newFamily({ by, genus, species, base: g, startDay: day() }), g, 1);
    onEvent({ kind: 'release', fam: c.fam, creature: c, parts: [`${by} released `, { i: binomial(c.fam) }, ' into the pool.'] });
    return c;
  }

  // A died-out family starts again from `last`, the genes of its last member, under the same id
  // and from the generation it had reached. Returns null only if the pool is full of small families.
  function bringBack({ id, genus, species, by, partner, startDay, base, gen, last }) {
    if (creatures.length >= MAX_CREATURES && !makeRoom()) return null;
    const c = arrive(newFamily({ id, genus, species, by, partner, startDay, base: sanitizeGenome(base), gen }), sanitizeGenome(last), gen);
    c.note = 'The last of its line, brought back.';
    onEvent({ kind: 'return', fam: c.fam, creature: c, parts: ['The ', { i: binomial(c.fam) }, ` family is back, thanks to ${by}.`] });
    return c;
  }

  // A point within r of the middle: the farthest of a few tries from every creature, so a newcomer
  // arrives in open water rather than on top of someone.
  function openWater(r) {
    let best = null, room = -Infinity;
    for (let k = 0; k < 8; k++) {
      const p = randomPoint(r);
      let d = Infinity;
      for (const o of creatures) d = Math.min(d, Math.hypot(o.spine[N >> 1].x - p.x, o.spine[N >> 1].y - p.y) - o.g.len * 0.6);
      if (d > room) { room = d; best = p; }
    }
    return best;
  }

  // Newcomers arrive well fed, beside a patch of plankton, so their family gets a fair start.
  function arrive(fam, g, generation) {
    const p = openWater(R * 0.45), c = spawn(fam, g, null, p.x, p.y, generation, 0);
    c.energy = 1.5;
    c.repro = 0;
    for (let k = 0; k < 8; k++) addFood(p.x + gauss() * 30, p.y + gauss() * 30, PLAIN);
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

  // Everything needed to bring the pool back on the next visit, as plain JSON-safe data. savedAt
  // is when the pool was as it is now; time after it is replayed when the pool is restored.
  function snapshot(savedAt = Date.now()) {
    const index = new Map(families.map((f, i) => [f, i]));
    return {
      v: SAVE_VERSION, savedAt, time, foodClock, releaseClock, weather, weatherClock, nextFamilyId, scenery,
      patches: patches.map(({ a, r, w }) => ({ a, r, w })),
      families: families.map(({ id, genus, species, by, partner, startDay, base, gen }) => ({ id, genus, species, by, partner, startDay, base, gen })),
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
    if (isWeather(s.weather)) weather = s.weather;
    weatherClock = num(s.weatherClock, 0, 20 * DAY, weatherClock);
    nextFamilyId = Math.floor(num(s.nextFamilyId, 1, 1e12, 1));
    scenery = sanitizeScenery(s.scenery, R) ?? scenery;
    if (Array.isArray(s.patches) && s.patches.length === patches.length) {
      s.patches.forEach((p, i) => { patches[i] = { a: num(p?.a, -1e6, 1e6), r: num(p?.r, R * 0.15, R * 0.65), w: num(p?.w, -0.06, 0.06) }; });
    }
    const ids = new Set();
    const fams = s.families.slice(0, 400).map((f) => {
      if (!f || typeof f !== 'object') return null;
      const handle = cleanName(f.by), partner = cleanName(f.partner), saved = Math.floor(num(f.id, 1, 1e12, 0));
      const id = saved && !ids.has(saved) ? saved : nextFamilyId;
      ids.add(id);
      return newFamily({
        id,
        by: f.by !== WILD && handle ? `@${handle}` : WILD,
        partner: f.by !== WILD && handle && partner && partner !== handle ? `@${partner}` : null,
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
        const parent = mutate(mutate(fam.base)), p = openWater(R * 0.8);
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

  return {
    creatures, food, families, restored, simulate, release, bringBack, feed, livingFamilies, day, snapshot,
    time: () => time, weather: () => weather, scenery: () => scenery,
    // How many creatures the pool makes room for now (big families stop breeding there).
    capacity: () => roomFor(livingFamilies()),
  };
}

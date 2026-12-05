import { TAU, rand, gauss, clamp, angleDiff } from '../util.js';
import { SPINE_POINTS as N, randomGenome, mutate, changes } from './genome.js';
import { HANDLES, randomGenus, epithet, binomial } from './names.js';

export const POOL_RADIUS = 420; // world units; creatures are 20 to 56 long
export const DAY = 20;          // real seconds per world day
const R = POOL_RADIUS;
const CAP = 64;
const FOOD_MAX = 190;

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

function randomPoint(r) {
  const a = rand(TAU), d = r * Math.sqrt(Math.random());
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function createWorld({ onEvent }) {
  const families = [];
  const creatures = [];
  const food = [];
  const patches = Array.from({ length: 4 }, () => ({ a: rand(TAU), r: rand(R * 0.15, R * 0.65), w: rand(-0.06, 0.06) }));
  let time = 41 * DAY;
  let foodClock = 0;
  let releaseClock = 0;
  let nextId = 1;

  const day = () => Math.floor(time / DAY);

  function newFamily({ by, startDay, genus = randomGenus(), species = epithet(by.replace('@', '')), base = randomGenome(), mine = false }) {
    const fam = { genus, species, by, startDay, base, mine, alive: 0, gone: false };
    families.push(fam);
    return fam;
  }

  function spawn(fam, g, parentG, x, y, generation, age, heading = rand(TAU)) {
    const c = {
      id: nextId++, fam, g, generation, age,
      life: rand(4.5, 7) * DAY,
      energy: rand(0.55, 0.9),
      repro: rand(0.3, 1) * DAY,
      note: parentG ? changes(parentG, g) : null,
      heading, wander: 0, phase: rand(TAU), think: 0, target: null, alive: true,
      spine: makeSpine(x, y, heading, g.len),
    };
    fam.alive++;
    creatures.push(c);
    return c;
  }

  function step(c, dt) {
    const g = c.g, head = c.spine[0];
    c.age += dt;
    c.repro -= dt;
    // Speed, size and sight all cost energy.
    c.energy -= dt * 0.012 * (0.5 + g.speed * 0.5 + g.len / 90 + g.sight / 400);

    if (c.target && c.target.eaten) c.target = null;
    c.think -= dt;
    if (c.think <= 0) {
      c.think = 0.3 + rand(0.2);
      let best = null, bestD = g.sight * g.sight;
      for (const f of food) {
        const dx = f.x - head.x, dy = f.y - head.y, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = f; }
      }
      c.target = best;
    }

    c.wander = clamp(c.wander * (1 - dt * 0.3) + rand(-1, 1) * dt * 2.5, -1, 1);
    if (Math.hypot(head.x, head.y) > R * 0.82) c.heading += clamp(angleDiff(Math.atan2(-head.y, -head.x), c.heading), -1.8 * dt, 1.8 * dt);
    else if (c.target) c.heading += clamp(angleDiff(Math.atan2(c.target.y - head.y, c.target.x - head.x), c.heading), -2.4 * dt, 2.4 * dt);
    else c.heading += c.wander * 0.9 * dt;

    c.phase += dt * (3.5 + g.speed * 3.5);
    const speed = g.speed * 34 * (c.target ? 1.2 : 0.75) * (0.8 + 0.2 * Math.sin(c.phase));
    head.x += Math.cos(c.heading) * speed * dt;
    head.y += Math.sin(c.heading) * speed * dt;
    followSpine(c.spine, g.len);

    if (c.target) {
      const dx = c.target.x - head.x, dy = c.target.y - head.y, reach = g.len * 0.25 + 4;
      if (dx * dx + dy * dy < reach * reach) {
        c.target.eaten = true;
        c.target = null;
        c.energy = Math.min(1.5, c.energy + 0.32);
      }
    }
  }

  function growFood(dt) {
    for (const p of patches) p.a += p.w * dt;
    // Blooms come and go over a few days, so the population rises and falls.
    foodClock += dt * (3 + 3 * Math.sin(time / (DAY * 2.5)));
    while (foodClock >= 1) {
      foodClock -= 1;
      if (food.length >= FOOD_MAX) continue;
      const p = patches[Math.floor(rand(patches.length))];
      let x = Math.cos(p.a) * p.r + gauss() * 115, y = Math.sin(p.a) * p.r + gauss() * 115;
      const d = Math.hypot(x, y), max = R * 0.9;
      if (d > max) { x *= max / d; y *= max / d; }
      food.push({ x, y, eaten: false, spin: rand(TAU) });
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
      if (c.energy > 1.05 && c.repro <= 0 && c.age > 1.2 * DAY && creatures.length < CAP) {
        c.repro = rand(0.7, 1.1) * DAY;
        c.energy -= 0.5;
        const tail = c.spine[N - 1];
        const child = spawn(c.fam, mutate(c.g), c.g, tail.x, tail.y, c.generation + 1, 0, c.heading + Math.PI + rand(-1, 1));
        child.energy = 0.6;
        onEvent({ kind: 'birth', fam: c.fam, parts: ['A ', { i: binomial(c.fam) }, ` was born, generation ${child.generation}.`] });
      }
      if (c.energy <= 0 || c.age > c.life) {
        c.alive = false;
        creatures.splice(i, 1);
        c.fam.alive--;
        if (c.age > c.life) onEvent({ kind: 'death', fam: c.fam, parts: ['A ', { i: binomial(c.fam) }, ` died at ${ageText(c.age)} old.`] });
        if (c.fam.alive === 0 && !c.fam.gone) {
          c.fam.gone = true;
          onEvent({ kind: 'extinct', fam: c.fam, parts: ['The ', { i: binomial(c.fam) }, ` family died out after ${plural(c.generation, 'generation')}.`] });
        }
      }
    }

    for (let i = food.length - 1; i >= 0; i--) {
      if (food[i].eaten) { food[i] = food[food.length - 1]; food.pop(); }
    }

    // Stand-in for other people's designs until the shared server exists.
    releaseClock -= dt;
    if (creatures.length < 26 && releaseClock <= 0) {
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

  // Seed the pool with eight families that have been evolving for a while.
  const handles = [...HANDLES];
  for (let f = 0; f < 8; f++) {
    const by = handles.splice(Math.floor(rand(handles.length)), 1)[0];
    const fam = newFamily({ by, startDay: Math.floor(rand(3, 38)) });
    const generation = Math.floor(rand(14, 230)), count = 5 + Math.floor(rand(4));
    for (let k = 0; k < count; k++) {
      const parent = mutate(mutate(fam.base)), p = randomPoint(R * 0.8);
      spawn(fam, mutate(parent), parent, p.x, p.y, generation + Math.floor(rand(6)), rand(0, 3.5) * DAY);
    }
  }

  return { creatures, food, simulate, release, relativeNear, livingFamilies, day };
}

import { TAU } from '../util.js';

/**
 * What the server sends over the live stream, in one place for both ends.
 *
 * init: { t, w, wx, sc, families: [family], creatures: [creature], food: [food] }
 * tick: { t, p: poses, b?: [creature], f?: [family], g?: [ids], fa?: [food], fe?: [ids], e?: [event], w?, wx? }
 *   t time, w people watching, p one pose per creature, b born, f new families, g gone creatures,
 *   fa food added, fe food eaten, e events, wx the weather (a key of WEATHER) when it changes,
 *   sc the pool's rocks and kelp beds (see scenery.js).
 */
export const TICK = 0.25; // seconds between ticks
const PHASE_WRAP = 2 * TAU; // jellies pulse at half the swimming phase, so wrap at 4π

const wrap = (v, m) => ((v % m) + m) % m;
const fixed = (v, k) => Math.round(v * k);
// Genes to three decimals, except hue, which decides the color band and must match exactly.
const genes = (g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === 'number' && k !== 'hue' ? fixed(v, 1000) / 1000 : v]));

export const encodeFamily = ({ id, genus, species, by, partner, startDay, base, gen }) => ({ id, genus, species, by, partner, startDay, base: genes(base), gen });

export const encodeCreature = (c) => ({
  id: c.id, f: c.fam.id, g: genes(c.g), generation: c.generation, age: Math.round(c.age), note: c.note,
  x: fixed(c.spine[0].x, 10) / 10, y: fixed(c.spine[0].y, 10) / 10, h: fixed(wrap(c.heading, TAU), 1000) / 1000, ph: fixed(wrap(c.phase, PHASE_WRAP), 1000) / 1000,
});

export const encodeFood = (f) => [f.id, Math.round(f.x), Math.round(f.y), f.kind];

// Poses are one flat list of integers, five per creature, to keep each tick small.
export function encodePoses(creatures) {
  const out = new Array(creatures.length * 5);
  creatures.forEach((c, i) => {
    out[i * 5] = c.id;
    out[i * 5 + 1] = fixed(c.spine[0].x, 10);
    out[i * 5 + 2] = fixed(c.spine[0].y, 10);
    out[i * 5 + 3] = fixed(wrap(c.heading, TAU), 1000);
    out[i * 5 + 4] = fixed(wrap(c.phase, PHASE_WRAP), 1000);
  });
  return out;
}

// Calls fn(id, x, y, heading, phase) for each pose in a tick.
export function readPoses(p, fn) {
  for (let i = 0; i + 4 < p.length; i += 5) fn(p[i], p[i + 1] / 10, p[i + 2] / 10, p[i + 3] / 1000, p[i + 4] / 1000);
}

// How far a phase moved forward, given its new wrapped value.
export const phaseStep = (from, to) => wrap(to - from, PHASE_WRAP);

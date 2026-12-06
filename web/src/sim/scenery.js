import { TAU, rand, clamp } from '../util.js';

const ROCKS = 4, KELP = 5;

// A circle [x, y, r] somewhere in the pool that keeps clear of the circles already placed.
function place(R, r, placed) {
  for (let tries = 0; tries < 40; tries++) {
    const a = rand(TAU), d = rand(R * 0.25, R * 0.72), x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (placed.every(([px, py, pr]) => Math.hypot(px - x, py - y) > pr + r + 40)) return [x, y, r];
  }
  return null;
}

/**
 * The pool's fixed features: rocks that creatures swim around, and kelp beds where they can
 * hide. Each is a circle [x, y, r]. A new pool gets its own; a saved pool keeps them.
 */
export function createScenery(R) {
  const placed = [];
  const add = (count, lo, hi) => {
    const out = [];
    for (let k = 0; k < count; k++) {
      const c = place(R, rand(lo, hi), placed);
      if (c) { placed.push(c); out.push(c); }
    }
    return out;
  };
  return { rocks: add(ROCKS, 34, 60), kelp: add(KELP, 50, 80) };
}

// Scenery from a save, checked; null when it is not usable, so a fresh one is made.
export function sanitizeScenery(raw, R) {
  const circles = (list, max, rmax) => (Array.isArray(list) ? list.slice(0, max) : [])
    .filter((c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite))
    .map(([x, y, r]) => [clamp(x, -R, R), clamp(y, -R, R), clamp(r, 10, rmax)]);
  const rocks = circles(raw?.rocks, ROCKS, 60), kelp = circles(raw?.kelp, KELP, 80);
  return rocks.length || kelp.length ? { rocks, kelp } : null;
}

// Moves a point out of any rock it is inside, to `margin` beyond the rock's edge.
export function clearOfRocks(p, rocks, margin = 0) {
  for (const [x, y, r] of rocks) {
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1, min = r + margin;
    if (d < min) { p.x = x + (dx / d) * min; p.y = y + (dy / d) * min; }
  }
  return p;
}

export const inKelp = (p, kelp) => kelp.some(([x, y, r]) => (p.x - x) ** 2 + (p.y - y) ** 2 < r * r);

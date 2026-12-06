import { rand, clamp, andList } from '../util.js';
import { cleanTraits, inheritTraits, traitById } from './traits.js';

export const SPINE_POINTS = 10;
export const COLOR_COUNT = 7;

// Body forms.
export const FISH = 0, RAY = 1, JELLY = 2;
const NOUNS = ['fish', 'ray', 'jelly'];

export const colorIndex = (g) => Math.min(COLOR_COUNT - 1, Math.floor(g.hue * COLOR_COUNT));
export const hueForColor = (i) => (i + 0.5) / COLOR_COUNT;

// Allowed range for every gene. Designs, mutations and saved pools are always clamped to these.
// For a jelly, `fins` sets its tentacles and `tail` is unused.
export const LIMITS = {
  form: [0, 2],
  len: [20, 56],
  girth: [0.18, 0.46],
  speed: [0.5, 1.7],
  sight: [50, 240],
  fins: [0, 3],
  tail: [0, 2],
  eyes: [1, 3],
  spots: [0, 6],
};

const TAILS = ['no tail', 'a fan tail', 'a whip tail'];
const FINS = ['no fins', 'one pair of fins', 'two pairs of fins', 'three pairs of fins'];
const TENTACLES = ['four tentacles', 'six tentacles', 'eight tentacles', 'ten tentacles'];
const EYES = ['', 'one eye', 'two eyes', 'three eyes'];

export const tentacleCount = (g) => 4 + 2 * g.fins;

export function sanitizeGenome(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const num = (v, [lo, hi]) => clamp(Number.isFinite(+v) ? +v : lo, lo, hi);
  const int = (v, range) => Math.round(num(v, range));
  return {
    form: int(g.form, LIMITS.form),
    hue: num(g.hue, [0, 0.999]),
    len: num(g.len, LIMITS.len),
    girth: num(g.girth, LIMITS.girth),
    speed: num(g.speed, LIMITS.speed),
    sight: num(g.sight, LIMITS.sight),
    fins: int(g.fins, LIMITS.fins),
    tail: int(g.tail, LIMITS.tail),
    eyes: int(g.eyes, LIMITS.eyes),
    spots: int(g.spots, LIMITS.spots),
    cilia: g.cilia === true,
    traits: cleanTraits(g.traits),
  };
}

export function randomGenome() {
  const r = Math.random();
  return sanitizeGenome({
    form: r < 0.45 ? FISH : r < 0.75 ? RAY : JELLY,
    hue: rand(1),
    len: rand(24, 50),
    girth: rand(0.22, 0.42),
    speed: rand(0.7, 1.35),
    sight: rand(70, 190),
    fins: Math.floor(rand(4)),
    tail: Math.floor(rand(3)),
    eyes: 1 + Math.floor(rand(3)),
    spots: Math.floor(rand(7)),
    cilia: Math.random() < 0.4,
  });
}

/**
 * A child's genes: small nudges to most genes, rare jumps in body parts, and inherited or new
 * traits. `boost` raises the odds of new traits; `guarantee` promises one. The form never changes.
 */
export function mutate(g, boost = 1, guarantee = false) {
  const c = { ...g, traits: inheritTraits(g.traits, boost, guarantee) };
  const nudge = (k, amount) => {
    if (Math.random() < 0.35) c[k] = clamp(c[k] + rand(-amount, amount), ...LIMITS[k]);
  };
  const step = (k, chance) => {
    if (Math.random() < chance) c[k] = clamp(c[k] + (Math.random() < 0.5 ? -1 : 1), ...LIMITS[k]);
  };
  if (Math.random() < 0.35) c.hue = clamp(c.hue + rand(-0.04, 0.04), 0, 0.999);
  nudge('len', 4);
  nudge('girth', 0.035);
  nudge('speed', 0.1);
  nudge('sight', 22);
  step('fins', 0.08);
  step('eyes', 0.06);
  step('spots', 0.1);
  if (Math.random() < 0.05) c.tail = Math.floor(rand(3));
  if (Math.random() < 0.04) c.cilia = !c.cilia;
  return c;
}

export function describe(g) {
  const words = [g.speed > 1.2 ? 'Fast' : g.speed < 0.85 ? 'Slow' : 'Steady'];
  if (g.len > 42) words.push('large');
  else if (g.len < 30) words.push('small');
  if (g.girth > 0.36) words.push('stout');
  else if (g.girth < 0.27) words.push('slender');
  const parts = g.form === JELLY ? [TENTACLES[g.fins]] : [TAILS[g.tail], FINS[g.fins]];
  return `${words.join(', ')} ${NOUNS[g.form]} with ${andList([...parts, EYES[g.eyes]])}.`;
}

// What a child gained or lost compared with its parent, in plain words. New traits come first.
export function changes(parent, child) {
  const out = child.traits.filter((id) => !parent.traits.includes(id)).reverse().map((id) => traitById(id).gain);
  const jelly = child.form === JELLY;
  if (child.len - parent.len > 2.5) out.push(jelly ? 'a bigger bell' : 'a longer body');
  else if (parent.len - child.len > 2.5) out.push(jelly ? 'a smaller bell' : 'a shorter body');
  if (child.fins !== parent.fins) {
    const more = child.fins > parent.fins;
    out.push(jelly ? (more ? 'more tentacles' : 'fewer tentacles') : more ? 'an extra pair of fins' : 'one pair of fins fewer');
  }
  if (child.tail !== parent.tail && !jelly) out.push(TAILS[child.tail]);
  if (child.eyes !== parent.eyes) out.push(EYES[child.eyes]);
  if (child.cilia !== parent.cilia) out.push(child.cilia ? 'frills' : 'no frills');
  if (child.speed - parent.speed > 0.07) out.push('more speed');
  else if (parent.speed - child.speed > 0.07) out.push('less speed');
  if (child.sight - parent.sight > 15) out.push('sharper sight');
  if (colorIndex(child) !== colorIndex(parent)) out.push('a new color');
  return out.length ? `Changed from its parent: ${andList(out.slice(0, 2))}.` : 'Born the same as its parent.';
}

import { rand, clamp, andList, plural } from '../util.js';
import { cleanTraits, inheritTraits, traitById } from './traits.js';

export const SPINE_POINTS = 10;
const COLOR_COUNT = 7;

// Body forms. Jellies and squid have no tail; for them `fins` sets tentacles or the size of the mantle fins.
const FISH = 0;
export const RAY = 1, JELLY = 2, EEL = 3, SQUID = 4;
const NOUNS = ['fish', 'ray', 'jelly', 'eel', 'squid'];
export const hasTail = (g) => g.form !== JELLY && g.form !== SQUID;

// Habits: how a creature spends its time when no food is in sight.
export const SCHOOLS = 1, LURKS = 2; // 0 roams the pool
const HABITS = ['', 'swims in schools', 'lurks in place'];
// Diets: grazers eat plankton; hunters also catch smaller creatures.
export const HUNTS = 1;
const HABIT_CHANGES = ['a roaming habit', 'a schooling habit', 'a lurking habit'];

export const colorIndex = (g) => Math.min(COLOR_COUNT - 1, Math.floor(g.hue * COLOR_COUNT));
export const hueForColor = (i) => (i + 0.5) / COLOR_COUNT;

// Allowed range for every gene. Designs, mutations and saved pools are always clamped to these.
export const LIMITS = {
  form: [0, 4],
  len: [20, 56],
  girth: [0.18, 0.46],
  speed: [0.5, 1.7],
  sight: [50, 240],
  fins: [0, 3],
  tail: [0, 2],
  eyes: [1, 3],
  spots: [0, 6],
  habit: [0, 2],
  diet: [0, 1],
};

const TAILS = ['no tail', 'a fan tail', 'a whip tail'];
const FINS = ['no fins', 'one pair of fins', 'two pairs of fins', 'three pairs of fins'];
const TENTACLES = ['four tentacles', 'six tentacles', 'eight tentacles', 'ten tentacles'];
const MANTLE_FINS = ['no fins', 'small fins', 'wide fins', 'a skirt of fins'];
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
    habit: int(g.habit, LIMITS.habit),
    diet: int(g.diet, LIMITS.diet),
    cilia: g.cilia === true,
    traits: cleanTraits(g.traits),
  };
}

export function randomGenome() {
  const r = Math.random();
  return sanitizeGenome({
    form: r < 0.32 ? FISH : r < 0.52 ? RAY : r < 0.7 ? JELLY : r < 0.86 ? EEL : SQUID,
    hue: rand(1),
    len: rand(24, 50),
    girth: rand(0.22, 0.42),
    speed: rand(0.7, 1.35),
    sight: rand(70, 190),
    fins: Math.floor(rand(4)),
    tail: Math.floor(rand(3)),
    eyes: 1 + Math.floor(rand(3)),
    spots: Math.floor(rand(7)),
    habit: Math.floor(rand(3)),
    diet: Math.random() < 0.15 ? HUNTS : 0,
    cilia: Math.random() < 0.4,
  });
}

/**
 * A child's genes: small nudges to most genes, rare jumps in body parts, and inherited or new
 * traits. `boost` raises the odds of new traits; `guarantee` promises one. Form and diet never change.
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
  if (Math.random() < 0.03) c.habit = Math.floor(rand(3));
  return c;
}

/**
 * A hybrid's genes, from two parents of the same form: measurements are blended, body parts,
 * habit, diet and color come from either parent, and it may carry either parent's traits.
 */
export function cross(a, b) {
  const either = (k) => (Math.random() < 0.5 ? a : b)[k];
  const blend = (k) => (a[k] + b[k]) / 2 + rand(-0.05, 0.05) * (LIMITS[k][1] - LIMITS[k][0]);
  return mutate(sanitizeGenome({
    form: a.form, hue: either('hue'),
    len: blend('len'), girth: blend('girth'), speed: blend('speed'), sight: blend('sight'),
    fins: either('fins'), tail: either('tail'), eyes: either('eyes'), spots: either('spots'),
    habit: either('habit'), diet: either('diet'), cilia: either('cilia'),
    traits: [...a.traits, ...b.traits].filter(() => Math.random() < 0.5),
  }));
}

export function describe(g) {
  const words = [g.speed > 1.2 ? 'Fast' : g.speed < 0.85 ? 'Slow' : 'Steady'];
  if (g.len > 42) words.push('large');
  else if (g.len < 30) words.push('small');
  if (g.girth > 0.36) words.push('stout');
  else if (g.girth < 0.27) words.push('slender');
  const parts = g.form === JELLY ? [TENTACLES[g.fins]] : g.form === SQUID ? [MANTLE_FINS[g.fins]] : [TAILS[g.tail], FINS[g.fins]];
  const ways = [HABITS[g.habit], g.diet === HUNTS ? 'hunts smaller creatures' : ''].filter(Boolean);
  const habit = ways.length ? ` It ${andList(ways)}.` : '';
  return `${words.join(', ')} ${NOUNS[g.form]} with ${andList([...parts, EYES[g.eyes]])}.${habit}`;
}

// What sets a creature apart from its parent or an earlier ancestor, in plain words. New traits come first.
function differences(parent, child) {
  const out = child.traits.filter((id) => !parent.traits.includes(id)).reverse().map((id) => traitById(id).gain);
  const jelly = child.form === JELLY;
  if (child.len - parent.len > 2.5) out.push(jelly ? 'a bigger bell' : 'a longer body');
  else if (parent.len - child.len > 2.5) out.push(jelly ? 'a smaller bell' : 'a shorter body');
  if (child.fins !== parent.fins) {
    const more = child.fins > parent.fins;
    if (jelly) out.push(more ? 'more tentacles' : 'fewer tentacles');
    else if (child.form === SQUID) out.push(more ? 'bigger fins' : 'smaller fins');
    else out.push(more ? 'an extra pair of fins' : 'one pair of fins fewer');
  }
  if (child.tail !== parent.tail && hasTail(child)) out.push(TAILS[child.tail]);
  if (child.habit !== parent.habit) out.push(HABIT_CHANGES[child.habit]);
  if (child.eyes !== parent.eyes) out.push(EYES[child.eyes]);
  if (child.cilia !== parent.cilia) out.push(child.cilia ? 'frills' : 'no frills');
  if (child.speed - parent.speed > 0.07) out.push('more speed');
  else if (parent.speed - child.speed > 0.07) out.push('less speed');
  if (child.sight - parent.sight > 15) out.push('sharper sight');
  if (colorIndex(child) !== colorIndex(parent)) out.push('a new color');
  return out;
}

export function changes(parent, child) {
  const out = differences(parent, child);
  return out.length ? `Changed from its parent: ${andList(out.slice(0, 2))}.` : 'Born the same as its parent.';
}

// How far a creature has drifted from its family's first member, `back` generations ago.
export function drift(first, g, back) {
  const out = differences(first, g), ago = `The family ${plural(back, 'generation')} ago`;
  return out.length ? `${ago}. Since then: ${andList(out.slice(0, 3))}.` : `${ago}, much the same.`;
}

import test from 'node:test';
import assert from 'node:assert/strict';

// The shared util module reads media queries when it loads; Node has none.
globalThis.matchMedia ??= () => ({ matches: false });

const { LIMITS, sanitizeGenome, randomGenome, mutate } = await import('../web/src/sim/genome.js');
const { cleanName, epithet } = await import('../web/src/sim/names.js');
const { createWorld } = await import('../web/src/sim/world.js');

const assertWithinLimits = (g) => {
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) assert.ok(g[k] >= lo && g[k] <= hi, `${k}=${g[k]} outside [${lo}, ${hi}]`);
};

test('sanitizeGenome clamps any input into the gene limits', () => {
  const g = sanitizeGenome({ len: 1e9, girth: 'wide', speed: -4, sight: NaN, fins: 9.7, tail: -1, eyes: 0, spots: '3', lights: null, cilia: 'yes' });
  assertWithinLimits(g);
  assert.equal(g.spots, 3);
  assert.equal(g.cilia, false);
});

test('a thousand generations of mutation stay within the limits', () => {
  let g = randomGenome();
  for (let i = 0; i < 1000; i++) {
    g = mutate(g);
    assertWithinLimits(g);
  }
});

test('designer names become clean handles and Latin-style species names', () => {
  assert.equal(cleanName('  Juno!  '), 'juno');
  assert.equal(cleanName('a'.repeat(30)).length, 16);
  assert.equal(epithet('mira'), 'mirae');
  assert.equal(epithet('orso'), 'orsoi');
  assert.equal(epithet('42'), 'ignoti');
});

test('the pool runs ten simulated minutes without breaking', () => {
  const world = createWorld({ onEvent() {} });
  for (let i = 0; i < 600 * 30; i++) world.simulate(1 / 30);
  assert.ok(world.creatures.length > 0 && world.creatures.length <= 64, `population ${world.creatures.length}`);
  for (const c of world.creatures) assert.ok(Number.isFinite(c.spine[0].x) && Number.isFinite(c.spine[0].y));
});

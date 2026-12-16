import test from 'node:test';
import assert from 'node:assert/strict';

const { LIMITS, sanitizeGenome, randomGenome, mutate, cross, describe, drift, bellRadius, JELLY, EEL, SQUID, SCHOOLS, LURKS, HUNTS } = await import('../web/src/sim/genome.js');
const { TRAITS, knownTraits, cleanTraits, inheritTraits, rarityOf } = await import('../web/src/sim/traits.js');
const { cleanName, epithet, hybridGenus } = await import('../web/src/sim/names.js');
const { createWorld, makeSpine, DAY, POOL_RADIUS, MAX_CREATURES } = await import('../web/src/sim/world.js');

const assertWithinLimits = (g) => {
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) assert.ok(g[k] >= lo && g[k] <= hi, `${k}=${g[k]} outside [${lo}, ${hi}]`);
};

test('sanitizeGenome clamps any input into the gene limits', () => {
  const g = sanitizeGenome({ form: 7, len: 1e9, girth: 'wide', speed: -4, sight: NaN, fins: 9.7, tail: -1, eyes: 0, spots: '3', cilia: 'yes', traits: ['glass', 'nope', 'glass'] });
  assertWithinLimits(g);
  assert.equal(g.spots, 3);
  assert.equal(g.cilia, false);
  assert.deepEqual(g.traits, ['glass']);
  assertWithinLimits(sanitizeGenome(null));
});

test('a creature has at most one skin trait, the rarest', () => {
  assert.deepEqual(cleanTraits(['glass', 'feelers', 'starlit', 'iridescent']), ['feelers', 'starlit']);
  assert.deepEqual(cleanTraits('glass'), []);
  // The field guide's list keeps every skin trait you have seen.
  assert.deepEqual(knownTraits(['starlit', 'glass', 'nope', 'glass']), ['glass', 'starlit']);
});

test('a moon pearl guarantees a new trait and rarity follows the rarest trait', () => {
  for (let i = 0; i < 200; i++) assert.ok(inheritTraits([], 1, true).length >= 1);
  assert.equal(rarityOf([]), 'common');
  assert.equal(rarityOf(['feelers', 'glass']), 'rare');
  assert.equal(rarityOf(['gilded']), 'mythic');
});

test('traits are passed down at about their keep rate', () => {
  const kept = Array.from({ length: 4000 }, () => inheritTraits(['feelers']).includes('feelers')).filter(Boolean).length;
  const keep = TRAITS.find((t) => t.id === 'feelers').keep;
  assert.ok(Math.abs(kept / 4000 - keep) < 0.03, `kept ${kept / 4000}`);
});

test('jellies are described by their tentacles', () => {
  assert.match(describe(sanitizeGenome({ ...randomGenome(), form: JELLY, fins: 2 })), /jelly with eight tentacles/);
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

test('eels, squid and habits are described in plain words', () => {
  const base = { ...randomGenome(), speed: 1, len: 36, girth: 0.3, eyes: 2, diet: 0 };
  assert.match(describe(sanitizeGenome({ ...base, form: EEL, tail: 1, fins: 0, habit: SCHOOLS })), /eel with a fan tail, no fins and two eyes\. It swims in schools\.$/);
  assert.match(describe(sanitizeGenome({ ...base, form: SQUID, fins: 3, habit: LURKS })), /squid with a skirt of fins and two eyes\. It lurks in place\.$/);
  assert.equal(sanitizeGenome({ ...base, habit: undefined }).habit, 0, 'saves from before habits roam');
});

test('in a crowded pool only small families still breed', () => {
  const world = createWorld({ onEvent() {} });
  while (world.creatures.length < world.capacity()) world.release(randomGenome(), '@juno', 'Halox', 'junoi');
  const ready = (c) => Object.assign(c, { energy: 1.5, repro: 0, age: 2 * DAY });
  const lone = ready(world.creatures.at(-1));
  const big = world.families.find((f) => f.alive >= 5);
  const elder = ready(world.creatures.find((c) => c.fam === big));
  const bigBefore = big.alive;
  world.simulate(0.01);
  assert.equal(lone.fam.alive, 2, 'a lone founder breeds past the usual cap');
  assert.ok(elder.fam.alive <= bigBefore, 'a big family waits for room');
});

test('a pool shared by more families makes room for more creatures', () => {
  const world = createWorld({ onEvent() {} });
  const quiet = world.capacity();
  for (let i = 0; i < 12; i++) world.release(randomGenome(), '@juno', 'Halox', 'junoi');
  assert.ok(world.capacity() > quiet, `${world.capacity()} is not more than ${quiet}`);
});

test('a brim-full pool still takes every newcomer: the oldest of its biggest family leaves', () => {
  const news = [], world = createWorld({ onEvent: (e) => news.push(e) });
  while (world.creatures.length < MAX_CREATURES) world.release(randomGenome(), '@juno', 'Halox', 'junoi');
  const biggest = world.families.reduce((a, b) => (b.alive > a.alive ? b : a));
  const oldest = world.creatures.filter((c) => c.fam === biggest).reduce((a, b) => (b.age > a.age ? b : a));
  const size = biggest.alive;
  assert.ok(world.release(randomGenome(), '@ada', 'Halox', 'adae'), 'the newcomer is not turned away');
  assert.deepEqual([oldest.alive, biggest.alive, world.creatures.length], [false, size - 1, MAX_CREATURES]);
  assert.match(news.at(-2).parts.at(-1), /drifted out of the pool/);

  // Only when every family is down to its last member and none are wild is there nobody to make room.
  for (const c of world.creatures) Object.assign(c.fam, { by: '@juno', alive: 1 });
  assert.equal(world.release(randomGenome(), '@kai', 'Halox', 'kaii'), null);
});

test('hunters catch small creatures from big families, never from a family just starting out', () => {
  const world = createWorld({ onEvent() {} });
  const hunterGenome = { ...randomGenome(), form: 0, len: 56, speed: 1.2, sight: 200, diet: HUNTS, habit: 0 };
  const alongside = (c, target) => { c.spine = makeSpine(target.spine[4].x + 20, target.spine[4].y, Math.PI, c.g.len); c.heading = Math.PI; };
  const chase = (hunter, prey) => {
    for (let i = 0; i < 60 && !prey.caught; i++) {
      alongside(hunter, prey);
      hunter.think = 0;
      world.simulate(0.02);
    }
  };

  const loner = world.release({ ...randomGenome(), len: 22 }, '@ada', 'Halox', 'adae');
  chase(world.release(hunterGenome, '@juno', 'Halox', 'junoi'), loner);
  assert.ok(!loner.caught && loner.alive, 'a lone founder is safe');

  // Everyone else is too big to catch, so the hunter has only one choice.
  for (const c of world.creatures) c.g = { ...c.g, len: 50 };
  const big = world.families.find((f) => f.alive >= 5);
  const prey = world.creatures.find((c) => c.fam === big);
  prey.g = { ...prey.g, len: 22, speed: 0.4 };
  const hunter = world.release(hunterGenome, '@juno', 'Halox', 'junoi');
  // In a kelp bed it is hidden; out in open water it is not.
  const { kelp } = world.scenery(), [bx, by] = kelp[0];
  prey.spine = makeSpine(bx, by, 0, 22);
  chase(hunter, prey);
  assert.ok(!prey.caught, 'kelp hides it');
  kelp.length = 0;
  chase(hunter, prey);
  assert.equal(prey.caught, true);
  assert.match(describe(sanitizeGenome(hunterGenome)), /hunts smaller creatures\.$/);
});

test('a hybrid blends its parents and takes half of each name', () => {
  assert.equal(hybridGenus('Scutura', 'Nautops'), 'Scutops');
  assert.match(hybridGenus('Odd', 'Name'), /^[A-Z][a-z]+$/, 'unknown names fall back to a new genus');
  const a = sanitizeGenome({ ...randomGenome(), form: EEL, len: 24, speed: 0.6 }), b = sanitizeGenome({ ...randomGenome(), form: EEL, len: 52, speed: 1.6 });
  for (let i = 0; i < 50; i++) {
    const h = cross(a, b);
    assertWithinLimits(h);
    assert.equal(h.form, EEL);
    assert.ok(h.len > 28 && h.len < 48, `len ${h.len}`);
  }
});

test('a pool taken over by hybrids of one body gets every body and hunters back', () => {
  const saved = JSON.parse(JSON.stringify(createWorld({ onEvent() {} }).snapshot()));
  for (const f of saved.families) Object.assign(f, { genus: 'Nauta', species: 'hybrida' });
  for (const c of saved.creatures) Object.assign(c.g, { form: 0, diet: 0 });
  const seen = new Set(), world = createWorld({ saved, onEvent() {} });
  for (let d = 0; d < 60; d++) {
    for (let i = 0; i < DAY * 10; i++) world.simulate(0.1);
    for (const c of world.creatures) { seen.add(c.g.form); if (c.g.diet === HUNTS) seen.add('hunter'); }
  }
  assert.equal(seen.size, 6, [...seen].join());
});

test('a card tells how far a creature has drifted from its first ancestor', () => {
  const first = sanitizeGenome({ ...randomGenome(), form: 0, len: 30, eyes: 1, traits: [] });
  assert.equal(drift(first, first, 1), 'The family 1 generation ago, much the same.');
  assert.equal(drift(first, { ...first, len: 40, eyes: 3 }, 1204), 'The family 1,204 generations ago. Since then: a longer body and three eyes.');
});

test('creatures keep clear of each other instead of swimming through one another', async () => {
  const { computeBody } = await import('../web/src/render/body.js');
  // Each body as drawn: circles along its spine, or a jelly's bell.
  const circles = (c) => {
    computeBody(c);
    return c.g.form === JELLY ? [{ ...c.S[1], w: bellRadius(c.g) }] : c.S;
  };
  const world = createWorld({ onEvent() {} });
  for (let t = 0; t < 60; t += 0.05) world.simulate(0.05);
  let seen = 0, overlapping = 0;
  for (let sample = 0; sample < 30; sample++) {
    for (let t = 0; t < 3; t += 0.05) world.simulate(0.05);
    const bodies = world.creatures.map(circles), hit = new Set();
    bodies.forEach((a, i) => bodies.forEach((b, j) => {
      // Touching edges is fine; one body well inside another is not.
      if (j > i && a.some((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < p.w + q.w - 1.5))) hit.add(i).add(j);
    }));
    seen += bodies.length;
    overlapping += hit.size;
  }
  assert.ok(overlapping / seen < 0.05, `${((100 * overlapping) / seen).toFixed(1)}% of creatures overlap another`);
});

test('the pool runs ten simulated minutes without breaking', () => {
  const world = createWorld({ onEvent() {} });
  for (let i = 0; i < 600 * 30; i++) world.simulate(1 / 30);
  assert.ok(world.creatures.length > 0 && world.creatures.length <= MAX_CREATURES, `population ${world.creatures.length}`);
  for (const c of world.creatures) assert.ok(Number.isFinite(c.spine[0].x) && Number.isFinite(c.spine[0].y));
  // Nothing swims or drifts inside a rock.
  for (const [x, y, r] of world.scenery().rocks) {
    for (const p of [...world.creatures.map((c) => c.spine[0]), ...world.food]) assert.ok(Math.hypot(p.x - x, p.y - y) >= r, 'inside a rock');
  }
});

test('treats drop food of their own kind inside the pool', () => {
  const world = createWorld({ onEvent() {} });
  const before = world.food.length;
  world.feed('pearl', 5000, 0);
  world.feed('krill', 0, 0);
  const added = world.food.slice(before);
  assert.equal(added.filter((f) => f.kind === 2).length, 1);
  assert.equal(added.filter((f) => f.kind === 1).length, 8);
  for (const f of added) assert.ok(Math.hypot(f.x, f.y) <= POOL_RADIUS * 0.9 + 1e-9);
});

test('a saved pool comes back the same, damaged values are cleaned, and an unusable save starts fresh', () => {
  const world = createWorld({ onEvent() {} });
  const mine = world.release(randomGenome(), '@juno', 'Halox', 'junoi');
  for (let i = 0; i < 300; i++) world.simulate(1 / 30);
  const snap = JSON.parse(JSON.stringify(world.snapshot()));
  const back = createWorld({ onEvent() {}, saved: snap });
  assert.ok(back.restored);
  assert.equal(back.creatures.length, world.creatures.length);
  assert.equal(back.day(), world.day());
  assert.deepEqual(back.creatures.map((c) => c.g), world.creatures.map((c) => c.g));
  assert.deepEqual(back.scenery(), world.scenery());
  assert.ok(back.families.some((f) => f.id === mine.fam.id && f.by === '@juno'));
  // New families never reuse an id from before the restart.
  assert.ok(back.release(randomGenome(), '@ada', 'Halox', 'adae').fam.id > Math.max(...world.families.map((f) => f.id)));

  const broken = { ...snap, creatures: [{ f: 0, g: { len: 'x' }, x: 1e9, y: null }, 'junk', null], families: [{ genus: '<b>', by: 42 }] };
  const fixed = createWorld({ onEvent() {}, saved: broken });
  assert.ok(fixed.restored);
  assert.equal(fixed.families[0].genus.match(/^[A-Z][a-z]+$/)?.length, 1);
  assertWithinLimits(fixed.creatures[0].g);
  assert.ok(!createWorld({ onEvent() {}, saved: { v: 99 } }).restored);
});

test('the wire format carries a creature and its pose across intact', async () => {
  const { encodeCreature, encodePoses, readPoses } = await import('../web/src/sim/wire.js');
  const world = createWorld({ onEvent() {} });
  const c = world.creatures[0];
  const d = JSON.parse(JSON.stringify(encodeCreature(c)));
  assert.equal(d.f, c.fam.id);
  assert.deepEqual(sanitizeGenome(d.g).traits, c.g.traits);
  assert.equal(sanitizeGenome(d.g).hue, c.g.hue);
  readPoses(encodePoses([c]), (id, x, y) => {
    assert.equal(id, c.id);
    assert.ok(Math.abs(x - c.spine[0].x) < 0.06 && Math.abs(y - c.spine[0].y) < 0.06);
  });
});

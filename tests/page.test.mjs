import test from 'node:test';
import assert from 'node:assert/strict';

// The page keeps your families in localStorage; this one lasts as long as the test does.
const kept = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) },
});
const { createMine } = await import('../web/src/live/mine.js');

const record = (id, births, alive, story) => ({ id, births, alive, story: story.map(([day, text]) => ({ day, text })) });

test('while you were away tells each family\'s news since it was last seen, once', () => {
  const mine = createMine();
  mine.add({ id: 1, genus: 'Halox', species: 'junoi', hue: 0.1 }, 10);
  mine.add({ id: 2, genus: 'Scutura', species: 'mirae', hue: 0.5 }, 10);
  mine.add({ id: 3, genus: 'Nautops', species: 'orsoi', hue: 0.7, births: 4, alive: 0 }); // from another device's key: seen as it is
  const first = [
    record(1, 41, 9, [[10, 'Released by @juno.'], [14, 'Reached generation 10.'], [15, 'Grew to 10 alive at once.']]),
    record(2, 0, 1, [[10, 'Released by @mira.']]),
    record(3, 4, 0, [[2, 'Died out after 3 generations.']]),
  ];
  const news = mine.news(first, 20);
  assert.deepEqual(news.map((n) => [n.rec.id, n.births, n.moments.map((m) => m.text)]), [[1, 41, ['Reached generation 10.', 'Grew to 10 alive at once.']]]);
  assert.deepEqual(mine.news(first, 21), [], 'news is told once');

  const later = createMine(); // the next visit
  const back = later.news([record(1, 45, 0, [[14, 'Reached generation 10.'], [26, 'Died out after 12 generations.']]), first[1]], 30);
  assert.deepEqual(back.map((n) => [n.rec.id, n.births, n.moments.map((m) => m.text)]), [[1, 4, ['Died out after 12 generations.']]]);
});

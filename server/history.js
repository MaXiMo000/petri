const EVERY = 2;   // pool days between samples
const KEEP = 150;  // samples kept

const isCount = (n) => Number.isInteger(n) && n >= 0;

/**
 * How many of each family were alive over the last few hundred pool days, for the chart in the
 * pool records. Samples are numbered; `from` is the number of a family's first one.
 */
export function createHistory(saved) {
  let families = [], n = 0, last = -Infinity;

  if (saved && typeof saved === 'object' && isCount(saved.n) && isCount(saved.last) && Array.isArray(saved.families)) {
    ({ n, last } = saved);
    families = saved.families.filter((f) => f && isCount(f.id) && isCount(f.from) && Array.isArray(f.alive) && f.alive.every(isCount) && f.from + f.alive.length <= n
      && typeof f.genus === 'string' && typeof f.species === 'string' && typeof f.by === 'string' && typeof f.hue === 'number');
  }

  // Called with the living families now and then; takes a sample when one is due.
  function observe(living, day) {
    if (day < last) { families = []; n = 0; last = -Infinity; } // a new pool
    if (day < last + EVERY) return;
    for (const fam of living) {
      if (!fam.alive) continue;
      let f = families.find((x) => x.id === fam.id);
      if (!f) families.push(f = { id: fam.id, genus: fam.genus, species: fam.species, by: fam.by, hue: fam.base.hue, from: n, alive: [] });
      while (f.from + f.alive.length < n) f.alive.push(0); // it was gone and came back
      f.alive.push(fam.alive);
    }
    n++;
    last = day;
    const oldest = n - KEEP;
    for (const f of families) if (f.from < oldest) { f.alive.splice(0, oldest - f.from); f.from = oldest; }
    families = families.filter((f) => f.alive.length);
  }

  // For the page: `from` counts from the first sample sent.
  function view() {
    const count = Math.min(n, KEEP);
    return { every: EVERY, count, families: families.map((f) => ({ ...f, from: f.from - (n - count) })) };
  }

  return { observe, view, toJSON: () => ({ n, last: Number.isFinite(last) ? last : 0, families }) };
}

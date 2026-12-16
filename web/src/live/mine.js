import { load, save } from '../storage.js';

const KEY = 'petri.mine';
const KEEP = 12;
const valid = (r) => r && Number.isInteger(r.id) && r.id > 0 && typeof r.genus === 'string' && typeof r.species === 'string'
  && typeof r.hue === 'number' && (r.births === undefined || Number.isInteger(r.births)) && (r.gone === undefined || typeof r.gone === 'boolean')
  && (r.day === undefined || Number.isInteger(r.day));

/**
 * The families this browser released, newest first. The server never says who owns what, so
 * this list is how the page knows which families are yours. births, gone and the pool day are
 * what was last seen, used to say what happened while you were away.
 */
export function createMine() {
  let list = (Array.isArray(load(KEY)) ? load(KEY) : []).filter(valid).slice(0, KEEP);
  const store = () => save(KEY, list);

  return {
    list: () => list,
    has: (id) => list.some((r) => r.id === id),
    // A family from a release, or from a designer page when a key is adopted, counts as seen now.
    add({ id, genus, species, hue, births = 0, alive = 1 }, day) {
      list = [{ id, genus, species, hue, births, gone: alive === 0, day }, ...list.filter((r) => r.id !== id)].slice(0, KEEP);
      store();
    },
    // What happened to each of these families (records from the server) since it was last seen:
    // [{ rec, births, moments }] for those with news, moments being the lines of its story from
    // after that day. All of them count as seen on `day` from now on.
    news(records, day) {
      const out = [];
      for (const rec of records) {
        const r = list.find((x) => x.id === rec.id);
        if (!r) continue;
        const births = r.births === undefined ? 0 : rec.births - r.births;
        const moments = r.day === undefined ? [] : rec.story.filter((m) => m.day > r.day);
        if (births > 0 || moments.length || (rec.alive === 0 && r.gone === false)) out.push({ rec, births, moments });
        Object.assign(r, { births: rec.births, gone: rec.alive === 0, day });
      }
      store();
      return out;
    },
  };
}

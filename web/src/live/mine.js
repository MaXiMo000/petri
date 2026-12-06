import { load, save } from '../storage.js';

const KEY = 'petri.mine';
const KEEP = 12;
const valid = (r) => r && Number.isInteger(r.id) && r.id > 0 && typeof r.genus === 'string' && typeof r.species === 'string'
  && typeof r.hue === 'number' && (r.births === undefined || Number.isInteger(r.births)) && (r.gone === undefined || typeof r.gone === 'boolean');

/**
 * The families this browser released, newest first. The server never says who owns what, so
 * this list is how the page knows which families are yours. births and gone are what was last
 * seen, used to say what happened while you were away.
 */
export function createMine() {
  let list = (Array.isArray(load(KEY)) ? load(KEY) : []).filter(valid).slice(0, KEEP);
  const store = () => save(KEY, list);

  return {
    list: () => list,
    has: (id) => list.some((r) => r.id === id),
    add({ id, genus, species, hue }) {
      list = [{ id, genus, species, hue, births: 0, gone: false }, ...list.filter((r) => r.id !== id)].slice(0, KEEP);
      store();
    },
    seen(id, births, gone) {
      const r = list.find((x) => x.id === id);
      if (r && (r.births !== births || r.gone !== gone)) {
        Object.assign(r, { births, gone });
        store();
      }
    },
  };
}

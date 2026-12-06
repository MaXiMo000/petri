import { TRAITS, traitById } from '../web/src/sim/traits.js';
import { WILD, cleanName } from '../web/src/sim/names.js';

const KEEP = 4000;   // family records kept; the least notable extinct ones are dropped first
const RARE_LOG = 24; // latest rare and mythic births kept for the records board
const TOP = 8;

const int = (v, lo = 0) => (Number.isInteger(v) && v >= lo ? v : lo);
const isName = (v, re) => typeof v === 'string' && re.test(v);

/**
 * The pool's public history: every designed family (living or extinct), the first time each
 * rare trait was bred, and the latest rare births. Fed by world events; read by the API.
 * `aliveOf(id)` gives how many of a family are alive right now.
 */
export function createRecords(saved, aliveOf) {
  const families = new Map();
  const firsts = {};
  let rare = [];

  const label = (fam) => ({ genus: fam.genus, species: fam.species, by: fam.by });

  function onEvent(e, day) {
    const fam = e.fam, rec = fam && families.get(fam.id);
    if (e.kind === 'release' && fam.by !== WILD) {
      families.set(fam.id, { id: fam.id, ...label(fam), hue: fam.base.hue, startDay: fam.startDay, endDay: null, gen: 1, peak: 1, births: 0, traits: [] });
    } else if (e.kind === 'birth') {
      if (rec) {
        rec.births++;
        rec.gen = Math.max(rec.gen, e.creature.generation);
        if (e.trait && !rec.traits.includes(e.trait)) rec.traits.push(e.trait);
      }
      if (e.trait) {
        firsts[e.trait] ??= { day, ...label(fam) };
        if (e.tier !== 'uncommon') rare = [{ day, trait: e.trait, ...label(fam) }, ...rare].slice(0, RARE_LOG);
      }
    } else if (e.kind === 'extinct' && rec) {
      rec.endDay = day;
    }
  }

  // Called with the living families now and then, to track each family's largest size.
  function observe(living) {
    for (const fam of living) {
      const rec = families.get(fam.id);
      if (rec && fam.alive > rec.peak) rec.peak = fam.alive;
    }
    if (families.size > KEEP) prune();
  }

  function prune() {
    const gone = [...families.values()].filter((r) => r.endDay !== null).sort((a, b) => a.gen - b.gen || a.endDay - b.endDay);
    for (const r of gone.slice(0, families.size - Math.floor(KEEP * 0.9))) families.delete(r.id);
  }

  const view = (r) => ({ ...r, alive: aliveOf(r.id) });

  function board(living) {
    const all = [...families.values()];
    const designers = new Map();
    for (const r of all) {
      const d = designers.get(r.by) ?? { by: r.by, families: 0, births: 0, best: 0 };
      d.families++;
      d.births += r.births;
      d.best = Math.max(d.best, r.gen);
      designers.set(r.by, d);
    }
    return {
      longest: all.sort((a, b) => b.gen - a.gen || b.births - a.births).slice(0, TOP).map(view),
      biggest: [...living].sort((a, b) => b.alive - a.alive).slice(0, 6).map((f) => ({ id: f.id, ...label(f), hue: f.base.hue, alive: f.alive, gen: f.gen })),
      designers: [...designers.values()].sort((a, b) => b.births - a.births || b.families - a.families).slice(0, TOP),
      rare,
      firsts,
    };
  }

  // A designer's public page, or null if nobody has designed under that name.
  function designer(raw) {
    const by = `@${cleanName(raw)}`;
    const mine = [...families.values()].filter((r) => r.by === by);
    if (!mine.length) return null;
    const traits = new Set(mine.flatMap((r) => r.traits));
    return {
      by,
      count: mine.length,
      since: Math.min(...mine.map((r) => r.startDay)),
      births: mine.reduce((n, r) => n + r.births, 0),
      best: Math.max(...mine.map((r) => r.gen)),
      traits: TRAITS.filter((t) => traits.has(t.id)).map((t) => t.id),
      families: mine.map(view).sort((a, b) => (b.alive > 0) - (a.alive > 0) || b.startDay - a.startDay || b.id - a.id).slice(0, 40),
    };
  }

  const lookup = (ids) => ids.map((id) => families.get(id)).filter(Boolean).map(view);

  // Restore, keeping only well-formed entries.
  if (saved && typeof saved === 'object') {
    for (const r of Array.isArray(saved.families) ? saved.families : []) {
      if (!r || !int(r.id, 1) || !isName(r.genus, /^[A-Z][a-z]{1,23}$/) || !isName(r.species, /^[a-z]{1,24}$/) || !isName(r.by, /^@[a-z0-9]{1,16}$/)) continue;
      families.set(r.id, {
        id: r.id, genus: r.genus, species: r.species, by: r.by, hue: typeof r.hue === 'number' ? Math.min(Math.max(r.hue, 0), 0.999) : 0,
        startDay: int(r.startDay), endDay: Number.isInteger(r.endDay) ? r.endDay : null, gen: int(r.gen, 1), peak: int(r.peak, 1), births: int(r.births),
        traits: Array.isArray(r.traits) ? r.traits.filter((t) => traitById(t)) : [],
      });
    }
    const entry = (x) => x && Number.isInteger(x.day) && isName(x.genus, /^[A-Z][a-z]{1,23}$/) && isName(x.species, /^[a-z]{1,24}$/) && isName(x.by, /^(@[a-z0-9]{1,16}|wild)$/);
    for (const [id, f] of Object.entries(saved.firsts ?? {})) if (traitById(id) && entry(f)) firsts[id] = { day: f.day, genus: f.genus, species: f.species, by: f.by };
    if (Array.isArray(saved.rare)) rare = saved.rare.filter((x) => entry(x) && traitById(x.trait)).slice(0, RARE_LOG).map(({ day, trait, genus, species, by }) => ({ day, trait, genus, species, by }));
  }

  return { onEvent, observe, board, designer, lookup, toJSON: () => ({ families: [...families.values()], firsts, rare }) };
}

import { TRAITS, traitById } from '../web/src/sim/traits.js';
import { WILD, cleanName } from '../web/src/sim/names.js';
import { earnedBadges } from '../web/src/sim/badges.js';
import { sanitizeGenome } from '../web/src/sim/genome.js';
import { TOP_ENTRIES, challengeOf, weekOf, weekEnd, standings, scoreText } from '../web/src/sim/challenges.js';

const KEEP = 4000;   // family records kept; the least notable extinct ones are dropped first
const RARE_LOG = 24; // latest rare and mythic births kept for the records board
const TOP = 8;
const STORY = 16;    // moments kept per family: the first one, then the latest
const MILESTONES = new Set([10, 25, 50, 100, 250, 500, 1000, 2500, 5000]);
const CATCHES = new Set([1, 10, 100, 1000]);
const SIZES = [10, 20, 30];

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
  let week = weekOf(Date.now()); // the weekly challenge being counted

  const label = (fam) => ({ genus: fam.genus, species: fam.species, by: fam.by });
  const name = (fam) => `${fam.genus} ${fam.species}`;

  // A family's story: the moments that shaped it, oldest first.
  function tell(rec, day, text) {
    rec.story.push({ day, text });
    if (rec.story.length > STORY) rec.story.splice(1, 1);
  }

  function onEvent(e, day) {
    const fam = e.fam, rec = fam && families.get(fam.id);
    if ((e.kind === 'release' || e.kind === 'hybrid') && fam.by !== WILD) {
      // Challenges are for released designs; hybrids do not enter (week null).
      const added = { id: fam.id, base: fam.base, week: e.kind === 'release' ? weekOf(Date.now()) : null, won: null, last: null, returned: false, ...label(fam), partner: fam.partner ?? null, hue: fam.base.hue, startDay: fam.startDay, endDay: null, gen: 1, peak: 1, births: 0, catches: 0, traits: [], story: [] };
      families.set(fam.id, added);
      tell(added, day, e.kind === 'hybrid' ? `Born a hybrid of ${e.parents.map(name).join(' and ')}.` : `Released by ${fam.by}.`);
    }
    if (e.kind === 'hybrid') {
      for (const parent of e.parents) {
        const p = families.get(parent.id);
        if (p) tell(p, day, `Had a hybrid young, ${name(fam)}.`);
      }
    } else if (e.kind === 'birth') {
      if (rec) {
        rec.births++;
        const gen = e.creature.generation;
        if (gen > rec.gen && MILESTONES.has(gen)) tell(rec, day, `Reached generation ${gen}.`);
        rec.gen = Math.max(rec.gen, gen);
        if (e.trait && !rec.traits.includes(e.trait)) {
          rec.traits.push(e.trait);
          tell(rec, day, `First young with ${traitById(e.trait).gain}, in generation ${gen}.`);
        }
      }
      if (e.trait) {
        firsts[e.trait] ??= { day, ...label(fam) };
        if (e.tier !== 'uncommon') rare = [{ day, trait: e.trait, ...label(fam) }, ...rare].slice(0, RARE_LOG);
      }
    } else if (e.kind === 'hunt' && rec) {
      rec.catches++;
      if (CATCHES.has(rec.catches)) tell(rec, day, rec.catches === 1 ? 'Made its first catch.' : `Made its ${rec.catches.toLocaleString('en-US')}th catch.`);
    } else if (e.kind === 'return' && rec) {
      rec.endDay = null;
      rec.last = null;
      rec.returned = true;
      tell(rec, day, `Brought back by ${fam.by}.`);
    } else if (e.kind === 'extinct' && rec) {
      rec.endDay = day;
      if (!rec.returned) rec.last = e.last ?? null;
      tell(rec, day, `Died out after ${rec.gen} generation${rec.gen === 1 ? '' : 's'}.`);
    }
  }

  // Called with the living families and the world day now and then, to track each family's largest size.
  function observe(living, day, now = Date.now()) {
    if (weekOf(now) > week) settle(day, weekOf(now));
    for (const fam of living) {
      const rec = families.get(fam.id);
      if (rec && fam.alive > rec.peak) {
        const size = SIZES.findLast((n) => rec.peak < n && fam.alive >= n);
        if (size) tell(rec, day, `Grew to ${size} alive at once.`);
        rec.peak = fam.alive;
      }
    }
    if (families.size > KEEP) prune();
  }

  // Closes the week's challenge: whoever leads has won it.
  function settle(day, next) {
    const [best] = standings([...families.values()], week);
    if (best) {
      best.won = week;
      tell(best, day, `Won the weekly challenge, ${challengeOf(week).title.toLowerCase()}, with ${scoreText(week, best)}.`);
    }
    week = next;
  }

  // The week's challenge for the records board, with its leaders and the last one's winner.
  function challenge() {
    const all = [...families.values()], past = all.find((r) => r.won === week - 1);
    return {
      title: challengeOf(week).title, endsAt: weekEnd(week),
      leaders: standings(all, week).slice(0, TOP_ENTRIES).map((r) => ({ ...view(r), score: scoreText(week, r) })),
      last: past ? { title: challengeOf(week - 1).title, ...label(past) } : null,
    };
  }

  function prune() {
    const gone = [...families.values()].filter((r) => r.endDay !== null && r.won === null).sort((a, b) => a.gen - b.gen || a.endDay - b.endDay);
    for (const r of gone.slice(0, families.size - Math.floor(KEEP * 0.9))) families.delete(r.id);
  }

  // A family can be brought back once, if the genes of its last member were kept.
  const canReturn = (r) => r.endDay !== null && r.last !== null && !r.returned;
  const returnable = (id) => { const r = families.get(id); return r && canReturn(r) ? r : null; };

  const view = ({ base, last, ...r }) => ({ ...r, alive: aliveOf(r.id), canReturn: canReturn({ ...r, last }) });

  function board(living) {
    const all = [...families.values()];
    const designers = new Map();
    // A hybrid counts for both of its designers.
    for (const r of all) {
      for (const by of r.partner ? [r.by, r.partner] : [r.by]) {
        const d = designers.get(by) ?? { by, families: 0, births: 0, best: 0 };
        d.families++;
        d.births += r.births;
        d.best = Math.max(d.best, r.gen);
        designers.set(by, d);
      }
    }
    return {
      challenge: challenge(),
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
    const mine = [...families.values()].filter((r) => r.by === by || r.partner === by);
    if (!mine.length) return null;
    const traits = new Set(mine.flatMap((r) => r.traits));
    return {
      by,
      count: mine.length,
      since: Math.min(...mine.map((r) => r.startDay)),
      births: mine.reduce((n, r) => n + r.births, 0),
      best: Math.max(...mine.map((r) => r.gen)),
      traits: TRAITS.filter((t) => traits.has(t.id)).map((t) => t.id),
      badges: earnedBadges(mine),
      families: mine.map(view).sort((a, b) => (b.alive > 0) - (a.alive > 0) || b.startDay - a.startDay || b.id - a.id).slice(0, 40),
    };
  }

  const lookup = (ids) => ids.map((id) => families.get(id)).filter(Boolean).map(view);

  // Restore, keeping only well-formed entries.
  if (saved && typeof saved === 'object') {
    for (const r of Array.isArray(saved.families) ? saved.families : []) {
      if (!r || !int(r.id, 1) || !isName(r.genus, /^[A-Z][a-z]{1,23}$/) || !isName(r.species, /^[a-z]{1,24}$/) || !isName(r.by, /^@[a-z0-9]{1,16}$/)) continue;
      families.set(r.id, {
        id: r.id, genus: r.genus, species: r.species, by: r.by, partner: isName(r.partner, /^@[a-z0-9]{1,16}$/) && r.partner !== r.by ? r.partner : null, hue: typeof r.hue === 'number' ? Math.min(Math.max(r.hue, 0), 0.999) : 0,
        startDay: int(r.startDay), endDay: Number.isInteger(r.endDay) ? r.endDay : null, gen: int(r.gen, 1), peak: int(r.peak, 1), births: int(r.births),
        traits: Array.isArray(r.traits) ? r.traits.filter((t) => traitById(t)) : [],
        catches: int(r.catches),
        base: r.base ? sanitizeGenome(r.base) : null, last: r.last && r.base ? sanitizeGenome(r.last) : null, returned: r.returned === true,
        week: Number.isInteger(r.week) ? r.week : null, won: Number.isInteger(r.won) ? r.won : null,
        story: Array.isArray(r.story) ? r.story.filter((m) => m && Number.isInteger(m.day) && typeof m.text === 'string' && m.text.length <= 160).slice(-STORY).map(({ day, text }) => ({ day, text })) : [],
      });
    }
    const entry = (x) => x && Number.isInteger(x.day) && isName(x.genus, /^[A-Z][a-z]{1,23}$/) && isName(x.species, /^[a-z]{1,24}$/) && isName(x.by, /^(@[a-z0-9]{1,16}|wild)$/);
    for (const [id, f] of Object.entries(saved.firsts ?? {})) if (traitById(id) && entry(f)) firsts[id] = { day: f.day, genus: f.genus, species: f.species, by: f.by };
    if (Number.isInteger(saved.week) && saved.week <= week) week = saved.week; // a week that ended while the server was down is settled next
    if (Array.isArray(saved.rare)) rare = saved.rare.filter((x) => entry(x) && traitById(x.trait)).slice(0, RARE_LOG).map(({ day, trait, genus, species, by }) => ({ day, trait, genus, species, by }));
  }

  return { onEvent, observe, board, designer, lookup, returnable, toJSON: () => ({ families: [...families.values()], firsts, rare, week }) };
}

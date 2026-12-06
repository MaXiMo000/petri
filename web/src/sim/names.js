import { pick } from '../util.js';

const GENUS_HEAD = ['Vel', 'Nymph', 'Cil', 'Lum', 'Torq', 'Plac', 'Fimbr', 'Scut', 'Hal', 'Ophi', 'Thal', 'Glyph', 'Naut', 'Rhabd', 'Coryn', 'Pelt'];
const GENUS_TAIL = ['ox', 'a', 'iata', 'ina', 'uis', 'ida', 'ia', 'ella', 'ops', 'ura', 'ix'];

// Families nobody designed drift in on their own; they are credited to the tide.
export const WILD = 'wild';
const WILD_SPECIES = ['vagans', 'lucida', 'errans', 'pallida', 'undulata', 'gracilis', 'fasciata', 'ornata', 'obscura', 'nitida', 'lenta', 'marina'];

export const randomGenus = () => pick(GENUS_HEAD) + pick(GENUS_TAIL);
export const wildSpecies = () => pick(WILD_SPECIES);
// A hybrid takes the start of one parent's genus and the end of the other's: Scutura x Nautops is Scutops.
export function hybridGenus(a, b) {
  const head = GENUS_HEAD.find((h) => a.startsWith(h)), tail = GENUS_TAIL.find((t) => b.endsWith(t) && b.length > t.length);
  return head && tail ? head + tail : randomGenus();
}
export const HYBRID_SPECIES = 'hybrida';
export const isHybrid = (fam) => fam.species === HYBRID_SPECIES;

// True for any genus randomGenus() can make, so a name sent in from outside is one of ours.
export const isGenus = (g) => typeof g === 'string' && GENUS_HEAD.some((h) => g.startsWith(h) && GENUS_TAIL.includes(g.slice(h.length)));

// A designer name becomes a handle: lowercase letters and digits, at most 16 characters.
export const cleanName = (raw) => String(raw ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);

// Latin-style species name from a handle: "mira" becomes "mirae", "orso" becomes "orsoi".
export function epithet(handle) {
  const base = handle.replace(/[^a-z]/g, '') || 'ignot';
  return base + (base.endsWith('a') ? 'e' : 'i');
}

export const binomial = (fam) => `${fam.genus} ${fam.species}`;

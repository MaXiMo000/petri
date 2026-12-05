import { pick } from '../util.js';

const GENUS_HEAD = ['Vel', 'Nymph', 'Cil', 'Lum', 'Torq', 'Plac', 'Fimbr', 'Scut', 'Hal', 'Ophi', 'Thal', 'Glyph', 'Naut', 'Rhabd', 'Coryn', 'Pelt'];
const GENUS_TAIL = ['ox', 'a', 'iata', 'ina', 'uis', 'ida', 'ia', 'ella', 'ops', 'ura', 'ix'];

// Example designers for the families already living in the pool.
export const HANDLES = ['@mira', '@orso', '@benni', '@holly', '@ada', '@rui', '@okoye', '@linnea', '@tamsin', '@kofi', '@yuki', '@noor', '@ilse', '@sana', '@pablo', '@greta'];

export const randomGenus = () => pick(GENUS_HEAD) + pick(GENUS_TAIL);

// A designer name becomes a handle: lowercase letters and digits, at most 16 characters.
export const cleanName = (raw) => String(raw ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);

// Latin-style species name from a handle: "mira" becomes "mirae", "orso" becomes "orsoi".
export function epithet(handle) {
  const base = handle.replace(/[^a-z]/g, '') || 'ignot';
  return base + (base.endsWith('a') ? 'e' : 'i');
}

export const binomial = (fam) => `${fam.genus} ${fam.species}`;

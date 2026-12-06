import { pick } from '../util.js';

// Rarity tiers, lowest first.
const TIERS = ['common', 'uncommon', 'rare', 'mythic'];
export const TIER_NAMES = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', mythic: 'Mythic' };

/**
 * Traits nobody can design. Each appears by chance in about 1 in `odds` births, and a child
 * keeps each of its parent's traits with probability `keep`, so traits run in families.
 * Skin traits change the whole body, so a creature has at most one: the rarest.
 * Listed from most to least common.
 */
export const TRAITS = [
  { id: 'feelers', name: 'Feelers', tier: 'uncommon', odds: 150, keep: 0.9, gain: 'long feelers', blurb: 'Two long feelers that taste the water ahead.' },
  { id: 'banded', name: 'Banded', tier: 'uncommon', odds: 150, keep: 0.9, gain: 'dark bands', blurb: 'Dark bands across the body, like a tiger.' },
  { id: 'glow', name: 'Glowing', tier: 'uncommon', odds: 150, keep: 0.9, gain: 'glowing spots', blurb: 'Spots that glow softly and brighten with every beat.' },
  { id: 'iridescent', name: 'Iridescent', tier: 'rare', odds: 700, keep: 0.8, skin: true, gain: 'iridescent skin', blurb: 'Skin that drifts through every color as it swims.' },
  { id: 'glass', name: 'Glass', tier: 'rare', odds: 700, keep: 0.8, skin: true, gain: 'a glass body', blurb: 'A clear body you can see the bones through.' },
  { id: 'gilded', name: 'Gilded', tier: 'mythic', odds: 9000, keep: 0.7, skin: true, gain: 'a golden body', blurb: 'Gold from nose to tail, with a shine that never fades.' },
  { id: 'starlit', name: 'Starlit', tier: 'mythic', odds: 9000, keep: 0.7, skin: true, gain: 'a starlit body', blurb: 'A body as dark as the night sky, scattered with stars.' },
];

const BY_ID = new Map(TRAITS.map((t) => [t.id, t]));
export const traitById = (id) => BY_ID.get(id);

// Known trait ids only, once each, in TRAITS order.
export const knownTraits = (list) => (Array.isArray(list) ? TRAITS.filter((t) => list.includes(t.id)).map((t) => t.id) : []);

// A creature's traits: known ids with at most one skin trait (the rarest).
export function cleanTraits(list) {
  const known = knownTraits(list).map(traitById);
  const skin = known.filter((t) => t.skin).pop();
  return known.filter((t) => !t.skin || t === skin).map((t) => t.id);
}

/**
 * A child's traits. `boost` multiplies the odds of new traits (a moon pearl raises it);
 * `guarantee` adds a new uncommon trait when the roll found nothing new.
 */
export function inheritTraits(parent, boost = 1, guarantee = false) {
  const out = [];
  let gained = false;
  for (const t of TRAITS) {
    if (parent.includes(t.id)) {
      if (Math.random() < t.keep) out.push(t.id);
    } else if (Math.random() < Math.min(0.5, boost / t.odds)) {
      out.push(t.id);
      gained = true;
    }
  }
  if (guarantee && !gained) {
    const fresh = TRAITS.filter((t) => t.tier === 'uncommon' && !out.includes(t.id));
    if (fresh.length) out.push(pick(fresh).id);
  }
  return cleanTraits(out);
}

// The highest tier among a creature's traits.
export function rarityOf(traits) {
  let rank = 0;
  for (const id of traits) rank = Math.max(rank, TIERS.indexOf(BY_ID.get(id).tier));
  return TIERS[rank];
}

export const oddsText = (t) => `About 1 in ${t.odds.toLocaleString('en-US')} births`;

// Glowing and starlit creatures carry their own light, so they still see well at night.
export const glows = (traits) => traits.includes('glow') || traits.includes('starlit');

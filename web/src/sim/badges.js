import { traitById } from './traits.js';
import { isHybrid } from './names.js';

const longest = (recs) => Math.max(0, ...recs.map((r) => r.gen));
const bred = (recs, tier) => recs.some((r) => r.traits.some((id) => traitById(id)?.tier === tier));

/**
 * What a designer's families have achieved, from their family records (see server/records.js).
 * Each badge's name says what earned it, so it needs no explaining.
 */
export const BADGES = [
  // Only the highest generation badge shows.
  { id: 'gen10', name: '10 generations', earned: (recs) => longest(recs) >= 10 && longest(recs) < 50 },
  { id: 'gen50', name: '50 generations', earned: (recs) => longest(recs) >= 50 && longest(recs) < 100 },
  { id: 'gen100', name: '100 generations', earned: (recs) => longest(recs) >= 100 },
  { id: 'crowd', name: '20 alive at once', earned: (recs) => recs.some((r) => r.peak >= 20) },
  { id: 'rare', name: 'Bred a rare trait', earned: (recs) => bred(recs, 'rare') },
  { id: 'mythic', name: 'Bred a mythic trait', earned: (recs) => bred(recs, 'mythic') },
  { id: 'hybrid', name: 'Had a hybrid', earned: (recs) => recs.some(isHybrid) },
  { id: 'hunter', name: '100 catches', earned: (recs) => recs.reduce((n, r) => n + r.catches, 0) >= 100 },
  { id: 'weekly', name: 'Won a weekly challenge', earned: (recs) => recs.some((r) => r.won) },
  { id: 'many', name: '5 families', earned: (recs) => recs.length >= 5 },
];

export const earnedBadges = (recs) => BADGES.filter((b) => b.earned(recs)).map((b) => b.id);

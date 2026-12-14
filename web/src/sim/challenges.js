import { plural } from '../util.js';
import { FISH, RAY, JELLY, EEL, SQUID } from './genome.js';

const DAY_MS = 864e5;
export const TOP_ENTRIES = 3;

// Weeks run from Monday to Monday, midnight UTC. Day 4 of the epoch was a Monday.
export const weekOf = (ms) => Math.floor((ms / DAY_MS - 4) / 7);
export const weekEnd = (week) => ((week + 1) * 7 + 4) * DAY_MS;

/**
 * The weekly challenges, taken in turn. Each ranks the designed families released that week
 * by one number from their records; `form` limits it to one body type.
 */
const CHALLENGES = [
  { title: 'Longest line of eels', form: EEL, score: (r) => r.gen, unit: ['generation'] },
  { title: 'Biggest family of jellies', form: JELLY, score: (r) => r.peak, unit: ['alive at once', 'alive at once'] },
  { title: 'Most catches by one family', score: (r) => r.catches, unit: ['catch', 'catches'] },
  { title: 'Longest line of rays', form: RAY, score: (r) => r.gen, unit: ['generation'] },
  { title: 'Most births in one family', score: (r) => r.births, unit: ['birth'] },
  { title: 'Biggest family of squid', form: SQUID, score: (r) => r.peak, unit: ['alive at once', 'alive at once'] },
  { title: 'Most rare traits in one family', score: (r) => r.traits.length, unit: ['rare trait'] },
  { title: 'Longest line of fish', form: FISH, score: (r) => r.gen, unit: ['generation'] },
];

export const challengeOf = (week) => CHALLENGES[week % CHALLENGES.length];

// The week's entries, best first. Equal scores go to whoever was released first.
export function standings(recs, week) {
  const ch = challengeOf(week);
  return recs
    .filter((r) => r.week === week && (ch.form === undefined || r.base?.form === ch.form) && ch.score(r) > 0)
    .sort((a, b) => ch.score(b) - ch.score(a) || a.id - b.id);
}

export const scoreText = (week, rec) => { const ch = challengeOf(week); return plural(ch.score(rec), ...ch.unit); };

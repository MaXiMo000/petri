// Food kinds. Treats are noticed from farther away and chased before plain food.
export const PLAIN = 0, KRILL = 1, PEARL = 2;

/**
 * Daily treats: how many each visitor gets per day, the food each one drops, and how
 * sentences name it. The day resets at midnight UTC, the same moment for everyone.
 */
export const TREATS = {
  bloom: { perDay: 3, food: { kind: PLAIN, count: 46, spread: 55 }, the: 'the plankton bloom', a: 'a plankton bloom' },
  krill: { perDay: 2, food: { kind: KRILL, count: 8, spread: 24 }, the: 'the golden krill', a: 'some golden krill' },
  pearl: { perDay: 1, food: { kind: PEARL, count: 1, spread: 0 }, the: 'the moon pearl', a: 'a moon pearl' },
};

export const isTreat = (id) => Object.hasOwn(TREATS, id);

// The treat day: today's date in UTC, and milliseconds until the next one starts.
export const treatDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const untilNextTreatDay = (now = Date.now()) => 86_400_000 - (now % 86_400_000);

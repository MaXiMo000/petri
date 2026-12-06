/**
 * Weather that sweeps through the pool now and then, changing it for a day or two:
 * how fast plankton grows, how fast everyone burns energy, and how hard the current pushes.
 * Shared by the simulation and the page, which tints the water to match.
 */
export const WEATHER = {
  calm: { food: 1, burn: 1, current: 0 },
  storm: { food: 1, burn: 1.05, current: 16, start: 'A storm sweeps through the pool and stirs up food.', end: 'The storm has passed.' },
  bloom: { food: 1.8, burn: 1, current: 0, start: 'A plankton bloom turns the water green.', end: 'The plankton bloom fades.' },
  redtide: { food: 0.8, burn: 1.25, current: 0, start: 'A red tide drifts in. Everyone burns energy faster.', end: 'The red tide clears.' },
};
export const isWeather = (kind) => Object.hasOwn(WEATHER, kind);

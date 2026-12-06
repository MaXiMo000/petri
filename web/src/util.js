export const TAU = Math.PI * 2;

export const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// Cheap bell curve in roughly [-1.5, 1.5].
export const gauss = () => Math.random() + Math.random() + Math.random() - 1.5;

// "a", "a and b", "a, b and c".
export const andList = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] ?? '');

export function angleDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
}

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Keep in sync with the stacked-layout media queries in styles/*.css.
export const stacked = matchMedia('(max-width: 560px), (max-width: 860px) and (orientation: portrait)');
// Keep in sync with the full-screen designer media query in styles/designer.css.
export const fullScreenDialog = matchMedia('(max-width: 560px), (max-height: 560px)');

const start = performance.now();
// Seconds since the page loaded; small numbers keep shader float precision.
export const clock = () => (performance.now() - start) / 1000;

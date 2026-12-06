// Browser-only shared state: media queries and the page clock.

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Keep in sync with the stacked-layout media queries in styles/*.css.
export const stacked = matchMedia('(max-width: 560px), (max-width: 860px) and (orientation: portrait)');
// Keep in sync with the full-screen designer media query in styles/designer.css.
export const fullScreenDialog = matchMedia('(max-width: 560px), (max-height: 560px)');

const start = performance.now();
// Seconds since the page loaded; small numbers keep shader float precision.
export const clock = () => (performance.now() - start) / 1000;

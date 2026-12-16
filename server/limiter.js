/**
 * Counts requests per network in fixed windows. hit(network) is false once a network has used
 * its share of the current window. Counts are dropped wholesale when a window ends.
 */
export function createLimiter({ limit, windowMs }) {
  let counts = new Map(), started = -Infinity;

  return function hit(network, now = Date.now()) {
    if (now - started >= windowMs) {
      counts = new Map();
      started = now;
    }
    const n = (counts.get(network) ?? 0) + 1;
    counts.set(network, n);
    return n <= limit;
  };
}

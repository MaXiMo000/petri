/**
 * Counts requests per address in fixed windows. hit(address) is false once an address has used
 * its share of the current window. Counts are dropped wholesale when a window ends.
 */
export function createLimiter({ limit, windowMs }) {
  let counts = new Map(), started = -Infinity;

  return function hit(address, now = Date.now()) {
    if (now - started >= windowMs) {
      counts = new Map();
      started = now;
    }
    const n = (counts.get(address) ?? 0) + 1;
    counts.set(address, n);
    return n <= limit;
  };
}

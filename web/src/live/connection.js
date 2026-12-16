import { load, save } from '../storage.js';

const KEY = 'petri.key';
const IDLE_CLOSE = 60_000; // ms a hidden tab keeps its live stream before letting it go
const RETRY = 10_000;      // ms before trying again after the server turned the stream away

export const isVisitorKey = (k) => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);

// A random key that identifies this browser to the server, so its names and treats stay its own.
function visitorKey() {
  const saved = load(KEY);
  if (isVisitorKey(saved)) return saved;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  save(KEY, key);
  return key;
}

/**
 * The link to the shared pool: the live stream and the JSON API. onInit(msg, fresh) gets the whole
 * pool; fresh is true on page load and when a hidden tab comes back, false after a dropped
 * connection reconnects by itself. onStatus receives 'connecting', 'waking' (with how far a
 * restarted pool has caught up, 0 to 1), 'live', 'reconnecting' or 'offline'. A hidden tab lets
 * the stream go after a minute and picks it up again when it is shown.
 */
export function createConnection({ onInit, onTick, onStatus }) {
  const key = visitorKey();
  let source = null, idle = 0, retry = 0, fresh = true;

  function open() {
    if (source) return;
    onStatus('connecting');
    fresh = true;
    source = new EventSource('/api/stream');
    source.addEventListener('init', (e) => {
      onStatus('live');
      onInit(JSON.parse(e.data), fresh);
      fresh = false;
    });
    source.addEventListener('tick', (e) => onTick(JSON.parse(e.data)));
    source.addEventListener('wait', (e) => onStatus('waking', JSON.parse(e.data).p));
    // The browser retries a dropped stream by itself, but gives up if the server refused it.
    source.addEventListener('error', () => {
      if (source?.readyState !== EventSource.CLOSED) {
        onStatus('reconnecting');
        return;
      }
      onStatus('offline');
      close();
      retry = setTimeout(open, RETRY);
    });
  }

  function close() {
    clearTimeout(retry);
    source?.close();
    source = null;
  }

  document.addEventListener('visibilitychange', () => {
    clearTimeout(idle);
    if (document.hidden) idle = setTimeout(close, IDLE_CLOSE);
    else open();
  });

  // Calls the API, as this browser or as another visitor key (asKey). Resolves to { ok, data }
  // or { ok: false, error } with a message to show.
  async function call(path, body, asKey = key) {
    try {
      const res = await fetch(path, body === undefined
        ? { headers: { 'X-Petri-Key': asKey } }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Petri-Key': asKey }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, data } : { ok: false, error: data.error ?? 'Something went wrong. Try again.' };
    } catch {
      return { ok: false, error: 'Could not reach the pool. Check your connection and try again.' };
    }
  }

  open();
  // adopt() makes another visitor key this browser's own from the next page load.
  return { call, key, adopt: (newKey) => save(KEY, newKey) };
}

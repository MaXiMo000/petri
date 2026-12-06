// Small JSON store in localStorage. Storage can be missing, full or blocked (private browsing);
// then nothing is kept between visits and the page carries on.

// The designer name this browser used last.
export const NAME_KEY = 'petri.name';

export function load(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Nothing to do: the pool still runs, it just will not be remembered.
  }
}

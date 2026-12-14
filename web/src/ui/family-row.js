import { plural } from '../util.js';
import { colorIndex } from '../sim/genome.js';
import { binomial } from '../sim/names.js';
import { PALETTE } from '../render/creature.js';
import { el } from './dom.js';

// One line about a family record from the server: alive now, or when it died out.
export function familyStatus(r) {
  if (r.alive > 0) return `${r.alive} alive, generation ${r.gen}`;
  return r.endDay === null || r.endDay === undefined
    ? `Gone, after ${plural(r.gen, 'generation')}`
    : `Died out on day ${r.endDay} after ${plural(r.gen, 'generation')}`;
}

/**
 * A family as a row: color dot, Latin name and a meta line. With onClick the row is a button.
 * Returns { li, button, meta } so callers can update the meta line in place.
 */
export function familyRow(fam, onClick) {
  const button = el(onClick ? 'button' : 'div', 'fam');
  if (onClick) {
    button.type = 'button';
    button.addEventListener('click', onClick);
  }
  const dot = el('span', 'fam-dot');
  dot.setAttribute('aria-hidden', 'true');
  dot.style.setProperty('--dot', `rgb(${PALETTE[colorIndex(fam)].rgb.join(',')})`);
  const meta = el('span', 'fam-meta');
  const text = el('span', 'fam-text');
  text.append(el('i', 'fam-name', binomial(fam)), meta);
  button.append(dot, text);
  const li = el('li');
  li.append(button);
  return { li, button, meta };
}

/**
 * A "Bring back" button beside the row of a family that died out. onReturn(id) resolves to
 * { ok } or { ok: false, error }, and the error is shown under the row.
 */
export function addReturn(li, id, onReturn) {
  const button = el('button', 'link fam-return', 'Bring back'), note = el('p', 'fam-note');
  button.type = 'button';
  note.setAttribute('role', 'status');
  button.addEventListener('click', async () => {
    button.disabled = true;
    const res = await onReturn(id);
    button.disabled = false;
    note.textContent = res.ok ? '' : res.error;
  });
  li.classList.add('has-return');
  li.append(button, note);
  return button;
}

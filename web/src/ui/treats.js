import { TREATS, untilNextTreatDay } from '../sim/treats.js';
import { createSheet } from './sheet.js';

function countdown(ms) {
  const mins = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

/**
 * Today's treats: a dialog to pick one, and what is left. The server keeps the count; this shows
 * its last answer. onChoose(id) runs when a treat is picked.
 */
export function createTreats({ dialog, openButton, badge, call, onChoose }) {
  createSheet(dialog);
  const buttons = [...dialog.querySelectorAll('[data-treat]')];
  const resetText = dialog.querySelector('.treats-reset');
  let left = Object.fromEntries(Object.entries(TREATS).map(([id, t]) => [id, t.perDay]));
  let resetAt = Date.now() + untilNextTreatDay(), clock = 0;

  function refresh() {
    let total = 0;
    for (const b of buttons) {
      const n = left[b.dataset.treat];
      total += n;
      b.disabled = n === 0;
      b.querySelector('.treat-left').textContent = n ? `${n} left` : 'Used today';
    }
    badge.textContent = String(total);
    openButton.setAttribute('aria-label', `Feed the pool, ${total} treat${total === 1 ? '' : 's'} left today`);
    resetText.textContent = `New treats in ${countdown(resetAt - Date.now())}.`;
  }

  function set(treats) {
    for (const id in TREATS) if (Number.isInteger(treats?.[id])) left[id] = Math.max(0, treats[id]);
    refresh();
  }

  async function sync() {
    const res = await call('/api/me');
    if (!res.ok) return;
    resetAt = Date.now() + res.data.resetIn;
    set(res.data.treats);
  }

  for (const b of buttons) {
    b.addEventListener('click', () => {
      const id = b.dataset.treat;
      if (!left[id]) return;
      dialog.close();
      onChoose(id);
    });
  }

  refresh();
  sync();
  return {
    open() { refresh(); sync(); dialog.showModal(); },
    // Counts a treat as spent straight away; the server's answer then corrects it with set() or sync().
    spend(id) { left[id] = Math.max(0, left[id] - 1); refresh(); },
    set,
    sync,
    // "the golden krill" or "some golden krill", for sentences about a treat.
    named: (id, article) => TREATS[id][article],
    tick(dt) {
      clock -= dt;
      if (clock > 0) return;
      clock = 20;
      if (Date.now() >= resetAt) sync();
      else refresh();
    },
  };
}

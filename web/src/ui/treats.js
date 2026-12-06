import { clamp } from '../util.js';
import { load, save } from '../storage.js';
import { createSheet } from './sheet.js';

const KEY = 'petri.treats';
// How many of each treat you get every day, and how sentences name them.
const TREATS = {
  bloom: { perDay: 3, the: 'the plankton bloom', a: 'a plankton bloom' },
  krill: { perDay: 2, the: 'the golden krill', a: 'some golden krill' },
  pearl: { perDay: 1, the: 'the moon pearl', a: 'a moon pearl' },
};

// Today's date in the visitor's own time zone, so treats come back at their midnight.
const today = () => new Date().toLocaleDateString('en-CA');

function untilMidnight() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next - now) / 60000)), h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

/**
 * Today's treats: a dialog to pick one, and a count of what is left. onChoose(id) runs when
 * a treat is picked; call use(id) once it has actually been dropped.
 */
export function createTreats({ dialog, openButton, badge, onChoose }) {
  createSheet(dialog);
  const buttons = [...dialog.querySelectorAll('[data-treat]')];
  const resetText = dialog.querySelector('.treats-reset');
  let used = read(), clock = 0;

  function read() {
    const saved = load(KEY), fresh = { day: today(), bloom: 0, krill: 0, pearl: 0 };
    if (!saved || saved.day !== fresh.day) return fresh;
    for (const id in TREATS) fresh[id] = Number.isInteger(saved[id]) ? clamp(saved[id], 0, TREATS[id].perDay) : 0;
    return fresh;
  }

  const left = (id) => TREATS[id].perDay - used[id];

  function refresh() {
    if (used.day !== today()) used = read(); // midnight passed while the page was open
    let total = 0;
    for (const b of buttons) {
      const n = left(b.dataset.treat);
      total += n;
      b.disabled = n === 0;
      b.querySelector('.treat-left').textContent = n ? `${n} left` : 'Used today';
    }
    badge.textContent = String(total);
    openButton.setAttribute('aria-label', `Feed the pool, ${total} treat${total === 1 ? '' : 's'} left today`);
    resetText.textContent = `New treats in ${untilMidnight()}.`;
  }

  function use(id) {
    used[id] = Math.min(TREATS[id].perDay, used[id] + 1);
    save(KEY, used);
    refresh();
  }

  for (const b of buttons) {
    b.addEventListener('click', () => {
      const id = b.dataset.treat;
      if (!left(id)) return;
      dialog.close();
      onChoose(id);
    });
  }

  refresh();
  return {
    open() { refresh(); dialog.showModal(); },
    use,
    // "the golden krill" or "some golden krill", for sentences about a treat.
    named: (id, article) => TREATS[id][article],
    tick(dt) {
      clock -= dt;
      if (clock > 0) return;
      clock = 20;
      refresh();
    },
  };
}

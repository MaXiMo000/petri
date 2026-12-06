import { plural } from '../util.js';
import { traitById } from '../sim/traits.js';
import { cleanName } from '../sim/names.js';
import { createSheet } from './sheet.js';
import { el } from './dom.js';
import { familyRow, familyStatus } from './family-row.js';

/**
 * A designer's public page: when they started, their totals, the rare traits their families
 * bred and every family they released. Living families can be watched from here.
 */
export function createProfile({ dialog, call, onWatchFamily }) {
  createSheet(dialog);
  const title = dialog.querySelector('#profile-title'), summary = dialog.querySelector('.profile-summary');
  const traits = dialog.querySelector('.profile-traits'), list = dialog.querySelector('.profile-list');
  const familiesTitle = dialog.querySelector('.profile-families-title');
  let asked = 0;

  async function open(by) {
    const handle = cleanName(by), ask = ++asked;
    title.textContent = `@${handle}`;
    summary.textContent = 'Looking through the records…';
    traits.hidden = familiesTitle.hidden = true;
    list.replaceChildren();
    if (!dialog.open) dialog.showModal();
    const res = await call(`/api/designers/${handle}`);
    if (ask !== asked) return; // another page was opened meanwhile
    if (!res.ok) {
      summary.textContent = res.error;
      return;
    }
    const d = res.data;
    summary.textContent = `Designing here since day ${d.since}. ${plural(d.count, 'family', 'families')}, ${plural(d.births, 'birth')} in all, and a longest line of ${plural(d.best, 'generation')}.`;
    traits.hidden = !d.traits.length;
    traits.replaceChildren(el('span', 'profile-traits-label', 'Rare traits bred'), ...d.traits.map((id) => {
      const t = traitById(id);
      return el('span', `tier tier-${t.tier}`, t.name);
    }));
    familiesTitle.hidden = false;
    list.replaceChildren(...d.families.map((r) => {
      const row = familyRow(r, r.alive > 0 ? () => onWatchFamily(r.id) : null);
      row.meta.textContent = familyStatus(r);
      return row.li;
    }));
  }

  return { open };
}

import { plural } from '../util.js';
import { traitById } from '../sim/traits.js';
import { BADGES } from '../sim/badges.js';
import { cleanName } from '../sim/names.js';
import { createSheet } from './sheet.js';
import { el } from './dom.js';
import { familyRow, familyStatus, addReturn } from './family-row.js';
import { shareLink } from './share.js';

/**
 * A designer's public page: when they started, their totals, the badges their families earned,
 * the rare traits they bred and every family they released. Living families can be watched from here.
 * ownName() is the name this browser designs under; its own page offers onKey
 * and, for families that died out, onReturn(id).
 */
export function createProfile({ dialog, call, onWatchFamily, ownName, onKey, onReturn }) {
  createSheet(dialog);
  const title = dialog.querySelector('#profile-title'), summary = dialog.querySelector('.profile-summary');
  const traits = dialog.querySelector('.profile-traits'), badges = dialog.querySelector('.profile-badges'), list = dialog.querySelector('.profile-list');
  const familiesTitle = dialog.querySelector('.profile-families-title');
  const actions = dialog.querySelector('.profile-actions'), share = actions.querySelector('.profile-share'), key = actions.querySelector('.profile-key');
  let asked = 0, shown = '';
  share.addEventListener('click', () => shareLink(share, `${location.origin}/#@${shown}`, `@${shown} in Petri`));
  key.addEventListener('click', onKey);

  async function open(by) {
    const handle = cleanName(by), ask = ++asked;
    shown = handle;
    title.textContent = `@${handle}`;
    key.hidden = handle !== ownName();
    summary.textContent = 'Looking through the records…';
    traits.hidden = badges.hidden = familiesTitle.hidden = actions.hidden = true;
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
    const earned = BADGES.filter((b) => d.badges?.includes(b.id));
    badges.hidden = !earned.length;
    badges.replaceChildren(...earned.map((b) => el('li', 'badge', b.name)));
    traits.hidden = !d.traits.length;
    traits.replaceChildren(el('span', 'profile-traits-label', 'Rare traits bred'), ...d.traits.map((id) => {
      const t = traitById(id);
      return el('span', `tier tier-${t.tier}`, t.name);
    }));
    familiesTitle.hidden = actions.hidden = false;
    list.replaceChildren(...d.families.map((r) => {
      const row = familyRow(r, r.alive > 0 ? () => onWatchFamily(r.id) : null);
      row.meta.textContent = familyStatus(r);
      if (r.canReturn && handle === ownName()) addReturn(row.li, r.id, onReturn);
      return row.li;
    }));
  }

  return { open };
}

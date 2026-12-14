import { plural } from '../util.js';
import { traitById } from '../sim/traits.js';
import { WILD, binomial } from '../sim/names.js';
import { createSheet } from './sheet.js';
import { el } from './dom.js';
import { familyRow } from './family-row.js';


const EMPTY = {
  biggest: 'The pool is empty right now.',
  longest: 'No designed families yet. Release one and its line starts here.',
  designers: 'Nobody has designed a creature yet.',
  rare: 'No rare births yet. A moon pearl helps.',
};

function withMeta(row, ...parts) {
  row.meta.append(...parts);
  return row.li;
}

// A designer as a row: their initial, handle and totals. Opens their page.
function designerRow(d, onProfile) {
  const button = el('button', 'fam');
  button.type = 'button';
  button.addEventListener('click', () => onProfile(d.by));
  const text = el('span', 'fam-text');
  text.append(el('span', 'fam-name fam-handle', d.by), el('span', 'fam-meta', `${plural(d.families, 'family', 'families')}, ${plural(d.births, 'birth')}`));
  button.append(el('span', 'fam-avatar', d.by.slice(1, 2).toUpperCase()), text);
  const li = el('li');
  li.append(button);
  return li;
}

// A rare birth: the trait as a badge, then which family and when.
function rareRow(x) {
  const trait = traitById(x.trait);
  const row = el('div', 'fam');
  const text = el('span', 'fam-text');
  const meta = el('span', 'fam-meta');
  meta.append(el('i', '', binomial(x)), `, day ${x.day}${x.by === WILD ? ', wild' : `, by ${x.by}`}`);
  text.append(el('span', 'fam-name fam-trait', trait.name), meta);
  row.append(el('span', `tier tier-${trait.tier}`, trait.tier === 'mythic' ? 'Mythic' : 'Rare'), text);
  const li = el('li');
  li.append(row);
  return li;
}

/**
 * Pool records: the biggest families now, the longest lines ever, the top designers and the
 * latest rare births. onBoard(data) also gets each fetched board. refresh() fetches it without
 * opening. Designers and lines open a designer's page; living families can be watched.
 */
export function createRecords({ dialog, openButton, call, onProfile, onWatchFamily, onBoard, onOpen }) {
  createSheet(dialog);
  const lists = Object.fromEntries([...dialog.querySelectorAll('[data-list]')].map((l) => [l.dataset.list, l]));
  const intro = dialog.querySelector('.records-intro');

  const rows = {
    biggest: (f) => withMeta(familyRow(f, () => onWatchFamily(f.id)), `${f.alive} alive, generation ${f.gen}, ${f.by === WILD ? 'wild' : `by ${f.by}`}`),
    longest: (r) => withMeta(familyRow(r, () => onProfile(r.by)), `${plural(r.gen, 'generation')}, by ${r.by}${r.alive ? ', still alive' : ''}`),
    designers: (d) => designerRow(d, onProfile),
    rare: rareRow,
  };

  async function refresh() {
    const res = await call('/api/records');
    if (!res.ok) {
      intro.textContent = res.error;
      return;
    }
    onBoard(res.data);
    intro.textContent = `World day ${res.data.day}. Everyone shares this pool. These are its biggest families and longest lines so far.`;
    for (const [key, list] of Object.entries(lists)) {
      const items = res.data[key];
      list.replaceChildren(...(items.length ? items.map(rows[key]) : [el('li', 'rec-empty', EMPTY[key])]));
    }
  }

  function open() {
    dialog.showModal();
    refresh();
    onOpen();
  }
  openButton.addEventListener('click', open);

  return { open, refresh };
}

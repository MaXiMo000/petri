import { colorIndex } from '../sim/genome.js';
import { binomial } from '../sim/names.js';
import { PALETTE } from '../render/creature.js';
import { el, setText } from './dom.js';

const SHOWN = 4;

/** "Your families" in the side panel: the families you designed, newest first, each a way to watch it. */
export function createFamilies({ root, list, world, onWatch }) {
  const rows = new Map(); // family -> its row
  let clock = 0;

  // The family's youngest generation is where its story is going.
  function youngest(fam) {
    let best = null;
    for (const c of world.creatures) if (c.fam === fam && (!best || c.generation > best.generation)) best = c;
    return best;
  }

  function row(fam) {
    const button = el('button', 'fam');
    button.type = 'button';
    const dot = el('span', 'fam-dot');
    dot.setAttribute('aria-hidden', 'true');
    dot.style.setProperty('--dot', `rgb(${PALETTE[colorIndex(fam.base)].rgb.join(',')})`);
    const text = el('span', 'fam-text');
    const meta = el('span', 'fam-meta');
    text.append(el('i', 'fam-name', binomial(fam)), meta);
    button.append(dot, text);
    button.addEventListener('click', () => {
      const c = youngest(fam);
      if (c) onWatch(c);
    });
    const li = el('li');
    li.append(button);
    return { li, button, meta };
  }

  function tick(dt) {
    clock -= dt;
    if (clock > 0) return;
    clock = 1;
    const mine = world.families.filter((f) => f.mine).slice(-SHOWN).reverse();
    root.hidden = mine.length === 0;
    if (mine.length !== rows.size || mine.some((f) => !rows.has(f))) {
      for (const f of rows.keys()) if (!mine.includes(f)) rows.delete(f);
      for (const f of mine) if (!rows.has(f)) rows.set(f, row(f));
      list.replaceChildren(...mine.map((f) => rows.get(f).li));
    }
    for (const f of mine) {
      const r = rows.get(f);
      const text = f.alive
        ? `${f.alive} alive, generation ${f.gen}`
        : `Died out after ${f.gen} generation${f.gen === 1 ? '' : 's'}`;
      setText(r.meta, text);
      r.button.disabled = !f.alive;
    }
  }

  return { tick };
}

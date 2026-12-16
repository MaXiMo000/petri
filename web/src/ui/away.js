import { plural } from '../util.js';
import { createSheet } from './sheet.js';
import { el } from './dom.js';
import { familyRow, familyStatus, addReturn } from './family-row.js';

/**
 * "While you were away": each of your families with news since this browser last saw it, its
 * births and the moments of its story from then on. show(news) (see mine.news) fills the sheet
 * and reveals openButton for the rest of the visit; open() shows it. A living family can be
 * watched from here and one that died out brought back.
 */
export function createAway({ dialog, openButton, onWatchFamily, onReturn }) {
  createSheet(dialog);
  const list = dialog.querySelector('.away-list');
  const open = () => dialog.showModal();
  openButton.addEventListener('click', open);

  function show(news) {
    list.replaceChildren(...news.map(({ rec, births, moments }) => {
      const watch = rec.alive > 0 ? () => { dialog.close(); onWatchFamily(rec.id); } : null;
      const { li, meta } = familyRow(rec, watch);
      meta.textContent = births ? `${plural(births, 'birth')} since you last looked. ${familyStatus(rec)}` : familyStatus(rec);
      if (rec.canReturn) {
        const back = addReturn(li, rec.id, async (id) => {
          const res = await onReturn(id);
          if (res.ok) {
            back.hidden = true;
            meta.textContent = 'Brought back to the pool.';
          }
          return res;
        });
      }
      if (moments.length) {
        const story = el('ol', 'story-list away-story');
        story.append(...moments.map((m) => {
          const item = el('li');
          item.append(el('time', '', `Day ${m.day}`), m.text);
          return item;
        }));
        li.append(story);
      }
      return li;
    }));
    openButton.hidden = !news.length;
  }

  return { show, open };
}

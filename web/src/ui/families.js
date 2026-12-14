import { plural } from '../util.js';
import { binomial } from '../sim/names.js';
import { setText } from './dom.js';
import { familyRow, familyStatus, addReturn } from './family-row.js';

const SHOWN = 4;

/**
 * "Your families" in the side panel: the families this browser released, newest first. Living
 * ones come from the live pool; the rest from the server's records. refresh(report) runs whenever
 * the live stream connects; with report it tells onAway what happened since the last visit.
 * onReturn(id) brings back a family that died out.
 */
export function createFamilies({ root, list, mine, pool, call, onWatch, onAway, onReturn }) {
  const rows = new Map(); // family id -> its row
  const records = new Map();
  let clock = 0;

  function status(r) {
    const live = pool.family(r.id);
    if (live) return { text: `${live.alive} alive, generation ${live.gen}`, alive: true, canReturn: false };
    const rec = records.get(r.id);
    return { text: rec ? familyStatus({ ...rec, alive: 0 }) : 'Not in the pool now', alive: false, canReturn: !!rec?.canReturn };
  }

  function render() {
    const shown = mine.list().slice(0, SHOWN);
    root.hidden = shown.length === 0;
    if (shown.length !== rows.size || shown.some((r) => !rows.has(r.id))) {
      rows.clear();
      for (const r of shown) {
        const row = familyRow(r, () => { const c = pool.youngest(r.id); if (c) onWatch(c); });
        row.back = addReturn(row.li, r.id, onReturn);
        rows.set(r.id, row);
      }
      list.replaceChildren(...shown.map((r) => rows.get(r.id).li));
    }
    for (const r of shown) {
      const row = rows.get(r.id), s = status(r);
      setText(row.meta, s.text);
      row.button.disabled = !s.alive;
      row.back.hidden = !s.canReturn;
    }
  }

  // Fetches the records of your families. With report, says what changed since they were last seen.
  async function refresh(report) {
    const ids = mine.list().map((r) => r.id);
    if (!ids.length) return;
    const res = await call(`/api/families?ids=${ids.join(',')}`);
    if (!res.ok) return;
    let best = null, lost = null;
    for (const rec of res.data.families) {
      records.set(rec.id, rec);
      const known = mine.list().find((r) => r.id === rec.id), gone = rec.alive === 0;
      const grew = known.births === undefined ? 0 : rec.births - known.births;
      if (grew > 0 && (!best || grew > best.grew)) best = { rec, grew };
      if (gone && known.gone === false && !lost) lost = rec;
      mine.seen(rec.id, rec.births, gone);
    }
    if (report && best) onAway(['While you were away, your ', { i: binomial(best.rec) }, ` family had ${plural(best.grew, 'birth')}.`]);
    else if (report && lost) onAway(['While you were away, your ', { i: binomial(lost) }, ' family died out.']);
    render();
  }

  return {
    refresh,
    tick(dt) {
      clock -= dt;
      if (clock > 0) return;
      clock = 1;
      render();
    },
  };
}

import { reduceMotion } from '../util.js';

const PRIORITY = { birth: 0, death: 1, release: 2, extinct: 3 };
const SHOW_FOR = 4.5; // seconds each event stays before the next one replaces it

/** Live population line in the side panel and the latest-event chip over the pool. */
export function createHud({ stats, event, world, view }) {
  let pending = null, pendingPriority = -1, eventClock = 0, statsClock = 0;

  // Keep the most interesting event since the last one shown; your own family always wins.
  function onEvent(e) {
    let priority = PRIORITY[e.kind];
    if (view.selected && e.fam === view.selected.fam) priority += 2;
    if (e.fam.mine) { priority += 4; eventClock = 0; }
    if (priority >= pendingPriority) { pending = e.parts; pendingPriority = priority; }
  }

  function showEvent(parts) {
    event.replaceChildren(...parts.map((p) => (typeof p === 'string' ? p : Object.assign(document.createElement('i'), { textContent: p.i }))));
    event.hidden = false;
    if (!reduceMotion.matches) {
      event.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  function tick(dt) {
    eventClock -= dt;
    if (eventClock <= 0 && pending) {
      showEvent(pending);
      pending = null;
      pendingPriority = -1;
      eventClock = SHOW_FOR;
    }
    statsClock -= dt;
    if (statsClock <= 0) {
      statsClock = 0.5;
      const text = `${world.creatures.length} creatures alive from ${world.livingFamilies()} families. World day ${world.day()}.`;
      if (stats.textContent !== text) stats.textContent = text;
    }
  }

  return { onEvent, tick };
}

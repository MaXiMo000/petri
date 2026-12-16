import { plural } from '../util.js';
import { reduceMotion } from '../media.js';
import { TIER_NAMES } from '../sim/traits.js';
import { darkness } from '../sim/world.js';
import { el } from './dom.js';

// Higher wins the event chip. Births use their trait's tier when they gained one. Notices are
// answers to something you did (a treat or release that did not go through) and always show.
const PRIORITY = { birth: 0, death: 1, dawn: 1, calm: 1, hunt: 2, night: 5, weather: 6, release: 2, return: 3, drop: 2, pearl: 3, extinct: 3, uncommon: 4, hybrid: 6, rare: 7, treat: 8, away: 8, mythic: 9, notice: 10 };
const SHOW_FOR = 4.5; // seconds each event stays before the next one replaces it
const WATCHABLE = new Set(['uncommon', 'rare', 'mythic', 'pearl', 'release', 'return', 'hybrid']);

// An event's text: strings, { i } for italic names and { tier } for a rarity badge.
function part(p) {
  if (typeof p === 'string') return p;
  return p.i ? el('i', '', p.i) : el('span', `tier tier-${p.tier}`, TIER_NAMES[p.tier]);
}

/** Live population line in the side panel and the latest-event chip over the pool. */
export function createHud({ stats, event, world, view, onWatch }) {
  let pending = null, pendingPriority = -1, shownPriority = -1, eventClock = 0, statsClock = 0;

  // Keep the most interesting event since the last one shown. Your own family, your actions
  // and rare births show straight away, unless something more important is on screen.
  function onEvent(e) {
    const kind = e.tier ?? e.kind;
    let priority = PRIORITY[kind];
    if (view.selected && e.fam === view.selected.fam) priority += 2;
    if (e.fam?.mine) priority += 4;
    if ((e.fam?.mine || priority >= PRIORITY.rare) && priority >= shownPriority) eventClock = 0;
    if (priority >= pendingPriority) { pending = e; pendingPriority = priority; }
  }

  // e.action ({ label, run }) adds a button after the text; news of a creature worth seeing gets a Watch button.
  function showEvent(e) {
    const nodes = e.parts.map(part);
    const action = e.action ?? (e.creature && WATCHABLE.has(e.tier ?? e.kind) ? { label: 'Watch', run: () => onWatch(e.creature) } : null);
    if (action) {
      const button = el('button', 'link', action.label);
      button.type = 'button';
      button.addEventListener('click', action.run);
      nodes.push(' ', button);
    }
    event.replaceChildren(...nodes);
    event.hidden = false;
    if (!reduceMotion.matches) {
      event.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  function tick(dt) {
    eventClock -= dt;
    if (eventClock <= 0 && pending) {
      showEvent(pending);
      shownPriority = pendingPriority;
      pending = null;
      pendingPriority = -1;
      eventClock = SHOW_FOR;
    }
    statsClock -= dt;
    if (statsClock <= 0 && world.ready()) {
      statsClock = 0.5;
      const watching = world.watching();
      const text = `${plural(world.creatures.length, 'creature')} from ${plural(world.livingFamilies(), 'family', 'families')}, ${watching > 1 ? `${plural(watching, 'person', 'people')} watching` : 'only you watching'}. World day ${world.day()}${darkness(world.time()) >= 0.5 ? ', night' : ''}.`;
      if (stats.textContent !== text) stats.textContent = text;
    }
  }

  return { onEvent, tick };
}

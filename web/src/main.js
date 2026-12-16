import { pick, rand, andList } from './util.js';
import { reduceMotion, stacked, fullScreenDialog } from './media.js';
import { createConnection } from './live/connection.js';
import { createMirror } from './live/mirror.js';
import { createMine } from './live/mine.js';
import { createScene } from './render/scene.js';
import { createCard } from './ui/card.js';
import { createDesigner } from './ui/designer.js';
import { createHud } from './ui/hud.js';
import { createFamilies } from './ui/families.js';
import { createTreats } from './ui/treats.js';
import { createGuide } from './ui/guide.js';
import { createRecords } from './ui/records.js';
import { createChallenge } from './ui/challenge.js';
import { createHistoryChart } from './ui/history-chart.js';
import { createProfile } from './ui/profile.js';
import { createKeySheet } from './ui/key.js';
import { createAway } from './ui/away.js';
import { createPoolGestures } from './ui/pool-gestures.js';
import { load, NAME_KEY } from './storage.js';
import { createSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const pool = $('pool'), canvas = $('pool-creatures'), pickButton = $('pick');
const verb = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
const STATUS = {
  connecting: 'Joining the pool…',
  waking: (done) => `The pool is catching up on the time it was offline… ${Math.round(done * 100)}%`,
  reconnecting: 'Lost the connection to the pool. Reconnecting…',
  offline: 'The pool cannot be reached right now. Trying again soon.',
};
const BOARD_EVERY = 300_000; // ms between checks on who leads the weekly challenge
const OWN_DROP = 10_000; // ms during which a broadcast drop near your own click is taken to be yours

// Shared selection state: which creature is being watched and whether the camera follows it.
const view = { selected: null, following: false };

const mine = createMine();
let hud = null, scene = null, sound = null, families = null, pendingWatch = 0, routed = false;
const myDrops = [];

// A treat landing or a creature arriving: rings on the water and, with sound on, bubbles.
function splash(x, y, strength) {
  scene.ripple(x, y, strength);
  sound.splash();
}

// News from the shared pool. Your own treat drops were already shown when you made them.
function onPoolEvent(e) {
  if (e.kind === 'drop' && e.at) {
    const [x, y] = e.at, now = Date.now();
    if (myDrops.some((d) => now - d.t < OWN_DROP && Math.hypot(d.x - x, d.y - y) < 3)) return;
    splash(x, y, 0.9);
  }
  if ((e.kind === 'release' || e.kind === 'return') && e.creature) splash(e.creature.spine[0].x, e.creature.spine[0].y, 1);
  hud.onEvent(e);
}

const world = createMirror({ isMine: (id) => mine.has(id), onEvent: (e) => onPoolEvent(e) });
const connection = createConnection({
  onInit(msg, fresh) {
    world.init(msg);
    families.refresh(fresh);
    if (!routed) {
      routed = true;
      route();
    }
  },
  onTick: (msg) => world.tick(msg),
  onStatus(status, done) {
    const text = STATUS[status];
    $('status').hidden = status === 'live';
    $('status').textContent = typeof text === 'function' ? text(done) : text ?? '';
  },
});
const call = connection.call;
const ownName = () => { const name = load(NAME_KEY); return typeof name === 'string' ? name : ''; };

hud = createHud({ stats: $('stats'), event: $('event'), world, view, onWatch: watch });
scene = createScene({ world, view, container: pool, canvas, waterCanvas: $('pool-water') });
sound = createSound({ world, button: $('sound'), state: $('sound-state') });
const gestures = createPoolGestures({ canvas, scene });
const keySheet = createKeySheet({ dialog: $('key'), connection, mine });
const profile = createProfile({ dialog: $('profile'), call, onWatchFamily: watchFamily, ownName, onKey: () => keySheet.open(), onReturn: bringBack });
const guide = createGuide({
  dialog: $('guide'), openButton: $('guide-open'), count: $('guide-count'),
  loadFirsts: async () => { const res = await call('/api/records'); return res.ok ? res.data.firsts : null; },
});
const challenge = createChallenge({ button: $('challenge-open'), section: $('challenge'), onProfile: (by) => profile.open(by) });
const historyChart = createHistoryChart({ root: $('history'), call, isMine: (id) => mine.has(id) });
const records = createRecords({
  dialog: $('records'), openButton: $('records-open'), call, onProfile: (by) => profile.open(by), onWatchFamily: watchFamily,
  onBoard: (board) => challenge.show(board.challenge), onOpen: () => historyChart.load(),
});
$('challenge-open').addEventListener('click', () => records.open());
records.refresh();
setInterval(() => { if (!document.hidden) records.refresh(); }, BOARD_EVERY);
const card = createCard({
  root: $('card'), view, world, scene, returnFocus: pickButton,
  async loadFamily(id) {
    const res = await connection.call(`/api/families?ids=${id}`);
    return res.ok ? res.data.families[0] ?? null : null;
  },
  onOpen(c) {
    const fresh = guide.spot(c.g.traits);
    return fresh.length ? `New in your field guide: ${andList(fresh)}.` : '';
  },
  onProfile: (by) => profile.open(by),
  onDesign: (g) => designer.open(g),
});
const away = createAway({ dialog: $('away'), openButton: $('away-open'), onWatchFamily: watchFamily, onReturn: bringBack });
families = createFamilies({
  root: $('mine'), list: $('mine-list'), mine, pool: world, call, onWatch: watch,
  onAway(parts, news) {
    away.show(news);
    hud.onEvent({ kind: 'away', parts, action: { label: 'See what happened', run: away.open } });
  },
  onReturn: bringBack,
});
const treats = createTreats({ dialog: $('treats'), openButton: $('feed'), badge: $('feed-count'), call, onChoose: startDrop });
const designer = createDesigner({
  dialog: $('designer'),
  swimming: (form) => world.creatures.filter((c) => c.g.form === form).length,
  async onRelease(genome, handle, genus) {
    const res = await call('/api/release', { genome, handle, genus });
    if (res.ok) {
      claim(res.data);
      showMyPage();
    }
    return res;
  },
});

// Marks a family this browser just released or brought back as its own, and watches it arrive.
function claim({ family, creature, genus, species, hue }) {
  mine.add({ id: family, genus, species, hue }, world.day());
  world.claim(family);
  pendingWatch = creature;
}

async function bringBack(id) {
  const res = await call('/api/return', { family: id });
  if (res.ok) {
    claim(res.data);
    families.refresh(false);
  }
  return res;
}

// On phones the pool sits above the panel, so bring it into view before showing something in it.
function showPool() {
  if (stacked.matches) pool.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

function watch(c) {
  if (dropping) endDrop();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  card.open(c, true);
  showPool();
}

// Watches a family's youngest member, from the records, a designer's page or a shared link.
function watchFamily(id) {
  const c = world.youngest(id);
  if (c) watch(c);
  else hud.onEvent({ kind: 'notice', parts: ['That family is no longer in the pool.'] });
}

// Shared links: #@name opens a designer's page and #f12 follows family 12. The hash is cleared
// once handled, so opening the same link again works and reloading does not repeat it.
function route() {
  const hash = location.hash.slice(1);
  if (!hash) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (hash.startsWith('@')) profile.open(hash.slice(1));
  else if (/^f\d{1,9}$/.test(hash)) watchFamily(Number(hash.slice(1)));
}
addEventListener('hashchange', () => { if (routed) route(); });

// The link to your own designer page appears once you have a name.
function showMyPage() {
  $('my-page').hidden = !ownName();
}
$('my-page').addEventListener('click', () => profile.open(ownName()));
for (const button of document.querySelectorAll('.key-open')) button.addEventListener('click', () => keySheet.open());
showMyPage();

// Feeding: pick a treat, then click or tap the pool where it should land.
let dropping = null;
function startDrop(id) {
  dropping = id;
  card.close();
  pool.classList.add('is-dropping');
  $('drop-text').textContent = `${verb} the pool to drop ${treats.named(id, 'the')}.`;
  $('pick-hint').hidden = true;
  $('drop-hint').hidden = false;
  showPool();
  $('drop-cancel').focus({ preventScroll: true });
}
function endDrop() {
  const hadFocus = $('drop-hint').contains(document.activeElement);
  dropping = null;
  pool.classList.remove('is-dropping');
  $('drop-hint').hidden = true;
  $('pick-hint').hidden = false;
  if (hadFocus) pickButton.focus({ preventScroll: true });
}
async function drop(x, y) {
  const id = dropping;
  endDrop();
  treats.spend(id);
  splash(x, y, 0.9);
  myDrops.push({ x: Math.round(x), y: Math.round(y), t: Date.now() });
  while (myDrops.length > 8) myDrops.shift();
  hud.onEvent({ kind: 'treat', parts: [`You dropped ${treats.named(id, 'a')} into the pool.`] });
  const res = await call('/api/feed', { treat: id, x, y });
  if (res.ok) treats.set(res.data.treats);
  else {
    treats.sync();
    hud.onEvent({ kind: 'notice', parts: [res.error] });
  }
}

$('design').addEventListener('click', () => designer.open());
$('feed').addEventListener('click', () => treats.open());
$('hint-verb').textContent = verb;
pickButton.addEventListener('click', () => { if (world.creatures.length) card.open(pick(world.creatures), true); });
$('drop-cancel').addEventListener('click', endDrop);
// Without a pointer, the treat lands near a random creature so someone finds it.
$('drop-random').addEventListener('click', () => {
  const c = pick(world.creatures), h = c?.spine[0];
  drop(h ? h.x + rand(-40, 40) : 0, h ? h.y + rand(-40, 40) : 0);
});

let pointerType = 'mouse';
canvas.addEventListener('pointerdown', (e) => { pointerType = e.pointerType; });
canvas.addEventListener('click', (e) => {
  if (gestures.dragged()) return;
  const hit = scene.hitTest(e.clientX, e.clientY, pointerType === 'mouse' ? 12 : 22);
  if (dropping) {
    drop(hit.x, hit.y);
    return;
  }
  scene.ripple(hit.x, hit.y, hit.creature ? 0.35 : 0.6);
  if (hit.creature) card.open(hit.creature);
  else if (view.selected) card.close();
});
let hovering = false;
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || dropping) return;
  const over = !!scene.hitTest(e.clientX, e.clientY, 12).creature;
  if (over !== hovering) {
    hovering = over;
    canvas.style.cursor = over ? 'pointer' : '';
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (dropping) endDrop();
  else if (view.selected) {
    card.close();
    pickButton.focus();
  }
});
new ResizeObserver(() => { scene.resize(); card.measure(); }).observe(pool);

let last = performance.now(), ready = false;
function frame(now) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  world.advance(real);
  if (pendingWatch) {
    const c = world.creature(pendingWatch);
    if (c) {
      pendingWatch = 0;
      watch(c);
    }
  }
  scene.update(real);
  const time = (now / 1000) * (reduceMotion.matches ? 0.3 : 1);
  // While the designer covers the whole screen, the pool can skip drawing.
  if (!(designer.isOpen() && fullScreenDialog.matches)) {
    scene.render(time);
    card.renderPortrait();
  }
  designer.render(real, time);
  guide.render(real);
  card.tick(real);
  hud.tick(real);
  families.tick(real);
  treats.tick(real);
  sound.tick(real);
  if (!ready) {
    ready = true;
    document.body.classList.add('is-ready');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

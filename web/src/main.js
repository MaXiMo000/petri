import { pick, rand, clamp, andList, reduceMotion, stacked, fullScreenDialog } from './util.js';
import { binomial } from './sim/names.js';
import { createWorld } from './sim/world.js';
import { createScene } from './render/scene.js';
import { createCard } from './ui/card.js';
import { createDesigner } from './ui/designer.js';
import { createHud } from './ui/hud.js';
import { createFamilies } from './ui/families.js';
import { createTreats } from './ui/treats.js';
import { createGuide } from './ui/guide.js';
import { load, save } from './storage.js';

const POOL_KEY = 'petri.pool';
const MAX_AWAY = 600;   // at most this many seconds of pool life are caught up after time away
const SAVE_EVERY = 15;  // seconds

const $ = (id) => document.getElementById(id);
const pool = $('pool'), canvas = $('pool-creatures'), pickButton = $('pick');
const verb = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';

// Shared selection state: which creature is being watched and whether the camera follows it.
const view = { selected: null, following: false };

// While catching up on time away, news is collected for a summary instead of shown one by one.
let hud = null, awayNews = null;
const saved = load(POOL_KEY);
const world = createWorld({ saved, onEvent: (e) => (awayNews ? awayNews.push(e) : hud.onEvent(e)) });
hud = createHud({ stats: $('stats'), event: $('event'), world, view, onWatch: watch });
const scene = createScene({ world, view, container: pool, canvas, waterCanvas: $('pool-water') });
const guide = createGuide({ dialog: $('guide'), openButton: $('guide-open'), count: $('guide-count') });
const card = createCard({
  root: $('card'), view, world, scene, returnFocus: pickButton,
  onOpen(c) {
    const fresh = guide.spot(c.g.traits);
    return fresh.length ? `New in your field guide: ${andList(fresh)}.` : '';
  },
});
const families = createFamilies({ root: $('mine'), list: $('mine-list'), world, onWatch: watch });
const treats = createTreats({ dialog: $('treats'), openButton: $('feed'), badge: $('feed-count'), onChoose: startDrop });
const designer = createDesigner({
  dialog: $('designer'),
  onRelease(genome, by, genus, species) {
    const c = world.release(genome, by, genus, species);
    scene.ripple(c.spine[0].x, c.spine[0].y, 1);
    watch(c);
  },
});

// On phones the pool sits above the panel, so bring it into view before showing something in it.
function showPool() {
  if (stacked.matches) pool.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

function watch(c) {
  if (dropping) endDrop();
  card.open(c, true);
  showPool();
}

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
function drop(x, y) {
  const id = dropping;
  world.feed(id, x, y);
  treats.use(id);
  scene.ripple(x, y, 0.9);
  hud.onEvent({ kind: 'treat', parts: [`You dropped ${treats.named(id, 'a')} into the pool.`] });
  endDrop();
}

// Runs the pool forward for time spent away, then sums up what happened to your families.
function catchUp(seconds) {
  awayNews = [];
  for (let left = clamp(seconds, 0, MAX_AWAY); left > 0; left -= 0.1) world.simulate(Math.min(0.1, left));
  const news = awayNews;
  awayNews = null;
  const births = new Map();
  let lost = null;
  for (const e of news) {
    if (!e.fam?.mine) continue;
    if (e.kind === 'birth') births.set(e.fam, (births.get(e.fam) ?? 0) + 1);
    else if (e.kind === 'extinct') lost = e.fam;
  }
  const [fam, n] = [...births].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (fam) hud.onEvent({ kind: 'away', parts: ['While you were away, your ', { i: binomial(fam) }, ` family had ${n} birth${n === 1 ? '' : 's'}.`] });
  else if (lost) hud.onEvent({ kind: 'away', parts: ['While you were away, your ', { i: binomial(lost) }, ' family died out.'] });
}

const persist = () => save(POOL_KEY, world.snapshot());
if (world.restored && typeof saved.savedAt === 'number') catchUp((Date.now() - saved.savedAt) / 1000);

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    persist();
  } else if (hiddenAt) {
    catchUp((Date.now() - hiddenAt) / 1000);
    hiddenAt = 0;
  }
});
addEventListener('pagehide', persist);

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

let last = performance.now(), ready = false, saveClock = SAVE_EVERY;
function frame(now) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  const slow = reduceMotion.matches;
  world.simulate(real * (slow ? 0.35 : 1));
  scene.update(real);
  const time = (now / 1000) * (slow ? 0.3 : 1);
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
  saveClock -= real;
  if (saveClock <= 0) {
    saveClock = SAVE_EVERY;
    persist();
  }
  if (!ready) {
    ready = true;
    document.body.classList.add('is-ready');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

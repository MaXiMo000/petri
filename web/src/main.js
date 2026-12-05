import { pick, reduceMotion, stacked, fullScreenDialog } from './util.js';
import { createWorld } from './sim/world.js';
import { createScene } from './render/scene.js';
import { createCard } from './ui/card.js';
import { createDesigner } from './ui/designer.js';
import { createHud } from './ui/hud.js';

const $ = (id) => document.getElementById(id);
const pool = $('pool'), canvas = $('pool-creatures'), pickButton = $('pick');

// Shared selection state: which creature is being watched and whether the camera follows it.
const view = { selected: null, following: false };

let hud = null;
const world = createWorld({ onEvent: (e) => hud?.onEvent(e) });
hud = createHud({ stats: $('stats'), event: $('event'), world, view });
const scene = createScene({ world, view, container: pool, canvas, waterCanvas: $('pool-water') });
const card = createCard({ root: $('card'), view, world, scene, returnFocus: pickButton });
const designer = createDesigner({
  dialog: $('designer'),
  onRelease(genome, by, genus, species) {
    const c = world.release(genome, by, genus, species);
    scene.ripple(c.spine[0].x, c.spine[0].y, 1);
    card.open(c, true);
    if (stacked.matches) pool.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  },
});

$('design').addEventListener('click', () => designer.open());
$('hint-verb').textContent = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
pickButton.addEventListener('click', () => { if (world.creatures.length) card.open(pick(world.creatures), true); });

let pointerType = 'mouse';
canvas.addEventListener('pointerdown', (e) => { pointerType = e.pointerType; });
canvas.addEventListener('click', (e) => {
  const hit = scene.hitTest(e.clientX, e.clientY, pointerType === 'mouse' ? 12 : 22);
  scene.ripple(hit.x, hit.y, hit.creature ? 0.35 : 0.6);
  if (hit.creature) card.open(hit.creature);
  else if (view.selected) card.close();
});
let hovering = false;
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const over = !!scene.hitTest(e.clientX, e.clientY, 12).creature;
  if (over !== hovering) {
    hovering = over;
    canvas.style.cursor = over ? 'pointer' : '';
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && view.selected && !designer.isOpen()) {
    card.close();
    pickButton.focus();
  }
});
new ResizeObserver(() => { scene.resize(); card.measure(); }).observe(pool);

let last = performance.now(), ready = false;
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
  card.tick(real);
  hud.tick(real);
  if (!ready) {
    ready = true;
    document.body.classList.add('is-ready');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

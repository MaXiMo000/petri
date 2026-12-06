import { TAU } from '../util.js';
import { clock, reduceMotion } from '../media.js';
import { POOL_RADIUS as R, darkness } from '../sim/world.js';
import { computeBody } from './body.js';
import { drawCreature, drawShadow, drawFood, drawNight } from './creature.js';
import { createWater } from './water.js';
import { drawRocks, drawKelpFloor, drawKelp } from './scenery.js';

const FLAT_WATER = '#5E8F86';
const MAX_ZOOM = 4;
const RING = 'rgba(16,40,42,.8)';

/**
 * The live pool: camera, drawing and hit testing.
 * view.selected / view.following decide what the camera follows; focus shifts the
 * followed creature away from whatever covers part of the pool (the creature card).
 * Otherwise the camera shows the viewer's own zoom and pan (zoomAt, panBy).
 */
export function createScene({ world, view, container, canvas, waterCanvas }) {
  const ctx = canvas.getContext('2d');
  const water = createWater(waterCanvas);
  if (!water) waterCanvas.hidden = true;

  const cam = { x: 0, y: 0, s: 0 };
  const own = { x: 0, y: 0, z: 1 }; // the viewer's pan, in world units, and zoom over fit()
  const sky = new Float32Array(3);  // storm, bloom and red tide, each eased from 0 to 1
  let rush = 0;                     // extra caustic time a storm has added, so its water churns faster
  const focus = { dx: 0, dy: 0 };
  const ripples = new Float32Array(16);
  let W = 1, H = 1, dpr = 1, slot = 0;

  // Fill the view with the pool; the rocky rim shows on the long sides.
  const fit = () => Math.max(W, H) / (2 * R * 0.95);

  function resize() {
    const r = container.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    water?.resize(W, H, Math.min(dpr, 1.5));
    if (!cam.s) cam.s = fit() * 0.86; // first frame starts zoomed out, then settles in
  }

  function update(dt) {
    const base = fit(), c = view.selected;
    let tx = own.x, ty = own.y, ts = base * own.z;
    if (c && view.following && c.alive) {
      const m = c.spine[4];
      ts = base * (Math.min(W, H) < 600 ? 2.6 : 2.1);
      tx = m.x + focus.dx / ts;
      ty = m.y + focus.dy / ts;
    }
    const wx = world.weather(), fade = 1 - Math.exp(-dt * 0.6);
    ['storm', 'bloom', 'redtide'].forEach((kind, i) => { sky[i] += ((wx === kind ? 1 : 0) - sky[i]) * fade; });
    if (!reduceMotion.matches) rush += dt * 2 * sky[0];

    const k = reduceMotion.matches ? 1 : 1 - Math.exp(-dt * 2.8);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.s += (ts - cam.s) * k;
  }

  function render(time) {
    const night = darkness(world.time());
    if (water) water.draw(cam.x, cam.y, cam.s, time + rush, clock(), ripples, night, sky);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (water) ctx.clearRect(0, 0, W, H);
    else { ctx.fillStyle = FLAT_WATER; ctx.fillRect(0, 0, W, H); }

    const s = cam.s, px = 1 / s;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - cam.x * s), dpr * (H / 2 - cam.y * s));
    const { rocks, kelp } = world.scenery();
    drawKelpFloor(ctx, kelp);
    drawRocks(ctx, rocks, px);
    drawFood(ctx, world.food, px, time);
    for (const c of world.creatures) computeBody(c);
    for (const c of world.creatures) drawShadow(ctx, c);
    for (const c of world.creatures) drawCreature(ctx, c, px);
    drawKelp(ctx, kelp, px, time);
    drawNight(ctx, world.creatures, night, canvas.width, canvas.height);

    const sel = view.selected;
    if (sel && sel.alive) {
      const m = sel.spine[4];
      ctx.beginPath();
      ctx.arc(m.x, m.y, sel.g.len * 0.75 + 10 * px, 0, TAU);
      ctx.setLineDash([5 * px, 6 * px]);
      ctx.lineDashOffset = -time * 12 * px;
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = RING;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const following = () => !!(view.selected && view.following && view.selected.alive);

  // Screen point to world point, through the current camera.
  function toWorld(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return { x: (clientX - r.left - W / 2) / cam.s + cam.x, y: (clientY - r.top - H / 2) / cam.s + cam.y, sx: clientX - r.left, sy: clientY - r.top };
  }

  // Keeps the view over the water (the farther in, the farther from the middle it may go),
  // then moves the camera there at once, so the pool stays under the viewer's fingers.
  function settle() {
    const s = fit() * own.z, room = Math.max(0, R * 0.95 - Math.min(W, H) / (2 * s)), d = Math.hypot(own.x, own.y);
    if (d > room) { own.x *= room / d; own.y *= room / d; }
    cam.x = own.x; cam.y = own.y; cam.s = s;
  }

  // Zooms by `factor`, keeping the world point under the screen point where it is.
  function zoomAt(clientX, clientY, factor) {
    if (following()) return;
    const p = toWorld(clientX, clientY);
    own.z = Math.min(MAX_ZOOM, Math.max(1, own.z * factor));
    const s = fit() * own.z;
    own.x = p.x - (p.sx - W / 2) / s;
    own.y = p.y - (p.sy - H / 2) / s;
    settle();
  }

  function panBy(dx, dy) {
    if (following()) return;
    own.x -= dx / cam.s;
    own.y -= dy / cam.s;
    settle();
  }

  function hitTest(clientX, clientY, slackPx) {
    const { x, y } = toWorld(clientX, clientY);
    let creature = null, best = slackPx / cam.s;
    for (const c of world.creatures) {
      if (!c.S) continue;
      for (const s of c.S) {
        const d = Math.hypot(s.x - x, s.y - y) - s.w;
        if (d < best) { best = d; creature = c; }
      }
    }
    return { creature, x, y };
  }

  function ripple(x, y, strength) {
    const i = (slot++ % 4) * 4;
    ripples[i] = x;
    ripples[i + 1] = y;
    ripples[i + 2] = clock();
    ripples[i + 3] = strength;
  }

  resize();
  return { resize, update, render, hitTest, ripple, focus, zoomAt, panBy, zoomed: () => own.z > 1.01 };
}

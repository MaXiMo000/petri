import { TAU } from '../util.js';
import { clock, reduceMotion } from '../media.js';
import { POOL_RADIUS as R } from '../sim/world.js';
import { computeBody } from './body.js';
import { drawCreature, drawShadow, drawFood } from './creature.js';
import { createWater } from './water.js';

const FLAT_WATER = '#5E8F86';
const RING = 'rgba(16,40,42,.8)';

/**
 * The live pool: camera, drawing and hit testing.
 * view.selected / view.following decide what the camera follows; focus shifts the
 * followed creature away from whatever covers part of the pool (the creature card).
 */
export function createScene({ world, view, container, canvas, waterCanvas }) {
  const ctx = canvas.getContext('2d');
  const water = createWater(waterCanvas);
  if (!water) waterCanvas.hidden = true;

  const cam = { x: 0, y: 0, s: 0 };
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
    let tx = 0, ty = 0, ts = base;
    if (c && view.following && c.alive) {
      const m = c.spine[4];
      ts = base * (Math.min(W, H) < 600 ? 2.6 : 2.1);
      tx = m.x + focus.dx / ts;
      ty = m.y + focus.dy / ts;
    }
    const k = reduceMotion.matches ? 1 : 1 - Math.exp(-dt * 2.8);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.s += (ts - cam.s) * k;
  }

  function render(time) {
    if (water) water.draw(cam.x, cam.y, cam.s, time, clock(), ripples);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (water) ctx.clearRect(0, 0, W, H);
    else { ctx.fillStyle = FLAT_WATER; ctx.fillRect(0, 0, W, H); }

    const s = cam.s, px = 1 / s;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - cam.x * s), dpr * (H / 2 - cam.y * s));
    drawFood(ctx, world.food, px, time);
    for (const c of world.creatures) computeBody(c);
    for (const c of world.creatures) drawShadow(ctx, c);
    for (const c of world.creatures) drawCreature(ctx, c, px);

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

  function hitTest(clientX, clientY, slackPx) {
    const r = canvas.getBoundingClientRect();
    const x = (clientX - r.left - W / 2) / cam.s + cam.x;
    const y = (clientY - r.top - H / 2) / cam.s + cam.y;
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
  return { resize, update, render, hitTest, ripple, focus };
}

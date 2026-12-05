import { TAU } from '../util.js';
import { SPINE_POINTS as N } from '../sim/genome.js';

const FIN_AT = [[], [3], [2, 5], [2, 4, 6]];
// Body half-width along the spine: rounded head, widest a third of the way back, tapering tail.
const PROFILE = Array.from({ length: N }, (_, i) => {
  const u = i / (N - 1);
  return Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * u)), 0.55) * (1 - 0.5 * u);
});

/**
 * Fills c.S (spine samples with normals, forward vectors and widths) and c.O (outline points)
 * from the creature's spine and swim phase. Buffers are created once and reused every frame.
 */
export function computeBody(c) {
  if (!c.S) {
    c.S = Array.from({ length: N }, () => ({ x: 0, y: 0, nx: 0, ny: 1, fx: 1, fy: 0, w: 0 }));
    c.O = Array.from({ length: 2 * N + 2 }, () => ({ x: 0, y: 0 }));
  }
  const sp = c.spine, S = c.S, O = c.O, g = c.g;
  for (let i = 0; i < N; i++) {
    const a = sp[i > 0 ? i - 1 : 0], b = sp[i < N - 1 ? i + 1 : N - 1];
    let fx = a.x - b.x, fy = a.y - b.y;
    const l = Math.hypot(fx, fy) || 1;
    fx /= l; fy /= l;
    const u = i / (N - 1);
    const wave = Math.sin(c.phase - u * 5.2) * g.len * 0.06 * (0.12 + u);
    const s = S[i];
    s.fx = fx; s.fy = fy; s.nx = -fy; s.ny = fx;
    s.x = sp[i].x + s.nx * wave;
    s.y = sp[i].y + s.ny * wave;
    s.w = g.len * g.girth * 0.5 * PROFILE[i];
  }
  // Outline order: head tip, left side head to tail, tail tip, right side tail to head.
  const h = S[0], t = S[N - 1];
  O[0].x = h.x + h.fx * h.w * 0.9;
  O[0].y = h.y + h.fy * h.w * 0.9;
  for (let i = 0; i < N; i++) {
    const s = S[i], left = O[1 + i], right = O[2 * N + 1 - i];
    left.x = s.x + s.nx * s.w; left.y = s.y + s.ny * s.w;
    right.x = s.x - s.nx * s.w; right.y = s.y - s.ny * s.w;
  }
  O[N + 1].x = t.x - t.fx * t.w * 1.2;
  O[N + 1].y = t.y - t.fy * t.w * 1.2;
}

// Path builders below add subpaths only; callers own beginPath, fill and stroke.

export function addOutline(ctx, c) {
  const O = c.O, n = O.length, a = O[n - 1], b = O[0];
  ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
  for (let i = 0; i < n; i++) {
    const p = O[i], q = O[(i + 1) % n];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.closePath();
}

export function addFins(ctx, c) {
  const at = FIN_AT[c.g.fins], len = c.g.len * 0.22, width = c.g.len * 0.06;
  for (let k = 0; k < at.length; k++) {
    const s = c.S[at[k]];
    for (let side = -1; side <= 1; side += 2) {
      const flap = Math.sin(c.phase * 0.6 + k * 1.3) * 0.35 * side;
      const dx0 = s.nx * side * 0.55 - s.fx * 0.84, dy0 = s.ny * side * 0.55 - s.fy * 0.84;
      const cs = Math.cos(flap), sn = Math.sin(flap);
      const dx = dx0 * cs - dy0 * sn, dy = dx0 * sn + dy0 * cs, rot = Math.atan2(dy, dx);
      const cx = s.x + s.nx * side * s.w * 0.7 + dx * len * 0.5;
      const cy = s.y + s.ny * side * s.w * 0.7 + dy * len * 0.5;
      ctx.moveTo(cx + Math.cos(rot) * len * 0.5, cy + Math.sin(rot) * len * 0.5);
      ctx.ellipse(cx, cy, len * 0.5, width, rot, 0, TAU);
    }
  }
}

export function addFan(ctx, c) {
  if (c.g.tail !== 1) return;
  const t = c.S[N - 1], sway = Math.sin(c.phase - 5.2) * 0.4, cs = Math.cos(sway), sn = Math.sin(sway);
  const dx = -t.fx * cs + t.fy * sn, dy = -t.fx * sn - t.fy * cs, nx = -dy, ny = dx;
  const len = c.g.len * 0.26, spread = c.g.len * 0.15, w = t.w * 0.6;
  ctx.moveTo(t.x + nx * w, t.y + ny * w);
  ctx.quadraticCurveTo(t.x + dx * len * 0.6 + nx * spread * 0.4, t.y + dy * len * 0.6 + ny * spread * 0.4, t.x + dx * len + nx * spread, t.y + dy * len + ny * spread);
  ctx.quadraticCurveTo(t.x + dx * len * 0.7, t.y + dy * len * 0.7, t.x + dx * len - nx * spread, t.y + dy * len - ny * spread);
  ctx.quadraticCurveTo(t.x + dx * len * 0.6 - nx * spread * 0.4, t.y + dy * len * 0.6 - ny * spread * 0.4, t.x - nx * w, t.y - ny * w);
  ctx.closePath();
}

export function addWhip(ctx, c) {
  const t = c.S[N - 1], seg = c.g.len * 0.07;
  let x = t.x, y = t.y, a = Math.atan2(-t.fy, -t.fx);
  ctx.moveTo(x, y);
  for (let k = 1; k <= 7; k++) {
    a += Math.sin(c.phase * 1.4 - k * 0.9) * 0.35;
    x += Math.cos(a) * seg;
    y += Math.sin(a) * seg;
    ctx.lineTo(x, y);
  }
}

export function addFrills(ctx, c, len) {
  for (let i = 1; i < N - 1; i++) {
    const s = c.S[i], bend = 0.55 + Math.sin(c.phase * 2.2 + i * 0.9) * 0.45, cs = Math.cos(bend), sn = Math.sin(bend);
    for (let side = -1; side <= 1; side += 2) {
      const bx = s.x + s.nx * side * s.w, by = s.y + s.ny * side * s.w;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (s.nx * side * cs - s.fx * sn) * len, by + (s.ny * side * cs - s.fy * sn) * len);
    }
  }
}

export function addStripe(ctx, c) {
  ctx.moveTo(c.S[1].x, c.S[1].y);
  for (let i = 2; i < N - 1; i++) ctx.lineTo(c.S[i].x, c.S[i].y);
}

const P = { x: 0, y: 0, r: 0 };

function spotAt(c, k) {
  const s = c.S[2 + ((k * 5) % (N - 4))], side = (k % 2 ? 1 : -1) * 0.4;
  P.x = s.x + s.nx * s.w * side;
  P.y = s.y + s.ny * s.w * side;
  P.r = s.w * 0.2;
  return P;
}

function eyeAt(c, k) {
  const e = c.g.eyes, s = c.S[1];
  const off = e === 1 ? 0 : e === 2 ? (k ? 0.45 : -0.45) : (k - 1) * 0.55;
  const forward = e === 3 && k === 1 ? s.w * 0.4 : 0;
  P.x = s.x + s.nx * s.w * off + s.fx * forward;
  P.y = s.y + s.ny * s.w * off + s.fy * forward;
  P.r = Math.max(1.3, s.w * 0.16);
  return P;
}

function addDots(ctx, c, count, at, scale) {
  for (let k = 0; k < count; k++) {
    const p = at(c, k), r = p.r * scale;
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, TAU);
  }
}

export const addSpots = (ctx, c) => addDots(ctx, c, c.g.spots, spotAt, 1);
export const addEyes = (ctx, c, scale = 1) => addDots(ctx, c, c.g.eyes, eyeAt, scale);

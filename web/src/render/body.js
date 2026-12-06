import { TAU } from '../util.js';
import { SPINE_POINTS as N, RAY, JELLY, EEL, SQUID, hasTail, tentacleCount } from '../sim/genome.js';
import { jellyPulse } from '../sim/world.js';

// Fins by form (jellies have none): where each pair sits along the spine for 0 to 3 pairs, their
// length and width as shares of the body length, and how far they point out to the side (0 to 1).
// A squid always has one pair at the tip of its mantle, bigger with every step of `fins`.
const FINS = [
  { at: [[], [3], [2, 5], [2, 4, 6]], len: 0.22, width: 0.06, out: 0.55 }, // fish: along the sides
  { at: [[], [5], [5, 7], [5, 6, 7]], len: 0.12, width: 0.04, out: 0.55 }, // ray: small fins behind the disc
  null,
  { at: [[], [1], [1, 2], [1, 2, 3]], len: 0.12, width: 0.035, out: 0.7 }, // eel: just behind the head
  { at: [[], [1], [1], [1]], len: 0.05, grow: 0.06, width: 0.035, out: 0.9 }, // squid
];
const profile = (f) => Array.from({ length: N }, (_, i) => f(i / (N - 1)));
// Body half-width along the spine, as a share of len * girth / 2, by form. A jelly is a round bell.
const PROFILES = [
  // Fish: rounded head, widest a third of the way back, tapering tail.
  profile((u) => Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * u)), 0.55) * (1 - 0.5 * u)),
  // Ray: a broad disc of wings in front of a thin tail.
  profile((u) => Math.max(1.9 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.06 + (0.94 * u) / 0.6))), 0.8), 0.16 * (1 - u))),
  null,
  // Eel: a long, even ribbon.
  profile((u) => 0.55 * Math.pow(Math.sin(Math.PI * (0.03 + 0.97 * u)), 0.3) * (1 - 0.55 * u)),
  // Squid: a pointed mantle in front, a narrower head, then a bundle of arms (drawn by addArms).
  profile((u) => (u < 0.5 ? Math.pow(Math.sin(Math.PI * 0.5 * Math.min(1, (u + 0.04) / 0.44)), 0.8) : u < 0.7 ? 0.62 : 0.03 + (0.12 * (1 - u)) / 0.3)),
];
const SQUID_HEAD = 5; // spine sample where a squid's mantle ends and its eyes sit

export const bellRadius = (g) => g.len * (0.14 + g.girth * 0.42);

/**
 * Fills c.S (spine samples with normals, forward vectors and widths) and c.O (outline points)
 * from the creature's spine and swim phase. Buffers are created once and reused every frame.
 * A jelly's outline is its bell, centered on S[1]; its tentacles trail along the rest of the spine.
 */
export function computeBody(c) {
  if (!c.S) {
    c.S = Array.from({ length: N }, () => ({ x: 0, y: 0, nx: 0, ny: 1, fx: 1, fy: 0, w: 0 }));
    c.O = Array.from({ length: 2 * N + 2 }, () => ({ x: 0, y: 0 }));
  }
  const sp = c.spine, S = c.S, g = c.g, jelly = g.form === JELLY, ray = g.form === RAY;
  const prof = PROFILES[g.form], bell = bellRadius(g);
  for (let i = 0; i < N; i++) {
    const a = sp[i > 0 ? i - 1 : 0], b = sp[i < N - 1 ? i + 1 : N - 1];
    let fx = a.x - b.x, fy = a.y - b.y;
    const l = Math.hypot(fx, fy) || 1;
    fx /= l; fy /= l;
    const u = i / (N - 1), s = S[i];
    let wave, w;
    if (jelly) {
      wave = i < 2 ? 0 : Math.sin(c.phase * 0.8 - u * 4) * g.len * 0.05 * u;
      w = i < 2 ? bell : bell * 0.3 * (1 - u);
    } else if (g.form === EEL) {
      // Eels throw their whole length into tight waves.
      wave = Math.sin(c.phase - u * 7.5) * g.len * 0.085 * (0.3 + 0.8 * u);
      w = g.len * g.girth * 0.5 * prof[i];
    } else if (g.form === SQUID) {
      // A squid's mantle stays straight; only its arms trail and curl.
      wave = Math.sin(c.phase * 0.8 - u * 4) * g.len * 0.1 * Math.max(0, u - 0.55);
      w = g.len * g.girth * 0.5 * prof[i];
    } else {
      // Rays glide on rippling wings instead of bending their whole body.
      wave = Math.sin(c.phase - u * 5.2) * g.len * 0.06 * (0.12 + u) * (ray ? 0.35 : 1);
      w = g.len * g.girth * 0.5 * prof[i] * (ray && u < 0.6 ? 1 + 0.12 * Math.sin(c.phase * 0.8 - u * 3) : 1);
    }
    s.fx = fx; s.fy = fy; s.nx = -fy; s.ny = fx;
    s.x = sp[i].x + s.nx * wave;
    s.y = sp[i].y + s.ny * wave;
    s.w = w;
  }
  if (jelly) bellOutline(c, bell);
  else bodyOutline(c);
}

// Outline order: head tip, left side head to tail, tail tip, right side tail to head.
function bodyOutline(c) {
  const S = c.S, O = c.O, h = S[0], t = S[N - 1];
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

// The bell, starting at its front: longer and narrower while it squeezes.
function bellOutline(c, r) {
  const b = c.S[1], O = c.O, p = jellyPulse(c.phase);
  const along = r * (1 + 0.1 * p), across = r * (1 - 0.14 * p);
  for (let k = 0; k < O.length; k++) {
    const a = (k / O.length) * TAU, ca = Math.cos(a), sa = Math.sin(a);
    O[k].x = b.x + b.fx * ca * along + b.nx * sa * across;
    O[k].y = b.y + b.fy * ca * along + b.ny * sa * across;
  }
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
  const g = c.g, fin = FINS[g.form];
  if (!fin) return;
  const at = fin.at[g.fins], len = g.len * (fin.len + (fin.grow ?? 0) * g.fins), width = g.len * fin.width * (fin.grow ? 1 + g.fins * 0.5 : 1);
  const out = fin.out, back = Math.sqrt(1 - out * out);
  for (let k = 0; k < at.length; k++) {
    const s = c.S[at[k]];
    for (let side = -1; side <= 1; side += 2) {
      const flap = Math.sin(c.phase * 0.6 + k * 1.3) * 0.35 * side;
      const dx0 = s.nx * side * out - s.fx * back, dy0 = s.ny * side * out - s.fy * back;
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
  if (c.g.tail !== 1 || !hasTail(c.g)) return;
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

// A jelly's tentacles hang from under the back of its bell and sway as it drifts.
export function addTentacles(ctx, c) {
  const S = c.S, r = bellRadius(c.g), n = tentacleCount(c.g);
  for (let j = 0; j < n; j++) {
    const side = (j / (n - 1)) * 2 - 1;
    let px = S[1].x + S[1].nx * side * r * 0.7, py = S[1].y + S[1].ny * side * r * 0.7;
    ctx.moveTo(px, py);
    for (let i = 2; i < N; i++) {
      const s = S[i], u = i / (N - 1);
      const off = side * r * 0.7 * (1 - u * 0.55) + Math.sin(c.phase * 0.9 - u * 5 + j * 1.7) * r * 0.2 * u;
      const x = s.x + s.nx * off, y = s.y + s.ny * off;
      ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      px = x; py = y;
    }
    ctx.lineTo(px, py);
  }
}

// A squid's eight arms trail from its head, curling as it jets along.
export function addArms(ctx, c) {
  const S = c.S, head = S[SQUID_HEAD + 1], spread = head.w * 1.15, reach = c.g.len * 0.3;
  for (let j = 0; j < 8; j++) {
    const side = (j / 7) * 2 - 1;
    let px = head.x + head.nx * side * spread, py = head.y + head.ny * side * spread;
    ctx.moveTo(px, py);
    for (let i = SQUID_HEAD + 2; i <= N; i++) {
      // The last step reaches past the tail by `reach`, so arms are longer than the body bundle.
      const s = S[Math.min(i, N - 1)], u = (i - SQUID_HEAD - 1) / (N - SQUID_HEAD - 1);
      const curl = Math.sin(c.phase * 0.9 - u * 4 + j * 1.3) * spread * 0.6 * u;
      const off = side * spread * (1 - u * 0.4) + curl;
      const ext = i === N ? reach : 0;
      const x = s.x + s.nx * off - s.fx * ext, y = s.y + s.ny * off - s.fy * ext;
      ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      px = x; py = y;
    }
    ctx.lineTo(px, py);
  }
}

// Spine samples along the main body: a squid's mantle, or everything between head and tail.
const bodyEnd = (g) => (g.form === SQUID ? SQUID_HEAD : N - 1);

export function addFrills(ctx, c, len) {
  if (c.g.form === JELLY) {
    // A fringe all around the rim of the bell.
    const b = c.S[1];
    c.O.forEach((o, k) => {
      const dx = o.x - b.x, dy = o.y - b.y, l = Math.hypot(dx, dy) || 1, reach = len * (1 + 0.35 * Math.sin(c.phase * 2.2 + k));
      ctx.moveTo(o.x, o.y);
      ctx.lineTo(o.x + (dx / l) * reach, o.y + (dy / l) * reach);
    });
    return;
  }
  for (let i = 1, end = bodyEnd(c.g); i < end; i++) {
    const s = c.S[i], bend = 0.55 + Math.sin(c.phase * 2.2 + i * 0.9) * 0.45, cs = Math.cos(bend), sn = Math.sin(bend);
    for (let side = -1; side <= 1; side += 2) {
      const bx = s.x + s.nx * side * s.w, by = s.y + s.ny * side * s.w;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (s.nx * side * cs - s.fx * sn) * len, by + (s.ny * side * cs - s.fy * sn) * len);
    }
  }
}

// The line down the back, or a jelly's four rounded markings seen through its bell.
export function addMarkings(ctx, c) {
  if (c.g.form === JELLY) {
    const b = c.S[1], r = bellRadius(c.g), a0 = Math.atan2(b.fy, b.fx);
    for (let k = 0; k < 4; k++) {
      const a = a0 + Math.PI / 4 + (k * Math.PI) / 2, x = b.x + Math.cos(a) * r * 0.36, y = b.y + Math.sin(a) * r * 0.36;
      ctx.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2);
      ctx.ellipse(x, y, r * 0.2, r * 0.12, a, 0, TAU);
    }
    return;
  }
  ctx.moveTo(c.S[1].x, c.S[1].y);
  for (let i = 2, end = bodyEnd(c.g); i < end; i++) ctx.lineTo(c.S[i].x, c.S[i].y);
}

// A hunter's two fangs, jutting forward from either side of the snout. Jellies and squid have none.
export function addFangs(ctx, c) {
  const f = c.g.form;
  if (f === JELLY || f === SQUID) return;
  const h = c.S[0], tip = c.O[0], len = c.g.len * 0.07, w = Math.max(h.w, c.g.len * 0.04);
  for (let side = -1; side <= 1; side += 2) {
    const bx = tip.x - h.fx * len * 0.6 + h.nx * side * w * 0.45, by = tip.y - h.fy * len * 0.6 + h.ny * side * w * 0.45;
    ctx.moveTo(bx - h.fx * len * 0.3, by - h.fy * len * 0.3);
    ctx.lineTo(bx + h.fx * len + h.nx * side * len * 0.15, by + h.fy * len + h.ny * side * len * 0.15);
    ctx.lineTo(bx - h.nx * side * len * 0.45, by - h.ny * side * len * 0.45);
    ctx.closePath();
  }
}

// Two long feelers curving forward from the head.
export function addFeelers(ctx, c) {
  const h = c.S[0], t = c.O[0], len = c.g.len * 0.5;
  const spread = (c.g.form === JELLY ? bellRadius(c.g) : h.w) * 0.35;
  for (let side = -1; side <= 1; side += 2) {
    const sway = Math.sin(c.phase * 0.7 + side) * 0.25;
    const x0 = t.x + h.nx * side * spread - h.fx * spread, y0 = t.y + h.ny * side * spread - h.fy * spread;
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(
      x0 + (h.fx * 0.9 + h.nx * side * 0.1) * len * 0.6, y0 + (h.fy * 0.9 + h.ny * side * 0.1) * len * 0.6,
      x0 + (h.fx * 0.75 + h.nx * side * (0.6 + sway)) * len, y0 + (h.fy * 0.75 + h.ny * side * (0.6 + sway)) * len,
    );
  }
}

// Bands straight across the body, by form. Callers clip them to the outline.
const BAND_AT = [[2, 4, 6], [1, 3, 5], null, [1, 3, 5, 7], [1, 2, 3]];
export function addBands(ctx, c) {
  const S = c.S;
  if (c.g.form === JELLY) {
    const b = S[1], r = bellRadius(c.g);
    for (let k = -1; k <= 1; k++) {
      const x = b.x + b.fx * k * r * 0.5, y = b.y + b.fy * k * r * 0.5;
      ctx.moveTo(x + b.nx * r * 1.3, y + b.ny * r * 1.3);
      ctx.lineTo(x - b.nx * r * 1.3, y - b.ny * r * 1.3);
    }
    return;
  }
  for (const i of BAND_AT[c.g.form]) {
    const s = S[i], w = s.w * 1.3;
    ctx.moveTo(s.x + s.nx * w, s.y + s.ny * w);
    ctx.lineTo(s.x - s.nx * w, s.y - s.ny * w);
  }
}

// The skeleton seen through a glass body: backbone and ribs, or a jelly's radial canals.
export function addBones(ctx, c) {
  const S = c.S;
  if (c.g.form === JELLY) {
    const b = S[1], r = bellRadius(c.g), a0 = Math.atan2(b.fy, b.fx);
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * TAU) / 8, ca = Math.cos(a), sa = Math.sin(a);
      ctx.moveTo(b.x + ca * r * 0.25, b.y + sa * r * 0.25);
      ctx.lineTo(b.x + ca * r * 0.88, b.y + sa * r * 0.88);
    }
    return;
  }
  // A squid shows only the thin pen down its mantle.
  const squid = c.g.form === SQUID;
  ctx.moveTo(S[0].x, S[0].y);
  for (let i = 1, end = bodyEnd(c.g); i < end; i++) ctx.lineTo(S[i].x, S[i].y);
  if (squid) return;
  for (let i = 2; i < N - 2; i++) {
    const s = S[i], w = s.w * 0.65;
    ctx.moveTo(s.x + s.nx * w - s.fx * w * 0.35, s.y + s.ny * w - s.fy * w * 0.35);
    ctx.lineTo(s.x, s.y);
    ctx.lineTo(s.x - s.nx * w - s.fx * w * 0.35, s.y - s.ny * w - s.fy * w * 0.35);
  }
}

const P = { x: 0, y: 0, r: 0 };

function spotAt(c, k, count) {
  const g = c.g;
  if (g.form === JELLY) {
    // Spread around the bell starting from the side, clear of the eyes at the front.
    const b = c.S[1], r = bellRadius(g), a = Math.atan2(b.fy, b.fx) + Math.PI * 0.6 + (k * TAU) / count;
    P.x = b.x + Math.cos(a) * r * 0.66;
    P.y = b.y + Math.sin(a) * r * 0.66;
    P.r = r * 0.11;
    return P;
  }
  const ray = g.form === RAY;
  const s = ray ? c.S[1 + ((k * 3) % 5)] : g.form === SQUID ? c.S[1 + ((k * 3) % 4)] : c.S[2 + ((k * 5) % (N - 4))];
  const side = (k % 2 ? 1 : -1) * (ray ? 0.55 : 0.4);
  P.x = s.x + s.nx * s.w * side;
  P.y = s.y + s.ny * s.w * side;
  P.r = s.w * (ray ? 0.12 : 0.2);
  return P;
}

function eyeAt(c, k) {
  const e = c.g.eyes, squid = c.g.form === SQUID, s = c.S[squid ? SQUID_HEAD : 1];
  const off = e === 1 ? 0 : e === 2 ? (k ? 0.45 : -0.45) : (k - 1) * 0.55;
  if (c.g.form === JELLY) {
    const r = bellRadius(c.g);
    P.x = s.x + s.nx * r * off * 0.7 + s.fx * r * 0.55;
    P.y = s.y + s.ny * r * off * 0.7 + s.fy * r * 0.55;
    P.r = Math.max(1.2, r * 0.12);
    return P;
  }
  const forward = e === 3 && k === 1 ? s.w * 0.4 : 0;
  P.x = s.x + s.nx * s.w * off + s.fx * forward;
  P.y = s.y + s.ny * s.w * off + s.fy * forward;
  P.r = Math.max(1.3, Math.min(s.w, c.g.len * c.g.girth * 0.5) * (squid ? 0.24 : 0.16));
  return P;
}

// Stars are fixed to the body so they ride along as it swims.
function starAt(c, k) {
  const g = c.g, spin = (k * 0.618034) % 1;
  if (g.form === JELLY) {
    const b = c.S[1], r = bellRadius(g), a = spin * TAU, d = r * (0.25 + 0.65 * ((k * 0.381966) % 1));
    P.x = b.x + Math.cos(a) * d;
    P.y = b.y + Math.sin(a) * d;
    P.r = r * 0.07;
    return P;
  }
  const s = c.S[1 + ((k * 5) % (bodyEnd(g) - 1))], side = spin * 1.4 - 0.7;
  P.x = s.x + s.nx * s.w * side;
  P.y = s.y + s.ny * s.w * side;
  P.r = Math.min(s.w, g.len * g.girth * 0.5) * 0.11;
  return P;
}

function addDots(ctx, c, count, at, scale) {
  for (let k = 0; k < count; k++) {
    const p = at(c, k, count), r = p.r * scale;
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, TAU);
  }
}

export const addSpots = (ctx, c, count, scale = 1) => addDots(ctx, c, count, spotAt, scale);
export const addEyes = (ctx, c, scale = 1) => addDots(ctx, c, c.g.eyes, eyeAt, scale);
export const addStars = (ctx, c, from, to) => {
  for (let k = from; k < to; k++) {
    const p = starAt(c, k);
    ctx.moveTo(p.x + p.r, p.y);
    ctx.arc(p.x, p.y, p.r, 0, TAU);
  }
};

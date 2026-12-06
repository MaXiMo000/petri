import { TAU } from '../util.js';

const ROCK = '#4A463C', ROCK_TOP = '#6C6656', ROCK_EDGE = '#1C2A29', ROCK_SHADOW = 'rgba(14,34,36,.28)';
const KELP = ['#5D7A35', '#6F8A3A', '#83983F'], KELP_EDGE = 'rgba(20,40,24,.55)', KELP_FLOOR = 'rgba(28,58,34,.22)';

// The same shapes for every viewer: each feature's own position seeds its random numbers.
function seeded([x, y]) {
  let n = (Math.abs(Math.round(x * 7919 + y * 104729)) % 2147483646) + 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

// Rocks are built once, as paths in world units, and reused every frame.
const rockShapes = new WeakMap();
function rockShape(rock) {
  let shape = rockShapes.get(rock);
  if (shape) return shape;
  const [x, y, r] = rock, rnd = seeded(rock), outline = new Path2D(), top = new Path2D();
  const sides = 9, radii = Array.from({ length: sides }, () => r * (0.84 + rnd() * 0.24));
  const at = (k, scale, dx = 0, dy = 0) => {
    const a = (k / sides) * TAU, d = radii[k % sides] * scale;
    return [x + dx + Math.cos(a) * d, y + dy + Math.sin(a) * d];
  };
  // Rounded corners: a curve through the middle of each side, bent at each point.
  for (const [path, scale, dx, dy] of [[outline, 1, 0, 0], [top, 0.62, -r * 0.14, -r * 0.18]]) {
    const mid = (k) => { const [ax, ay] = at(k, scale, dx, dy), [bx, by] = at(k + 1, scale, dx, dy); return [(ax + bx) / 2, (ay + by) / 2]; };
    path.moveTo(...mid(0));
    for (let k = 1; k <= sides; k++) path.quadraticCurveTo(...at(k, scale, dx, dy), ...mid(k));
    path.closePath();
  }
  shape = { outline, top };
  rockShapes.set(rock, shape);
  return shape;
}

export function drawRocks(ctx, rocks, px) {
  for (const rock of rocks) {
    const { outline, top } = rockShape(rock), o = 6 + rock[2] * 0.1;
    ctx.save();
    ctx.translate(o * 0.6, o);
    ctx.fillStyle = ROCK_SHADOW;
    ctx.fill(outline);
    ctx.restore();
    ctx.fillStyle = ROCK;
    ctx.fill(outline);
    ctx.fillStyle = ROCK_TOP;
    ctx.fill(top);
    ctx.lineWidth = 1.6 * px;
    ctx.strokeStyle = ROCK_EDGE;
    ctx.stroke(outline);
  }
}

// Each kelp bed is a few holdfasts, each with blades that reach out and sway.
const kelpBlades = new WeakMap();
function bladesOf(bed) {
  let blades = kelpBlades.get(bed);
  if (blades) return blades;
  const [x, y, r] = bed, rnd = seeded(bed);
  blades = [];
  const holds = 3 + Math.floor(r / 25);
  for (let h = 0; h < holds; h++) {
    const a = rnd() * TAU, d = r * 0.45 * Math.sqrt(rnd()), hx = x + Math.cos(a) * d, hy = y + Math.sin(a) * d;
    for (let k = 0, n = 4 + Math.floor(rnd() * 3); k < n; k++) {
      blades.push({ x: hx, y: hy, a: rnd() * TAU, len: r * (0.5 + rnd() * 0.45), w: 6 + rnd() * 4, phase: rnd() * TAU, color: KELP[Math.floor(rnd() * KELP.length)] });
    }
  }
  kelpBlades.set(bed, blades);
  return blades;
}

// The shade on the floor under each bed, drawn before the creatures.
export function drawKelpFloor(ctx, kelp) {
  ctx.fillStyle = KELP_FLOOR;
  ctx.beginPath();
  for (const [x, y, r] of kelp) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
  ctx.fill();
}

// The blades, drawn over the creatures so anything sheltering in a bed shows through the fronds.
export function drawKelp(ctx, kelp, px, time) {
  ctx.lineWidth = px;
  ctx.strokeStyle = KELP_EDGE;
  ctx.globalAlpha = 0.82;
  for (const bed of kelp) {
    for (const b of bladesOf(bed)) {
      const sway = Math.sin(time * 0.7 + b.phase) * 0.35, a = b.a + sway * 0.4, tip = b.a + sway;
      const mx = b.x + Math.cos(a) * b.len * 0.55, my = b.y + Math.sin(a) * b.len * 0.55;
      const tx = b.x + Math.cos(tip) * b.len, ty = b.y + Math.sin(tip) * b.len;
      const nx = -Math.sin(a) * b.w, ny = Math.cos(a) * b.w;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty);
      ctx.quadraticCurveTo(mx - nx, my - ny, b.x, b.y);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

import { TAU } from '../util.js';
import { colorIndex } from '../sim/genome.js';
import { addOutline, addFins, addFan, addWhip, addFrills, addStripe, addSpots, addEyes } from './body.js';

// Order matches the genome's color index.
export const PALETTE = [
  { name: 'Marigold', rgb: [242, 165, 65] },
  { name: 'Coral pink', rgb: [233, 103, 125] },
  { name: 'Violet', rgb: [142, 108, 196] },
  { name: 'Shell', rgb: [245, 230, 190] },
  { name: 'Lagoon', rgb: [70, 160, 160] },
  { name: 'Ember', rgb: [214, 72, 58] },
  { name: 'Kelp', rgb: [126, 168, 84] },
];

const EDGE = '#1C2A29';
const SHADOW = 'rgba(12,48,52,.3)';
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const darken = (c, t) => c.map((v, i) => Math.round(v + ([30, 40, 40][i] - v) * t));

const cache = new WeakMap();
function colors(g) {
  let col = cache.get(g);
  if (!col) {
    const base = PALETTE[colorIndex(g)].rgb, light = base[0] + base[1] + base[2] > 600;
    col = {
      fill: rgba(base, 1),
      fin: rgba(darken(base, 0.25), 1),
      spot: light ? 'rgba(40,52,50,.75)' : 'rgba(255,246,224,.92)',
      stripe: light ? 'rgba(40,52,50,.35)' : 'rgba(255,246,224,.5)',
    };
    cache.set(g, col);
  }
  return col;
}

// Sunlight comes from the top left, so shadows fall down and right on screen.
// rot is how far the view is rotated, so the shadow keeps that direction in portraits.
export function drawShadow(ctx, c, rot = 0) {
  const o = 7 + c.g.len * 0.12, ox = o * 0.6, oy = o, cs = Math.cos(rot), sn = Math.sin(rot);
  ctx.save();
  ctx.translate(ox * cs - oy * sn, ox * sn + oy * cs);
  ctx.beginPath();
  addFins(ctx, c);
  addFan(ctx, c);
  addOutline(ctx, c);
  ctx.fillStyle = SHADOW;
  ctx.fill();
  ctx.restore();
}

// px is one screen pixel in the current drawing units, so lines stay crisp at any zoom.
export function drawCreature(ctx, c, px) {
  const col = colors(c.g), g = c.g;

  ctx.beginPath();
  addFins(ctx, c);
  addFan(ctx, c);
  ctx.fillStyle = col.fin;
  ctx.fill();
  ctx.lineWidth = 1.1 * px;
  ctx.strokeStyle = EDGE;
  ctx.stroke();

  if (g.tail === 2) {
    ctx.beginPath();
    addWhip(ctx, c);
    ctx.lineWidth = 1.6 * px;
    ctx.stroke();
  }

  ctx.beginPath();
  addOutline(ctx, c);
  ctx.fillStyle = col.fill;
  ctx.fill();
  ctx.lineWidth = 1.3 * px;
  ctx.stroke();

  ctx.beginPath();
  addStripe(ctx, c);
  ctx.lineWidth = Math.max(px, c.S[3].w * 0.18);
  ctx.strokeStyle = col.stripe;
  ctx.stroke();

  if (g.spots) {
    ctx.beginPath();
    addSpots(ctx, c);
    ctx.fillStyle = col.spot;
    ctx.fill();
  }

  ctx.beginPath();
  addEyes(ctx, c);
  ctx.fillStyle = '#14201F';
  ctx.fill();
  ctx.beginPath();
  addEyes(ctx, c, 0.35);
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.fill();

  if (g.cilia) {
    ctx.beginPath();
    addFrills(ctx, c, 5);
    ctx.lineWidth = 1.6 * px;
    ctx.strokeStyle = col.fin;
    ctx.stroke();
  }
}

export function drawFood(ctx, food) {
  ctx.beginPath();
  for (const f of food) {
    ctx.moveTo(f.x + Math.cos(f.spin) * 2.6, f.y + Math.sin(f.spin) * 2.6);
    ctx.ellipse(f.x, f.y, 2.6, 1.2, f.spin, 0, TAU);
  }
  ctx.fillStyle = '#58773A';
  ctx.fill();
}

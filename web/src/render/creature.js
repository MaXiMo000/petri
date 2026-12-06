import { TAU } from '../util.js';
import { SPINE_POINTS as N, JELLY, SQUID, HUNTS, hasTail, colorIndex } from '../sim/genome.js';
import {
  bellRadius, addOutline, addFins, addFan, addWhip, addTentacles, addArms, addFrills, addMarkings,
  addFeelers, addFangs, addBands, addBones, addSpots, addEyes, addStars,
} from './body.js';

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
const HUNTER_EYE = '#E39B2D'; // hunters have amber eyes with dark pupils
const SHADOW = 'rgba(12,48,52,.3)';
const SHADOW_CLEAR = 'rgba(12,48,52,.14)'; // jellies and glass bodies let light through
const STARS = 10;
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const darken = (c, t) => c.map((v, i) => Math.round(v + ([30, 40, 40][i] - v) * t));

// Skin traits replace the palette color; at most one is present (see cleanTraits).
const SKINS = {
  iridescent: null, // colored per frame, see bodyFill
  glass: { fill: 'rgba(214,236,230,.34)', fin: 'rgba(200,228,222,.5)', edge: 'rgba(28,42,41,.7)', band: 'rgba(28,42,41,.25)' },
  gilded: { fill: '#E8BE5A', fin: '#D9A640', edge: '#5C3F0E', band: 'rgba(110,72,14,.45)', aura: [255, 214, 120] },
  starlit: { fill: '#1E2A4E', fin: '#2C3B6B', edge: '#0B1229', band: 'rgba(140,160,230,.22)', aura: [150, 172, 255] },
};

// Everything about how a genome looks that does not change from frame to frame.
const cache = new WeakMap();
function lookOf(g) {
  let look = cache.get(g);
  if (look) return look;
  const has = (id) => g.traits.includes(id);
  const skin = ['starlit', 'gilded', 'glass', 'iridescent'].find(has) ?? null;
  const base = PALETTE[colorIndex(g)].rgb, light = base[0] + base[1] + base[2] > 600 || skin === 'gilded';
  const own = SKINS[skin] ?? {};
  const hunter = g.diet === HUNTS;
  look = {
    skin, hunter,
    feelers: has('feelers'), banded: has('banded'), glow: has('glow'),
    fill: own.fill ?? rgba(base, 1),
    fin: own.fin ?? rgba(darken(base, 0.25), 1),
    edge: own.edge ?? EDGE,
    band: own.band ?? rgba(darken(base, 0.6), 0.5),
    aura: own.aura ?? null,
    spot: light ? 'rgba(40,52,50,.75)' : 'rgba(255,246,224,.92)',
    stripe: skin === 'starlit' ? 'rgba(150,172,255,.35)' : light ? 'rgba(40,52,50,.35)' : 'rgba(255,246,224,.5)',
    eye: hunter ? HUNTER_EYE : skin === 'starlit' ? '#EFE3BC' : '#14201F',
    glint: hunter ? '#14201F' : skin === 'starlit' ? 'rgba(14,20,42,.85)' : 'rgba(255,255,255,.8)',
  };
  cache.set(g, look);
  return look;
}

const center = (c) => (c.g.form === JELLY ? c.S[1] : c.S[4]);

function bodyFill(ctx, c, look) {
  if (look.skin !== 'iridescent' && look.skin !== 'gilded') return look.fill;
  const h = c.S[0], t = c.S[N - 1];
  const grad = ctx.createLinearGradient(h.x + h.nx * h.w, h.y + h.ny * h.w, t.x - t.nx * t.w, t.y - t.ny * t.w);
  if (look.skin === 'gilded') {
    grad.addColorStop(0, '#F8DE8C');
    grad.addColorStop(0.55, '#E2B04A');
    grad.addColorStop(1, '#B9852A');
  } else {
    const hue = (c.phase * 9) % 360;
    for (let k = 0; k <= 3; k++) grad.addColorStop(k / 3, `hsl(${(hue + k * 70) % 360} 64% 64%)`);
  }
  return grad;
}

// A bright band of light that sweeps along a gilded body every few seconds.
function shine(ctx, c) {
  const h = c.S[0], t = c.S[N - 1], p = ((c.phase * 0.12) % 1.6) - 0.3;
  const grad = ctx.createLinearGradient(h.x, h.y, t.x, t.y);
  grad.addColorStop(Math.max(0, Math.min(1, p - 0.12)), 'rgba(255,250,225,0)');
  grad.addColorStop(Math.max(0, Math.min(1, p)), 'rgba(255,250,225,.65)');
  grad.addColorStop(Math.max(0, Math.min(1, p + 0.12)), 'rgba(255,250,225,0)');
  return grad;
}

// Mythic creatures give off a soft light of their own.
function drawAura(ctx, c, look) {
  const m = center(c), r = c.g.len * 0.95, a = 0.26 + 0.1 * Math.sin(c.phase * 0.5);
  const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
  grad.addColorStop(0, rgba(look.aura, a));
  grad.addColorStop(1, rgba(look.aura, 0));
  ctx.beginPath();
  ctx.arc(m.x, m.y, r, 0, TAU);
  ctx.fillStyle = grad;
  ctx.fill();
}

// Strokes the current path as a colored line with an ink edge, so thin parts read against the water.
function inkLine(ctx, look, width, px) {
  ctx.lineWidth = width + 2 * px;
  ctx.strokeStyle = look.edge;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = look.fin;
  ctx.stroke();
}

// Fins and body as one flat shape, for shadows and not-yet-seen entries in the field guide.
export function drawSilhouette(ctx, c, fill) {
  ctx.beginPath();
  addFins(ctx, c);
  addFan(ctx, c);
  addOutline(ctx, c);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Sunlight comes from the top left, so shadows fall down and right on screen.
// rot is how far the view is rotated, so the shadow keeps that direction in portraits.
export function drawShadow(ctx, c, rot = 0) {
  const o = 7 + c.g.len * 0.12, ox = o * 0.6, oy = o, cs = Math.cos(rot), sn = Math.sin(rot);
  ctx.save();
  ctx.translate(ox * cs - oy * sn, ox * sn + oy * cs);
  drawSilhouette(ctx, c, c.g.form === JELLY || lookOf(c.g).skin === 'glass' ? SHADOW_CLEAR : SHADOW);
  ctx.restore();
}

// px is one screen pixel in the current drawing units, so lines stay crisp at any zoom.
export function drawCreature(ctx, c, px) {
  const g = c.g, look = lookOf(g), jelly = g.form === JELLY;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (look.aura) drawAura(ctx, c, look);

  if (jelly) {
    ctx.beginPath();
    addTentacles(ctx, c);
    inkLine(ctx, look, Math.max(px, g.len * 0.022), px);
  } else {
    if (g.form === SQUID) {
      ctx.beginPath();
      addArms(ctx, c);
      inkLine(ctx, look, Math.max(px, g.len * 0.022), px);
    }
    ctx.beginPath();
    addFins(ctx, c);
    addFan(ctx, c);
    ctx.fillStyle = look.fin;
    ctx.fill();
    ctx.lineWidth = 1.1 * px;
    ctx.strokeStyle = look.edge;
    ctx.stroke();
    if (g.tail === 2 && hasTail(g)) {
      ctx.beginPath();
      addWhip(ctx, c);
      ctx.lineWidth = 1.6 * px;
      ctx.stroke();
    }
  }

  if (look.feelers) {
    ctx.beginPath();
    addFeelers(ctx, c);
    ctx.lineWidth = 1.3 * px;
    ctx.strokeStyle = look.edge;
    ctx.stroke();
  }

  ctx.beginPath();
  addOutline(ctx, c);
  ctx.fillStyle = bodyFill(ctx, c, look);
  ctx.fill();
  if (look.skin === 'gilded') {
    ctx.fillStyle = shine(ctx, c);
    ctx.fill();
  }
  ctx.lineWidth = 1.3 * px;
  ctx.strokeStyle = look.edge;
  ctx.stroke();

  if (look.banded) {
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    addBands(ctx, c);
    ctx.lineWidth = g.len * 0.07;
    ctx.strokeStyle = look.band;
    ctx.stroke();
    ctx.restore();
  }

  if (look.skin === 'glass') {
    ctx.beginPath();
    addBones(ctx, c);
    ctx.lineWidth = 1.1 * px;
    ctx.strokeStyle = 'rgba(28,42,41,.5)';
    ctx.stroke();
  }

  ctx.beginPath();
  addMarkings(ctx, c);
  ctx.lineWidth = Math.max(px, (jelly ? bellRadius(g) : g.len * g.girth) * 0.09);
  ctx.strokeStyle = look.stripe;
  ctx.stroke();

  if (look.skin === 'starlit' || look.glow) drawLights(ctx, c, look);
  else if (g.spots) {
    ctx.beginPath();
    addSpots(ctx, c, g.spots);
    ctx.fillStyle = look.spot;
    ctx.fill();
  }

  if (look.hunter) {
    ctx.beginPath();
    addFangs(ctx, c);
    ctx.fillStyle = '#FBF5E4';
    ctx.fill();
    ctx.lineWidth = px;
    ctx.strokeStyle = look.edge;
    ctx.stroke();
  }

  ctx.beginPath();
  addEyes(ctx, c);
  ctx.fillStyle = look.eye;
  ctx.fill();
  ctx.beginPath();
  addEyes(ctx, c, look.hunter ? 0.5 : 0.35);
  ctx.fillStyle = look.glint;
  ctx.fill();

  if (g.cilia) {
    ctx.beginPath();
    addFrills(ctx, c, jelly ? g.len * 0.06 : 5);
    if (jelly) inkLine(ctx, look, 1.6 * px, px);
    else {
      ctx.lineWidth = 1.6 * px;
      ctx.strokeStyle = look.fin;
      ctx.stroke();
    }
  }
}

// Stars on a starlit body, or glowing spots. Also drawn again over the dark at night, `night`
// (0 to 1) widening the glow. Glowing creatures always show a few spots, so the glow has somewhere to be.
function drawLights(ctx, c, look, night = 0) {
  if (look.skin === 'starlit') {
    for (let k = 0; k < STARS; k++) {
      ctx.beginPath();
      addStars(ctx, c, k, k + 1);
      ctx.fillStyle = `rgba(255,244,214,${0.35 + 0.65 * Math.max(0, Math.sin(c.phase * 0.35 + k * 2.3))})`;
      ctx.fill();
    }
    return;
  }
  const count = Math.max(3, c.g.spots), beat = 0.6 + 0.4 * Math.sin(c.phase * 0.6);
  ctx.beginPath();
  addSpots(ctx, c, count, 2.6 + 2.4 * night);
  ctx.fillStyle = `rgba(214,255,190,${(0.28 + 0.2 * night) * beat})`;
  ctx.fill();
  ctx.beginPath();
  addSpots(ctx, c, count);
  ctx.fillStyle = `rgba(240,255,214,${0.75 + 0.25 * beat})`;
  ctx.fill();
}

const NIGHT_TINT = [10, 22, 46];

/**
 * Darkens everything drawn so far on the canvas by `night` (0 to 1), then lights up the
 * creatures that glow. Call after the creatures are drawn, with the view's own transform.
 */
export function drawNight(ctx, creatures, night, width, height) {
  if (night <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = rgba(NIGHT_TINT, 0.6 * night);
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  for (const c of creatures) {
    const look = lookOf(c.g);
    if (look.skin === 'starlit' || look.glow) drawLights(ctx, c, look, night);
  }
}

// Plain food, golden krill and moon pearls. time is in seconds.
export function drawFood(ctx, food, px, time) {
  ctx.beginPath();
  for (const f of food) {
    if (f.kind !== 0) continue;
    ctx.moveTo(f.x + Math.cos(f.spin) * 2.6, f.y + Math.sin(f.spin) * 2.6);
    ctx.ellipse(f.x, f.y, 2.6, 1.2, f.spin, 0, TAU);
  }
  ctx.fillStyle = '#58773A';
  ctx.fill();

  ctx.beginPath();
  for (const f of food) {
    if (f.kind !== 1) continue;
    ctx.moveTo(f.x + Math.cos(f.spin) * 3.4, f.y + Math.sin(f.spin) * 3.4);
    ctx.arc(f.x, f.y, 3.4, f.spin, f.spin + 3.8);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#EAA43C';
  ctx.stroke();

  for (const f of food) {
    if (f.kind !== 2) continue;
    const beat = 0.5 + 0.5 * Math.sin(time * 2.6);
    ctx.beginPath();
    ctx.arc(f.x, f.y, 10 + beat * 6, 0, TAU);
    ctx.fillStyle = `rgba(255,250,228,${0.16 + 0.12 * beat})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4.8, 0, TAU);
    ctx.fillStyle = '#FBF5E4';
    ctx.fill();
    ctx.lineWidth = 1.2 * px;
    ctx.strokeStyle = 'rgba(28,42,41,.55)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(f.x - 1.5, f.y - 1.5, 1.4, 0, TAU);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }
}

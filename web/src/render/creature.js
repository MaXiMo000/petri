import { TAU } from '../util.js';
import { SPINE_POINTS as N, JELLY, SQUID, HUNTS, bellRadius, hasTail, colorIndex } from '../sim/genome.js';
import {
  addOutline, addFins, addFan, addWhip, addTentacles, addArms, addFrills, addMarkings,
  addFeelers, addFangs, addBands, addBones, addSpots, addEyes, addStars,
} from './body.js';

// Order matches the genome's color index.
export const PALETTE = [
  { name: 'Ochre', rgb: [219, 162, 77] },
  { name: 'Rose', rgb: [211, 131, 141] },
  { name: 'Heather', rgb: [151, 129, 177] },
  { name: 'Shell', rgb: [239, 228, 201] },
  { name: 'Slate blue', rgb: [80, 120, 155] },
  { name: 'Rust', rgb: [176, 90, 59] },
  { name: 'Moss', rgb: [164, 179, 107] },
];

const EDGE = '#1C2A29';
const HUNTER_EYE = '#E39B2D'; // hunters have amber eyes with dark pupils
const SHADOW = 'rgba(12,48,52,.3)';
const SHADOW_CLEAR = 'rgba(12,48,52,.14)'; // jellies and glass bodies let light through
const STARS = 10;
const STARLIGHT = 'rgb(255,244,214)', GLOW_HALO = 'rgb(214,255,190)', GLOW_SPOT = 'rgb(240,255,214)', PEARL_HALO = 'rgb(255,250,228)';
const IRIDESCENT_SPAN = 210; // degrees of hue along an iridescent body
const IRIDESCENT_STEP = 60;  // degrees between its color stops; a whole number of steps makes a turn, so the colors wrap seamlessly
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const darken = (c, t) => c.map((v, i) => Math.round(v + ([30, 40, 40][i] - v) * t));

// Skin traits replace the palette color; at most one is present (see cleanTraits).
const SKINS = {
  iridescent: null, // colored by a gradient that slides along the body, see fillBody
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

// Gradients are made once per canvas, along a unit line or circle, and laid over each body with
// a transform when filling, so a frame allocates none.
const made = new WeakMap();
function gradientsOf(ctx) {
  let g = made.get(ctx);
  if (g) return g;
  const line = (to, stops) => {
    const grad = ctx.createLinearGradient(0, 0, to, 0);
    for (const [at, color] of stops) grad.addColorStop(at / to, color);
    return grad;
  };
  const glow = (c) => {
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, rgba(c, 1));
    grad.addColorStop(1, rgba(c, 0));
    return grad;
  };
  // One body length is 1. The iridescent hues run a whole turn on past the body, so they can slide along it.
  const hues = Math.ceil((360 + IRIDESCENT_SPAN) / IRIDESCENT_STEP);
  g = {
    gilded: line(1, [[0, '#F8DE8C'], [0.55, '#E2B04A'], [1, '#B9852A']]),
    iridescent: line((hues * IRIDESCENT_STEP) / IRIDESCENT_SPAN, Array.from({ length: hues + 1 }, (_, k) => [(k * IRIDESCENT_STEP) / IRIDESCENT_SPAN, `hsl(${(k * IRIDESCENT_STEP) % 360} 46% 66%)`])),
    shine: line(0.24, [[0, 'rgba(255,250,225,0)'], [0.12, 'rgba(255,250,225,.65)'], [0.24, 'rgba(255,250,225,0)']]),
    aura: new Map(Object.values(SKINS).filter((k) => k?.aura).map((k) => [k.aura, glow(k.aura)])),
  };
  made.set(ctx, g);
  return g;
}

// Fills the current path with a gradient made along the x axis, so that `from` on it lands on
// (x0, y0) and `from + 1` on (x1, y1).
function fillAlong(ctx, gradient, x0, y0, x1, y1, from = 0) {
  const dx = x1 - x0, dy = y1 - y0;
  ctx.save();
  ctx.transform(dx, dy, -dy, dx, x0, y0);
  ctx.translate(-from, 0);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
}

// Fills the current path, the body's outline, with its color or skin. A gilded body has a band
// of light sweeping along it every few seconds; an iridescent one's colors drift along it.
function fillBody(ctx, c, look) {
  if (look.skin !== 'iridescent' && look.skin !== 'gilded') {
    ctx.fillStyle = look.fill;
    ctx.fill();
    return;
  }
  const h = c.S[0], t = c.S[N - 1], g = gradientsOf(ctx);
  if (look.skin === 'iridescent') {
    fillAlong(ctx, g.iridescent, h.x + h.nx * h.w, h.y + h.ny * h.w, t.x - t.nx * t.w, t.y - t.ny * t.w, ((c.phase * 9) % 360) / IRIDESCENT_SPAN);
    return;
  }
  fillAlong(ctx, g.gilded, h.x + h.nx * h.w, h.y + h.ny * h.w, t.x - t.nx * t.w, t.y - t.ny * t.w);
  const band = ((c.phase * 0.12) % 1.6) - 0.3; // where the light is along the body, from before the head to past the tail
  fillAlong(ctx, g.shine, h.x, h.y, t.x, t.y, 0.12 - band);
}

// Mythic creatures give off a soft light of their own.
function drawAura(ctx, c, look) {
  const m = center(c), r = c.g.len * 0.95;
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.scale(r, r);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.globalAlpha *= 0.26 + 0.1 * Math.sin(c.phase * 0.5);
  ctx.fillStyle = gradientsOf(ctx).aura.get(look.aura);
  ctx.fill();
  ctx.restore();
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
  fillBody(ctx, c, look);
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
// Their alpha is on top of whatever the caller set (a faded portrait, say).
function drawLights(ctx, c, look, night = 0) {
  const alpha = ctx.globalAlpha;
  if (look.skin === 'starlit') {
    ctx.fillStyle = STARLIGHT;
    for (let k = 0; k < STARS; k++) {
      ctx.beginPath();
      addStars(ctx, c, k, k + 1);
      ctx.globalAlpha = alpha * (0.35 + 0.65 * Math.max(0, Math.sin(c.phase * 0.35 + k * 2.3)));
      ctx.fill();
    }
  } else {
    const count = Math.max(3, c.g.spots), beat = 0.6 + 0.4 * Math.sin(c.phase * 0.6);
    ctx.beginPath();
    addSpots(ctx, c, count, 2.6 + 2.4 * night);
    ctx.fillStyle = GLOW_HALO;
    ctx.globalAlpha = alpha * (0.28 + 0.2 * night) * beat;
    ctx.fill();
    ctx.beginPath();
    addSpots(ctx, c, count);
    ctx.fillStyle = GLOW_SPOT;
    ctx.globalAlpha = alpha * (0.75 + 0.25 * beat);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
}

const NIGHT_TINT = 'rgb(10,22,46)';

/**
 * Darkens everything drawn so far on the canvas by `night` (0 to 1), then lights up the
 * creatures that glow. Call after the creatures are drawn, with the view's own transform.
 */
export function drawNight(ctx, creatures, night, width, height) {
  if (night <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha *= 0.6 * night;
  ctx.fillStyle = NIGHT_TINT;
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
    const alpha = ctx.globalAlpha;
    ctx.fillStyle = PEARL_HALO;
    ctx.globalAlpha = alpha * (0.16 + 0.12 * beat);
    ctx.fill();
    ctx.globalAlpha = alpha;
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

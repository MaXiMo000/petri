import { randomGenome, sanitizeGenome, colorIndex, hueForColor } from '../sim/genome.js';
import { randomGenus, cleanName, epithet } from '../sim/names.js';
import { makeSpine, followSpine } from '../sim/world.js';
import { computeBody } from '../render/body.js';
import { PALETTE, drawCreature, drawShadow } from '../render/creature.js';
import { createWater } from '../render/water.js';

// Plain words for slider values; the scale for each slider's raw value is in SCALE.
const WORDS = {
  len: (v) => (v < 30 ? 'Short' : v < 42 ? 'Medium' : 'Long'),
  girth: (v) => (v < 0.27 ? 'Slender' : v < 0.36 ? 'Medium' : 'Stout'),
  spots: (v) => (v === 0 ? 'None' : String(v)),
  speed: (v) => (v < 0.85 ? 'Slow' : v < 1.2 ? 'Steady' : 'Fast'),
  sight: (v) => (v < 100 ? 'Short' : v < 170 ? 'Fair' : 'Keen'),
};
const SCALE = { len: 1, girth: 100, spots: 1, speed: 100, sight: 1 };
const ORBIT = 120; // the preview creature swims a slow circle this wide, in world units
const MID_LEN = 38; // halfway along the length slider
const NO_RIPPLES = new Float32Array(16);

/**
 * The "Design a creature" dialog: a live preview swimming in pool water plus the controls.
 * onRelease(genome, by, genus, species) runs when the person releases their design.
 */
export function createDesigner({ dialog, onRelease }) {
  const form = dialog.querySelector('form');
  const f = form.elements;
  const box = dialog.querySelector('.designer-preview');
  const canvas = dialog.querySelector('.preview-creature');
  const waterCanvas = dialog.querySelector('.preview-water');
  const nameOut = dialog.querySelector('.preview-binomial');
  const outputs = Object.fromEntries(Object.keys(WORDS).map((k) => [k, dialog.querySelector(`output[for="${f[k].id}"]`)]));
  const ctx = canvas.getContext('2d');
  const fish = { g: null, phase: 0, angle: 0, spine: null, scale: 0 };
  let genus = randomGenus(), lights = 5;
  let water = null, waterTried = false, W = 0, H = 0, dpr = 1;

  const swatches = dialog.querySelector('.swatches');
  swatches.style.setProperty('--count', PALETTE.length);
  PALETTE.forEach((p, i) => {
    const label = document.createElement('label');
    label.className = 'swatch';
    label.style.setProperty('--swatch', `rgb(${p.rgb.join(',')})`);
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'color', value: String(i) });
    input.setAttribute('aria-label', p.name);
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    label.append(input, dot);
    swatches.append(label);
  });

  const species = () => {
    const name = cleanName(f.designer.value);
    return name ? epithet(name) : 'nova';
  };

  function readForm() {
    return sanitizeGenome({
      hue: hueForColor(+f.color.value),
      len: f.len.value,
      girth: f.girth.value / SCALE.girth,
      spots: f.spots.value,
      cilia: f.cilia.checked,
      tail: f.tail.value,
      fins: f.fins.value,
      eyes: f.eyes.value,
      speed: f.speed.value / SCALE.speed,
      sight: f.sight.value,
      lights,
    });
  }

  function writeForm(g) {
    f.color.value = String(colorIndex(g));
    for (const k of Object.keys(SCALE)) f[k].value = String(Math.round(g[k] * SCALE[k]));
    f.cilia.checked = g.cilia;
    f.tail.value = String(g.tail);
    f.fins.value = String(g.fins);
    f.eyes.value = String(g.eyes);
    lights = g.lights;
  }

  function sync() {
    fish.g = readForm();
    for (const k of Object.keys(WORDS)) {
      const input = f[k], word = WORDS[k](fish.g[k]);
      outputs[k].textContent = word;
      input.setAttribute('aria-valuetext', word);
      input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
    }
    nameOut.textContent = `${genus} ${species()}`;
  }

  function surprise() {
    genus = randomGenus();
    writeForm(randomGenome());
    sync();
  }

  function measure() {
    const r = box.getBoundingClientRect();
    W = r.width;
    H = r.height;
    if (!W || !H) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (!waterTried) {
      waterTried = true;
      water = createWater(waterCanvas);
      if (!water) waterCanvas.hidden = true;
    }
    water?.resize(W, H, Math.min(dpr, 1.5));
  }

  function open() {
    if (!fish.g) surprise();
    else { genus = randomGenus(); sync(); }
    dialog.returnValue = '';
    dialog.showModal();
    measure();
  }

  // The preview swims a slow circle while the camera rides along, so the water flows past.
  function render(dt, time) {
    if (!dialog.open || !W || !fish.g) return;
    const g = fish.g;
    fish.angle += (dt * 30 * g.speed) / ORBIT;
    const hx = Math.cos(fish.angle) * ORBIT, hy = Math.sin(fish.angle) * ORBIT;
    if (!fish.spine) fish.spine = makeSpine(hx, hy, fish.angle + Math.PI / 2, g.len);
    fish.spine[0].x = hx;
    fish.spine[0].y = hy;
    followSpine(fish.spine, g.len);
    fish.phase += dt * (3.5 + g.speed * 3.5);
    computeBody(fish);

    // Zoom to a medium body length, partly following the real one, so the length slider visibly changes size.
    const target = Math.min(W, H) / (Math.sqrt(g.len * MID_LEN) * 2.6);
    fish.scale = fish.scale ? fish.scale + (target - fish.scale) * (1 - Math.exp(-dt * 6)) : target;
    const s = fish.scale, center = fish.spine[4];
    water?.draw(center.x, center.y, s, time, 0, NO_RIPPLES);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - center.x * s), dpr * (H / 2 - center.y * s));
    drawShadow(ctx, fish);
    drawCreature(ctx, fish, 1 / s);
  }

  form.addEventListener('input', sync);
  dialog.querySelector('.preview-surprise').addEventListener('click', surprise);
  for (const button of dialog.querySelectorAll('[data-dismiss]')) button.addEventListener('click', () => dialog.close('cancel'));
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'release') return;
    const name = cleanName(f.designer.value);
    onRelease(readForm(), name ? `@${name}` : 'you', genus, species());
    fish.g = null; // the next design starts fresh
  });
  new ResizeObserver(measure).observe(box);

  return { open, render, isOpen: () => dialog.open };
}

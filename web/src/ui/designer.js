import { JELLY, SQUID, hasTail, randomGenome, sanitizeGenome, colorIndex, hueForColor } from '../sim/genome.js';
import { randomGenus, cleanName, epithet } from '../sim/names.js';
import { makeSpine, followSpine } from '../sim/world.js';
import { computeBody } from '../render/body.js';
import { PALETTE, drawCreature, drawShadow } from '../render/creature.js';
import { createWater } from '../render/water.js';
import { load, save, NAME_KEY } from '../storage.js';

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
// The fins control sets a jelly's tentacles and the size of a squid's fins instead.
const FIN_WORDS = ['None', 'One', 'Two', 'Three'];
const TENTACLE_WORDS = ['Four', 'Six', 'Eight', 'Ten'];
const MANTLE_FIN_WORDS = ['None', 'Small', 'Wide', 'Skirt'];
const HABIT_HINTS = [
  'Roams the pool looking for food.',
  'Swims with its family, saving energy in their wake, though they chase the same food.',
  'Waits in place and burns little, but food has to drift its way.',
];
const DIET_HINTS = [
  'Eats the plankton that drifts through the pool.',
  'Also catches creatures much smaller than itself from big families, but burns more energy.',
];
const NO_RIPPLES = new Float32Array(16);

/**
 * The "Design a creature" dialog: a live preview swimming in pool water plus the controls.
 * onRelease(genome, handle, genus) sends the design to the pool and resolves to
 * { ok } or { ok: false, error }; the dialog stays open with the message when it fails.
 * swimming(form) tells how many creatures with a body type are in the pool.
 */
export function createDesigner({ dialog, onRelease, swimming }) {
  const form = dialog.querySelector('form');
  const f = form.elements;
  const box = dialog.querySelector('.designer-preview');
  const canvas = dialog.querySelector('.preview-creature');
  const waterCanvas = dialog.querySelector('.preview-water');
  const nameOut = dialog.querySelector('.preview-binomial');
  const outputs = Object.fromEntries(Object.keys(WORDS).map((k) => [k, dialog.querySelector(`output[for="${f[k].id}"]`)]));
  const ctx = canvas.getContext('2d');
  const pet = { g: null, phase: 0, angle: 0, spine: null, scale: 0 };
  const tailField = dialog.querySelector('.field-tail'), finsLegend = dialog.querySelector('.legend-fins');
  const finLabels = [...form.querySelectorAll('input[name="fins"] + span')], ciliaLabel = dialog.querySelector('.label-cilia');
  const formHint = dialog.querySelector('#hint-form'), habitHint = dialog.querySelector('#hint-habit'), dietHint = dialog.querySelector('#hint-diet');
  const releaseButton = dialog.querySelector('button[value="release"]'), errorOut = dialog.querySelector('.designer-error');
  let genus = randomGenus(), shownForm = -1, releasing = false;
  let water = null, waterTried = false, W = 0, H = 0, dpr = 1;
  f.designer.value = cleanName(load(NAME_KEY));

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
      form: f.form.value,
      hue: hueForColor(+f.color.value),
      len: f.len.value,
      girth: f.girth.value / SCALE.girth,
      spots: f.spots.value,
      cilia: f.cilia.checked,
      tail: f.tail.value,
      fins: f.fins.value,
      eyes: f.eyes.value,
      habit: f.habit.value,
      diet: f.diet.value,
      speed: f.speed.value / SCALE.speed,
      sight: f.sight.value,
    });
  }

  function writeForm(g) {
    f.form.value = String(g.form);
    f.color.value = String(colorIndex(g));
    for (const k of Object.keys(SCALE)) f[k].value = String(Math.round(g[k] * SCALE[k]));
    f.cilia.checked = g.cilia;
    f.tail.value = String(g.tail);
    f.fins.value = String(g.fins);
    f.eyes.value = String(g.eyes);
    f.habit.value = String(g.habit);
    f.diet.value = String(g.diet);
  }

  // Jellies have tentacles and squid have mantle fins, and neither has a tail, so those controls change with the form.
  function syncForm(g) {
    if (g.form === shownForm) return;
    shownForm = g.form;
    const jelly = g.form === JELLY, squid = g.form === SQUID;
    tailField.hidden = !hasTail(g);
    finsLegend.textContent = jelly ? 'Tentacles' : squid ? 'Fins' : 'Pairs of fins';
    finLabels.forEach((span, i) => { span.textContent = (jelly ? TENTACLE_WORDS : squid ? MANTLE_FIN_WORDS : FIN_WORDS)[i]; });
    ciliaLabel.textContent = jelly ? 'Frills around its bell' : squid ? 'Frills along its mantle' : 'Frills along its sides';
  }

  function sync() {
    pet.g = readForm();
    syncForm(pet.g);
    const others = swimming(pet.g.form);
    formHint.textContent = others ? `${others} in the pool right now.` : 'None in the pool right now. Yours would be the only one.';
    habitHint.textContent = HABIT_HINTS[pet.g.habit];
    dietHint.textContent = DIET_HINTS[pet.g.diet];
    for (const k of Object.keys(WORDS)) {
      const input = f[k], word = WORDS[k](pet.g[k]);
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

  function showError(message) {
    errorOut.hidden = !message;
    errorOut.textContent = message;
  }

  async function release() {
    const name = cleanName(f.designer.value);
    if (!name) {
      showError('Add your name so people know who designed it.');
      f.designer.focus();
      return;
    }
    save(NAME_KEY, name);
    releasing = true;
    releaseButton.disabled = true;
    releaseButton.textContent = 'Releasing…';
    const result = await onRelease(readForm(), name, genus);
    releasing = false;
    releaseButton.disabled = false;
    releaseButton.textContent = 'Release into the pool';
    if (!result.ok) {
      showError(result.error);
      return;
    }
    pet.g = null; // the next design starts fresh
    dialog.close('release');
  }

  // Opens on the last unreleased design, a random one, or `from`: a creature's genes to start from.
  function open(from) {
    if (!from && !pet.g) surprise();
    else {
      genus = randomGenus();
      if (from) writeForm(from);
      sync();
    }
    showError('');
    dialog.returnValue = '';
    dialog.showModal();
    measure();
  }

  // The preview swims a slow circle while the camera rides along, so the water flows past.
  function render(dt, time) {
    if (!dialog.open || !W || !pet.g) return;
    const g = pet.g;
    pet.angle += (dt * 30 * g.speed) / ORBIT;
    const hx = Math.cos(pet.angle) * ORBIT, hy = Math.sin(pet.angle) * ORBIT;
    if (!pet.spine) pet.spine = makeSpine(hx, hy, pet.angle + Math.PI / 2, g.len);
    pet.spine[0].x = hx;
    pet.spine[0].y = hy;
    followSpine(pet.spine, g.len);
    pet.phase += dt * (3.5 + g.speed * 3.5);
    computeBody(pet);

    // Zoom to a medium body length, partly following the real one, so the length slider visibly changes size.
    const target = Math.min(W, H) / (Math.sqrt(g.len * MID_LEN) * 2.6);
    pet.scale = pet.scale ? pet.scale + (target - pet.scale) * (1 - Math.exp(-dt * 6)) : target;
    const s = pet.scale, center = pet.spine[g.form === JELLY ? 3 : 4];
    water?.draw(center.x, center.y, s, time, 0, NO_RIPPLES);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - center.x * s), dpr * (H / 2 - center.y * s));
    drawShadow(ctx, pet);
    drawCreature(ctx, pet, 1 / s);
  }

  form.addEventListener('input', sync);
  dialog.querySelector('.preview-surprise').addEventListener('click', surprise);
  for (const button of dialog.querySelectorAll('[data-dismiss]')) button.addEventListener('click', () => dialog.close('cancel'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!releasing) release();
  });
  f.designer.addEventListener('input', () => showError(''));
  new ResizeObserver(measure).observe(box);

  return { open, render, isOpen: () => dialog.open };
}

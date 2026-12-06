import { TRAITS, knownTraits, oddsText } from '../sim/traits.js';
import { sanitizeGenome, hueForColor } from '../sim/genome.js';
import { makeSpine } from '../sim/world.js';
import { computeBody } from '../render/body.js';
import { drawCreature, drawShadow, drawSilhouette } from '../render/creature.js';
import { load, save } from '../storage.js';
import { createSheet } from './sheet.js';
import { el, setText } from './dom.js';
import { WILD } from '../sim/names.js';

const KEY = 'petri.seen';
const UNSEEN = 'rgba(29,50,50,.16)';
// Every trait is shown on the same creature, so the trait is the only difference.
const SAMPLE = { form: 0, hue: hueForColor(4), len: 40, girth: 0.32, speed: 1, sight: 120, fins: 2, tail: 1, eyes: 2, spots: 3, cilia: false };

/**
 * The field guide: every rare trait, grouped by tier. A trait is added the first time you
 * open the card of a creature that has it. Portraits swim in place while the guide is open.
 * loadFirsts() resolves to who first bred each trait in the shared pool, or null.
 */
export function createGuide({ dialog, openButton, count, loadFirsts }) {
  createSheet(dialog);
  const seen = new Set(knownTraits(load(KEY)));
  const entries = TRAITS.map((trait) => {
    const li = el('li', 'entry');
    const canvas = el('canvas', 'entry-art');
    canvas.setAttribute('aria-hidden', 'true');
    const text = el('div', 'entry-text');
    const name = el('h4', 'entry-name', trait.name);
    const blurb = el('p', 'entry-blurb');
    const odds = el('p', 'entry-odds', oddsText(trait));
    const first = el('p', 'entry-first');
    text.append(name, blurb, odds, first);
    li.append(canvas, text);
    dialog.querySelector(`[data-tier="${trait.tier}"]`).append(li);
    const g = sanitizeGenome({ ...SAMPLE, traits: [trait.id] });
    const creature = { g, phase: TRAITS.indexOf(trait) * 1.7, spine: makeSpine(g.len * 0.5, 0, 0, g.len) };
    return { trait, li, canvas, blurb, first, creature, ctx: canvas.getContext('2d'), w: 0, h: 0 };
  });
  let dpr = 1;

  function update() {
    for (const e of entries) {
      const known = seen.has(e.trait.id);
      e.li.classList.toggle('is-unseen', !known);
      e.blurb.textContent = known ? e.trait.blurb : 'Not spotted yet.';
    }
    count.textContent = `${seen.size} of ${TRAITS.length}`;
    openButton.setAttribute('aria-label', `Field guide, ${seen.size} of ${TRAITS.length} rare traits spotted`);
  }

  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const e of entries) {
      e.w = e.canvas.clientWidth;
      e.h = e.canvas.clientHeight;
      e.canvas.width = Math.round(e.w * dpr);
      e.canvas.height = Math.round(e.h * dpr);
    }
  }

  function render(dt) {
    if (!dialog.open) return;
    for (const e of entries) {
      const c = e.creature, len = c.g.len;
      if (!e.w) continue;
      c.phase += dt * 4.5;
      computeBody(c);
      const k = Math.min((e.w * 0.78) / (len * 1.5), (e.h * 0.8) / (len * 0.75));
      e.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      e.ctx.clearRect(0, 0, e.w, e.h);
      e.ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (e.w / 2 - c.spine[4].x * k), dpr * (e.h / 2 - c.spine[4].y * k));
      if (seen.has(e.trait.id)) {
        drawShadow(e.ctx, c);
        drawCreature(e.ctx, c, 1 / k);
      } else {
        drawSilhouette(e.ctx, c, UNSEEN);
      }
    }
  }

  // Records the traits of a creature you looked at. Returns the names of any that are new to you.
  function spot(traits) {
    const fresh = traits.filter((id) => !seen.has(id));
    if (!fresh.length) return [];
    for (const id of fresh) seen.add(id);
    save(KEY, [...seen]);
    update();
    return TRAITS.filter((t) => fresh.includes(t.id)).map((t) => t.name);
  }

  async function showFirsts() {
    const firsts = await loadFirsts();
    if (!firsts) return;
    for (const e of entries) {
      const f = firsts[e.trait.id];
      setText(e.first, !f ? 'Not bred in this pool yet.'
        : f.by === WILD ? `First bred on day ${f.day} by a wild family.` : `First bred on day ${f.day} in a family by ${f.by}.`);
    }
  }

  openButton.addEventListener('click', () => {
    dialog.showModal();
    showFirsts();
  });
  const resized = new ResizeObserver(measure);
  for (const e of entries) resized.observe(e.canvas);
  update();
  return { spot, render };
}

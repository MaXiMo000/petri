import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeGenome, randomGenome } from '../web/src/sim/genome.js';
import { makeSpine } from '../web/src/sim/world.js';
import { computeBody } from '../web/src/render/body.js';
import { drawCreature, drawShadow, drawFood, drawNight } from '../web/src/render/creature.js';

// Stands in for a canvas 2D context: drawing calls do nothing, save() and restore() keep its
// settings as a canvas does, color stops must be between 0 and 1, and it counts the gradients
// made and keeps every color set as a string.
function recordingContext() {
  const seen = { gradients: 0, colors: new Set() }, saved = [];
  const gradient = () => {
    seen.gradients++;
    return { addColorStop(at) { if (!(at >= 0 && at <= 1)) throw new RangeError(`color stop at ${at}`); } };
  };
  return new Proxy({ globalAlpha: 1 }, {
    get(state, key) {
      if (key === 'seen') return { ...seen, unrestored: saved.length };
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient;
      if (key === 'save') return () => saved.push({ ...state });
      if (key === 'restore') return () => Object.assign(state, saved.pop());
      return key in state ? state[key] : () => {};
    },
    set(state, key, value) {
      if (typeof value === 'string' && key.endsWith('Style')) seen.colors.add(value);
      state[key] = value;
      return true;
    },
  });
}

test('after the first frame, drawing makes no gradients or color strings', () => {
  const ctx = recordingContext();
  const creatures = ['iridescent', 'gilded', 'starlit', 'glow'].map((trait, i) => {
    const g = sanitizeGenome({ ...randomGenome(), traits: [trait], spots: 4 });
    return { g, phase: 0, spine: makeSpine(i * 80, 0, 0.3, g.len) };
  });
  const food = [{ x: 0, y: 0, kind: 2, spin: 0 }];
  const frame = (phase) => {
    for (const c of creatures) {
      c.phase = phase;
      computeBody(c);
      ctx.globalAlpha = 0.45; // as for a creature no longer alive, in its card
      drawShadow(ctx, c);
      drawCreature(ctx, c, 1);
      assert.equal(ctx.globalAlpha, 0.45, 'drawing keeps the alpha it was given');
    }
    drawFood(ctx, food, 1, phase);
    drawNight(ctx, creatures, 0.8, 100, 100);
    assert.equal(ctx.seen.unrestored, 0, 'every save() is restored');
  };
  frame(1);
  const { gradients } = ctx.seen, colors = new Set(ctx.seen.colors);
  for (const phase of [2.5, 7.25, 31]) frame(phase);
  assert.ok(gradients > 0);
  assert.equal(ctx.seen.gradients, gradients, 'gradients are made once per canvas');
  assert.deepEqual([...ctx.seen.colors].filter((c) => !colors.has(c)), [], 'no color is made for the moment');
});

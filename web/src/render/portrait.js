import { computeBody } from './body.js';
import { drawCreature, drawShadow } from './creature.js';

/**
 * Draws a creature large and level, centered in a w x h box at the context's origin, for the
 * creature card and saved pictures. lineScale thickens outlines for big pictures.
 */
export function drawPortrait(ctx, c, w, h, lineScale = 1) {
  computeBody(c);
  const mid = c.S[4], angle = Math.atan2(mid.fy, mid.fx);
  const k = Math.min((w * 0.72) / (c.g.len * 1.45), (h * 0.78) / (c.g.len * 0.9));
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(k, k);
  ctx.rotate(-angle);
  ctx.translate(-mid.x, -mid.y);
  drawShadow(ctx, c, angle);
  drawCreature(ctx, c, lineScale / k);
  ctx.restore();
}

// The warm sand behind a portrait.
export function sandFill(ctx, w, h) {
  const sand = ctx.createRadialGradient(w * 0.35, h * 0.3, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  sand.addColorStop(0, '#DCCAA4');
  sand.addColorStop(1, '#BBA57A');
  return sand;
}

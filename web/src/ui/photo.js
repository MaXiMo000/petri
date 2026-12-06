import { describe } from '../sim/genome.js';
import { WILD, binomial, isHybrid } from '../sim/names.js';
import { ageText } from '../sim/world.js';
import { drawPortrait, sandFill } from '../render/portrait.js';

const W = 1080, H = 1350, PAD = 72, ART = 820;
const FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const INK = { bg: '#213838', title: '#F0E4CA', body: '#C9D3CC', muted: '#A9B9AF', accent: '#8ED6C2' };

// Splits text into lines that fit maxWidth with the context's current font.
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// A portrait picture of a creature with its name, generation, description and designer.
function paint(c) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d'), fam = c.fam, art = W - PAD * 2;
  ctx.fillStyle = INK.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(PAD, PAD);
  ctx.beginPath();
  ctx.roundRect(0, 0, art, ART, 36);
  ctx.fillStyle = sandFill(ctx, art, ART);
  ctx.fill();
  ctx.clip();
  drawPortrait(ctx, c, art, ART, 2.2);
  ctx.restore();

  let y = PAD + ART + 92;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.title;
  ctx.font = `italic 700 68px ${FONT}`;
  ctx.fillText(binomial(fam), PAD, y);
  y += 54;
  ctx.fillStyle = INK.muted;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(`Generation ${c.generation}, ${ageText(c.age)} old`, PAD, y);
  y += 58;
  ctx.fillStyle = INK.body;
  ctx.font = `500 32px ${FONT}`;
  for (const line of wrap(ctx, describe(c.g), art).slice(0, 3)) { ctx.fillText(line, PAD, y); y += 44; }

  const credit = fam.by === WILD ? (isHybrid(fam) ? 'A wild hybrid' : 'Drifted in on the tide') : `Designed by ${fam.partner ? `${fam.by} and ${fam.partner}` : fam.by}`;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = INK.muted;
  ctx.fillText(credit, PAD, H - PAD);
  ctx.textAlign = 'right';
  ctx.fillStyle = INK.accent;
  ctx.fillText(location.host, W - PAD, H - PAD);
  return canvas;
}

/**
 * Makes a picture of a creature. Phones that can share files open the share sheet;
 * everywhere else the picture downloads. `button` shows progress and the result.
 */
export async function savePhoto(button, c) {
  const label = button.textContent;
  button.disabled = true;
  try {
    await document.fonts.ready;
    const blob = await new Promise((resolve) => paint(c).toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No picture');
    const name = `${binomial(c.fam).replace(' ', '-').toLowerCase()}-gen-${c.generation}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ files: [file], title: binomial(c.fam) });
      } catch (err) {
        if (err?.name !== 'AbortError') throw err;
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch {
    button.textContent = 'Could not save';
    setTimeout(() => { button.textContent = label; }, 2000);
  } finally {
    button.disabled = false;
  }
}

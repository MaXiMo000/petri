// Redraws web/preview.jpg, the picture shown when a link to the site is shared, with the real
// page: a pool lived in for a while and saved at a calm morning, served and drawn in headless
// Chrome at a desktop size, then shrunk to 1200 x 630.
// Usage: npm run preview [-- <output.jpg>]
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld, DAY } from '../web/src/sim/world.js';
import { startServer } from '../server/app.js';
import { launch } from '../tests/chrome.mjs';

const out = process.argv[2] ?? new URL('../web/preview.jpg', import.meta.url);
const hour = (world) => (world.time() / (6 * DAY)) % 1; // 0 to 1 through a day and a night
const morning = (world) => hour(world) > 0.18 && hour(world) < 0.3 && world.weather() === 'calm';

const dataDir = mkdtempSync(join(tmpdir(), 'petri-preview-'));
const world = createWorld({ onEvent() {} });
for (let t = 0; t < 600 || !morning(world); t += 0.05) world.simulate(0.05);
writeFileSync(join(dataDir, 'pool.json'), JSON.stringify(world.snapshot()));

const app = await startServer({ port: 0, host: '127.0.0.1', dataDir, log: () => {} });
const browser = await launch({ width: 1600, height: 840 });
try {
  await browser.goto(app.url);
  await browser.waitFor(`document.body.classList.contains('is-ready') && /^[1-9]/.test(document.getElementById('stats').textContent)`);
  // Closer in, and only the pitch: no hint chips, weekly challenge or buttons along the bottom.
  await browser.evaluate(`for (const el of document.querySelectorAll('.pool-foot, .panel-foot, #challenge-open')) el.hidden = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }))`);
  await new Promise((resolve) => setTimeout(resolve, 4000)); // the camera settles
  writeFileSync(out, await browser.screenshot({ quality: 88, shrink: 0.75 }));
  console.log(`Saved ${out}`);
} finally {
  await browser.close();
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}

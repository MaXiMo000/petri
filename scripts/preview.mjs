// Redraws the pictures of the pool with the real page: web/preview.jpg, shown when a link to the
// site is shared, and docs/pool.jpg at the top of the README. The pool is lived in for a while and
// saved at a calm morning, then served and drawn in headless Chrome.
// Usage: npm run preview [-- <folder to save both in instead>]
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld, DAY } from '../web/src/sim/world.js';
import { startServer } from '../server/app.js';
import { launch } from '../tests/chrome.mjs';

const SHOTS = [
  // Closer in, and only the pitch: no hint chips, weekly challenge or buttons along the bottom.
  {
    file: '../web/preview.jpg', width: 1600, height: 840, shrink: 0.75,
    setup: `for (const el of document.querySelectorAll('.pool-foot, .panel-foot, #challenge-open')) el.hidden = true;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }))`,
  },
  // The whole page, following a creature with its card open (the focus ring a keyboard user would see is left out).
  { file: '../docs/pool.jpg', width: 1440, height: 900, shrink: 0.8, setup: `document.getElementById('pick').click(); document.activeElement.blur()` },
];

const into = process.argv[2];
const hour = (world) => (world.time() / (6 * DAY)) % 1; // 0 to 1 through a day and a night
const morning = (world) => hour(world) > 0.18 && hour(world) < 0.3 && world.weather() === 'calm';

const dataDir = mkdtempSync(join(tmpdir(), 'petri-preview-'));
const world = createWorld({ onEvent() {} });
for (let t = 0; t < 600 || !morning(world); t += 0.05) world.simulate(0.05);
writeFileSync(join(dataDir, 'pool.json'), JSON.stringify(world.snapshot()));

const app = await startServer({ port: 0, host: '127.0.0.1', dataDir, log: () => {} });
const browser = await launch();
try {
  for (const { file, width, height, shrink, setup } of SHOTS) {
    await browser.resize(width, height);
    await browser.goto(app.url);
    await browser.waitFor(`document.body.classList.contains('is-ready') && /^[1-9]/.test(document.getElementById('stats').textContent)`);
    await browser.evaluate(setup);
    await new Promise((resolve) => setTimeout(resolve, 4000)); // the camera settles
    const out = into ? join(into, basename(file)) : fileURLToPath(new URL(file, import.meta.url));
    writeFileSync(out, await browser.screenshot({ quality: 88, shrink }));
    console.log(`Saved ${out}`);
  }
} finally {
  await browser.close();
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}

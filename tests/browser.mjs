import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/app.js';
import { chromePath, launch } from './chrome.mjs';

// Smoke test of the real page in headless Chrome: run with `npm run test:browser`.
test('the page joins the pool, draws it and releases a design, with no errors', { skip: !chromePath && 'no Chrome found; set CHROME_PATH' }, async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'petri-browser-'));
  const app = await startServer({ port: 0, host: '127.0.0.1', dataDir, log: () => {} });
  const browser = await launch();
  try {
    await browser.goto(app.url);
    // The stats line counts creatures once the live stream has sent the pool.
    await browser.waitFor(`document.body.classList.contains('is-ready') && /^[1-9]\\d* creatures? from/.test(document.getElementById('stats').textContent)`);
    assert.equal(await browser.evaluate(`document.getElementById('pool-water').hidden`), false, 'the WebGL water runs');
    // Nothing came from another site, and every script, style and font came by its hashed URL, so browsers can keep it.
    const stray = await browser.evaluate(`performance.getEntriesByType('resource').map((e) => new URL(e.name))
      .filter((u) => u.origin !== location.origin || (/\\.(js|css|woff2)$/.test(u.pathname) && !u.searchParams.has('v'))).map(String)`);
    assert.deepEqual(stray, []);
    assert.ok(await browser.evaluate(`document.fonts.check('700 16px "Bricolage Grotesque"')`), 'the font loaded');
    // Creatures are drawn: a good share of the creature layer is not see-through.
    const inked = await browser.evaluate(`(() => {
      const c = document.getElementById('pool-creatures'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n / (c.width * c.height);
    })()`);
    assert.ok(inked > 0.01, `only ${(inked * 100).toFixed(2)}% of the pool is drawn`);

    await browser.evaluate(`document.getElementById('design').click()`);
    await browser.evaluate(`(() => {
      const name = document.getElementById('f-designer');
      name.value = 'smoketest';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#designer button[value="release"]').click();
    })()`);
    // The card follows the new creature, and the panel lists its family as yours.
    await browser.waitFor(`document.getElementById('card').classList.contains('is-open') && document.querySelector('.card-by').textContent.includes('@smoketest (you)')`);
    await browser.waitFor(`!document.getElementById('mine').hidden`, 3000);

    await browser.resize(390, 844);
    await browser.waitFor(`document.documentElement.scrollWidth <= innerWidth`, 2000);
    assert.deepEqual(browser.problems, []);
  } finally {
    await browser.close();
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

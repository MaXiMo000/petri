import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// An installed Chrome or Chromium; CHROME_PATH wins. Nothing is downloaded.
export const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p)) ?? null;

/**
 * Starts headless Chrome with one page, driven over the DevTools protocol with Node's own
 * WebSocket. Console errors and warnings, uncaught exceptions and failed loads (CSP violations
 * included) are collected in `problems`.
 */
export async function launch({ width = 1280, height = 800, scale = 1 } = {}) {
  const view = { width, height };
  const profile = mkdtempSync(join(tmpdir(), 'petri-chrome-'));
  const proc = spawn(chromePath, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--mute-audio', '--enable-unsafe-swiftshader', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let out = '';
    proc.stderr.on('data', (d) => {
      out += d;
      const found = out.match(/DevTools listening on (ws:\/\/\S+)/);
      if (found) resolve(found[1]);
    });
    proc.on('exit', (code) => reject(new Error(`Chrome exited with ${code}: ${out}`)));
  });

  const ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('Could not reach Chrome')); });
  const pending = new Map(), handlers = new Map(), problems = [];
  let nextId = 0, sessionId;
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    const call = pending.get(msg.id);
    if (call) {
      pending.delete(msg.id);
      if (msg.error) call.reject(new Error(`${call.method}: ${msg.error.message}`));
      else call.resolve(msg.result);
    } else handlers.get(msg.method)?.(msg.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++nextId, { method, resolve, reject });
    ws.send(JSON.stringify({ id: nextId, method, params, sessionId }));
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  handlers.set('Runtime.exceptionThrown', (p) => problems.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text));
  handlers.set('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error' || p.type === 'warning') problems.push(`console.${p.type}: ${p.args.map((a) => a.value ?? a.description).join(' ')}`);
  });
  handlers.set('Log.entryAdded', ({ entry }) => { if (entry.level === 'error') problems.push(`${entry.text} ${entry.url ?? ''}`.trim()); });
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable')]);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  return {
    problems,
    evaluate,
    // Resolves once the new page has loaded; a change of #fragment alone loads none.
    async goto(url) {
      const loaded = new Promise((resolve) => handlers.set('Page.loadEventFired', resolve));
      const { loaderId } = await send('Page.navigate', { url });
      if (loaderId) await loaded;
    },
    // Resolves once `expression` is truthy in the page, checking every 100 ms.
    async waitFor(expression, timeout = 15_000) {
      for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
        if (await evaluate(expression)) return;
      }
      throw new Error(`Timed out waiting for ${expression}`);
    },
    resize(w, h) {
      Object.assign(view, { width: w, height: h });
      return send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
    },
    // The whole viewport, shrunk by `shrink` (0.5 gives an image half as wide).
    async screenshot({ format = 'jpeg', quality = 90, shrink = 1 } = {}) {
      const clip = { x: 0, y: 0, ...view, scale: shrink };
      return Buffer.from((await send('Page.captureScreenshot', { format, quality, clip })).data, 'base64');
    },
    async close() {
      ws.close();
      proc.kill();
      await new Promise((resolve) => (proc.exitCode === null ? proc.once('exit', resolve) : resolve()));
      rmSync(profile, { recursive: true, force: true, maxRetries: 10 }); // its helper processes can still be writing for a moment
    },
  };
}

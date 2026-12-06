import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { startServer, clientAddress } from '../server/app.js';
import { createLimiter } from '../server/limiter.js';
import { createRecords } from '../server/records.js';
import { randomGenome } from '../web/src/sim/genome.js';
import { isBlocked } from '../server/blocklist.js';

const dataDir = mkdtempSync(join(tmpdir(), 'petri-test-'));
const quiet = () => {};
let app = await startServer({ port: 0, host: '127.0.0.1', dataDir, log: quiet });
test.after(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const key = () => randomBytes(32).toString('hex');
const get = (path, k) => fetch(app.url + path, { headers: k ? { 'X-Petri-Key': k } : {} });
const post = (path, body, k) => fetch(app.url + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(k && { 'X-Petri-Key': k }) },
  body: JSON.stringify(body),
});
const release = (k, handle) => post('/api/release', { genome: randomGenome(), handle, genus: 'Halox' }, k);

test('the page is served with security headers, and only files inside web/', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(await res.text(), /<title>Petri<\/title>/);
  assert.equal((await get('/../package.json')).status, 404);
  assert.equal((await get('/%2e%2e/server/app.js')).status, 404);
  const etag = (await get('/src/main.js')).headers.get('etag');
  assert.equal((await fetch(`${app.url}/src/main.js`, { headers: { 'If-None-Match': etag } })).status, 304);
});

test('the live stream starts with the whole pool', async () => {
  const controller = new AbortController();
  const res = await fetch(`${app.url}/api/stream`, { signal: controller.signal });
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const reader = res.body.getReader();
  let text = '';
  while (!text.includes('\n\n', text.indexOf('event: init'))) text += new TextDecoder().decode((await reader.read()).value);
  controller.abort();
  const init = JSON.parse(text.split('event: init\ndata: ')[1].split('\n')[0]);
  assert.ok(init.creatures.length > 0 && init.families.length > 0);
  assert.ok(init.creatures.every((c) => init.families.some((f) => f.id === c.f)));
});

test('a release needs a key and a clean name, and names belong to whoever used them first', async () => {
  assert.equal((await release(null, 'juno')).status, 400);
  assert.equal((await release(key(), '')).status, 400);
  assert.equal((await release(key(), 'fuckface')).status, 400);
  const juno = key();
  const ok = await release(juno, 'Juno!');
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.species, 'junoi');
  assert.equal(body.genus, 'Halox');
  assert.equal((await release(juno, 'juno')).status, 429, 'a second release straight away is too soon');
  assert.equal((await release(key(), 'juno')).status, 409, 'someone else cannot take the name');
  const page = await (await get('/api/designers/juno')).json();
  assert.equal(page.by, '@juno');
  assert.equal(page.families[0].id, body.family);
  assert.equal((await get('/api/designers/nobody')).status, 404);
});

test('the server ignores made-up genus names and bad bodies', async () => {
  const res = await post('/api/release', { genome: { len: 9e9, traits: ['gilded', 'starlit'] }, handle: 'mira', genus: 'Badword' }, key());
  assert.equal(res.status, 200);
  assert.notEqual((await res.json()).genus, 'Badword');
  const bad = await fetch(`${app.url}/api/release`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Petri-Key': key() }, body: '{}' });
  assert.equal(bad.status, 415);
  const big = await post('/api/release', { handle: 'x'.repeat(20000) }, key());
  assert.equal(big.status, 413);
});

test('treats follow the daily allowance', async () => {
  const k = key();
  assert.equal((await post('/api/feed', { treat: 'pearl', x: 0, y: 0 }, k)).status, 200);
  const again = await post('/api/feed', { treat: 'pearl', x: 0, y: 0 }, k);
  assert.equal(again.status, 429);
  assert.match((await again.json()).error, /moon pearl/);
  assert.equal((await post('/api/feed', { treat: 'cake', x: 0, y: 0 }, k)).status, 400);
  const me = await (await get('/api/me', k)).json();
  assert.deepEqual(me.treats, { bloom: 3, krill: 2, pearl: 0 });
  assert.ok(me.resetIn > 0 && me.resetIn <= 86_400_000);
});

test('records, family lookups and names survive a restart', async () => {
  const k = key();
  const { family } = await (await release(k, 'orso')).json();
  const board = await (await get('/api/records')).json();
  assert.ok(Array.isArray(board.longest) && Array.isArray(board.biggest) && board.firsts);
  await app.close();
  app = await startServer({ port: 0, host: '127.0.0.1', dataDir, log: quiet });
  const { families } = await (await get(`/api/families?ids=${family},999999`)).json();
  assert.equal(families.length, 1);
  assert.equal(families[0].by, '@orso');
  assert.equal((await release(key(), 'orso')).status, 409, 'the name is still taken after the restart');
});

test('the name filter blocks offensive names but not ordinary words that contain them', () => {
  assert.ok(isBlocked('Sh1t'));
  assert.ok(isBlocked('anal'));
  for (const name of ['grape', 'peacock', 'analyst', 'scunthorpe'.replace('cunt', 'cot'), 'cucumber']) assert.ok(!isBlocked(name), name);
});

test('visitor addresses come from the proxy only when it is trusted, and Cloudflare wins', () => {
  const req = (headers) => ({ headers, socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(clientAddress(req({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '1.1.1.1, 172.16.0.9' }), true), '203.0.113.7');
  assert.equal(clientAddress(req({ 'x-forwarded-for': '1.1.1.1, 172.16.0.9' }), true), '172.16.0.9', 'made-up earlier entries are ignored');
  assert.equal(clientAddress(req({ 'cf-connecting-ip': 'not an address', 'x-forwarded-for': '172.16.0.9' }), true), '172.16.0.9');
  assert.equal(clientAddress(req({ 'cf-connecting-ip': '203.0.113.7' }), false), '10.0.0.1');
});

test('the request limiter counts per address and starts over each window', () => {
  const hit = createLimiter({ limit: 2, windowMs: 1000 });
  assert.deepEqual([hit('a', 0), hit('a', 10), hit('a', 20), hit('b', 30)], [true, true, false, true]);
  assert.equal(hit('a', 1000), true);
});

test('the favicon is served', async () => {
  const res = await get('/favicon.svg');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
});

test('a hybrid counts on both designers\' pages, and a family\'s story survives a reload of the records', () => {
  const parents = [{ id: 1, genus: 'Scutura', species: 'errans' }, { id: 2, genus: 'Nautops', species: 'lucida' }];
  const fam = { id: 7, genus: 'Scutops', species: 'hybrida', by: '@mira', partner: '@orso', base: randomGenome(), startDay: 3 };
  const records = createRecords(null, () => 1);
  records.onEvent({ kind: 'hybrid', fam, parents }, 3);
  records.onEvent({ kind: 'hybrid', fam: { ...fam, id: 8, partner: null }, parents: [fam, parents[0]] }, 5);
  records.observe([{ id: 7, alive: 12 }], 6);
  records.onEvent({ kind: 'extinct', fam }, 9);
  assert.equal(records.designer('orso').families[0].id, 7);
  assert.equal(records.designer('mira').families.find((r) => r.id === 7).partner, '@orso');
  assert.deepEqual(records.designer('orso').badges, ['hybrid'], 'a hybrid earns a badge for both designers');
  const story = records.lookup([7])[0].story;
  assert.deepEqual(story.map((m) => m.text), [
    'Born a hybrid of Scutura errans and Nautops lucida.', 'Had a hybrid young, Scutops hybrida.', 'Grew to 10 alive at once.', 'Died out after 1 generation.',
  ]);
  assert.deepEqual(story.map((m) => m.day), [3, 5, 6, 9]);

  const back = createRecords(JSON.parse(JSON.stringify(records.toJSON())), () => 1);
  assert.deepEqual(back.lookup([7])[0].story, story);
  assert.equal(back.designer('orso').count, 1);
  assert.deepEqual(back.board([]).designers.map((d) => d.by).sort(), ['@mira', '@orso']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { startServer } from '../server/app.js';
import { clientAddress, networkOf } from '../server/address.js';
import { createLimiter } from '../server/limiter.js';
import { createRecords } from '../server/records.js';
import { createHistory } from '../server/history.js';
import { createStore } from '../server/store.js';
import { createWorld } from '../web/src/sim/world.js';
import { hashKey } from '../server/visitors.js';
import { randomGenome } from '../web/src/sim/genome.js';
import { challengeOf, weekOf, weekEnd } from '../web/src/sim/challenges.js';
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

// Reads a live stream up to the end of its first "init" frame. Returns all of it and the pool it sent.
async function readInit(res) {
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let text = '';
  for (let at = -1; at < 0 || !text.includes('\n\n', at); at = text.indexOf('event: init')) text += decoder.decode((await reader.read()).value, { stream: true });
  return { text, init: JSON.parse(text.split('event: init\ndata: ')[1].split('\n')[0]) };
}

test('the page is served with security headers, and only files inside web/', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.doesNotMatch(res.headers.get('content-security-policy'), /https?:/, 'nothing is loaded from other sites');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(await res.text(), /<title>Petri<\/title>/);
  assert.equal((await get('/../package.json')).status, 404);
  assert.equal((await get('/%2e%2e/server/app.js')).status, 404);
  const etag = (await get('/src/main.js')).headers.get('etag');
  assert.equal((await fetch(`${app.url}/src/main.js`, { headers: { 'If-None-Match': etag } })).status, 304);
  assert.equal((await fetch(`${app.url}/src/main.js`, { headers: { 'If-None-Match': `"other", W/${etag}` } })).status, 304, 'as a CDN may send it');
});

test('files are served under hashed URLs that browsers keep for a year', async () => {
  const res = await get('/'), html = await res.text();
  assert.equal(res.headers.get('cache-control'), 'no-cache', 'the page itself is checked on every visit');
  const map = html.match(/<script type="importmap">(.+?)<\/script>/)[1];
  assert.ok(res.headers.get('content-security-policy').includes(`'sha256-${createHash('sha256').update(map).digest('base64')}'`), 'the CSP allows the import map by its hash, and nothing else inline');
  const { imports } = JSON.parse(map);
  assert.match(imports['/src/util.js'], /^\/src\/util\.js\?v=[\w-]{16}$/);
  assert.ok(!('/src/sim/challenges.js' in imports), 'only modules the page loads');
  assert.match(html, /<link rel="modulepreload" href="\/src\/util\.js\?v=[\w-]{16}">/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\/app\.css\?v=[\w-]{16}">/);
  assert.match(html, /<script type="module" src="\/src\/main\.js\?v=[\w-]{16}">/);
  const hashed = await get(imports['/src/util.js']);
  assert.equal(hashed.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await hashed.text(), await (await get('/src/util.js')).text());
  assert.equal((await get('/src/util.js?v=old')).headers.get('cache-control'), 'no-cache', 'a stale hash is not kept');
});

test('the live stream starts with the whole pool', async () => {
  const controller = new AbortController();
  const res = await fetch(`${app.url}/api/stream`, { signal: controller.signal });
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const { init } = await readInit(res);
  controller.abort();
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

test('a restarted server answers at once and replays its downtime in the background', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'petri-test-'));
  const pool = createWorld({ onEvent() {} });
  writeFileSync(join(dir, 'pool.json'), JSON.stringify(pool.snapshot(Date.now() - 900_000))); // down for 15 minutes
  const restarted = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, log: quiet });
  const controller = new AbortController();
  const health = async () => (await fetch(`${restarted.url}/health`)).json();
  try {
    assert.equal((await health()).live, false, 'it listens before the replay is done');
    const release = await fetch(`${restarted.url}/api/release`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Petri-Key': key() }, body: JSON.stringify({ genome: randomGenome(), handle: 'ada' }),
    });
    assert.equal(release.status, 503, 'nothing is added to a pool that is still catching up');
    const { text, init } = await readInit(await fetch(`${restarted.url}/api/stream`, { signal: controller.signal }));
    assert.ok(text.startsWith('retry: 3000\n\nevent: wait\n'), 'a viewer is told to wait, then gets the pool');
    assert.ok(init.t >= pool.time() + 899, 'the pool lived through the time the server was down');
    await restarted.ready;
    assert.equal((await health()).live, true);
  } finally {
    controller.abort();
    await restarted.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('saves are written whole, one at a time, as things were when each began', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'petri-test-'));
  try {
    const store = createStore(dir), value = { n: 1 };
    const first = store.save({ 'a.json': value, 'b.json': [1] });
    value.n = 2;
    await first;
    assert.deepEqual(store.read('a.json'), { n: 1 }, 'a change after saving began is not in that save');
    await Promise.all([store.save({ 'a.json': { n: 3 } }), store.save({ 'a.json': { n: 4 } })]);
    assert.deepEqual(store.read('a.json'), { n: 4 }, 'the later of two saves wins');
    if (process.getuid?.() !== 0) { // permissions do not stop root
      chmodSync(dir, 0o500);
      await assert.rejects(store.save({ 'a.json': { n: 5 } }));
      chmodSync(dir, 0o700);
      assert.deepEqual(store.read('a.json'), { n: 4 }, 'a failed save leaves the last good file');
    }
    await store.save({ 'a.json': { n: 6 } });
    assert.deepEqual([store.read('a.json'), readdirSync(dir).sort()], [{ n: 6 }, ['a.json', 'b.json']], 'and does not hold up the next one');
    mkdirSync(join(dir, 'c.json.tmp')); // c.json cannot be written
    await assert.rejects(store.save({ 'b.json': [2], 'c.json': [2] }));
    assert.deepEqual(store.read('b.json'), [2], 'one file failing does not stop the others being written whole');
  } finally {
    chmodSync(dir, 0o700);
    rmSync(dir, { recursive: true, force: true });
  }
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

test('limits count IPv4 addresses whole and IPv6 addresses by /64', () => {
  assert.equal(networkOf('203.0.113.7'), '203.0.113.7');
  assert.equal(networkOf('::ffff:203.0.113.7'), '203.0.113.7', 'IPv4 on a dual-stack socket');
  assert.equal(networkOf('::FFFF:CB00:7107'), '203.0.113.7');
  assert.equal(networkOf('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(networkOf('2001:DB8:1:2::9'), '2001:db8:1:2::/64');
  assert.equal(networkOf('2001:db8:1:3::1'), '2001:db8:1:3::/64');
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(networkOf('1::2:3:4:5:192.0.2.1'), '1:0:2:3::/64', 'a dotted ending fills two groups');
  assert.equal(networkOf('fe80::1%en0'), 'fe80:0:0:0::/64');
  assert.equal(networkOf('unknown'), 'unknown');
});

test('one IPv6 /64 cannot take more than its share of the live stream', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'petri-test-'));
  const proxied = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, trustProxy: true, log: quiet });
  const controller = new AbortController(), open = []; // held, so idle streams are not collected and closed
  const watch = async (address) => {
    const res = await fetch(`${proxied.url}/api/stream`, { headers: { 'CF-Connecting-IP': address }, signal: controller.signal });
    open.push(res);
    return res.status;
  };
  try {
    const statuses = [];
    for (let i = 1; i <= 21; i++) statuses.push(await watch(`2001:db8:7:7::${i.toString(16)}`));
    assert.deepEqual(statuses, [...Array(20).fill(200), 503], 'twenty viewers per network, whichever addresses they use');
    assert.equal(await watch('2001:db8:7:8::1'), 200, 'the next /64 is another network');
  } finally {
    controller.abort();
    await proxied.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the request limiter counts per network and starts over each window', () => {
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

test('weeks run Monday to Monday, and every challenge comes up in turn', () => {
  const monday = Date.UTC(2026, 11, 14);
  assert.equal(weekOf(monday), weekOf(monday - 1) + 1);
  assert.equal(weekOf(monday + 7 * 864e5 - 1), weekOf(monday));
  assert.equal(weekEnd(weekOf(monday)), monday + 7 * 864e5);
  assert.equal(new Set(Array.from({ length: 8 }, (_, i) => challengeOf(weekOf(monday) + i).title)).size, 8);
});

test('the weekly challenge ranks families released this week, and its leader wins when the week ends', () => {
  const ch = challengeOf(weekOf(Date.now())), form = ch.form ?? 0;
  const records = createRecords(null, () => 1), day = 5;
  const add = (id, by, f, kind = 'release') => {
    const fam = { id, genus: 'Halox', species: 'ti', by, base: { ...randomGenome(), form: f }, startDay: day };
    records.onEvent({ kind, fam, parents: [] }, day);
    return fam;
  };
  // Enough of everything that any week's challenge has something to count.
  const thrive = (fam, n) => {
    for (let g = 2; g <= n; g++) records.onEvent({ kind: 'birth', fam, creature: { generation: g }, trait: ['feelers', 'banded', 'glow', 'glass'][g - 2], tier: 'uncommon' }, day);
    for (let k = 0; k < n; k++) records.onEvent({ kind: 'hunt', fam }, day);
    records.observe([{ id: fam.id, alive: n }], day);
  };
  thrive(add(1, '@mira', form), 3);
  thrive(add(2, '@orso', form), 5);
  thrive(add(3, '@kai', form, 'hybrid'), 9);
  if (ch.form !== undefined) thrive(add(4, '@juno', (form + 1) % 5), 9);
  assert.deepEqual(records.board([]).challenge.leaders.map((r) => r.by), ['@orso', '@mira'], 'hybrids and other bodies do not enter');

  const later = createRecords(JSON.parse(JSON.stringify(records.toJSON())), () => 1);
  later.observe([], day + 1, Date.now() + 7 * 864e5);
  const next = later.board([]).challenge;
  assert.deepEqual([next.last.by, next.last.title, next.leaders.length], ['@orso', ch.title, 0]);
  assert.ok(later.designer('orso').badges.includes('weekly'));
  assert.ok(!later.designer('mira').badges.includes('weekly'));
});

test('the history keeps a sliding window, with zeros while a family was gone', () => {
  const fam = (id, alive) => ({ id, alive, genus: 'Halox', species: 'ti', by: 'wild', base: { hue: 0.5 } });
  const history = createHistory(null);
  history.observe([fam(1, 4), fam(2, 1)], 10);
  history.observe([fam(1, 9)], 11); // too soon
  history.observe([fam(2, 2)], 12);
  history.observe([fam(1, 3), fam(2, 3)], 14);
  const { count, families } = history.view();
  assert.equal(count, 3);
  assert.deepEqual(families.map((f) => [f.id, f.from, f.alive]), [[1, 0, [4, 0, 3]], [2, 0, [1, 2, 3]]]);

  const back = createHistory(JSON.parse(JSON.stringify(history.toJSON())));
  for (let d = 16; d < 1000; d += 2) back.observe([fam(2, 5)], d);
  const later = back.view();
  assert.deepEqual(later.families.map((f) => [f.id, f.from, f.alive.length]), [[2, 0, later.count]], 'old families slide out');
  back.observe([fam(7, 1)], 3);
  assert.deepEqual(back.view().families.map((f) => f.id), [7], 'a new pool starts over');
});

test('a designer can bring a family that died out back, once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'petri-test-')), mine = key(), base = randomGenome();
  const gone = { id: 500, genus: 'Halox', species: 'mirae', by: '@mira', startDay: 2, endDay: 30, gen: 12, peak: 5, births: 20, base, last: { ...base, traits: ['glow'] } };
  writeFileSync(join(dir, 'records.json'), JSON.stringify({ families: [gone, { ...gone, id: 501, last: null }] }));
  writeFileSync(join(dir, 'visitors.json'), JSON.stringify({ owners: [['mira', hashKey(mine)]] }));
  const other = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, log: quiet });
  try {
    const bring = (k, family) => fetch(`${other.url}/api/return`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Petri-Key': k }, body: JSON.stringify({ family }) });
    const lookup = async () => (await (await fetch(`${other.url}/api/families?ids=500`)).json()).families[0];
    const before = await lookup();
    assert.equal(before.canReturn, true);
    assert.ok(!('last' in before) && !('base' in before), 'genes stay on the server');
    assert.equal((await bring(key(), 500)).status, 403);
    assert.equal((await bring(mine, 501)).status, 409, 'its last genes were never kept');
    const res = await bring(mine, 500);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).family, 500);
    const after = await lookup();
    assert.deepEqual([after.alive >= 1, after.endDay, after.gen >= 12, after.canReturn, after.story.at(-1).text], [true, null, true, false, 'Brought back by @mira.']);
    assert.equal((await bring(mine, 500)).status, 409, 'only once');
  } finally {
    await other.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

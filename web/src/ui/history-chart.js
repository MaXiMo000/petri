import { plural, clamp } from '../util.js';
import { binomial, WILD } from '../sim/names.js';
import { colorIndex } from '../sim/genome.js';
import { PALETTE } from '../render/creature.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const H = 190, TOP = 8, BOTTOM = 22, LEFT = 30; // px; the width follows the page
const GRID = 50; // creatures between grid lines

const svg = (tag, attrs = {}, text = '') => {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  if (text) node.textContent = text;
  return node;
};

/**
 * How families rise and fall: every family is a band, as tall as the number alive, stacked from
 * the oldest up. Pointing at a band, or the arrow keys, picks one out and describes it; a list
 * of the same families sits below. load() fetches and draws it.
 */
export function createHistoryChart({ root, call, isMine }) {
  const plot = root.querySelector('.history-plot'), readout = root.querySelector('.history-readout'), list = root.querySelector('.history-list');
  const intro = root.querySelector('.history-intro');
  let data = null, bands = [], chosen = 0, at = 0, W = 0, top = 1, cursor = null;

  const x = (i) => LEFT + (i / (data.count - 1)) * (W - LEFT);
  const y = (n) => TOP + (1 - n / top) * (H - TOP - BOTTOM);
  const alive = (b, i) => b.alive[i - b.from] ?? 0;
  const ago = (i) => (data.count - 1 - i) * data.every;
  const when = (i) => (ago(i) ? `${plural(ago(i), 'day')} ago` : 'now');

  // Each band's lower edge at every sample: everything stacked beneath it.
  function stack() {
    const base = new Array(data.count).fill(0);
    bands = data.families.sort((a, b) => a.from - b.from || a.id - b.id).map((f) => {
      const low = base.slice();
      f.alive.forEach((n, k) => { base[f.from + k] += n; });
      return { ...f, low, peak: Math.max(...f.alive) };
    });
    top = Math.ceil(Math.max(...base, 1) / 10) * 10;
  }

  // The band runs a sample past each end, where it has no height, so it opens and closes to a point.
  function outline(b) {
    const first = Math.max(0, b.from - 1), end = Math.min(data.count - 1, b.from + b.alive.length);
    const up = [], down = [];
    for (let i = first; i <= end; i++) {
      up.push(`${x(i).toFixed(1)},${y(b.low[i] + alive(b, i)).toFixed(1)}`);
      down.unshift(`${x(i).toFixed(1)},${y(b.low[i]).toFixed(1)}`);
    }
    return `M${up.join('L')}L${down.join('L')}Z`;
  }

  function draw() {
    W = plot.clientWidth;
    if (!W || !data || data.count < 2) return;
    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
    for (let n = 0; n <= top; n += GRID) {
      chart.append(svg('line', { class: 'history-grid', x1: LEFT, x2: W, y1: y(n), y2: y(n) }), svg('text', { class: 'history-tick', x: LEFT - 6, y: y(n) + 4, 'text-anchor': 'end' }, String(n)));
    }
    for (const b of bands) {
      b.node = svg('path', { class: 'history-band', d: outline(b) });
      chart.append(b.node);
    }
    const days = svg('text', { class: 'history-tick', x: LEFT, y: H - 4 }, when(0)), now = svg('text', { class: 'history-tick', x: W, y: H - 4, 'text-anchor': 'end' }, 'Now');
    cursor = svg('line', { class: 'history-cursor', y1: TOP, y2: H - BOTTOM });
    chart.append(days, now, cursor);
    plot.replaceChildren(chart);
    choose(chosen, at);
  }

  function choose(k, i) {
    bands[chosen]?.node.classList.remove('is-chosen');
    chosen = k;
    at = i;
    const b = bands[k], n = alive(b, i);
    b.node.classList.add('is-chosen');
    cursor.setAttribute('x1', x(i));
    cursor.setAttribute('x2', x(i));
    const dot = el('span', 'fam-dot');
    dot.style.setProperty('--dot', `rgb(${PALETTE[colorIndex(b)].rgb.join(',')})`);
    readout.replaceChildren(dot, el('i', '', binomial(b)), ` ${b.by === WILD ? '(wild)' : `by ${b.by}`}: ${n} alive ${when(i)}, ${b.peak} at most`);
  }

  function pointAt(e) {
    if (!cursor) return;
    const r = plot.getBoundingClientRect(), i = clamp(Math.round(((e.clientX - r.left - LEFT) / (W - LEFT)) * (data.count - 1)), 0, data.count - 1);
    const level = (1 - (e.clientY - r.top - TOP) / (H - TOP - BOTTOM)) * top;
    const k = bands.findIndex((b) => level >= b.low[i] && level < b.low[i] + alive(b, i));
    choose(k < 0 ? chosen : k, i);
  }

  // Left and right move through time, up and down through the families alive at that moment.
  function onKey(e) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[e.key];
    if (!step || !cursor) return;
    e.preventDefault();
    if (step[0]) { choose(chosen, clamp(at + step[0], 0, data.count - 1)); return; }
    let k = chosen + step[1];
    while (bands[k] && !alive(bands[k], at)) k += step[1];
    if (bands[k]) choose(k, at);
  }

  plot.addEventListener('pointermove', pointAt);
  plot.addEventListener('pointerdown', pointAt);
  plot.addEventListener('keydown', onKey);
  new ResizeObserver(() => { if (plot.clientWidth !== W) draw(); }).observe(plot);

  return {
    async load() {
      const res = await call('/api/history');
      root.hidden = !res.ok || res.data.count < 2 || !res.data.families.length;
      if (root.hidden) return;
      data = res.data;
      stack();
      at = data.count - 1;
      // Starts on your own largest family, or else the pool's.
      const now = (b) => alive(b, at) + (isMine(b.id) ? 1000 : 0);
      chosen = bands.reduce((best, b, k) => (now(b) > now(bands[best]) ? k : best), 0);
      intro.textContent = `The last ${ago(0)} days in the pool. Each band is a family, as tall as the number alive.`;
      list.replaceChildren(...[...bands].sort((a, b) => b.peak - a.peak).map((b) => {
        const end = b.from + b.alive.length - 1, li = el('li');
        li.append(el('i', '', binomial(b)), `: ${b.peak} at most, ${b.from ? `arrived ${when(b.from)}` : 'here from the start'}, ${end === data.count - 1 ? `${alive(b, end)} alive now` : `gone ${when(end + 1)}`}`);
        return li;
      }));
      draw();
    },
  };
}

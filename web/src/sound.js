import { rand } from './util.js';
import { load, save } from './storage.js';
import { darkness } from './sim/world.js';

const SOUND_KEY = 'petri.sound';
const LOOP = 4, BLEND = 0.25; // seconds of water noise, looped, with a crossfade so the seam is silent
const VOLUME = 0.55;
const UPDATE = 0.25;          // seconds between changes to the water's sound

// Brown noise: a random walk, so its energy sits in the low rumble of moving water.
function waterNoise(ctx) {
  const n = Math.floor(ctx.sampleRate * LOOP), fade = Math.floor(ctx.sampleRate * BLEND);
  const raw = new Float32Array(n + fade);
  let last = 0;
  for (let i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last * 3.5; }
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
  data.set(raw.subarray(0, n));
  // The loop's start fades in from the noise just past its end, so the wrap continues the same wave.
  for (let i = 0; i < fade; i++) { const k = i / fade; data[i] = raw[i] * k + raw[n + i] * (1 - k); }
  return buffer;
}

/**
 * The pool's sound, made in the browser: water lapping, the odd bubble, a rougher sea in a storm
 * and a hush at night. Off until the viewer turns it on with `button` (`state` shows on or off);
 * the choice is remembered.
 * Browsers only start sound after a press, so a remembered "on" waits for the first one.
 */
export function createSound({ world, button, state }) {
  let on = load(SOUND_KEY) === true, ctx = null, master, filter, wash, clock = 0, bubbleClock = 0;

  function build() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const water = ctx.createBufferSource();
    water.buffer = waterNoise(ctx);
    water.loop = true;
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    wash = ctx.createGain();
    water.connect(filter).connect(wash).connect(master);
    water.start();
    shape(0);
  }

  // Sets the water to the weather and the hour, easing over `ease` seconds.
  function shape(ease) {
    const now = ctx.currentTime, wx = world.weather(), storm = wx === 'storm', hush = 1 - 0.3 * darkness(world.time());
    filter.frequency.setTargetAtTime((storm ? 1100 : 420) * hush, now, ease || 0.01);
    wash.gain.setTargetAtTime((storm ? 0.9 : 0.5) * (0.85 + 0.15 * Math.sin(now * 0.4)), now, ease || 0.01);
  }

  // One bubble: a short rising whistle.
  function bubble(level = 1) {
    if (!on || ctx?.state !== 'running') return;
    const now = ctx.currentTime, f = rand(320, 760), osc = ctx.createOscillator(), env = ctx.createGain();
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * rand(1.8, 2.6), now + 0.09);
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(0.06 * level, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(env).connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function set(next) {
    on = next;
    save(SOUND_KEY, on);
    show();
    if (on && !ctx) build();
    if (!ctx) return;
    if (on) ctx.resume();
    master.gain.setTargetAtTime(on ? VOLUME : 0, ctx.currentTime, 0.3);
    if (!on) setTimeout(() => { if (!on) ctx.suspend(); }, 1500);
  }

  function show() {
    button.setAttribute('aria-pressed', String(on));
    state.textContent = on ? 'on' : 'off';
  }

  show();
  button.addEventListener('click', () => set(!on));
  // A remembered "on" starts with the first press anywhere on the page.
  const wake = (e) => {
    removeEventListener('pointerdown', wake, true);
    removeEventListener('keydown', wake, true);
    if (on && e.target !== button) set(true);
  };
  addEventListener('pointerdown', wake, true);
  addEventListener('keydown', wake, true);
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  return {
    // A splash of bubbles, for a release or a treat landing.
    splash() { for (let k = 0; k < 4; k++) setTimeout(() => bubble(0.8), k * rand(40, 110)); },
    tick(dt) {
      if (!on || ctx?.state !== 'running') return;
      clock -= dt;
      if (clock <= 0) { clock = UPDATE; shape(1.5); }
      bubbleClock -= dt * (world.weather() === 'storm' ? 2 : 1);
      if (bubbleClock <= 0) { bubbleClock = rand(1.5, 5); bubble(rand(0.4, 1)); }
    },
  };
}

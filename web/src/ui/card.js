import { describe } from '../sim/genome.js';
import { TIER_NAMES, rarityOf, traitById } from '../sim/traits.js';
import { WILD, binomial } from '../sim/names.js';
import { ageText } from '../sim/world.js';
import { computeBody } from '../render/body.js';
import { drawCreature, drawShadow } from '../render/creature.js';
import { setText } from './dom.js';
import { shareLink } from './share.js';

/**
 * The card for the creature you are watching. It owns the selection: opening it selects
 * and follows a creature, closing it lets the camera drift back to the whole pool.
 * onOpen(creature) runs as it opens and returns a short note for the card, or ''.
 * onProfile(handle) opens the page of the creature's designer.
 */
export function createCard({ root, view, world, scene, returnFocus, onOpen, onProfile }) {
  const q = (sel) => root.querySelector(sel);
  const el = {
    portrait: q('.card-portrait'), name: q('.card-name'), binomial: q('.card-binomial'), who: q('.card-who'),
    desc: q('.card-desc'), change: q('.card-change'), family: q('.card-family'), follow: q('.card-follow'), close: q('.card-close'),
    rarity: q('.card-rarity'), tier: q('.card-rarity .tier'), traits: q('.card-traits'), news: q('.card-news'),
    by: q('.card-by'), designer: q('.card-designer'), share: q('.card-share-link'),
  };
  const pctx = el.portrait.getContext('2d');
  const pool = root.parentElement;
  let pw = 0, ph = 0, dpr = 1, sand = null, tickClock = 0, news = '';

  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    pw = el.portrait.clientWidth;
    ph = el.portrait.clientHeight;
    if (pw && ph) {
      el.portrait.width = Math.round(pw * dpr);
      el.portrait.height = Math.round(ph * dpr);
      sand = pctx.createRadialGradient(pw * 0.35, ph * 0.3, 0, pw * 0.5, ph * 0.5, Math.max(pw, ph) * 0.8);
      sand.addColorStop(0, '#DCCAA4');
      sand.addColorStop(1, '#BBA57A');
    }
    if (view.selected) updateFocus();
  }

  // Keep the followed creature centered in the part of the pool the card does not cover.
  // offset* values ignore transforms, so this is stable during the open animation.
  function updateFocus() {
    const W = pool.clientWidth, H = pool.clientHeight;
    if (root.offsetTop > H * 0.3) { scene.focus.dx = 0; scene.focus.dy = (H - root.offsetTop) / 2; }
    else { scene.focus.dx = (W - root.offsetLeft) / 2; scene.focus.dy = 0; }
  }

  function update() {
    const c = view.selected;
    if (!c) return;
    const fam = c.fam, others = fam.alive - (c.alive ? 1 : 0);
    setText(el.binomial, binomial(fam));
    setText(el.who, `Generation ${c.generation}, ${c.alive ? '' : 'died at '}${ageText(c.age)} old`);
    const tier = rarityOf(c.g.traits);
    el.rarity.hidden = tier === 'common';
    if (tier !== 'common') {
      const tierClass = `tier tier-${tier}`;
      if (el.tier.className !== tierClass) el.tier.className = tierClass;
      setText(el.tier, TIER_NAMES[tier]);
      setText(el.traits, c.g.traits.map((id) => traitById(id).name).join(', '));
    }
    el.news.hidden = !news;
    setText(el.news, news);
    setText(el.desc, describe(c.g));
    const wild = fam.by === WILD;
    setText(el.change, c.note ?? (wild ? 'First of its family. Nobody designed it.' : fam.mine ? 'First of its family. You designed it.' : 'First of its family.'));
    const living = others === 0
      ? (c.alive ? 'It is the last of its family.' : 'Its family has died out.')
      : `${others} other${others === 1 ? '' : 's'} of its family ${others === 1 ? 'is' : 'are'} alive.`;
    setText(el.family, `${living} The family began on day ${fam.startDay}${wild ? ', when it drifted in on the tide' : ''}.`);
    el.by.hidden = wild;
    setText(el.designer, fam.mine ? `${fam.by} (you)` : fam.by);
    if (c.alive) {
      el.follow.hidden = false;
      setText(el.follow, view.following ? 'Stop following' : 'Follow');
    } else {
      el.follow.hidden = others === 0;
      setText(el.follow, 'Follow a relative');
    }
  }

  function open(c, moveFocus = false) {
    view.selected = c;
    view.following = true;
    news = onOpen(c);
    root.inert = false;
    root.classList.add('is-open');
    pool.classList.add('card-open');
    measure();
    update();
    if (moveFocus) el.name.focus({ preventScroll: true });
  }

  function close() {
    view.selected = null;
    view.following = false;
    root.classList.remove('is-open');
    pool.classList.remove('card-open');
    root.inert = true;
  }

  function renderPortrait() {
    const c = view.selected;
    if (!c || !pw) return;
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.fillStyle = sand;
    pctx.fillRect(0, 0, pw, ph);
    computeBody(c);
    const mid = c.S[4], angle = Math.atan2(mid.fy, mid.fx);
    const k = Math.min((pw * 0.72) / (c.g.len * 1.45), (ph * 0.78) / (c.g.len * 0.9));
    pctx.setTransform(dpr * k, 0, 0, dpr * k, (dpr * pw) / 2, (dpr * ph) / 2);
    pctx.rotate(-angle);
    pctx.translate(-mid.x, -mid.y);
    pctx.globalAlpha = c.alive ? 1 : 0.45;
    drawShadow(pctx, c, angle);
    drawCreature(pctx, c, 1 / k);
    pctx.globalAlpha = 1;
  }

  function tick(dt) {
    tickClock -= dt;
    if (tickClock > 0 || !view.selected) return;
    tickClock = 0.4;
    update();
    updateFocus();
  }

  el.follow.addEventListener('click', () => {
    const c = view.selected;
    if (!c) return;
    if (!c.alive) {
      const relative = world.relativeNear(c);
      if (relative) open(relative);
      return;
    }
    view.following = !view.following;
    update();
  });
  el.close.addEventListener('click', () => { close(); returnFocus.focus(); });
  el.designer.addEventListener('click', () => { if (view.selected) onProfile(view.selected.fam.by); });
  el.share.addEventListener('click', () => {
    const fam = view.selected?.fam;
    if (fam) shareLink(el.share, `${location.origin}/#f${fam.id}`, `${binomial(fam)} in Petri`);
  });

  return { open, close, measure, renderPortrait, tick };
}

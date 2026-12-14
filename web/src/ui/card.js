import { describe, drift } from '../sim/genome.js';
import { TIER_NAMES, rarityOf, traitById } from '../sim/traits.js';
import { WILD, binomial, isHybrid } from '../sim/names.js';
import { ageText, makeSpine } from '../sim/world.js';
import { drawPortrait, sandFill } from '../render/portrait.js';
import { setText } from './dom.js';
import { shareLink } from './share.js';
import { savePhoto } from './photo.js';

/**
 * The card for the creature you are watching. It owns the selection: opening it selects
 * and follows a creature, closing it lets the camera drift back to the whole pool.
 * onOpen(creature) runs as it opens and returns a short note for the card, or ''.
 * onProfile(handle) opens the page of the creature's designer. loadFamily(id) resolves to a
 * designed family's record (with its story), or null. onDesign(genome) starts a design from a creature.
 */
export function createCard({ root, view, world, scene, returnFocus, onOpen, onProfile, onDesign, loadFamily }) {
  const q = (sel) => root.querySelector(sel);
  const el = {
    portrait: q('.card-portrait'), name: q('.card-name'), binomial: q('.card-binomial'), who: q('.card-who'),
    desc: q('.card-desc'), change: q('.card-change'), family: q('.card-family'), follow: q('.card-follow'), close: q('.card-close'),
    rarity: q('.card-rarity'), tier: q('.card-rarity .tier'), traits: q('.card-traits'), news: q('.card-news'),
    by: q('.card-by'), designer: q('.card-designer'), partner: q('.card-partner'), partnerLink: q('.card-partner-link'), share: q('.card-share-link'), photo: q('.card-photo'),
    then: q('.card-then'), first: q('.card-first'), drift: q('.card-drift'), design: q('.card-design'),
    story: q('.card-story'), storyList: q('.card-story-list'),
  };
  const pctx = el.portrait.getContext('2d'), fctx = el.first.getContext('2d');
  const pool = root.parentElement;
  let pw = 0, ph = 0, dpr = 1, sand = null, tickClock = 0, news = '', storyFamily = 0;

  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    pw = el.portrait.clientWidth;
    ph = el.portrait.clientHeight;
    if (pw && ph) {
      el.portrait.width = Math.round(pw * dpr);
      el.portrait.height = Math.round(ph * dpr);
      sand = sandFill(pctx, pw, ph);
    }
    if (!view.selected) return;
    updateFocus();
    drawFirst(view.selected.fam.base);
  }

  // The family's first member, drawn once as a still beside the live portrait.
  function drawFirst(g) {
    const w = el.first.clientWidth, h = el.first.clientHeight;
    if (!w || !h) return;
    el.first.width = Math.round(w * dpr);
    el.first.height = Math.round(h * dpr);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.fillStyle = sandFill(fctx, w, h);
    fctx.fillRect(0, 0, w, h);
    drawPortrait(fctx, { g, phase: 0, spine: makeSpine(0, 0, 0, g.len) }, w, h);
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
    el.then.hidden = c.generation === 1;
    if (c.generation > 1) setText(el.drift, drift(fam.base, c.g, c.generation - 1));
    const living = others === 0
      ? (c.alive ? 'It is the last of its family.' : 'Its family has died out.')
      : `${others} other${others === 1 ? '' : 's'} of its family ${others === 1 ? 'is' : 'are'} alive.`;
    const origin = isHybrid(fam) ? ', when two families crossed' : wild ? ', when it drifted in on the tide' : '';
    setText(el.family, `${living} The family began on day ${fam.startDay}${origin}.`);
    el.by.hidden = wild;
    setText(el.designer, fam.mine ? `${fam.by} (you)` : fam.by);
    el.partner.hidden = !fam.partner;
    if (fam.partner) setText(el.partnerLink, fam.partner);
    if (c.alive) {
      el.follow.hidden = false;
      setText(el.follow, view.following ? 'Stop following' : 'Follow');
    } else {
      el.follow.hidden = others === 0;
      setText(el.follow, 'Follow a relative');
    }
  }

  // The family's story, fetched once per family the card shows. Wild families have none.
  async function showStory(fam) {
    if (fam.id === storyFamily) return;
    storyFamily = fam.id;
    el.story.hidden = true;
    if (fam.by === WILD) return;
    const rec = await loadFamily(fam.id);
    if (storyFamily !== fam.id || !rec?.story?.length) return;
    el.storyList.replaceChildren(...rec.story.map((m) => {
      const li = document.createElement('li'), when = document.createElement('time');
      when.textContent = `Day ${m.day}`;
      li.append(when, m.text);
      return li;
    }));
    el.story.hidden = false;
  }

  function open(c, moveFocus = false) {
    view.selected = c;
    showStory(c.fam);
    view.following = true;
    news = onOpen(c);
    root.inert = false;
    root.classList.add('is-open');
    pool.classList.add('card-open');
    update();
    measure();
    if (moveFocus) el.name.focus({ preventScroll: true });
  }

  function close() {
    view.selected = null;
    storyFamily = 0; // fetched afresh next time, as the story may have grown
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
    pctx.globalAlpha = c.alive ? 1 : 0.45;
    drawPortrait(pctx, c, pw, ph);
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
  el.partnerLink.addEventListener('click', () => { if (view.selected?.fam.partner) onProfile(view.selected.fam.partner); });
  el.photo.addEventListener('click', () => { if (view.selected) savePhoto(el.photo, view.selected); });
  el.design.addEventListener('click', () => { if (view.selected) onDesign(view.selected.g); });
  el.share.addEventListener('click', () => {
    const fam = view.selected?.fam;
    if (fam) shareLink(el.share, `${location.origin}/#f${fam.id}`, `${binomial(fam)} in Petri`);
  });

  return { open, close, measure, renderPortrait, tick };
}

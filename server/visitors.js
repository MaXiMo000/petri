import { createHash } from 'node:crypto';
import { TREATS, treatDay } from '../web/src/sim/treats.js';

const KEY = /^[0-9a-f]{64}$/;
const RELEASE_GAP = 30_000;      // ms between one visitor's releases
const RELEASES_PER_DAY = 12;     // per visitor
const NETWORK_RELEASES = 40;     // per network per day, for everyone on it together
const NETWORK_TREATS = 8 * Object.values(TREATS).reduce((n, t) => n + t.perDay, 0); // eight visitors' worth per network per day
const HANDLES_PER_KEY = 5;

// Visitors identify themselves with a random key kept in their browser. Only its hash is stored.
export const hashKey = (key) => (typeof key === 'string' && KEY.test(key) ? createHash('sha256').update(key).digest('hex').slice(0, 32) : null);

const count = (map, k) => map.get(k) ?? 0;
const bump = (map, k) => map.set(k, count(map, k) + 1);

/**
 * Designer names, daily treats and release limits. Names belong to the first visitor key that
 * uses them. Treats and limits reset at midnight UTC.
 */
export function createVisitors(saved) {
  const owners = new Map();  // handle -> key hash
  const latest = new Map();  // key hash -> the handle it used last
  let day = treatDay();
  let treats = new Map();    // `${hash}:${treat}` -> used today
  let networkTreats = new Map(), releases = new Map(), networkReleases = new Map(), lastRelease = new Map();

  if (saved && typeof saved === 'object') {
    for (const [handle, hash] of Array.isArray(saved.owners) ? saved.owners : []) {
      if (typeof handle === 'string' && typeof hash === 'string') {
        owners.set(handle, hash);
        latest.set(hash, handle);
      }
    }
    if (saved.day === day && Array.isArray(saved.treats)) treats = new Map(saved.treats.filter(([k, n]) => typeof k === 'string' && Number.isInteger(n)));
    if (saved.day === day && Array.isArray(saved.releases)) releases = new Map(saved.releases.filter(([k, n]) => typeof k === 'string' && Number.isInteger(n)));
  }

  function roll() {
    const today = treatDay();
    if (today === day) return;
    day = today;
    treats = new Map();
    networkTreats = new Map();
    releases = new Map();
    networkReleases = new Map();
    lastRelease = new Map();
  }

  function treatsLeft(hash) {
    roll();
    const left = {};
    for (const id in TREATS) left[id] = TREATS[id].perDay - count(treats, `${hash}:${id}`);
    return left;
  }

  // Spends one treat. Returns an error message, or null when it went through.
  function useTreat(hash, network, id) {
    if (treatsLeft(hash)[id] <= 0) return `You have used today's ${TREATS[id].a.replace(/^(a|some) /, '')}. New treats come at midnight UTC.`;
    if (count(networkTreats, network) >= NETWORK_TREATS) return 'Too many treats from this network today. Try again tomorrow.';
    bump(treats, `${hash}:${id}`);
    bump(networkTreats, network);
    return null;
  }

  // Claims a designer name for a key. Returns an error message, or null when it is theirs.
  function claim(hash, handle) {
    const owner = owners.get(handle);
    if (owner && owner !== hash) return 'Someone else already designs under that name. Pick another one.';
    if (!owner) {
      let mine = 0;
      for (const h of owners.values()) if (h === hash) mine++;
      if (mine >= HANDLES_PER_KEY) return 'You have used five names already. Release under one of those.';
      owners.set(handle, hash);
    }
    latest.set(hash, handle);
    return null;
  }

  const owns = (hash, handle) => owners.get(handle) === hash;

  function checkRelease(hash, network, now = Date.now()) {
    roll();
    const wait = RELEASE_GAP - (now - (lastRelease.get(hash) ?? 0));
    if (wait > 0) return `Your last creature is still settling in. Try again in ${Math.ceil(wait / 1000)} seconds.`;
    if (count(releases, hash) >= RELEASES_PER_DAY) return `That is ${RELEASES_PER_DAY} releases today, the most for one day. Come back tomorrow.`;
    if (count(networkReleases, network) >= NETWORK_RELEASES) return 'Too many releases from this network today. Try again tomorrow.';
    return null;
  }

  function noteRelease(hash, network, now = Date.now()) {
    lastRelease.set(hash, now);
    bump(releases, hash);
    bump(networkReleases, network);
  }

  const toJSON = () => ({ day, owners: [...owners], treats: [...treats], releases: [...releases] });

  return { treatsLeft, useTreat, claim, owns, checkRelease, noteRelease, handleOf: (hash) => latest.get(hash) ?? null, toJSON };
}

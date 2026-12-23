// Catalogue of every possible tile picture on a board, and helpers for the tile-set search: a seeded random
// source, and a step from one tile set to a neighbouring one.
import { VARIANTS } from '../../src/engine.js';

export const arrowCount = (m) => m.toString(2).replaceAll('0', '').length;

function turn(m, steps, v) {
  const shift = (steps * v.rotStep) % v.dirCount;
  const full = (1 << v.dirCount) - 1;
  return ((m << shift) | (m >> (v.dirCount - shift))) & full;
}

/** The smallest mask among all turns of the tile: one name per picture. */
export function canonical(m, v) {
  let best = m;
  for (let r = 1; r < v.rotations; r++) best = Math.min(best, turn(m, r, v));
  return best;
}

const mirror = (m, v) => {
  let out = 0;
  for (let d = 0; d < v.dirCount; d++) if (m & (1 << d)) out |= 1 << ((v.dirCount - d) % v.dirCount);
  return out;
};

/** All distinct pictures with at least one arrow, as canonical masks. */
export function catalogue(v, maxArrows = v.dirCount) {
  const seen = new Set();
  for (let m = 1; m < 1 << v.dirCount; m++) if (arrowCount(m) <= maxArrows) seen.add(canonical(m, v));
  return [...seen].sort((a, b) => arrowCount(a) - arrowCount(b) || a - b);
}

/** Counts of distinct pictures: up to turning, and up to turning and mirroring. */
export function census(v) {
  const all = catalogue(v);
  const byArrows = {};
  for (const m of all) byArrows[arrowCount(m)] = (byArrows[arrowCount(m)] ?? 0) + 1;
  const unmirrored = new Set(all.map((m) => Math.min(m, canonical(mirror(m, v), v))));
  return { pictures: all.length, byArrows, withoutMirrorTwins: unmirrored.size };
}

/** A copy of the board with its own tiles: `masks` are pictures, `crowns[k]` the diamonds on a k-arrow tile. */
export function customVariant(base, masks, crowns) {
  const tiles = masks.map((m, id) => ({ id, mask: m, crowns: crowns[arrowCount(m)] ?? 0 }));
  return { ...base, tiles };
}

export const describe = (v, masks) => {
  const names = v.dirCount === 8 ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] : ['0', '1', '2', '3', '4', '5'];
  return [...masks].sort((a, b) => arrowCount(a) - arrowCount(b) || a - b)
    .map((m) => names.filter((_, d) => m & (1 << d)).join('+')).join('  ');
};

export const MAX_ARROWS = { square: 5, hex: 4 };
const MAX_DIAMONDS = 2; // on one tile, in a search
/** How alike the tiles of a set are: the chance that two tiles drawn from it show the same picture. */
export function sameness(masks) {
  let pairs = 0;
  for (const m of new Set(masks)) { const n = masks.filter((other) => other === m).length; pairs += n * (n - 1); }
  return pairs / (masks.length * (masks.length - 1));
}

/** A random source that repeats for the same seed. */
export function seeded(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tile set one small change away: an arrow added, removed or moved, another picture, or a tile's diamonds changed. */
export function neighbour(base, set, pool, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const masks = [...set.masks];
  const gems = [...set.gems];
  const i = Math.floor(rng() * masks.length);
  if (rng() < 0.3) {
    gems[i] = pick([...Array(MAX_DIAMONDS + 1).keys()].filter((n) => n !== gems[i]));
    return { masks, gems };
  }
  const m = masks[i];
  const on = [...Array(base.dirCount).keys()].filter((d) => m & (1 << d));
  const off = [...Array(base.dirCount).keys()].filter((d) => !(m & (1 << d)));
  const kind = rng();
  let next = m;
  if (kind < 0.3 && on.length < MAX_ARROWS[base.id]) next = m | (1 << pick(off));
  else if (kind < 0.6 && on.length > 1) next = m & ~(1 << pick(on));
  else if (kind < 0.85) next = (m & ~(1 << pick(on))) | (1 << pick(off));
  else next = pick(pool);
  masks[i] = canonical(next, base);
  return { masks, gems };
}

/** The same for two sets that differ only in the order of their tiles. */
export const key = (set) => (set.gems ? set.masks.map((m, i) => m * 10 + set.gems[i]).sort((a, b) => a - b).join(',')
  : `${[...set.masks].sort((a, b) => a - b).join(',')}|${Object.values(set.crowns).join('')}`);

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const v of Object.values(VARIANTS)) console.log(v.id, JSON.stringify(census(v)));
}

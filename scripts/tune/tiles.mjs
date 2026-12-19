// Catalogue of every possible tile picture on a board, and helpers to build custom tile sets.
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

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const v of Object.values(VARIANTS)) console.log(v.id, JSON.stringify(census(v)));
}

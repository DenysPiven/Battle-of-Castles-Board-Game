// Local search for a tile set that is fair between the two seats and still lively to play.
//   node scripts/tune/tune.mjs [square|hex] [tiles] [iterations] [seed] [current|random] [chain|relay|chain+relay]
// Every step tries tile sets one small change away from the current one (one tile gets an arrow added, removed
// or moved, or is swapped for another picture, or the diamonds for an arrow count change by one), plays them
// with two sharp bots on the same shuffles, and moves to the best one if a larger fresh sample confirms it.
import { VARIANTS } from '../../src/engine.js';
import { arrowCount, canonical, catalogue, customVariant, describe } from './tiles.mjs';
import { playBatch, seeded } from './play.mjs';

export const ROWS = {
  square: { 18: [3, 4, 5, 6], 20: [2, 3, 4, 5, 6], 21: [1, 2, 3, 4, 5, 6], 22: [4, 5, 6, 7] },
  hex: { 12: [3, 4, 5], 14: [2, 3, 4, 5], 15: [1, 2, 3, 4, 5] },
};
export const MAX_ARROWS = { square: 5, hex: 4 };
const MAX_DIAMONDS = 3;
const SCREEN = { candidates: 30, games: 250 };
const CONFIRM = { finalists: 3, games: 2000 };

function makeSlots(rows) {
  const start = rows.map((_, r) => rows.slice(0, r).reduce((a, b) => a + b, 0));
  return rows.flatMap((size, row) => Array.from({ length: size }, (_, index) => ({
    row, index, coveredBy: row + 1 < rows.length ? [start[row + 1] + index, start[row + 1] + index + 1] : [],
  })));
}

export function build(base, set) {
  const rows = ROWS[base.id][set.masks.length];
  return { ...customVariant(base, set.masks, set.crowns), pyramidRows: rows, slots: makeSlots(rows) };
}

/** Averages per game plus the two numbers the search steers by: `balance` and `score`. */
export function measure(base, set, seed, games, rules) {
  const sums = playBatch(build(base, set), seed, games, rules);
  const per = (key) => sums[key] / games;
  const pictures = new Set(set.masks).size / set.masks.length;
  const counts = {};
  for (const m of set.masks) counts[arrowCount(m)] = (counts[arrowCount(m)] ?? 0) + 1;
  const spread = -Object.values(counts).reduce((s, c) => s + (c / set.masks.length) * Math.log2(c / set.masks.length), 0) / 2;
  const stats = {
    first: per('firstWins'), ties: per('ties'), diff: per('diff'), margin: per('margin'), flips: per('flips'),
    discards: per('discards'), leadChanges: per('leadChanges'), diamondShare: per('crownShare'), pictures, spread,
  };
  // Fairness: both the share of wins and the average points gap should sit in the middle.
  stats.balance = 200 * Math.abs(stats.first - 0.5) + 4 * Math.abs(stats.diff);
  // Liveliness: tiles change hands, the lead changes, the set is varied; few ties and wasted tiles.
  stats.fun = 3 * Math.min(stats.flips, 10) + 3 * Math.min(stats.leadChanges, 5) + 15 * pictures + 10 * Math.min(spread, 1)
    - 30 * stats.ties - 10 * stats.discards - 100 * Math.max(0, Math.abs(stats.diamondShare - 0.35) - 0.15);
  stats.score = stats.fun - stats.balance;
  return stats;
}

export function neighbour(base, set, pool, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const masks = [...set.masks];
  const crowns = { ...set.crowns };
  if (rng() < 0.12) {
    const k = 1 + Math.floor(rng() * MAX_ARROWS[base.id]);
    crowns[k] = Math.max(0, Math.min(MAX_DIAMONDS, crowns[k] + (rng() < 0.5 ? 1 : -1)));
    return { masks, crowns };
  }
  const i = Math.floor(rng() * masks.length);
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
  return { masks, crowns };
}

export const key = (set) => `${[...set.masks].sort((a, b) => a - b).join(',')}|${Object.values(set.crowns).join('')}`;

function startSet(base, count, how, pool, rng) {
  const crowns = { 1: 2, 2: 1, 3: 0, 4: 0, 5: 0 };
  let masks = base.tiles.map((t) => canonical(t.mask, base));
  if (how === 'random') masks = Array.from({ length: count }, () => pool[Math.floor(rng() * pool.length)]);
  while (masks.length > count) masks.splice(Math.floor(rng() * masks.length), 1);
  while (masks.length < count) masks.push(pool[Math.floor(rng() * pool.length)]);
  return { masks, crowns };
}

export const brief = (s) => `score ${s.score.toFixed(1)} | first ${(100 * s.first).toFixed(1)}% diff ${s.diff.toFixed(2)} ties ${(100 * s.ties).toFixed(1)}% | flips ${s.flips.toFixed(1)} lead changes ${s.leadChanges.toFixed(2)} discards ${s.discards.toFixed(2)} diamonds ${(100 * s.diamondShare).toFixed(0)}% pictures ${Math.round(s.pictures * 100)}%`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = VARIANTS[process.argv[2] ?? 'square'];
  const count = Number(process.argv[3] ?? base.tiles.length);
  const iterations = Number(process.argv[4] ?? 30);
  const seed = Number(process.argv[5] ?? 1);
  const how = process.argv[6] ?? 'current';
  const flags = (process.argv[7] ?? '').split('+');
  const rules = { chain: flags.includes('chain'), relay: flags.includes('relay') };
  const rng = seeded(seed * 104729);
  const pool = catalogue(base, MAX_ARROWS[base.id]);
  let current = startSet(base, count, how, pool, rng);
  let best = null;
  for (let step = 0; step <= iterations; step++) {
    const fresh = 1e6 * (step + 1) + seed * 1e9;
    const here = measure(base, current, fresh, CONFIRM.games, rules);
    console.log(`step ${step}: ${brief(here)}`);
    if (!best || here.score > best.stats.score) best = { set: current, stats: here };
    if (step === iterations) break;
    const seen = new Set([key(current)]);
    const tried = [];
    for (let n = 0; tried.length < SCREEN.candidates && n < 400; n++) {
      const set = neighbour(base, current, pool, rng);
      if (seen.has(key(set))) continue;
      seen.add(key(set));
      tried.push({ set, stats: measure(base, set, fresh + 5e5, SCREEN.games, rules) });
    }
    tried.sort((a, b) => b.stats.score - a.stats.score);
    // The screen sample is small, so the best few are played again on the larger sample the current set just used.
    let move = null;
    for (const { set } of tried.slice(0, CONFIRM.finalists)) {
      const stats = measure(base, set, fresh, CONFIRM.games, rules);
      if (stats.score > (move?.stats.score ?? here.score)) move = { set, stats };
    }
    if (move) current = move.set;
    else console.log('  no better neighbour in this sample');
  }
  const final = measure(base, best.set, 7e12 + seed, 20000, rules);
  console.log(`FINAL ${brief(final)}`);
  console.log(`RESULT ${JSON.stringify({ variant: base.id, count, how, seed, rules, set: best.set, stats: final, tiles: describe(base, best.set.masks) })}`);
}

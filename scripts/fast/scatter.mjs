// Random tile sets scattered over the whole space, to find other places for the tile search to start from.
//   node scripts/fast/scatter.mjs [sets] [processes] [seed]
// Every set gets 20 random pictures and random diamonds, is screened with both sides looking 6 moves ahead, and
// the best few are played again at 8. The `masks` lines can be given to tune.mjs as its start.
import { VARIANTS } from '../../src/engine.js';
import { brief, diamonds, measure, pool as engines } from './measure.mjs';
import { MAX_ARROWS, arrowCount, catalogue, key, seeded } from './tiles.mjs';

const base = VARIANTS.square;
const count = Number(process.argv[2] ?? 200);
engines.processes = Number(process.argv[3] ?? 12);
const seed = Number(process.argv[4] ?? 1);
const SCREEN = { games: 300, depth: 6 };
const CONFIRM = { finalists: 10, games: 500, depth: 8 };
const rng = seeded(seed * 15485863);
const pictures = catalogue(base, MAX_ARROWS[base.id]);
const byArrows = [1, 2, 3, 4, 5].map((k) => pictures.filter((m) => arrowCount(m) === k));
const pick = (list) => list[Math.floor(rng() * list.length)];

/** Half of the sets lean to few arrows, as hand-made sets do; the other half take any arrow count equally. */
function random() {
  const light = rng() < 0.5;
  const masks = Array.from({ length: 20 }, () => pick(byArrows[light ? Math.min(4, Math.floor(-Math.log(1 - rng()) * 1.5)) : Math.floor(rng() * 5)]));
  const crowns = {};
  for (let k = 1; k <= 5; k++) crowns[k] = rng() < 0.5 ? 0 : 1 + Math.floor(rng() * 3);
  return { masks: masks.sort((a, b) => arrowCount(a) - arrowCount(b) || a - b), crowns };
}

const seen = new Set();
const sets = [];
while (sets.length < count) { const set = random(); if (!seen.has(key(set))) { seen.add(key(set)); sets.push(set); } }
let done = 0;
const tried = await Promise.all(sets.map(async (set) => {
  const stats = await measure(set, 3e12 + seed, SCREEN);
  done += 1;
  if (done % 20 === 0) console.log(`${new Date().toISOString().slice(0, 19)} screened ${done} of ${count}`);
  return { set, stats };
}));
tried.sort((a, b) => b.stats.score - a.stats.score);
const firsts = tried.map((t) => t.stats.first).sort((a, b) => a - b);
console.log(`first player wins at depth ${SCREEN.depth}: lowest ${(100 * firsts[0]).toFixed(1)}%, median ${(100 * firsts[firsts.length >> 1]).toFixed(1)}%, highest ${(100 * firsts[firsts.length - 1]).toFixed(1)}%`);
const finalists = await Promise.all(tried.slice(0, CONFIRM.finalists).map(async ({ set, stats }) => ({ set, screen: stats, stats: await measure(set, 4e12 + seed, CONFIRM) })));
finalists.sort((a, b) => b.stats.score - a.stats.score);
for (const f of finalists) {
  console.log(`depth ${SCREEN.depth} first ${(100 * f.screen.first).toFixed(1)}% -> depth ${CONFIRM.depth} ${brief(f.stats)}`);
  console.log(`  masks ${f.set.masks.join(',')} ${diamonds(f.set)}`);
}

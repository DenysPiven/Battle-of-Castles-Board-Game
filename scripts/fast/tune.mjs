// The tile-set search, steered by the bot's own search (lamp.hpp) playing itself.
//   node scripts/fast/tune.mjs [margin] [processes] [seed] [masks] [diamonds]
// It runs until, in the careful sample, the two players win within twice `margin` points of half each (2 by default,
// ties counted the way the score counts them) with few look-alike tiles and ties in no more than a fifth of the games, or until the file training/stop appears; then the best set is checked at depth 10.
// Sets are screened with both sides looking 6 moves ahead, the best few confirmed at 8, the winner checked at 10.
// It starts from the square board's current set, or from the 20 arrow masks and the diamonds given, by arrow count or for each tile
// (1,1,2,... and 1,1,0,0,0), to go on from a set found earlier. Every step tries sets one small change away, plays each on the
// same shuffles, and moves to the best one if a larger and deeper sample confirms it. The score (measure.mjs) wants the first
// and the second player to win equally often, few ties, a lively game and different pictures.
// Build the engine first: scripts/fast/build.sh
import { existsSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { brief, measure, pool as engines } from './measure.mjs';
import { MAX_ARROWS, arrowCount, canonical, catalogue, describe, key, neighbour, seeded } from './tiles.mjs';

const base = VARIANTS.square;
const margin = Number(process.argv[2] ?? 2) / 100;
const STOP = new URL('../../training/stop', import.meta.url);
const processes = Number(process.argv[3] ?? 12);
engines.processes = processes;
const seed = Number(process.argv[4] ?? 1);
const SCREEN = { candidates: 30, games: 300, depth: 6 };
const CONFIRM = { finalists: 3, games: 500, depth: 8 };
const FINAL = { games: 1000, depth: 10 };
// The tiles by arrows, a tile with diamonds marked with as many stars.
const show = (set) => set.masks.map((m, i) => [m, set.gems[i]]).sort((a, b) => arrowCount(a[0]) - arrowCount(b[0]) || a[0] - b[0])
  .map(([m, n]) => describe(base, [m]) + '*'.repeat(n)).join('  ');
const stamp = () => new Date().toISOString().slice(0, 19);

const rng = seeded(seed * 104729);
const pool = catalogue(base, MAX_ARROWS[base.id]);
const given = process.argv[5] ? process.argv[5].split(',').map(Number) : base.tiles.map((t) => t.mask);
const told = process.argv[6]?.split(',').map(Number);
const gems = !told ? base.tiles.map((t) => t.crowns) : told.length === given.length ? told : given.map((m) => told[arrowCount(m) - 1] ?? 0);
const start = { masks: given.map((m) => canonical(m, base)), gems };
let current = start;
let best = null;
for (let step = 0; ; step++) {
  const fresh = 1e6 * (step + 1) + seed * 1e9;
  const here = await measure(current, fresh, CONFIRM);
  console.log(`${stamp()} step ${step}: ${brief(here)}`);
  console.log(`  set ${show(current)}`);
  console.log(`  masks ${current.masks.join(',')} ${current.gems.join(',')}`);
  if (!best || here.score > best.stats.score) best = { set: current, stats: here };
  if (here.fair >= 1 - 0.04 * margin && here.pictures >= 0.8 && here.ties <= 0.2) { console.log(`${stamp()} goal reached`); best = { set: current, stats: here }; break; }
  if (existsSync(STOP)) { console.log(`${stamp()} stopped by training/stop`); break; }
  const seen = new Set([key(current)]);
  const sets = [];
  for (let n = 0; sets.length < SCREEN.candidates && n < 400; n++) {
    const set = neighbour(base, current, pool, rng);
    if (!seen.has(key(set))) { seen.add(key(set)); sets.push(set); }
  }
  const tried = await Promise.all(sets.map(async (set) => ({ set, stats: await measure(set, fresh + 5e5, SCREEN) })));
  tried.sort((a, b) => b.stats.score - a.stats.score);
  const finalists = await Promise.all(tried.slice(0, CONFIRM.finalists).map(async ({ set, stats }) => ({ set, screen: stats, stats: await measure(set, fresh, CONFIRM) })));
  // How well the quick look foretold the careful one: the same set at both depths.
  for (const f of finalists) console.log(`  finalist: depth ${SCREEN.depth} first ${(100 * f.screen.first).toFixed(1)}% score ${f.screen.score.toFixed(1)} -> depth ${CONFIRM.depth} first ${(100 * f.stats.first).toFixed(1)}% score ${f.stats.score.toFixed(1)}`);
  console.log(`  screen spread: best ${tried[0].stats.score.toFixed(1)}, median ${tried[tried.length >> 1].stats.score.toFixed(1)}, worst ${tried[tried.length - 1].stats.score.toFixed(1)}`);
  const move = finalists.sort((a, b) => b.stats.score - a.stats.score)[0];
  if (move && move.stats.score > here.score) current = move.set;
  else console.log('  no better neighbour in this sample');
}
const first = await measure(start, 7e12 + seed, FINAL);
const final = await measure(best.set, 7e12 + seed, FINAL);
console.log(`${stamp()} START ${brief(first)}`);
console.log(`${stamp()} FINAL ${brief(final)}`);
console.log(`RESULT ${JSON.stringify({ seed, set: best.set, stats: final, start: first, tiles: describe(base, best.set.masks) })}`);

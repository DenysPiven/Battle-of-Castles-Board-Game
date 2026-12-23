// The tile-set search, steered by the bot's own search (lamp.hpp) playing itself.
//   node scripts/fast/tune.mjs [margin] [processes] [seed] [masks] [diamonds]
// It runs until the first player wins within `margin` points of 50% (2 by default) in the careful sample, or until
// the file training/stop appears; then the best set is checked at depth 10.
// Sets are screened with both sides looking 6 moves ahead, the best few confirmed at 8, the winner checked at 10.
// It starts from the square board's current set, or from the 20 arrow masks and the diamonds by arrow count given
// (1,1,2,... and 1,1,0,0,0), to go on from a set found earlier. Every step tries sets one small change away, plays each on the
// same shuffles, and moves to the best one if a larger and deeper sample confirms it. The score wants the first
// and the second player to win equally often with an even points gap, and the game to stay lively.
// Build the engine first: scripts/fast/build.sh
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { MAX_ARROWS, arrowCount, canonical, catalogue, describe, key, neighbour, seeded } from './tiles.mjs';

const ENGINE = new URL('./castles', import.meta.url).pathname;
const base = VARIANTS.square;
const margin = Number(process.argv[2] ?? 2) / 100;
const STOP = new URL('../../training/stop', import.meta.url);
const processes = Number(process.argv[3] ?? 12);
// A number in this file changes how many engines run at once while the search is going: echo 3 > training/cores
const CORES = new URL('../../training/cores', import.meta.url);
const allowed = () => { const n = existsSync(CORES) ? Number(readFileSync(CORES, 'utf8')) : NaN; return n >= 1 ? n : processes; };
const seed = Number(process.argv[4] ?? 1);
const SCREEN = { candidates: 30, games: 300, depth: 6 };
const CONFIRM = { finalists: 3, games: 500, depth: 8 };
const FINAL = { games: 1000, depth: 10 };
const CHUNK = 10;

// A small pool: jobs wait in a queue, at most `processes` engines run at once.
const queue = [];
let running = 0;
function pump() {
  while (running < allowed() && queue.length) {
    const { args, resolve, reject } = queue.shift();
    running += 1;
    execFile(ENGINE, args, (error, stdout) => {
      running -= 1;
      if (error) reject(error); else resolve(JSON.parse(stdout));
      pump();
    });
  }
}
const run = (args) => new Promise((resolve, reject) => { queue.push({ args, resolve, reject }); pump(); });

/** Plays the set against itself; all sets measured with the same `fresh` see the same shuffles. */
async function measure(set, fresh, { games, depth }) {
  const tiles = set.masks.join(',');
  const diamonds = [1, 2, 3, 4, 5].map((k) => set.crowns[k] ?? 0).join(',');
  const jobs = [];
  for (let done = 0; done < games; done += CHUNK) {
    jobs.push(run(['selfplay', tiles, diamonds, String(depth), String(Math.min(CHUNK, games - done)), String(fresh + done * 7919)]));
  }
  const parts = await Promise.all(jobs);
  const sum = (k) => parts.reduce((s, p) => s + p[k], 0);
  const per = (k) => sum(k) / games;
  const stats = { first: per('first'), ties: per('ties'), diff: per('diff'), flips: per('flips'), discards: per('discards'), leadChanges: per('leadChanges'), pictures: new Set(set.masks).size / set.masks.length };
  // A level score is a win for the second player, so a set can look fair only because it ties often: ties cost
  // as much as the imbalance they hide.
  stats.balance = 200 * Math.abs(stats.first - 0.5) + 4 * Math.abs(stats.diff) + 150 * stats.ties;
  stats.fun = 3 * Math.min(stats.flips, 10) + 3 * Math.min(stats.leadChanges, 5) + 15 * stats.pictures - 10 * stats.discards;
  stats.score = stats.fun - stats.balance;
  return stats;
}
const brief = (s) => `score ${s.score.toFixed(1)} | first ${(100 * s.first).toFixed(1)}% diff ${s.diff.toFixed(2)} ties ${(100 * s.ties).toFixed(1)}% | flips ${s.flips.toFixed(1)} lead changes ${s.leadChanges.toFixed(2)} discards ${s.discards.toFixed(2)} pictures ${Math.round(100 * s.pictures)}%`;
const show = (set) => `${describe(base, set.masks)} | diamonds ${JSON.stringify(set.crowns)}`;
const stamp = () => new Date().toISOString().slice(0, 19);

const rng = seeded(seed * 104729);
const pool = catalogue(base, MAX_ARROWS[base.id]);
const crowns = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
for (const t of base.tiles) crowns[arrowCount(t.mask)] = t.crowns;
if (process.argv[6]) process.argv[6].split(',').forEach((n, i) => { crowns[i + 1] = Number(n); });
const start = { masks: (process.argv[5] ? process.argv[5].split(',').map(Number) : base.tiles.map((t) => t.mask)).map((m) => canonical(m, base)), crowns };
let current = start;
let best = null;
for (let step = 0; ; step++) {
  const fresh = 1e6 * (step + 1) + seed * 1e9;
  const here = await measure(current, fresh, CONFIRM);
  console.log(`${stamp()} step ${step}: ${brief(here)}`);
  console.log(`  set ${show(current)}`);
  console.log(`  masks ${current.masks.join(',')} ${[1, 2, 3, 4, 5].map((k) => current.crowns[k] ?? 0).join(',')}`);
  if (!best || here.score > best.stats.score) best = { set: current, stats: here };
  if (Math.abs(here.first - 0.5) <= margin) { console.log(`${stamp()} goal reached`); best = { set: current, stats: here }; break; }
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

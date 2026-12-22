// The tile-set search, steered by the expert's own search (the C engine) playing itself.
//   node scripts/fast/tune.mjs [minutes] [processes] [seed] [screen nodes] [confirm nodes]
// It starts from the square board's current set. Every step tries sets one small change away, plays each on the
// same shuffles, and moves to the best one if a larger and deeper sample confirms it. The score wants the first
// and the second player to win equally often with an even points gap, and the game to stay lively.
// Build the engine first: scripts/fast/build.sh
import { execFile } from 'node:child_process';
import { VARIANTS } from '../../src/engine.js';
import { seeded } from '../tune/play.mjs';
import { arrowCount, canonical, catalogue, describe } from '../tune/tiles.mjs';
import { MAX_ARROWS, key, neighbour } from '../tune/tune.mjs';

const ENGINE = new URL('./castles', import.meta.url).pathname;
const base = VARIANTS.square;
const minutes = Number(process.argv[2] ?? 60);
const processes = Number(process.argv[3] ?? 12);
const seed = Number(process.argv[4] ?? 1);
const SCREEN = { candidates: 14, games: 160, nodes: Number(process.argv[5] ?? 200000) };
const CONFIRM = { finalists: 3, games: 600, nodes: Number(process.argv[6] ?? 1000000) };
const FINAL = { games: 2400, nodes: CONFIRM.nodes };
const CHUNK = 10;

// A small pool: jobs wait in a queue, at most `processes` engines run at once.
const queue = [];
let running = 0;
function pump() {
  while (running < processes && queue.length) {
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
async function measure(set, fresh, { games, nodes }) {
  const tiles = set.masks.join(',');
  const diamonds = [1, 2, 3, 4, 5].map((k) => set.crowns[k] ?? 0).join(',');
  const jobs = [];
  for (let done = 0; done < games; done += CHUNK) {
    jobs.push(run(['selfplay', tiles, diamonds, String(nodes), '0', String(Math.min(CHUNK, games - done)), String(fresh + done * 7919)]));
  }
  const parts = await Promise.all(jobs);
  const sum = (k) => parts.reduce((s, p) => s + p[k], 0);
  const per = (k) => sum(k) / games;
  const stats = { first: per('first'), ties: per('ties'), diff: per('diff'), flips: per('flips'), discards: per('discards'), leadChanges: per('leadChanges'), pictures: new Set(set.masks).size / set.masks.length };
  stats.balance = 200 * Math.abs(stats.first - 0.5) + 4 * Math.abs(stats.diff);
  stats.fun = 3 * Math.min(stats.flips, 10) + 3 * Math.min(stats.leadChanges, 5) + 15 * stats.pictures - 30 * stats.ties - 10 * stats.discards;
  stats.score = stats.fun - stats.balance;
  return stats;
}
const brief = (s) => `score ${s.score.toFixed(1)} | first ${(100 * s.first).toFixed(1)}% diff ${s.diff.toFixed(2)} ties ${(100 * s.ties).toFixed(1)}% | flips ${s.flips.toFixed(1)} lead changes ${s.leadChanges.toFixed(2)} discards ${s.discards.toFixed(2)} pictures ${Math.round(100 * s.pictures)}%`;
const show = (set) => `${describe(base, set.masks)} | diamonds ${JSON.stringify(set.crowns)}`;
const stamp = () => new Date().toISOString().slice(0, 19);

const deadline = Date.now() + minutes * 60000;
const rng = seeded(seed * 104729);
const pool = catalogue(base, MAX_ARROWS[base.id]);
const crowns = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
for (const t of base.tiles) crowns[arrowCount(t.mask)] = t.crowns;
const start = { masks: base.tiles.map((t) => canonical(t.mask, base)), crowns };
let current = start;
let best = null;
for (let step = 0; ; step++) {
  const fresh = 1e6 * (step + 1) + seed * 1e9;
  const here = await measure(current, fresh, CONFIRM);
  console.log(`${stamp()} step ${step}: ${brief(here)}`);
  console.log(`  set ${show(current)}`);
  if (!best || here.score > best.stats.score) best = { set: current, stats: here };
  if (Date.now() > deadline) break;
  const seen = new Set([key(current)]);
  const sets = [];
  for (let n = 0; sets.length < SCREEN.candidates && n < 400; n++) {
    const set = neighbour(base, current, pool, rng);
    if (!seen.has(key(set))) { seen.add(key(set)); sets.push(set); }
  }
  const tried = await Promise.all(sets.map(async (set) => ({ set, stats: await measure(set, fresh + 5e5, SCREEN) })));
  tried.sort((a, b) => b.stats.score - a.stats.score);
  const finalists = await Promise.all(tried.slice(0, CONFIRM.finalists).map(async ({ set }) => ({ set, stats: await measure(set, fresh, CONFIRM) })));
  const move = finalists.sort((a, b) => b.stats.score - a.stats.score)[0];
  if (move && move.stats.score > here.score) current = move.set;
  else console.log('  no better neighbour in this sample');
}
const first = await measure(start, 7e12 + seed, FINAL);
const final = await measure(best.set, 7e12 + seed, FINAL);
console.log(`${stamp()} START ${brief(first)}`);
console.log(`${stamp()} FINAL ${brief(final)}`);
console.log(`RESULT ${JSON.stringify({ seed, set: best.set, stats: final, start: first, tiles: describe(base, best.set.masks) })}`);

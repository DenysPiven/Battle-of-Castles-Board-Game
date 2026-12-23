// Plays a tile set against itself with the native engine and scores it. Shared by the tile search and the scan.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const ENGINE = new URL('./castles', import.meta.url).pathname;
// A number in this file changes how many engines run at once while a search is going: echo 3 > training/cores
const CORES = new URL('../../training/cores', import.meta.url);
const CHUNK = 10;
export const pool = { processes: 12 };
const allowed = () => { const n = existsSync(CORES) ? Number(readFileSync(CORES, 'utf8')) : NaN; return Math.min(n >= 1 ? n : pool.processes, pool.processes); };

// Jobs wait in a queue, at most `allowed()` engines run at once.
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

export const diamonds = (set) => [1, 2, 3, 4, 5].map((k) => set.crowns[k] ?? 0).join(',');

/** Plays the set against itself; all sets measured with the same `fresh` see the same shuffles. */
export async function measure(set, fresh, { games, depth }) {
  const tiles = set.masks.join(',');
  const jobs = [];
  for (let done = 0; done < games; done += CHUNK) {
    jobs.push(run(['selfplay', tiles, diamonds(set), String(depth), String(Math.min(CHUNK, games - done)), String(fresh + done * 7919)]));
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
export const brief = (s) => `score ${s.score.toFixed(1)} | first ${(100 * s.first).toFixed(1)}% diff ${s.diff.toFixed(2)} ties ${(100 * s.ties).toFixed(1)}% | flips ${s.flips.toFixed(1)} lead changes ${s.leadChanges.toFixed(2)} discards ${s.discards.toFixed(2)} pictures ${Math.round(100 * s.pictures)}%`;

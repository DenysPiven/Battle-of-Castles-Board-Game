// Plays a tile set against itself with the native engine and scores it. Shared by the tile search and the scan.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { sameness } from './tiles.mjs';

const ENGINE = new URL('./castles', import.meta.url).pathname;
// A number in this file changes how many engines run at once while a search is going: echo 3 > training/cores
const CORES = new URL('../../training/cores', import.meta.url);
const CHUNK = 10;
// `own` leaves the file aside, for a short side run beside searches that are held back by it.
export const pool = { processes: 12, own: false };
const allowed = () => { if (pool.own) return pool.processes; const n = existsSync(CORES) ? Number(readFileSync(CORES, 'utf8')) : NaN; return Math.min(n >= 1 ? n : pool.processes, pool.processes); };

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
  return rate({ first: per('first'), ties: per('ties'), diff: per('diff'), flips: per('flips'), discards: per('discards'), leadChanges: per('leadChanges'), pictures: (1 - sameness(set.masks)) ** 2 });
}

/**
 * The score of a set out of 100, from how its games went. A level score counts as a win for the second player by
 * the rules, but a set is fair only when both players win on points, and about as often: a set where the second
 * player wins only by ties, or where every game is a tie, is not what we look for.
 *   60 fair: twice the share of games won on points by the player who wins fewer of them (half each is full marks)
 *   10 flips per game (10 or more is full marks), 10 changes of the lead (5 or more)
 *   15 different pictures: full marks when no two tiles are alike, a pair or two costs little, and every further
 *      look-alike costs more, down to nothing when all tiles are the same
 *    5 few discards
 */
export function rate(stats) {
  stats.second = Math.max(0, 1 - stats.first - stats.ties);
  stats.fair = 2 * Math.min(stats.first, stats.second);
  stats.score = 60 * stats.fair + 10 * Math.min(stats.flips, 10) / 10 + 10 * Math.min(stats.leadChanges, 5) / 5
    + 15 * stats.pictures + 5 * (1 - Math.min(stats.discards, 1));
  return stats;
}
export const brief = (s) => `score ${s.score.toFixed(1)} | first ${(100 * s.first).toFixed(1)}% ties ${(100 * s.ties).toFixed(1)}% second ${(100 * s.second).toFixed(1)}% diff ${s.diff.toFixed(2)} | flips ${s.flips.toFixed(1)} lead changes ${s.leadChanges.toFixed(2)} discards ${s.discards.toFixed(2)} pictures ${Math.round(100 * s.pictures)}%`;

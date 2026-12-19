// The tile-set search again, steered by strong bots instead of the fast sharp one.
//   node scripts/tune/tune-strong.mjs [square|hex] [minutes] [workers] [seed] [relay]
// It starts from the board's current set. Every step tries sets one small change away, plays each with three
// strong styles against themselves (blocker, guard, master) on the same shuffles, and moves to the best one
// if a larger sample confirms it. It runs for the given time, then confirms the best set on a big sample.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { VARIANTS } from '../../src/engine.js';
import { STYLES } from './bots.mjs';
import { seeded } from './play.mjs';
import { arrowCount, canonical, catalogue, describe } from './tiles.mjs';
import { duel } from './tournament.mjs';
import { MAX_ARROWS, build, key, neighbour } from './tune.mjs';

const PANEL = ['blocker', 'guard', 'master'];
const CHUNK = 20;
const SCREEN = { candidates: 14, games: { blocker: 60, guard: 60, master: 20 } };
const CONFIRM = { finalists: 3, games: { blocker: 240, guard: 240, master: 80 } };
const FINAL = { blocker: 1200, guard: 1200, master: 400 };

if (!isMainThread) {
  parentPort.on('message', ({ id, variant, set, style, seed, games, rules }) => {
    const r = duel(build(VARIANTS[variant], set), STYLES[style], STYLES[style], games, seed, rules);
    parentPort.postMessage({ id, style, games, ...r });
  });
} else {
  const base = VARIANTS[process.argv[2] ?? 'square'];
  const minutes = Number(process.argv[3] ?? 50);
  const workers = Array.from({ length: Number(process.argv[4] ?? 8) }, () => new Worker(new URL(import.meta.url)));
  const seed = Number(process.argv[5] ?? 1);
  const rules = { relay: process.argv[6] === 'relay' };
  const deadline = Date.now() + minutes * 60000;

  // A small pool: jobs wait in a queue, every idle worker takes the next one.
  const queue = [];
  const waiting = new Map();
  let nextId = 0;
  const idle = [...workers];
  const pump = () => { while (idle.length && queue.length) { const job = queue.shift(); const w = idle.pop(); w.once('message', (m) => { idle.push(w); waiting.get(m.id)(m); waiting.delete(m.id); pump(); }); w.postMessage(job); } };
  const run = (job) => new Promise((resolve) => { const id = nextId++; waiting.set(id, resolve); queue.push({ ...job, id }); pump(); });

  /** Plays the panel on a set; all sets measured with the same `seed` see the same shuffles. */
  async function measure(set, fresh, games) {
    const jobs = [];
    for (const style of PANEL) for (let done = 0; done < games[style]; done += CHUNK) {
      jobs.push(run({ variant: base.id, set, style, seed: fresh + done * 7919, games: Math.min(CHUNK, games[style] - done), rules }));
    }
    const parts = await Promise.all(jobs);
    const by = {};
    for (const style of PANEL) {
      const mine = parts.filter((p) => p.style === style);
      const total = mine.reduce((s, p) => s + p.games, 0);
      const mean = (k) => mine.reduce((s, p) => s + p[k] * p.games, 0) / total;
      by[style] = { first: mean('first'), diff: mean('diff'), flips: mean('flips'), ties: mean('ties') };
    }
    const avg = (f) => PANEL.reduce((s, style) => s + f(by[style]), 0) / PANEL.length;
    const pictures = new Set(set.masks).size / set.masks.length;
    const stats = { by, flips: avg((s) => s.flips), ties: avg((s) => s.ties), pictures };
    // Fairness for every style separately: one style leaning first and another second is not balance.
    stats.balance = avg((s) => 200 * Math.abs(s.first - 0.5) + 4 * Math.abs(s.diff));
    stats.fun = 3 * Math.min(stats.flips, 10) + 15 * pictures - 30 * stats.ties;
    stats.score = stats.fun - stats.balance;
    return stats;
  }
  const brief = (s) => `score ${s.score.toFixed(1)} | first: ${PANEL.map((p) => `${p} ${(100 * s.by[p].first).toFixed(1)}%`).join(', ')} | ties ${(100 * s.ties).toFixed(1)}% flips ${s.flips.toFixed(1)} pictures ${Math.round(100 * s.pictures)}%`;

  const rng = seeded(seed * 104729);
  const pool = catalogue(base, MAX_ARROWS[base.id]);
  const crowns = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const t of base.tiles) crowns[arrowCount(t.mask)] = t.crowns;
  let current = { masks: base.tiles.map((t) => canonical(t.mask, base)), crowns };
  let best = null;
  for (let step = 0; ; step++) {
    const fresh = 1e6 * (step + 1) + seed * 1e9;
    const here = await measure(current, fresh, CONFIRM.games);
    console.log(`step ${step}: ${brief(here)}`);
    console.log(`  set ${describe(base, current.masks)} | diamonds ${JSON.stringify(current.crowns)}`);
    if (!best || here.score > best.stats.score) best = { set: current, stats: here };
    if (Date.now() > deadline) break;
    const seen = new Set([key(current)]);
    const sets = [];
    for (let n = 0; sets.length < SCREEN.candidates && n < 400; n++) {
      const set = neighbour(base, current, pool, rng);
      if (!seen.has(key(set))) { seen.add(key(set)); sets.push(set); }
    }
    const tried = await Promise.all(sets.map(async (set) => ({ set, stats: await measure(set, fresh + 5e5, SCREEN.games) })));
    tried.sort((a, b) => b.stats.score - a.stats.score);
    const finalists = await Promise.all(tried.slice(0, CONFIRM.finalists).map(async ({ set }) => ({ set, stats: await measure(set, fresh, CONFIRM.games) })));
    const move = finalists.sort((a, b) => b.stats.score - a.stats.score)[0];
    if (move && move.stats.score > here.score) current = move.set;
    else console.log('  no better neighbour in this sample');
  }
  const final = await measure(best.set, 7e12 + seed, FINAL);
  const start = await measure({ masks: base.tiles.map((t) => canonical(t.mask, base)), crowns }, 7e12 + seed, FINAL);
  console.log(`START ${brief(start)}`);
  console.log(`FINAL ${brief(final)}`);
  console.log(`RESULT ${JSON.stringify({ variant: base.id, rules, set: best.set, stats: final, start, tiles: describe(base, best.set.masks) })}`);
  for (const w of workers) w.terminate();
}

// A tile-set search from coarse to fine: all twenty tiles start with one picture, then the set is cut into halves,
// the halves into halves and so on down to single tiles. For every group in turn each picture is tried on the whole
// group and the best one kept; after every round of groups the diamonds per arrow count are tried as well.
//   node scripts/fast/blocks.mjs [processes] [seed]
// Candidates are screened with both sides looking 6 moves ahead, the best few confirmed at 8, the result checked
// at 10. It stops early when the file training/stop appears. Build the engine first: scripts/fast/build.sh
import { existsSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { brief, diamonds, measure, pool as engines } from './measure.mjs';
import { MAX_ARROWS, catalogue, describe } from './tiles.mjs';

const base = VARIANTS.square;
engines.processes = Number(process.argv[2] ?? 12);
engines.own = true;
const seed = Number(process.argv[3] ?? 1);
const STOP = new URL('../../training/stop', import.meta.url);
const SCREEN = { games: 300, depth: 6 };
const CONFIRM = { finalists: 3, games: 500, depth: 8 };
const FINAL = { games: 1000, depth: 10 };
const pictures = catalogue(base, MAX_ARROWS[base.id]);
const stamp = () => new Date().toISOString().slice(0, 19);
const show = (set) => `  masks ${set.masks.join(',')} ${diamonds(set)}`;

let current = { masks: Array(20).fill(pictures[0]), crowns: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
let here = null;
let step = 0;

/** Screens the candidates on the same shuffles, confirms the best few and moves to one that beats the current set. */
async function choose(sets, what) {
  const fresh = 1e6 * (step + 1) + seed * 1e9;
  here = await measure(current, fresh, CONFIRM);
  const tried = await Promise.all(sets.map(async (set) => ({ set, stats: await measure(set, fresh + 5e5, SCREEN) })));
  tried.sort((a, b) => b.stats.score - a.stats.score);
  const finalists = await Promise.all(tried.slice(0, CONFIRM.finalists).map(async ({ set }) => ({ set, stats: await measure(set, fresh, CONFIRM) })));
  const best = finalists.sort((a, b) => b.stats.score - a.stats.score)[0];
  if (best && best.stats.score > here.score) { current = best.set; here = best.stats; }
  console.log(`${stamp()} step ${step}: ${brief(here)}`);
  console.log(`  ${what}`);
  console.log(`  set ${describe(base, current.masks)} | diamonds ${JSON.stringify(current.crowns)}`);
  console.log(show(current));
  step += 1;
}

// The groups still to be given a picture; a group cut down to one tile gets its turn once and is done.
let todo = [[...Array(20).keys()]];
search: while (todo.length) {
  for (const group of todo) {
    if (existsSync(STOP)) break search;
    const sets = pictures.filter((p) => !group.every((i) => current.masks[i] === p))
      .map((p) => ({ masks: current.masks.map((m, i) => (group.includes(i) ? p : m)), crowns: current.crowns }));
    await choose(sets, `tiles ${group[0] + 1}-${group[group.length - 1] + 1}: one picture for all ${group.length}`);
  }
  for (let k = 1; k <= 5; k++) {
    if (existsSync(STOP)) break search;
    if (!current.masks.some((m) => m.toString(2).replaceAll('0', '').length === k)) continue;
    const sets = [0, 1, 2, 3].filter((n) => n !== current.crowns[k]).map((n) => ({ masks: current.masks, crowns: { ...current.crowns, [k]: n } }));
    await choose(sets, `diamonds on tiles with ${k} arrows`);
  }
  todo = todo.filter((g) => g.length > 1).flatMap((g) => [g.slice(0, Math.ceil(g.length / 2)), g.slice(Math.ceil(g.length / 2))]);
}
const final = await measure(current, 7e12 + seed, FINAL);
console.log(`${stamp()} FINAL ${brief(final)}`);
console.log(`RESULT ${JSON.stringify({ seed, set: current, stats: final, tiles: describe(base, current.masks) })}`);

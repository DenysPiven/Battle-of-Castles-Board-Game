// Every set of twenty tiles that all show the same picture, with no diamonds and with one diamond on each:
// what a single picture does to the game on its own.   node scripts/fast/uniform.mjs [games] [processes]
import { VARIANTS } from '../../src/engine.js';
import { brief, measure, pool as engines } from './measure.mjs';
import { MAX_ARROWS, arrowCount, catalogue, describe } from './tiles.mjs';

const base = VARIANTS.square;
const games = Number(process.argv[2] ?? 200);
engines.processes = Number(process.argv[3] ?? 12);
engines.own = true;
const rows = [];
for (const each of [0, 1]) {
  for (const picture of [0, ...catalogue(base, MAX_ARROWS[base.id])]) {
    const crowns = { 1: each, 2: each, 3: each, 4: each, 5: each };
    rows.push(measure({ masks: Array(20).fill(picture), crowns }, 5e12, { games, depth: 8 }).then((stats) => ({ picture, each, stats })));
  }
}
for (const { picture, each, stats } of (await Promise.all(rows)).sort((a, b) => b.stats.score - a.stats.score)) {
  console.log(`${String(picture).padStart(3)} ${(picture ? describe(base, [picture]) : 'empty').padEnd(14)} arrows ${arrowCount(picture)} diamonds ${each} | ${brief(stats)}`);
}

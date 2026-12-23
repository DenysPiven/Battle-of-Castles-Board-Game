// How the tile searches are doing: node scripts/fast/progress.mjs <log> [<log> ...]. Reads the logs tune.mjs writes.
// The bar shows how far the first player's share of wins has come from where the log starts down to 50%.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
for (const log of process.argv.slice(2)) {
  const lines = readFileSync(log, 'utf8').split('\n');
  const steps = lines.filter((l) => / step \d+: /.test(l)).map((l) => ({ at: Date.parse(`${l.slice(0, 19)}Z`), first: Number(l.match(/first ([\d.]+)%/)[1]) }));
  const name = basename(log, '.log').padEnd(16);
  if (!steps.length) { console.log(`${name} no step finished yet`); continue; }
  const done = lines.some((l) => l.startsWith('RESULT'));
  const first = steps[0], last = steps[steps.length - 1];
  const low = steps.reduce((a, b) => (b.first < a.first ? b : a));
  const share = Math.max(0, Math.min(1, (first.first - last.first) / (first.first - 50)));
  const bar = '#'.repeat(Math.round(share * 20)).padEnd(20, '.');
  console.log(`${name} [${bar}] first player wins: start ${first.first}%, now ${last.first}%, lowest ${low.first}%   ${steps.length - 1} steps, ${done ? 'finished' : `running ${hm(Math.round((Date.now() - first.at) / 60000))}`}`);
}

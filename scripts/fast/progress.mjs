// How the tile searches are doing: node scripts/fast/progress.mjs <log> [<log> ...]. Reads the logs tune.mjs writes.
// The bar shows how far the gap between the first and the second player's wins on points has closed since the start.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const num = (l, re) => Number(l.match(re)[1]);
for (const log of process.argv.slice(2)) {
  const lines = readFileSync(log, 'utf8').split('\n');
  const steps = lines.filter((l) => / step \d+: /.test(l)).map((l) => {
    const first = num(l, /first ([\d.]+)%/), ties = num(l, /ties ([\d.]+)%/);
    return { at: Date.parse(`${l.slice(0, 19)}Z`), score: num(l, /score (-?[\d.]+)/), first, ties, second: 100 - first - ties };
  });
  const name = basename(log, '.log').padEnd(14);
  if (!steps.length) { console.log(`${name} no step finished yet`); continue; }
  const done = lines.some((l) => l.startsWith('RESULT'));
  const first = steps[0], last = steps[steps.length - 1];
  const gap = (s) => Math.abs(s.first - s.second);
  const share = gap(first) ? Math.max(0, Math.min(1, (gap(first) - gap(last)) / gap(first))) : 1;
  const bar = '#'.repeat(Math.round(share * 20)).padEnd(20, '.');
  const line = (s) => `${s.first.toFixed(1)}/${s.ties.toFixed(1)}/${s.second.toFixed(1)}`;
  console.log(`${name} [${bar}] first/ties/second %: start ${line(first)}, now ${line(last)}, score ${first.score} -> ${last.score}   ${steps.length - 1} steps, ${done ? 'finished' : `running ${hm(Math.round((Date.now() - first.at) / 60000))}`}`);
}

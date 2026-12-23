// How the tile search is doing: node scripts/fast/progress.mjs <log>. Reads the log tune.mjs writes.
// The bar shows how far the first player's share of wins has come from where the log starts down to 50%.
import { readFileSync } from 'node:fs';
const lines = readFileSync(process.argv[2], 'utf8').split('\n');
const steps = lines.filter((l) => / step \d+: /.test(l)).map((l) => ({ at: Date.parse(`${l.slice(0, 19)}Z`), first: Number(l.match(/first ([\d.]+)%/)[1]) }));
if (!steps.length) { console.log('no step finished yet'); process.exit(0); }
const done = lines.some((l) => l.startsWith('RESULT'));
const first = steps[0], last = steps[steps.length - 1];
const low = steps.reduce((a, b) => (b.first < a.first ? b : a));
const share = Math.max(0, Math.min(1, (first.first - last.first) / (first.first - 50)));
const spent = Math.round((Date.now() - first.at) / 60000);
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const bar = '#'.repeat(Math.round(share * 30)).padEnd(30, '.');
console.log(`[${bar}] ${Math.round(share * 100)}% of the way to 50%  ${done ? 'finished' : `running for ${hm(spent)}`}`);
console.log(`steps done: ${steps.length - 1}   first player wins: start ${first.first}%, now ${last.first}%, lowest ${low.first}%`);

// How the tile search is doing: node scripts/fast/progress.mjs <log> [minutes]. Reads the log tune.mjs writes.
import { readFileSync } from 'node:fs';
const lines = readFileSync(process.argv[2], 'utf8').split('\n');
const minutes = Number(process.argv[3] ?? 400);
const steps = lines.filter((l) => / step \d+: /.test(l)).map((l) => ({ at: Date.parse(`${l.slice(0, 19)}Z`), step: Number(l.match(/step (\d+)/)[1]), score: Number(l.match(/score (-?[\d.]+)/)[1]), first: Number(l.match(/first ([\d.]+)%/)[1]) }));
if (!steps.length) { console.log('no step finished yet'); process.exit(0); }
const done = lines.some((l) => l.startsWith('RESULT'));
const start = steps[0].at - 60000, spent = (Date.now() - start) / 60000, share = done ? 1 : Math.min(1, spent / minutes);
const best = steps.reduce((a, b) => (b.score > a.score ? b : a)), last = steps[steps.length - 1];
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const bar = '#'.repeat(Math.round(share * 30)).padEnd(30, '.');
console.log(`[${bar}] ${Math.round(share * 100)}%  ${done ? 'finished' : `${hm(Math.max(0, Math.round(minutes - spent)))} left, then a final check of about 6 min`}`);
console.log(`steps done: ${last.step}   first player wins: start ${steps[0].first}%, now ${last.first}%, best ${best.first}% (step ${best.step})`);

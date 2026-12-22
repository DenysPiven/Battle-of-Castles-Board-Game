// Every level of the site against every level, both seats: the numbers behind docs/bots/Level-Matrix.png.
//   node scripts/fast/matrix.mjs [games per cell] [processes]
// The levels are the C search at the depths and move times of src/fast.js. Appends to docs/bots/levels.jsonl one
// line per batch of games; scripts/fast/draw-matrix.py draws the picture. Build the engine first: scripts/fast/build.sh
import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { setArgs } from './check.mjs';

const LEVELS = { easy: 'd2', medium: 'd4', hard: 'd6', expert: 'd8t5000', super: 'd8t15000' };
const CHUNK = 10;
const games = Number(process.argv[2] ?? 100);
const processes = Number(process.argv[3] ?? 10);
const engine = new URL('./castles', import.meta.url).pathname;
const out = new URL('../../docs/bots/levels.jsonl', import.meta.url);
mkdirSync(new URL('.', out), { recursive: true });
writeFileSync(out, '');

const jobs = [];
for (const a of Object.keys(LEVELS)) for (const b of Object.keys(LEVELS)) for (let from = 0; from < games; from += CHUNK) jobs.push({ a, b, from });
// The slow cells first, so the processes stay evenly busy to the end.
const weight = (job) => ['easy', 'medium', 'hard', 'expert', 'super'].indexOf(job.a) + ['easy', 'medium', 'hard', 'expert', 'super'].indexOf(job.b);
jobs.sort((x, y) => weight(y) - weight(x));
let left = jobs.length;
function next() {
  const job = jobs.shift();
  if (!job) return;
  const count = Math.min(CHUNK, games - job.from);
  execFile(engine, ['duel', ...setArgs(VARIANTS.square), LEVELS[job.a], LEVELS[job.b], String(count), String(31337 + job.from * 7919)], (error, stdout) => {
    if (error) throw error;
    const r = JSON.parse(stdout);
    appendFileSync(out, `${JSON.stringify({ a: job.a, b: job.b, from: job.from, games: count, first: r.first, ties: r.ties, diff: r.diff })}\n`);
    left -= 1;
    if (left % 25 === 0) console.log(`${new Date().toISOString().slice(11, 19)} ${left} batches left`);
    next();
  });
}
for (let i = 0; i < processes; i++) next();

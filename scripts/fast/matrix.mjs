// The search at every depth against every depth, both seats: the numbers behind docs/bots/Depth-Matrix.png.
//   node scripts/fast/matrix.mjs [games per cell] [processes] [deepest]
// No time limit: each side looks exactly that many moves ahead. Appends to docs/bots/depths.jsonl one line per batch
// of games and plays only what is missing there, so a run can be stopped, resumed, or extended with more games or
// more depths. scripts/fast/draw-matrix.py draws the picture. Build the engine first: scripts/fast/build.sh
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { setArgs } from './check.mjs';

const CHUNK = 10;
const games = Number(process.argv[2] ?? 100);
const processes = Number(process.argv[3] ?? 10);
const deepest = Number(process.argv[4] ?? 8);
const engine = new URL('./castles', import.meta.url).pathname;
const out = new URL('../../docs/bots/depths.jsonl', import.meta.url);

const played = new Set();
if (existsSync(out)) for (const line of readFileSync(out, 'utf8').split('\n')) if (line) { const r = JSON.parse(line); played.add(`${r.a} ${r.b} ${r.from}`); }
const jobs = [];
for (let a = 1; a <= deepest; a++) for (let b = 1; b <= deepest; b++) for (let from = 0; from < games; from += CHUNK) {
  if (!played.has(`d${a} d${b} ${from}`)) jobs.push({ a, b, from });
}
// The slow cells first, so the processes stay evenly busy to the end.
jobs.sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b) || y.a + y.b - x.a - x.b);
let left = jobs.length;
console.log(`${left} batches of ${CHUNK} games to play`);
function next() {
  const job = jobs.shift();
  if (!job) return;
  execFile(engine, ['duel', ...setArgs(VARIANTS.square), `d${job.a}`, `d${job.b}`, String(CHUNK), String(31337 + job.from * 7919)], (error, stdout) => {
    if (error) throw error;
    const r = JSON.parse(stdout);
    appendFileSync(out, `${JSON.stringify({ a: r.a, b: r.b, from: job.from, games: CHUNK, first: r.first, ties: r.ties, diff: r.diff })}\n`);
    left -= 1;
    if (left % 50 === 0) console.log(`${new Date().toISOString().slice(11, 19)} ${left} batches left`);
    next();
  });
}
for (let i = 0; i < processes; i++) next();

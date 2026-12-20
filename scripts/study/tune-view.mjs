// Tunes a readable view of a position by play: change a few weights, play the changed view against the best
// one so far, keep the winner, and go on. Everything it writes goes to training/ (not in git).
//   node scripts/study/tune-view.mjs run [hours] [processes]
// Every weight has a value for the start of the game and one for the end; in between it slides from one to the other.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SQUARE, applyMove, isOver, legalCells, newGame, score, winner } from '../../src/engine.js';
import { exposure, searchMove } from '../../src/bot.js';
import { seeded } from '../tune/play.mjs';
import { judgeWith } from './net.mjs';

const OUT = fileURLToPath(new URL('../../training/', import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const NODES = 30000;
// Where the tuning starts: what the trained network turned out to pay for each thing, read off its answers.
export const START = {
  tile: [0.6, 0.85], diamond: [0.8, 1.0], myRisk: [0.57, 0.52], theirRisk: [0.9, 0.6],
  myRoom: [1.18, 0.6], theirRoom: [1.04, 0.45], stuck: [2, 2], theyStuck: [2, 2], tempo: [0.2, 0.2],
};

/** The view these weights make: a lead in points for `player`, as they would expect it at the end. */
export function viewOf(weights) {
  return (state, player) => {
    const totals = score(state);
    const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
    const early = left / state.v.tiles.length;
    const w = (key) => weights[key][1] + early * (weights[key][0] - weights[key][1]);
    const mine = legalCells(state, player).length;
    const theirs = legalCells(state, 1 - player).length;
    return w('tile') * (totals[player].tiles - totals[1 - player].tiles) + w('diamond') * (totals[player].crowns - totals[1 - player].crowns)
      - w('myRisk') * exposure(state, player) + w('theirRisk') * exposure(state, 1 - player)
      + w('myRoom') * mine - w('theirRoom') * theirs - (mine ? 0 : w('stuck')) + (theirs ? 0 : w('theyStuck'))
      + (state.turn === player ? 1 : -1) * w('tempo');
  };
}

const load = (name) => {
  if (name === 'hand') return undefined;
  const data = JSON.parse(name.startsWith('{') ? name : readFileSync(name, 'utf8'));
  return data.layers ? judgeWith(data) : viewOf(data);
};

/** `first` against `second`, each deal played twice with the seats swapped; prints the games `first` won. */
function match(first, second, games, seed) {
  const views = [load(first), load(second)];
  let wins = 0;
  let margin = 0;
  for (let g = 0; g < games; g++) {
    const rng = seeded(seed + (g >> 1) * 7919);
    const seat = g % 2;
    let state = newGame(rng, SQUARE);
    while (!isOver(state)) state = applyMove(state, searchMove(state, { nodes: NODES, judge: views[state.turn === seat ? 0 : 1] }, rng));
    if (winner(state) === seat) wins += 1;
    const totals = score(state);
    margin += totals[seat].total - totals[1 - seat].total;
  }
  console.log(JSON.stringify({ wins, margin, games }));
}

const child = (args) => new Promise((resolve, reject) => {
  const proc = spawn(process.execPath, [SELF, ...args.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] });
  let text = '';
  proc.stdout.on('data', (chunk) => { text += chunk; });
  proc.on('close', (code) => (code === 0 ? resolve(text) : reject(new Error(`${args[0]} exited with ${code}`))));
});

async function duel(first, second, games, seed, procs) {
  const each = 2 * Math.ceil(games / procs / 2);
  const parts = await Promise.all(Array.from({ length: procs }, (_, i) => child(['match', first, second, each, seed + i * 104729])));
  const sum = parts.map((p) => JSON.parse(p)).reduce((a, b) => ({ wins: a.wins + b.wins, margin: a.margin + b.margin, games: a.games + b.games }));
  return { share: sum.wins / sum.games, margin: sum.margin / sum.games, games: sum.games };
}

async function run(hours, procs) {
  mkdirSync(OUT, { recursive: true });
  const log = (line) => { const text = `${new Date().toISOString().slice(0, 19)} ${line}`; console.log(text); appendFileSync(`${OUT}tune-log.txt`, `${text}\n`); };
  const until = Date.now() + hours * 3600e3;
  const rng = seeded(Date.now());
  const file = `${OUT}tuned.json`;
  let best = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : START;
  const net = `${OUT}best-small.json`;
  const show = (w) => Object.entries(w).map(([k, [a, b]]) => `${k} ${a.toFixed(2)}/${b.toFixed(2)}`).join(', ');
  const measure = async (seed) => {
    const hand = await duel(JSON.stringify(best), 'hand', 400, seed, procs);
    const learned = existsSync(net) ? await duel(JSON.stringify(best), net, 400, seed + 1, procs) : null;
    log(`the best: ${(100 * hand.share).toFixed(0)}% against the hand-written view${learned ? `, ${(100 * learned.share).toFixed(0)}% against the network` : ''} (400 games each) | ${show(best)}`);
  };
  log(`start: ${hours} h, ${procs} processes`);
  await measure(1);
  const keys = Object.keys(best);
  let step = 0.25;
  for (let round = 1; Date.now() < until; round++) {
    // Two or three weights move, each end on its own, by up to `step` of its size (and at least a little).
    const next = JSON.parse(JSON.stringify(best));
    const moved = [];
    for (let n = 2 + Math.floor(rng() * 2); n > 0; n--) {
      const key = keys[Math.floor(rng() * keys.length)];
      const end = Math.floor(rng() * 3); // 0: the start of the game, 1: the end, 2: both
      const by = (rng() * 2 - 1) * step;
      for (const at of end === 2 ? [0, 1] : [end]) next[key][at] = Math.max(0, +(next[key][at] + by * Math.max(next[key][at], 0.3)).toFixed(3));
      moved.push(`${key}${['(start)', '(end)', ''][end]} ${by > 0 ? '+' : ''}${(100 * by).toFixed(0)}%`);
    }
    const first = await duel(JSON.stringify(next), JSON.stringify(best), 160, round * 31, procs);
    // A promising change is played again on other deals before it is kept: one lucky match must not decide.
    let kept = false;
    let line = `${(100 * first.share).toFixed(0)}% of ${first.games}`;
    if (first.share >= 0.53) {
      const again = await duel(JSON.stringify(next), JSON.stringify(best), 320, round * 31 + 7, procs);
      const all = (first.share * first.games + again.share * again.games) / (first.games + again.games);
      line += `, then ${(100 * again.share).toFixed(0)}% of ${again.games}`;
      kept = all >= 0.54;
    }
    if (kept) { best = next; writeFileSync(file, JSON.stringify(best)); }
    log(`round ${round}: ${moved.join(', ')} -> ${line}${kept ? ' -> kept' : ''}`);
    if (kept || round % 25 === 0) await measure(round * 1000);
    if (round % 40 === 0) step = Math.max(0.1, step * 0.8);
  }
  await measure(999983);
}

const [role, ...rest] = process.argv.slice(2);
if (role === 'match') match(rest[0], rest[1], +rest[2], +rest[3]);
else if (role === 'run') await run(Number(rest[0] ?? 8), Number(rest[1] ?? 4));

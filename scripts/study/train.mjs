// Teaches a network to value positions from games the search bot plays against itself, and keeps a new network
// only when it beats the best one so far in a match. Everything it writes goes to training/ (not in git).
//   node scripts/study/train.mjs run [hours] [processes] [small|wide]
//   node scripts/study/train.mjs ship    puts the best small network into src/weights.js, for the site's expert
// It also runs itself in two other roles: `play` (games for learning) and `match` (two bots against each other).
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SQUARE, applyMove, isOver, legalMoves, newGame, score, winner } from '../../src/engine.js';
import { promising, searchMove } from '../../src/bot.js';
import { seeded } from '../tune/play.mjs';
import { SCALE, features, freshNet, inputsOf, judgeWith, trainEpoch } from './net.mjs';

const OUT = fileURLToPath(new URL('../../training/', import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const PLAY_NODES = 25000;  // positions judged per move while making games to learn from
const MATCH_NODES = 60000; // and per move in the matches that decide
const viewOf = (file) => (file === 'hand' ? undefined : judgeWith(JSON.parse(readFileSync(file, 'utf8'))));

/** Games for learning: both sides search with `file`'s view (sometimes the hand-written one) and now and then stray. */
function play(file, games, seed, target) {
  const learned = viewOf(file);
  const rows = [];
  for (let g = 0; g < games; g++) {
    const rng = seeded(seed + g * 7919);
    const views = [0, 1].map(() => (learned && rng() < 0.75 ? learned : undefined));
    let state = newGame(rng, SQUARE);
    const seen = [];
    while (!isOver(state)) {
      seen.push({ x: features(state, state.turn), player: state.turn });
      const roll = rng();
      let move;
      if (seen.length === 1 || roll < 0.04) { const all = legalMoves(state); move = all[Math.floor(rng() * all.length)]; }
      else if (roll < 0.14) { const top = promising(state).slice(0, 6); move = top[Math.floor(rng() * top.length)]; }
      else move = searchMove(state, { nodes: PLAY_NODES, judge: views[state.turn] }, rng);
      state = applyMove(state, move);
    }
    const [a, b] = score(state);
    for (const { x, player } of seen) rows.push({ x: x.map((n) => +n.toFixed(4)), y: (player === 0 ? a.total - b.total : b.total - a.total) / SCALE });
  }
  writeFileSync(target, JSON.stringify(rows));
}

/** `first` against `second`, each deal played twice with the seats swapped; prints the games `first` won. */
function match(first, second, games, seed) {
  const views = [viewOf(first), viewOf(second)];
  let wins = 0;
  let asOpener = 0;
  for (let g = 0; g < games; g++) {
    const rng = seeded(seed + (g >> 1) * 7919);
    const seat = g % 2;
    let state = newGame(rng, SQUARE);
    while (!isOver(state)) state = applyMove(state, searchMove(state, { nodes: MATCH_NODES, judge: views[state.turn === seat ? 0 : 1] }, rng));
    if (winner(state) === seat) { wins += 1; if (seat === 0) asOpener += 1; }
  }
  console.log(JSON.stringify({ wins, asOpener, games }));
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
  const sum = parts.map((p) => JSON.parse(p)).reduce((a, b) => ({ wins: a.wins + b.wins, asOpener: a.asOpener + b.asOpener, games: a.games + b.games }));
  return { ...sum, share: sum.wins / sum.games };
}

const SMALL = `${OUT}best-small.json`;

/** Writes the best small network where the site's expert reads it. */
function ship() {
  const net = JSON.parse(readFileSync(SMALL, 'utf8'));
  for (const layer of net.layers) for (const key of ['w', 'b']) layer[key] = layer[key].map((n) => +n.toFixed(5));
  const target = fileURLToPath(new URL('../../src/weights.js', import.meta.url));
  writeFileSync(target, `// Weights of the expert's learned view of a position: written by scripts/study/train.mjs, not by hand.\nexport const WEIGHTS = ${JSON.stringify(net)};\n`);
}

/** `shape` is 'small' (the eighteen numbers of a glance, what the site uses) or 'wide' (those and every cell). */
async function run(hours, procs, shape) {
  mkdirSync(OUT, { recursive: true });
  const log = (line) => { const text = `${new Date().toISOString().slice(0, 19)} ${line}`; console.log(text); appendFileSync(`${OUT}log.txt`, `${text}\n`); };
  const until = Date.now() + hours * 3600e3;
  const rng = seeded(Date.now());
  const inputs = shape === 'wide' ? inputsOf(SQUARE) : 18;
  const bestFile = `${OUT}best-${shape}.json`;
  let best = existsSync(bestFile) ? bestFile : existsSync(SMALL) ? SMALL : 'hand';
  const net = best === bestFile ? JSON.parse(readFileSync(bestFile, 'utf8')) : freshNet(rng, inputs);
  const opt = { rate: 0.0005, decay: 1e-5 };
  const KEEP = 16;           // generations of games learned from at once
  const GAMES = 160 * procs; // games per generation
  const EVERY = 4;           // generations between matches: the matches cost more than the games
  const MATCH = 480;         // games in a match; 54% of them is two standard errors above even
  const pool = [];
  log(`start: ${hours} h, ${procs} processes, ${GAMES} games per generation, ${net.layers[0].ins} inputs, best so far: ${best}`);
  for (let gen = 1; Date.now() < until; gen++) {
    const files = Array.from({ length: procs }, (_, i) => `${OUT}games-${i}.json`);
    await Promise.all(files.map((file, i) => child(['play', best, GAMES / procs, gen * 1e6 + i * 1e4 + (Date.now() % 1e4) * 1e8, file])));
    pool.push(files.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')).map(({ x, y }) => ({ x: Float32Array.from(x.slice(0, inputs)), y }))));
    if (pool.length > KEEP) pool.shift();
    const samples = pool.flat();
    let loss = 0;
    for (let epoch = 0; epoch < 2; epoch++) loss = trainEpoch(net, samples, rng, opt);
    const head = `gen ${gen}: ${samples.length} positions, error ${(loss * SCALE * SCALE).toFixed(2)} points^2`;
    if (gen % EVERY) { log(head); continue; }
    const candidate = `${OUT}candidate.json`;
    writeFileSync(candidate, JSON.stringify(net));
    const gate = await duel(candidate, best, MATCH, gen * 31, procs);
    const kept = gate.share >= 0.54;
    if (kept) {
      writeFileSync(bestFile, JSON.stringify(net));
      writeFileSync(`${OUT}best-${shape}-${new Date().toISOString().slice(0, 16)}.json`, JSON.stringify(net));
      best = bestFile;
    }
    log(`${head}, against the best (${best === 'hand' ? 'hand-written' : kept ? 'the one before' : best.split('/').pop()}) ${(100 * gate.share).toFixed(0)}% of ${gate.games}${kept ? ' -> kept as the best' : ''}`);
  }
  if (best !== 'hand') {
    const final = await duel(best, 'hand', 1000, 99991, procs);
    log(`final: ${best.split('/').pop()} against the hand-written view ${(100 * final.share).toFixed(1)}% of ${final.games} (${final.asOpener} of its wins moving first)`);
  } else log('final: no network beat the hand-written view');
}

const [role, ...rest] = process.argv.slice(2);
if (role === 'play') play(rest[0], +rest[1], +rest[2], rest[3]);
else if (role === 'match') match(rest[0], rest[1], +rest[2], +rest[3]);
else if (role === 'ship') ship();
else await run(Number(rest[0] ?? 8), Number(rest[1] ?? 8), rest[2] ?? 'small');

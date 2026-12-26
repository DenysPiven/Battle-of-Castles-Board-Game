// Checks the engine of the chain reaction and the relay (attack.cpp) against src/engine.js: random games, with the flipped
// tiles turned at random too, must win the same points on every move and end alike.   node scripts/fast/check-attack.mjs [games]
import { execFileSync } from 'node:child_process';
import { VARIANTS, applyMove, isOver, legalCells, newGame, score } from '../../src/engine.js';

const games = process.argv[2] ?? '300';
const v = VARIANTS.square;
const lead = (state) => { const [a, b] = score(state); return a.total - b.total; };
let bad = 0;
for (const rules of [0, 1, 2, 3]) {
  let moves = 0;
  let wrong = 0;
  for (const line of execFileSync(new URL('./attack', import.meta.url).pathname, [String(rules), games, '7'], { maxBuffer: 1e9 }).toString().trim().split('\n')) {
    const [deal, ...rest] = line.split('|').map((part) => part.trim().split(' ').map(Number));
    const end = rest.pop()[0];
    let state = { ...newGame(Math.random, v, Boolean(rules & 1), Boolean(rules & 2)), pyramid: deal };
    for (const [slot, cell, rot, spins, gain] of rest) {
      const next = legalCells(state).includes(cell) ? applyMove(state, { slot, cell, rot, spins }) : state;
      moves += 1;
      wrong += (lead(next) - lead(state)) * (state.turn ? -1 : 1) !== gain;
      state = next;
    }
    wrong += !isOver(state) || lead(state) !== end;
  }
  console.log(`rules ${rules}: ${moves} moves, ${wrong} differ`);
  bad += wrong;
}
process.exit(bad ? 1 : 0);

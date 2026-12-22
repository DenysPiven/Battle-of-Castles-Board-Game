// Plays one game for the film and prints it: the deal, every move, what it flipped and which attacks were answered.
//   node film/game.mjs [seed] [ms per move]
import { SQUARE, applyMove, availableSlots, isOver, maskOn, newGame, rotate, score } from '../src/engine.js';
import { expertMove } from '../src/bot.js';
import { seeded } from '../scripts/tune/play.mjs';

export function record(seed, ms) {
  const rng = seeded(seed);
  let state = newGame(rng, SQUARE);
  const v = SQUARE;
  const deal = [...state.pyramid];
  const moves = [];
  while (!isOver(state)) {
    const before = state;
    const move = expertMove(state, ms, rng);
    const answered = [];
    let mask = 0;
    if (move.cell >= 0) {
      mask = maskOn(v, rotate(v.tiles[before.pyramid[move.slot]].mask, move.rot, v), move.cell);
      for (let d = 0; d < v.dirCount; d++) {
        if (!(mask & (1 << d))) continue;
        const at = v.neighbours[move.cell][d];
        const tile = before.board[at];
        if (tile && !tile.castle && tile.owner !== before.turn && tile.mask & (1 << ((d + 4) % 8))) answered.push(at);
      }
    }
    state = applyMove(state, move);
    const opened = availableSlots(state).filter((slot) => !availableSlots(before).includes(slot));
    const totals = score(state);
    moves.push({ player: before.turn, slot: move.slot, tile: before.pyramid[move.slot], cell: move.cell, rot: move.rot, mask, flipped: state.last.flipped, answered, opened, totals: totals.map((t) => t.total) });
  }
  const totals = score(state);
  return { seed, deal, tiles: v.tiles, castles: v.castleCells, moves, final: totals, board: state.board.map((t) => t && { owner: t.owner, crowns: t.crowns, castle: t.castle }) };
}

if (process.argv[1].endsWith('game.mjs')) {
  const [seed = 1, ms = 300] = process.argv.slice(2).map(Number);
  console.log(JSON.stringify(record(seed, ms)));
}

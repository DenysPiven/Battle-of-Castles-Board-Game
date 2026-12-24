// Plays one game for the film and prints it: the deal, every move, what it flipped and which attacks were answered.
//   node film/game.mjs [seed] > film/game-v2.json
// film/game.json is the game of the film itself, played with the first tile set; film/game-v2.json, with the game's
// present set, is what the pictures of the sell sheet are taken from.
import { SQUARE, applyMove, availableSlots, isOver, maskOn, newGame, rotate, score } from '../src/engine.js';
import { chooseMove } from '../src/bot.js';
import { seeded } from '../scripts/fast/tiles.mjs';

export function record(seed) {
  const rng = seeded(seed);
  let state = newGame(rng, SQUARE);
  const v = SQUARE;
  const deal = [...state.pyramid];
  const moves = [];
  while (!isOver(state)) {
    const before = state;
    const move = chooseMove(state, 2, rng);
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
  console.log(JSON.stringify(record(Number(process.argv[2] ?? 1))));
}

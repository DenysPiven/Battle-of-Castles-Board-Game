// Bots with different playing styles, for testing tile sets against more than one way of playing well.
// The game has no hidden information (the whole pyramid is visible), so looking ahead is always possible.
import { applyMove, availableSlots, captures, isOver, legalCells, legalMoves, maskOn, rotate, score, winner } from '../../src/engine.js';

const WIN = 1000;

/** Points at risk: own tiles next to an empty space the opponent can reach, with no arrow guarding that side. */
function exposure(state, player) {
  const { v, board } = state;
  const reach = new Set(legalCells(state, 1 - player));
  let risk = 0;
  for (let cell = 0; cell < v.cellCount; cell++) {
    const tile = board[cell];
    if (!tile || tile.castle || tile.owner !== player) continue;
    for (let d = 0; d < v.dirCount; d++) {
      const next = v.neighbours[cell][d];
      if (next >= 0 && !board[next] && reach.has(next) && !(tile.mask & (1 << d))) {
        risk += 1 + tile.crowns;
        break;
      }
    }
  }
  return risk;
}

/** How good the position is for `player`, by the weights of a style. */
function judge(state, player, style) {
  const totals = score(state);
  const me = totals[player];
  const them = totals[1 - player];
  if (isOver(state)) return me.total - them.total + (winner(state) === player ? WIN : -WIN);
  let value = me.tiles - them.tiles + style.diamonds * (me.crowns - them.crowns);
  if (style.safety) value -= style.safety * (exposure(state, player) - exposure(state, 1 - player));
  if (style.room) value += style.room * (legalCells(state, player).length - legalCells(state, 1 - player).length);
  return value;
}

/** Immediate points of a move (tile, its diamonds, flipped tiles twice), used to look at promising moves first. */
function gain(state, move) {
  if (move.cell < 0) return 0;
  const { v } = state;
  const tile = v.tiles[state.pyramid[move.slot]];
  let points = 1 + tile.crowns;
  const lies = maskOn(v, rotate(tile.mask, move.rot, v), move.cell);
  for (const hit of captures(state.board, move.cell, lies, state.turn, v, state.chain, state.relay)) points += 2 * (1 + state.board[hit].crowns);
  return points;
}

function ordered(state, width) {
  const moves = legalMoves(state).map((move) => ({ move, points: gain(state, move) }));
  moves.sort((a, b) => b.points - a.points);
  return (width ? moves.slice(0, width) : moves).map((m) => m.move);
}

/** Value of the position for the player to move, looking `depth` moves ahead (both sides play their best). */
function search(state, depth, alpha, beta, style) {
  if (depth === 0 || isOver(state)) return judge(state, state.turn, style);
  let best = -Infinity;
  for (const move of ordered(state, style.width)) {
    const value = -search(applyMove(state, move), depth - 1, -beta, -alpha, style);
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export function styledMove(state, style, rng) {
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  // Near the end there are few tiles left, so the rest of the game is played out exactly.
  const depth = left <= style.endgame ? left : style.depth;
  const width = left <= style.endgame ? 0 : style.width;
  let best = [];
  let bestValue = -Infinity;
  for (const move of ordered(state, 0)) {
    const value = -search(applyMove(state, move), depth - 1, -Infinity, Infinity, { ...style, width });
    if (value > bestValue) { bestValue = value; best = [move]; } else if (value === bestValue) best.push(move);
  }
  return best[Math.floor(rng() * best.length)];
}

const base = { diamonds: 1, safety: 0, room: 0, width: 0, endgame: 0 };
// depth: moves looked ahead; width: how many of the most promising moves are followed past the first one;
// endgame: with this many tiles left the bot plays the rest out exactly.
export const STYLES = {
  greedy: { ...base, depth: 1 },                                   // most points right now
  sharp: { ...base, depth: 2 },                                    // most points after the opponent's best answer
  planner: { ...base, depth: 4, width: 6, endgame: 4 },            // looks four moves ahead, counts points only
  guard: { ...base, depth: 2, safety: 0.6, endgame: 3 },           // keeps own tiles covered, attacks loose ones
  blocker: { ...base, depth: 2, room: 0.35, endgame: 3 },          // takes space, tries to leave the opponent no move
  collector: { ...base, depth: 2, diamonds: 1.4, safety: 0.4, endgame: 3 }, // diamonds first, kept safe
  raider: { ...base, depth: 2, diamonds: 0.7, room: 0.2, endgame: 3 },      // tiles and space over diamonds
  master: { ...base, depth: 4, width: 6, safety: 0.5, room: 0.25, endgame: 4 }, // planner with guard and blocker sense
};

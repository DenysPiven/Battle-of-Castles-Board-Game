import { applyMove, availableSlots, captures, freeTurn, isOver, legalCells, legalMoves, maskOn, rotate, score, winner, withSpin } from './engine.js';

const WIN_BONUS = 100;

/**
 * The move with every tile it flips turned by a rule of thumb: its arrows at as many empty cells as it can, first of
 * all at those the opponent can place on next, so that it is not flipped straight back.
 */
export function turnFlipped(state, move) {
  if (!freeTurn(state) || move.cell < 0) return move;
  const { v } = state;
  const next = applyMove(state, move);
  if (!next.last.flipped.length) return move;
  if (state.chain) return turnChain(state, move);
  const reach = new Set(legalCells(next));
  let spins = 0;
  for (const cell of next.last.flipped) {
    let best = -1;
    let turns = 0;
    for (let r = 0; r < v.rotations; r++) {
      const m = rotate(state.board[cell].mask, r, v);
      const worth = v.neighbours[cell].reduce((sum, n, d) => (m & (1 << d) && n >= 0 && !next.board[n] ? sum + (reach.has(n) ? 3 : 1) : sum), 0);
      if (worth > best) { best = worth; turns = r; }
    }
    spins = withSpin(spins, cell, turns);
  }
  return { ...move, spins };
}

/** With the chain reaction every flipped tile, in the order they flip, is turned to where the attack then wins the most points. */
function turnChain(state, move) {
  const { v, board } = state;
  const m = maskOn(v, rotate(v.tiles[state.pyramid[move.slot]].mask, move.rot, v), move.cell);
  const hit = (spins) => captures(board, move.cell, m, state.turn, v, true, state.relay, null, null, null, spins);
  let spins = 0;
  let flipped = hit(spins);
  for (let i = 0; i < flipped.length; i++) {
    let best = -1;
    let turns = 0;
    let after = flipped;
    for (let r = 0; r < v.rotations; r++) {
      const tried = hit(withSpin(spins, flipped[i], r));
      const arrows = rotate(board[flipped[i]].mask, r, v);
      const guards = v.neighbours[flipped[i]].filter((n, d) => arrows & (1 << d) && n >= 0 && n !== move.cell && !board[n]).length;
      const worth = 10 * tried.reduce((sum, cell) => sum + 1 + board[cell].crowns, 0) + guards;
      if (worth > best) { best = worth; turns = r; after = tried; }
    }
    spins = withSpin(spins, flipped[i], turns);
    flipped = after;
  }
  return { ...move, spins };
}

function evaluate(state, player) {
  const totals = score(state);
  const diff = totals[player].total - totals[1 - player].total;
  if (!isOver(state)) return diff;
  return diff + (winner(state) === player ? WIN_BONUS : -WIN_BONUS);
}

function worstReply(state, player) {
  let worst = Infinity;
  for (const reply of legalMoves(state)) {
    const value = evaluate(applyMove(state, reply), player);
    if (value < worst) worst = value;
  }
  return worst;
}

/**
 * Picks a move for the player to act.
 * depth 0 = random, 1 = greedy, 2 = greedy against the opponent's best reply.
 */
export function chooseMove(state, depth = 2, rng = Math.random) {
  const moves = legalMoves(state);
  if (depth === 0) return moves[Math.floor(rng() * moves.length)];
  const player = state.turn;
  let best = [];
  let bestValue = -Infinity;
  for (const move of moves) {
    const next = applyMove(state, move);
    const value = depth >= 2 && !isOver(next) ? worstReply(next, player) : evaluate(next, player);
    if (value > bestValue) {
      bestValue = value;
      best = [move];
    } else if (value === bestValue) {
      best.push(move);
    }
  }
  return best[Math.floor(rng() * best.length)];
}

/**
 * The bot where the C search of src/fast.js cannot be had (the other boards, a browser without WebAssembly):
 * the most points after the opponent's best reply, whatever the level.
 */
export const plainMove = (state, rng = Math.random) => turnFlipped(state, chooseMove(state, 2, rng));

const PLAYOUT_SLIP = 0.15;

/** Plays the position out with two greedy players that sometimes slip; returns the winner. */
export function playout(state, rng = Math.random) {
  let s = state;
  while (!isOver(s)) s = applyMove(s, turnFlipped(s, chooseMove(s, rng() < PLAYOUT_SLIP ? 0 : 1, rng)));
  return winner(s);
}

// The hand-written view of a position, and an exact search of the end of the game. The page uses them for the
// advantage bar and to guess the player's likely moves; the bot itself is the C search (scripts/fast/castles.c),
// which has the same view and the same search.
const EXPERT = { safety: 0.5, room: 0.25 };
const WON = 1000;

/** Points at risk: own tiles beside an empty cell the opponent can reach, with no arrow guarding that side. */
export function exposure(state, player) {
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

/** The hand-written view of a position that is not over yet: points, tiles left open to a flip, room to place. */
export function judge(state, player) {
  const totals = score(state);
  const diff = totals[player].total - totals[1 - player].total;
  return diff - EXPERT.safety * (exposure(state, player) - exposure(state, 1 - player))
    + EXPERT.room * (legalCells(state, player).length - legalCells(state, 1 - player).length);
}

function settled(state, player) {
  const totals = score(state);
  return totals[player].total - totals[1 - player].total + (winner(state) === player ? WON : -WON);
}

const OUT_OF_TIME = Symbol('out of time');

// Positions already looked at in this search, so that the same position reached by another order of moves is
// not searched again. A position is named by two numbers mixed from every tile on the board, the tiles left
// in the pyramid and the side to move.
const MIX = [new Map(), new Map()];
function mixed(table, index) {
  let value = MIX[table].get(index);
  if (value === undefined) {
    let a = (index + 1) * (table ? 0x9e3779b1 : 0x85ebca6b) | 0;
    a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d);
    a = Math.imul(a ^ (a >>> 12), 0x297a2d39);
    value = (a ^ (a >>> 15)) >>> 0;
    MIX[table].set(index, value);
  }
  return value;
}
function nameOf(state) {
  let a = state.turn ? 0x5bd1e995 : 0;
  let b = state.turn ? 0x1b873593 : 0;
  const { board, pyramid } = state;
  for (let cell = 0; cell < board.length; cell++) {
    const tile = board[cell];
    if (!tile) continue;
    const index = (cell * 2 + tile.owner) * 4096 + tile.mask;
    a ^= mixed(0, index);
    b ^= mixed(1, index);
  }
  for (let slot = 0; slot < pyramid.length; slot++) {
    if (pyramid[slot] === null) continue;
    a ^= mixed(0, 1e6 + slot);
    b ^= mixed(1, 1e6 + slot);
  }
  return (a >>> 0) * 1048576 + (b >>> 12);
}
const TABLE_ROOM = 1500000;
const EXACT = 0;
const AT_LEAST = 1;
const AT_MOST = 2;
const same = (a, b) => a.slot === b.slot && a.cell === b.cell && a.rot === b.rot;

function look(state, depth, alpha, beta, width, limit) {
  if (isOver(state)) return settled(state, state.turn);
  const { table } = limit;
  const name = table ? nameOf(state) : 0;
  const known = table?.get(name);
  if (known && known.depth >= depth) {
    if (known.kind === EXACT) return known.value;
    if (known.kind === AT_LEAST && known.value >= beta) return known.value;
    if (known.kind === AT_MOST && known.value <= alpha) return known.value;
  }
  if (depth === 0) {
    limit.count += 1;
    return limit.judge(state, state.turn);
  }
  if (limit.count > limit.nodes || (limit.deadline && performance.now() > limit.deadline)) throw OUT_OF_TIME;
  // Every move is tried and the position it leads to judged at once. One move from the end of the look-ahead
  // that is already the answer; further from it, only the moves that look best this way are followed.
  const replies = legalMoves(state).map((move) => {
    const next = applyMove(state, move);
    return { move, next, quick: isOver(next) ? -settled(next, next.turn) : -limit.judge(next, next.turn) };
  });
  limit.count += replies.length;
  replies.sort((x, y) => y.quick - x.quick);
  const floor = alpha;
  let best = -Infinity;
  let bestMove = null;
  if (depth === 1) {
    best = replies[0].quick;
    bestMove = replies[0].move;
  } else {
    const followed = width ? replies.slice(0, width) : replies;
    // The move that was best here in a shallower round goes first: it usually still is, and cuts the rest short.
    if (known?.move) {
      const first = replies.find((reply) => same(reply.move, known.move));
      const there = followed.indexOf(first);
      if (there > 0) followed.splice(there, 1);
      if (there !== 0 && first) followed.unshift(first);
    }
    for (const { move, next } of followed) {
      const value = -look(next, depth - 1, -beta, -alpha, width, limit);
      if (value > best) { best = value; bestMove = move; }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
  }
  if (table && (known || table.size < TABLE_ROOM)) {
    table.set(name, { depth, value: best, kind: depth === 1 ? EXACT : best >= beta ? AT_LEAST : best <= floor ? AT_MOST : EXACT, move: bestMove });
  }
  return best;
}

/**
 * Who wins from here if both sides play their best, found by playing every line out to the end.
 * Null when that takes longer than `ms`: far from the end there are too many lines. It leaves flipped tiles as they
 * lie; where they may be turned, the C search answers (fastWinner in fast.js).
 */
export function solve(state, ms = 4000) {
  if (isOver(state)) return winner(state);
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  const limit = { deadline: performance.now() + ms, nodes: Infinity, count: 0, judge, table: new Map() };
  try {
    return look(state, left, -Infinity, Infinity, 0, limit) > 0 ? state.turn : 1 - state.turn;
  } catch (error) {
    if (error !== OUT_OF_TIME) throw error;
    return null;
  }
}

import { applyMove, availableSlots, captures, isOver, legalCells, legalMoves, maskOn, rotate, score, winner } from './engine.js';
import { WEIGHTS } from './weights.js';

const WIN_BONUS = 100;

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
 * Levels of the bot in the game. `slip` is the share of moves played at random.
 * Easy takes the most points right now but slips often; medium never slips; hard also weighs the best reply.
 */
export const LEVELS = {
  easy: { depth: 1, slip: 0.4 },
  medium: { depth: 1, slip: 0 },
  hard: { depth: 2, slip: 0 },
};

export function levelMove(state, level, rng = Math.random) {
  // The Super expert proper is src/fast.js, run by the worker; where that cannot be had, it is the expert.
  if (level === 'expert' || level === 'super') return expertMove(state, EXPERT_MS, rng);
  const { depth, slip } = LEVELS[level] ?? LEVELS.hard;
  return chooseMove(state, rng() < slip ? 0 : depth, rng);
}

const PLAYOUT_SLIP = 0.15;

/** Plays the position out with two greedy players that sometimes slip; returns the winner. */
export function playout(state, rng = Math.random) {
  let s = state;
  while (!isOver(s)) s = applyMove(s, chooseMove(s, rng() < PLAYOUT_SLIP ? 0 : 1, rng));
  return winner(s);
}

// The expert looks as far ahead as it can in a fixed time. On every turn it tries all the moves and judges where
// each one leads, follows only the best of them deeper, and plays the end of the game out exactly.
const EXPERT_MS = 5000;
const EXPERT = { safety: 0.5, room: 0.25, width: 8, exact: 7 };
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

/** Most points `player` could gain with one move now, and how many different placements they have. */
function reach(state, player) {
  const { v } = state;
  const as = state.turn === player ? state : { ...state, turn: player };
  const cells = legalCells(as, player);
  let best = 0;
  let second = 0;
  if (cells.length) {
    for (const slot of availableSlots(as)) {
      const tile = v.tiles[state.pyramid[slot]];
      const seen = new Set();
      for (let rot = 0; rot < v.rotations; rot++) {
        const turned = rotate(tile.mask, rot, v);
        if (seen.has(turned)) continue;
        seen.add(turned);
        for (const cell of cells) {
          let gain = 1 + tile.crowns;
          for (const hit of captures(state.board, cell, maskOn(v, turned, cell), player, v, state.chain, state.relay)) gain += 2 * (1 + state.board[hit].crowns);
          if (gain > best) { second = best; best = gain; } else if (gain > second) second = gain;
        }
      }
    }
  }
  return { best, second, cells: cells.length };
}

/** A position in eighteen numbers, from `player`'s side: the points, what is at risk, the room, what is left. */
export function glance(state, player) {
  const { v } = state;
  const totals = score(state);
  const me = totals[player];
  const them = totals[1 - player];
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  const mine = reach(state, player);
  const theirs = reach(state, 1 - player);
  const open = availableSlots(state);
  let diamondsOpen = 0;
  let arrowsOpen = 0;
  for (const slot of open) {
    const tile = v.tiles[state.pyramid[slot]];
    diamondsOpen += tile.crowns;
    arrowsOpen += tile.mask.toString(2).replaceAll('0', '').length;
  }
  const empty = state.board.reduce((n, t) => n + (t === null), 0);
  const toMove = state.turn === player ? 1 : -1;
  return [
    (me.tiles - them.tiles) / 6, (me.crowns - them.crowns) / 4, (me.total - them.total) / 8,
    exposure(state, player) / 6, exposure(state, 1 - player) / 6,
    mine.cells / 8, theirs.cells / 8, mine.cells === 0 ? 1 : 0, theirs.cells === 0 ? 1 : 0,
    mine.best / 8, mine.second / 8, theirs.best / 8, theirs.second / 8,
    left / v.tiles.length, toMove * (left % 2 ? 1 : -1), open.length / 6, diamondsOpen / 4 - arrowsOpen / 12, (empty - left) / 6,
  ];
}

/**
 * A view of a position learned from games the search played against itself (scripts/study/train.mjs): a small
 * network turns the eighteen numbers into the lead `player` can expect at the end, in points.
 */
export function learnedView(net) {
  return (state, player) => {
    let values = glance(state, player);
    net.layers.forEach((layer, l) => {
      const out = new Array(layer.outs);
      for (let o = 0; o < layer.outs; o++) {
        let sum = layer.b[o];
        for (let i = 0; i < layer.ins; i++) sum += layer.w[o * layer.ins + i] * values[i];
        out[o] = l + 1 < net.layers.length ? Math.tanh(sum) : sum;
      }
      values = out;
    });
    return 8 * values[0];
  };
}
const learned = learnedView(WEIGHTS);

function settled(state, player) {
  const totals = score(state);
  return totals[player].total - totals[1 - player].total + (winner(state) === player ? WON : -WON);
}

/** Moves with the most points right now first: the tile, its diamonds, and every flipped tile twice. */
export function promising(state) {
  const { v } = state;
  const moves = legalMoves(state).map((move) => {
    if (move.cell < 0) return { move, points: 0 };
    const tile = v.tiles[state.pyramid[move.slot]];
    const lies = maskOn(v, rotate(tile.mask, move.rot, v), move.cell);
    let points = 1 + tile.crowns;
    for (const hit of captures(state.board, move.cell, lies, state.turn, v, state.chain, state.relay)) points += 2 * (1 + state.board[hit].crowns);
    return { move, points };
  });
  moves.sort((a, b) => b.points - a.points);
  return moves.map((m) => m.move);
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
 * Null when that takes longer than `ms`: far from the end there are too many lines.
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

// The learned view was trained on the square board only; the other boards keep the hand-written one.
export const expertMove = (state, ms = EXPERT_MS, rng = Math.random) => searchMove(state, { ms, judge: state.v.id === 'square' ? learned : judge }, rng);

/**
 * Looks deeper round after round until the time (`ms`) or the count of judged positions (`nodes`) runs out.
 * `judge(state, player)` values a position that is not over; the hand-written one is the default.
 */
export function searchMove(state, { ms, nodes = Infinity, judge: view = judge, step = 2, width: wide = EXPERT.width, exact = EXPERT.exact, table = true, report = null } = {}, rng = Math.random) {
  const limit = { deadline: ms ? performance.now() + ms : 0, nodes, count: 0, judge: view, table: table ? new Map() : null };
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  let order = promising(state);
  let choice = order[0];
  // Deeper each round, best move of the last round first; the round that runs out of time is thrown away.
  // Rounds go two moves deeper at a time, so each one stops after the opponent's reply: stopping after one's own
  // move makes every attack look free.
  for (let depth = 2; depth <= left; depth = Math.min(left, depth + step) + (depth === left ? 1 : 0)) {
    // Near the end every move is followed, so the last rounds play the game out exactly.
    const width = left <= exact ? 0 : wide;
    const values = new Map();
    let best = [];
    let bestValue = -Infinity;
    try {
      for (const move of order) {
        // A window just below the best so far: equal moves are still found, worse ones are cut early.
        const value = -look(applyMove(state, move), depth - 1, -Infinity, -(bestValue - 0.001), width, limit);
        values.set(move, value);
        if (value > bestValue) { bestValue = value; best = [move]; } else if (value === bestValue) best.push(move);
      }
    } catch (error) {
      if (error !== OUT_OF_TIME) throw error;
      break;
    }
    choice = best[Math.floor(rng() * best.length)];
    if (report) Object.assign(report, { depth, value: bestValue, judged: limit.count });
    order = [...order].sort((a, b) => values.get(b) - values.get(a));
    if (Math.abs(bestValue) >= WON / 2 && depth >= left) break;
  }
  return choice;
}

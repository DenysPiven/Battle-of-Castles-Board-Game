import { applyMove, captures, isOver, legalCells, legalMoves, maskOn, rotate, score, winner } from './engine.js';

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
  if (level === 'expert') return expertMove(state, EXPERT_MS, rng);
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

// The expert looks as far ahead as it can in a fixed time. It weighs points, tiles left open to a flip and
// room to place, follows only the most promising moves past the first one, and plays the end of the game out exactly.
const EXPERT_MS = 900;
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

function look(state, depth, alpha, beta, width, limit) {
  if (isOver(state)) return settled(state, state.turn);
  if (depth === 0) { limit.count += 1; return limit.judge(state, state.turn); }
  if (limit.count > limit.nodes || (limit.deadline && performance.now() > limit.deadline)) throw OUT_OF_TIME;
  let best = -Infinity;
  const moves = promising(state);
  for (const move of width ? moves.slice(0, width) : moves) {
    const value = -look(applyMove(state, move), depth - 1, -beta, -alpha, width, limit);
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export const expertMove = (state, ms = EXPERT_MS, rng = Math.random) => searchMove(state, { ms }, rng);

/**
 * Looks deeper round after round until the time (`ms`) or the count of judged positions (`nodes`) runs out.
 * `judge(state, player)` values a position that is not over; the hand-written one is the default.
 */
export function searchMove(state, { ms, nodes = Infinity, judge: view = judge, step = 2, width: wide = EXPERT.width } = {}, rng = Math.random) {
  const limit = { deadline: ms ? performance.now() + ms : 0, nodes, count: 0, judge: view };
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  let order = promising(state);
  let choice = order[0];
  // Deeper each round, best move of the last round first; the round that runs out of time is thrown away.
  // Rounds go two moves deeper at a time, so each one stops after the opponent's reply: stopping after one's own
  // move makes every attack look free.
  for (let depth = 2; depth <= left; depth = Math.min(left, depth + step) + (depth === left ? 1 : 0)) {
    // Near the end every move is followed, so the last rounds play the game out exactly.
    const width = left <= EXPERT.exact ? 0 : wide;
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
    order = [...order].sort((a, b) => values.get(b) - values.get(a));
    if (Math.abs(bestValue) >= WON / 2 && depth >= left) break;
  }
  return choice;
}

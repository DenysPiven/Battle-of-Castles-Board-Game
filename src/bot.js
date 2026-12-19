import { applyMove, isOver, legalMoves, score, winner } from './engine.js';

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

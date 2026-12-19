// Fast self-play between two "sharp" bots (best move against the opponent's best reply), with a seeded
// random source so that two tile sets can be compared on the same shuffles.
import { applyMove, availableSlots, captures, isOver, legalCells, legalMoves, maskOn, rotate, score, winner } from '../../src/engine.js';

export function seeded(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(count, rng) {
  const list = Array.from({ length: count }, (_, i) => i);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const WIN_BONUS = 100;

/** Points the player to move can gain at most with one move (placing and flipping), without building states. */
function bestGain(state) {
  const { v } = state;
  const cells = legalCells(state);
  if (!cells.length) return 0;
  let best = -Infinity;
  for (const slot of availableSlots(state)) {
    const tile = v.tiles[state.pyramid[slot]];
    const seen = new Set();
    for (let rot = 0; rot < v.rotations; rot++) {
      const turned = rotate(tile.mask, rot, v);
      if (seen.has(turned)) continue;
      seen.add(turned);
      for (const cell of cells) {
        let gain = 1 + tile.crowns;
        for (const hit of captures(state.board, cell, maskOn(v, turned, cell), state.turn, v, state.chain, state.relay)) {
          gain += 2 * (1 + state.board[hit].crowns);
        }
        if (gain > best) best = gain;
      }
    }
  }
  return best;
}

/** Same choice as chooseMove(state, 2) in src/bot.js, several times faster. */
export function sharpMove(state, rng) {
  const player = state.turn;
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  let best = [];
  let bestValue = -Infinity;
  for (const move of legalMoves(state)) {
    const next = applyMove(state, move);
    const totals = score(next);
    const diff = totals[player].total - totals[1 - player].total;
    let value;
    if (left === 1) value = diff + (winner(next) === player ? WIN_BONUS : -WIN_BONUS);
    else if (left === 2) {
      // The reply ends the game, so the tie rule matters: look at every reply in full.
      value = Infinity;
      for (const reply of legalMoves(next)) {
        const end = applyMove(next, reply);
        const t = score(end);
        const d = t[player].total - t[1 - player].total + (winner(end) === player ? WIN_BONUS : -WIN_BONUS);
        if (d < value) value = d;
      }
    } else value = diff - bestGain(next);
    if (value > bestValue) { bestValue = value; best = [move]; } else if (value === bestValue) best.push(move);
  }
  return best[Math.floor(rng() * best.length)];
}

/** Plays `games` games starting at `seed` and returns the sums the tuner needs. */
export function playBatch(v, seed, games, rules = {}) {
  const sums = { games, firstWins: 0, ties: 0, diff: 0, margin: 0, flips: 0, discards: 0, leadChanges: 0, crownShare: 0 };
  for (let g = 0; g < games; g++) {
    const rng = seeded(seed + g * 7919);
    const board = Array(v.cellCount).fill(null);
    v.castleCells.forEach((cell, owner) => { board[cell] = { owner, mask: 0, crowns: 0, castle: true, id: -1 }; });
    let state = { board, pyramid: shuffled(v.tiles.length, rng), turn: 0, last: null, v, chain: Boolean(rules.chain), relay: Boolean(rules.relay) };
    let leader = 0;
    while (!isOver(state)) {
      state = applyMove(state, sharpMove(state, rng));
      sums.flips += state.last.flipped.length;
      if (state.last.cell < 0) sums.discards += 1;
      const [a, b] = score(state);
      const now = Math.sign(a.total - b.total);
      if (now !== 0 && leader !== 0 && now !== leader) sums.leadChanges += 1;
      if (now !== 0) leader = now;
    }
    const [a, b] = score(state);
    if (winner(state) === 0) sums.firstWins += 1;
    if (a.total === b.total) sums.ties += 1;
    sums.diff += a.total - b.total;
    sums.margin += Math.abs(a.total - b.total);
    sums.crownShare += (a.crowns + b.crowns) / (a.total + b.total);
  }
  return sums;
}

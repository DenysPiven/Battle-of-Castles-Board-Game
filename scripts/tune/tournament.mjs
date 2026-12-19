// Round robin between bot styles: node scripts/tune/tournament.mjs [square|hex] [games per pairing and seat] [styles,comma,separated]
import { VARIANTS, applyMove, isOver, score, winner } from '../../src/engine.js';
import { STYLES, styledMove } from './bots.mjs';
import { seeded } from './play.mjs';

export function duel(v, first, second, games, seed, rules = {}) {
  const sums = { firstWins: 0, diff: 0, flips: 0, ties: 0 };
  for (let g = 0; g < games; g++) {
    const rng = seeded(seed + g * 7919);
    const order = v.tiles.map((t) => t.id);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const board = Array(v.cellCount).fill(null);
    v.castleCells.forEach((cell, owner) => { board[cell] = { owner, mask: 0, crowns: 0, castle: true, id: -1 }; });
    let state = { board, pyramid: order, turn: 0, last: null, v, chain: Boolean(rules.chain), relay: Boolean(rules.relay) };
    while (!isOver(state)) {
      state = applyMove(state, styledMove(state, state.turn === 0 ? first : second, rng));
      sums.flips += state.last.flipped.length;
    }
    const [a, b] = score(state);
    if (winner(state) === 0) sums.firstWins += 1;
    if (a.total === b.total) sums.ties += 1;
    sums.diff += a.total - b.total;
  }
  return { first: sums.firstWins / games, diff: sums.diff / games, flips: sums.flips / games, ties: sums.ties / games };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const v = VARIANTS[process.argv[2] ?? 'square'];
  const games = Number(process.argv[3] ?? 100);
  const names = (process.argv[4] ?? Object.keys(STYLES).join(',')).split(',');
  const wins = Object.fromEntries(names.map((n) => [n, 0]));
  const played = Object.fromEntries(names.map((n) => [n, 0]));
  const table = {};
  for (const a of names) for (const b of names) {
    if (a === b) continue;
    const r = duel(v, STYLES[a], STYLES[b], games, 1);
    table[`${a} > ${b}`] = +(100 * r.first).toFixed(0);
    wins[a] += r.first * games; wins[b] += (1 - r.first) * games;
    played[a] += games; played[b] += games;
  }
  const ranking = names.map((n) => [n, +(100 * wins[n] / played[n]).toFixed(1)]).sort((x, y) => y[1] - x[1]);
  console.log(v.id, 'share of games won against the other styles, both seats:');
  for (const [n, w] of ranking) console.log(`  ${n.padEnd(10)} ${w}%`);
  console.log('first-seat win % by pairing (row moves first):');
  console.log(' '.repeat(11) + names.map((n) => n.slice(0, 7).padStart(8)).join(''));
  for (const a of names) console.log(a.padEnd(11) + names.map((b) => (a === b ? '       –' : String(table[`${a} > ${b}`]).padStart(8))).join(''));
}

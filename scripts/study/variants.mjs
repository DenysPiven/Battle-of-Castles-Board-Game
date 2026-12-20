// Compares experimental rules that need no new components, and reports how every tile behaves.
// node scripts/study/variants.mjs [games per cell] [styles,comma,separated] [tiles|rules|both]
import { VARIANTS, applyMove, isOver, newGame, score, winner } from '../../src/engine.js';
import { STYLES, styledMove } from '../tune/bots.mjs';
import { seeded } from '../tune/play.mjs';

const games = Number(process.argv[2] ?? 200);
const styles = (process.argv[3] ?? 'sharp,guard,raider').split(',');
const what = process.argv[4] ?? 'both';
const v = VARIANTS.square;

// Castles: the middle of two opposite edges (printed rules), one step in from them, or two opposite corners.
export const RULES = {
  'as printed': {},
  'tie to first': { tie: 'first' },
  'second +1': { komi: 1 },
  'second +2': { komi: 2 },
  'chain flips': { chain: true },
  'relay': { relay: true },
  'place diagonally too': { diagonal: true },
  'all tiles open': { open: 'all' },
  'market of 3': { open: 3 },
  'market of 5': { open: 5 },
  'diamond = 2': { diamond: 2 },
  'castles one step in': { castles: [17, 7] },
  'castles in corners': { castles: [24, 0] },
  'castle shields its neighbours': { shield: true },
  'no flipping straight back': { noFlipBack: true },
  'no protection by arrows': { noAnswer: true },
  'siege: +3 for a surrounded castle': { siege: 3 },
  'siege +3 and castles one step in': { siege: 3, castles: [17, 7] },
  'shield and second +1': { shield: true, komi: 1 },
  'blocked: place anywhere': { blocked: 'any' },
  'blocked: place corner to corner': { blocked: 'corner' },
  'own colour, random, pass': { colours: 'random' },
  'own colour, random, else any': { colours: 'random', stuck: 'any' },
  'own colour, alternating, pass': { colours: 'alt' },
  'own colour, alternating, else any': { colours: 'alt', stuck: 'any' },
  'own colour, halves, pass': { colours: 'halves' },
  'own colour, halves, else any': { colours: 'halves', stuck: 'any' },
};
const only = process.argv[5]?.split('|');
for (const name of Object.keys(RULES)) if (only && !only.some((part) => name.includes(part))) delete RULES[name];
const unused = {
};

/** One game; `seat(player)` gives the style of each side. Returns what happened in it. */
export function play(rules, seat, seed) {
  const rng = seeded(seed);
  const { chain = false, relay = false, ...rest } = rules;
  let state = newGame(rng, v, chain, relay, Object.keys(rest).length ? rest : null);
  const out = { flips: 0, discards: 0, passes: 0, leadChanges: 0, picks: [], decidedAt: 0 };
  let leader = -1;
  let turn = 0;
  while (!isOver(state)) {
    const move = styledMove(state, seat(state.turn), rng);
    const tile = state.pyramid[move.slot];
    state = applyMove(state, move);
    turn += 1;
    out.flips += state.last.flipped.length;
    if (move.slot < 0) out.passes += 1; else if (move.cell < 0) out.discards += 1;
    out.picks.push({ tile, turn, player: state.last.player, cell: move.cell, flipped: state.last.flipped.length });
    const [a, b] = score(state);
    const now = a.total === b.total ? leader : a.total > b.total ? 0 : 1;
    if (now !== leader) { if (leader >= 0) out.leadChanges += 1; leader = now; out.decidedAt = turn; }
  }
  const [a, b] = score(state);
  return { ...out, turns: turn, winner: winner(state), tie: a.total === b.total, diff: a.total - b.total, board: state.board };
}

const pct = (x) => `${(100 * x).toFixed(0)}%`.padStart(5);
const num = (x, d = 1) => x.toFixed(d).padStart(6);

if (what !== 'tiles') {
  console.log(`Rules compared on squares, ${games} games per cell, the same deals for every rule; both seats play the same style.`);
  console.log(`${'rule'.padEnd(36)}${styles.map((s) => `1st wins: ${s}`.padStart(18)).join('')}   ties  margin  flips  discards  lead changes  settled by`);
  for (const [name, rules] of Object.entries(RULES)) {
    const sums = { ties: 0, margin: 0, flips: 0, discards: 0, lead: 0, settled: 0, n: 0 };
    const firsts = [];
    for (const style of styles) {
      let first = 0;
      for (let g = 0; g < games; g++) {
        const r = play(rules, () => STYLES[style], 1 + g * 7919);
        if (r.winner === 0) first += 1;
        sums.ties += r.tie; sums.margin += Math.abs(r.diff); sums.flips += r.flips; sums.discards += r.discards; sums.passes = (sums.passes ?? 0) + r.passes;
        sums.lead += r.leadChanges; sums.settled += r.decidedAt / r.turns; sums.n += 1;
      }
      firsts.push(first / games);
    }
    const n = sums.n;
    console.log(`${name.padEnd(36)}${firsts.map((f) => pct(f).padStart(18)).join('')}  ${pct(sums.ties / n)}  ${num(sums.margin / n)} ${num(sums.flips / n)}  ${num(sums.discards / n, 2)}    ${num(sums.lead / n)}        ${pct(sums.settled / n)}   passes ${num(sums.passes / n, 2)}`);
  }
}

if (what !== 'rules') {
  const arrows = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const stat = v.tiles.map(() => ({ n: 0, turn: 0, wonByPlacer: 0, kept: 0, flipsMade: 0, discarded: 0, first: 0 }));
  let total = 0;
  for (const style of styles) for (let g = 0; g < games; g++) {
    const r = play({}, () => STYLES[style], 1 + g * 7919);
    total += 1;
    for (const p of r.picks) {
      const s = stat[p.tile];
      s.n += 1; s.turn += p.turn; s.flipsMade += p.flipped; s.first += p.player === 0;
      if (p.cell < 0) { s.discarded += 1; continue; }
      if (r.winner === p.player) s.wonByPlacer += 1;
      if (r.board[p.cell].owner === p.player) s.kept += 1;
    }
  }
  console.log(`\nEvery tile under the printed rules, ${total} games (${styles.join(', ')} against itself).`);
  console.log('tile  arrows              diamonds  taken on turn  flips it makes  still its placer\'s at the end  placer wins  discarded');
  v.tiles.forEach((tile, id) => {
    const s = stat[id];
    const name = arrows.filter((_, d) => tile.mask & (1 << d)).join(' ');
    console.log(`${String(id).padStart(3)}   ${name.padEnd(18)}  ${String(tile.crowns).padStart(5)}     ${num(s.turn / s.n)}        ${num(s.flipsMade / s.n, 2)}            ${pct(s.kept / s.n)}                    ${pct(s.wonByPlacer / s.n)}     ${pct(s.discarded / s.n)}`);
  });
}

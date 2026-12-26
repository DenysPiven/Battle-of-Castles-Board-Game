// Checks the C engine against src/engine.js: the same scripted games must end in the same board, with the same
// flips and the same hand-written view of every position on the way.   node scripts/fast/check.mjs [games]
import { execFileSync } from 'node:child_process';
import { VARIANTS, applyMove, isOver, legalMoves, newGame, score, spinsFrom } from '../../src/engine.js';
import { judge } from '../../src/bot.js';
import { seeded } from './tiles.mjs';

const v = VARIANTS.square;
export const setArgs = (variant) => [
  variant.tiles.map((t) => t.mask).join(','),
  [1, 2, 3, 4, 5].map((k) => variant.tiles.find((t) => t.mask.toString(2).replaceAll('0', '').length === k)?.crowns ?? 0).join(','),
];
if (import.meta.url === `file://${process.argv[1]}`) {
  const games = Number(process.argv[2] ?? 500);
  const lines = [];
  const mine = [];
  for (let g = 0; g < games; g++) {
    const rng = seeded(555 + g * 7919);
    let s = newGame(rng, v);
    const k = 1 + Math.floor(rng() * 9973);
    lines.push(`${s.pyramid.join(' ')} ${k}`);
    let flips = 0;
    let view = 0;
    for (let ply = 0; !isOver(s); ply++) {
      const moves = legalMoves(s);
      const move = moves[(k * (ply + 1)) % moves.length];
      s = applyMove(s, { ...move, spins: spinsFrom(v, move.cell, (k * (ply + 3)) & 0xffff) });
      flips += s.last.flipped.length;
      if (!isOver(s)) view += judge(s, 0);
    }
    const t = score(s);
    mine.push(`${t[0].total - t[1].total} ${flips} ${view.toFixed(2)} ${s.board.map((tile) => (tile ? `${tile.owner}:${tile.mask} ` : '-')).join('')}`);
  }
  const theirs = execFileSync(new URL('./castles', import.meta.url).pathname, ['replay', ...setArgs(v)], { input: lines.join('\n') }).toString().trim().split('\n');
  let bad = 0;
  theirs.forEach((line, i) => { if (line.trim() !== mine[i].trim() && bad++ < 3) console.log(`game ${i}\n  js ${mine[i]}\n  c  ${line}`); });
  console.log(`${games} games, ${bad} differ`);
  process.exit(bad ? 1 : 0);
}

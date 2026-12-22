// node scripts/study/matrix.mjs a b from to -> games [from, to) of bot a (moving first) against bot b, on the deals of docs/bots/cells.jsonl
import { VARIANTS, applyMove, isOver, newGame, score } from '../../src/engine.js';
import { seeded, sharpMove } from '../tune/play.mjs';
import { chooseMove, levelMove } from '../../src/bot.js';
import { STYLES, styledMove } from '../tune/bots.mjs';
const move = (bot, s, rng) => bot === 'expert' ? levelMove(s, 'expert', rng) : bot === 'hard' ? sharpMove(s, rng) : bot === 'random' ? chooseMove(s, 0, rng) : STYLES[bot] ? styledMove(s, STYLES[bot], rng) : levelMove(s, bot, rng);
const [a, b, from, to] = process.argv.slice(2);
let first = 0, ties = 0;
for (let g = +from; g < +to; g++) {
  const rng = seeded(101 + g * 7919);
  let s = newGame(rng, VARIANTS.square, false, false);
  while (!isOver(s)) s = applyMove(s, move(s.turn === 0 ? a : b, s, rng));
  const t = score(s), d = t[0].total - t[1].total;
  if (d > 0) first++; else if (d === 0) ties++;
}
console.log(JSON.stringify({ a, b, from: +from, to: +to, first, ties }));

// Bot-vs-bot balance check: node scripts/simulate.mjs [games] [depthFirst] [depthSecond] [square|hex|tri|rhomb] [chain|relay|chain+relay]
import { VARIANTS, applyMove, isBlocked, isOver, newGame, score, winner } from '../src/engine.js';
import { chooseMove } from '../src/bot.js';

const games = Number(process.argv[2] ?? 200);
const depths = [Number(process.argv[3] ?? 1), Number(process.argv[4] ?? 1)];
const variant = VARIANTS[process.argv[5] ?? 'square'];
const rules = (process.argv[6] ?? '').split('+');
const chain = rules.includes('chain');
const relay = rules.includes('relay');

const stats = { firstWins: 0, ties: 0, margin: 0, flips: 0, blocked: 0, crownShare: 0 };
for (let g = 0; g < games; g++) {
  let state = newGame(Math.random, variant, chain, relay);
  while (!isOver(state)) {
    state = applyMove(state, chooseMove(state, depths[state.turn]));
    stats.flips += state.last.flipped.length;
  }
  if (isBlocked(state)) stats.blocked += 1;
  const [a, b] = score(state);
  if (winner(state) === 0) stats.firstWins += 1;
  if (a.total === b.total) stats.ties += 1;
  stats.margin += Math.abs(a.total - b.total);
  stats.crownShare += (a.crowns + b.crowns) / (a.total + b.total);
}

const pct = (n) => `${((100 * n) / games).toFixed(1)}%`;
console.log(`${variant.id}${chain ? ' +chain' : ''}${relay ? ' +relay' : ''}: games: ${games}, depth first/second: ${depths.join('/')}`);
console.log(`first player wins: ${pct(stats.firstWins)} (ties, counted for second: ${pct(stats.ties)})`);
console.log(`average margin: ${(stats.margin / games).toFixed(2)} points`);
console.log(`flips per game: ${(stats.flips / games).toFixed(1)}, ended by a player with no free square: ${pct(stats.blocked)}`);
console.log(`crowns share of points: ${pct(stats.crownShare)}`);

// Prints one mid-game position per board as JSON, for the picture on the box underside.
// The games are played by the greedy bot from a fixed seed, so the output never changes.
import { VARIANTS, applyMove, isOver, newGame } from '../src/engine.js';
import { chooseMove } from '../src/bot.js';

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHARE_PLAYED = 0.65;
const out = {};
for (const [id, variant] of Object.entries(VARIANTS)) {
  const rng = seeded(7);
  let state = newGame(rng, variant);
  const turns = Math.round(variant.tiles.length * SHARE_PLAYED);
  for (let i = 0; i < turns && !isOver(state); i++) state = applyMove(state, chooseMove(state, 1, rng));
  out[id] = state.board.map((tile) => tile && { owner: tile.owner, mask: tile.mask, castle: tile.castle });
}
console.log(JSON.stringify(out));

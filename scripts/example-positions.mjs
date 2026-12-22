// Prints one mid-game position per board as JSON, for the picture on the box underside.
// With --full the games are played to the end and every tile is on the board: the picture of all parts uses that.
// The games are played by the greedy bot from fixed seeds, so the output never changes.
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

const SHARE_PLAYED = process.argv.includes('--full') ? 1 : 0.65;
const out = {};
for (const [id, variant] of Object.entries(VARIANTS)) {
  const turns = Math.round(variant.tiles.length * SHARE_PLAYED);
  // The first seed whose position shows both colours about equally and has every played tile on the board.
  for (let seed = 1; !out[id]; seed++) {
    const rng = seeded(seed);
    let state = newGame(rng, variant);
    for (let i = 0; i < turns && !isOver(state); i++) state = applyMove(state, chooseMove(state, 1, rng));
    const count = (owner) => state.board.filter((tile) => tile?.owner === owner).length;
    if (Math.abs(count(0) - count(1)) > 2 || count(0) + count(1) < turns + 2) continue;
    out[id] = state.board.map((tile) => tile && { owner: tile.owner, mask: tile.mask, crowns: tile.crowns, castle: tile.castle });
  }
}
console.log(JSON.stringify(out));

// The bot of the game: one search, written in C (scripts/fast/castles.c) and compiled to WebAssembly. A level is
// how many moves ahead it looks. It knows the square board with the plain rules only; other boards use src/bot.js.
const version = new URL(import.meta.url).search;
const CELLS = 25;
/** Moves looked ahead at each level. */
export const DEPTHS = { easy: 2, medium: 4, hard: 6, expert: 8, super: 8 };
// The deepest look may not finish in time: then the best move of the last finished round is played. The Super
// expert differs from the Expert in this alone: it is given three times as long, so it finishes far more often.
const MOVE_MS = { super: 15000 };
const USUAL_MS = 5000;
let loading = null;
let laid = '';

const arrows = (mask) => mask.toString(2).replaceAll('0', '').length;

/** Whether the C engine can play this position; otherwise the caller falls back to the JavaScript expert. */
export const fastKnows = (state) => state.v.id === 'square' && state.v.cellCount === CELLS && !state.chain && !state.relay && !state.rules && !state.colour
  && state.v.tiles.every((tile) => tile.crowns === state.v.tiles.find((other) => arrows(other.mask) === arrows(tile.mask)).crowns);

/** The best move for the player to act at this level. */
export async function fastMove(state, level, rng = Math.random) {
  loading ??= import(`./castles-wasm.js${version}`).then((module) => module.default());
  const engine = await loading;
  const { tiles } = state.v;
  const set = tiles.map((tile) => tile.mask).join(',');
  const diamonds = [1, 2, 3, 4, 5].map((k) => tiles.find((tile) => arrows(tile.mask) === k)?.crowns ?? 0).join(',');
  if (laid !== `${set}|${diamonds}`) {
    engine.ccall('fast_setup', null, ['string', 'string'], [set, diamonds]);
    laid = `${set}|${diamonds}`;
  }
  const wire = engine.ccall('fast_wire', 'number', [], []) >> 2;
  const heap = engine.HEAP32;
  heap[wire] = state.turn;
  state.board.forEach((tile, cell) => {
    heap[wire + 1 + cell * 3] = tile ? tile.owner : -1;
    heap[wire + 2 + cell * 3] = tile ? tile.mask : 0;
    heap[wire + 3 + cell * 3] = tile ? tile.crowns : 0;
  });
  state.pyramid.forEach((id, slot) => { heap[wire + 1 + CELLS * 3 + slot] = id ?? -1; });
  const packed = engine.ccall('fast_move', 'number', ['number', 'number', 'number'], [DEPTHS[level] ?? DEPTHS.hard, MOVE_MS[level] ?? USUAL_MS, Math.floor(rng() * 1e9)]);
  return { slot: Math.floor(packed / 10000) - 1, cell: (Math.floor(packed / 100) % 100) - 1, rot: packed % 100 };
}

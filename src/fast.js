// The bot of the game: one search (scripts/fast/lamp.hpp, the search of GenieLamp with its hand-written valuation)
// compiled to WebAssembly. A level is how many moves ahead it looks. The chain reaction and the relay have a program of
// their own (scripts/fast/attack.cpp) with the same calls. Both know the square board only; other boards use src/bot.js.
import { spinsFrom } from './engine.js';

const version = new URL(import.meta.url).search;
const CELLS = 25;
/** Moves looked ahead at each level. */
export const DEPTHS = { easy: 2, medium: 4, hard: 6, expert: 8, super: 8 };
// A ceiling only: the deepest level answers in a small part of a second.
const MOVE_MS = 5000;
// Under the advanced rules a move has far more outcomes: there the deepest levels go as deep as they get in this time.
const ATTACK_MS = 2500;
const advanced = (state) => Boolean(state.chain || state.relay);
const programs = { lamp: { loading: null, laid: '' }, attack: { loading: null, laid: '' } };

const arrows = (mask) => mask.toString(2).replaceAll('0', '').length;

/** Whether the C engine can play this position; otherwise the caller falls back to the JavaScript expert. */
export const fastKnows = (state) => state.v.shape === 'square' && state.v.cellCount === CELLS && !state.rules && !state.colour && state.v.tiles.length === 20
  && state.v.tiles.every((tile) => tile.crowns <= 3) && state.v.tiles.every((tile) => tile.crowns === state.v.tiles.find((other) => arrows(other.mask) === arrows(tile.mask)).crowns);

/** The engine with this position laid out in it. */
async function lay(state) {
  const name = advanced(state) ? 'attack' : 'lamp';
  const program = programs[name];
  program.loading ??= import(`./${name}-wasm.js${version}`).then((module) => module.default());
  const engine = await program.loading;
  const { tiles } = state.v;
  const set = tiles.map((tile) => tile.mask).join(',');
  const diamonds = [1, 2, 3, 4, 5].map((k) => tiles.find((tile) => arrows(tile.mask) === k)?.crowns ?? 0).join(',');
  const turns = state.v.freeTurn ? 1 : 0;
  const wanted = [set, diamonds, turns, state.chain ? 1 : 0, state.relay ? 1 : 0];
  if (program.laid !== wanted.join('|')) {
    engine.ccall('fast_setup', null, ['string', 'string', 'number', 'number', 'number'], wanted);
    program.laid = wanted.join('|');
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
  return engine;
}

/** The best move for the player to act at this level. */
export async function fastMove(state, level) {
  const engine = await lay(state);
  const packed = engine.ccall('fast_move', 'number', ['number', 'number'], [DEPTHS[level] ?? DEPTHS.hard, advanced(state) ? ATTACK_MS : MOVE_MS]);
  const cell = (Math.floor(packed / 100) % 100) - 1;
  const spins = engine.ccall('fast_spins', 'number', [], []);
  return { slot: Math.floor(packed / 10000) - 1, cell, rot: packed % 100, spins: advanced(state) || cell < 0 ? spins : spinsFrom(state.v, cell, spins) };
}

/** Who wins from here if both sides play their best, or null when finding out takes longer than `ms`. */
export async function fastWinner(state, ms = 4000) {
  const engine = await lay(state);
  const won = engine.ccall('fast_winner', 'number', ['number'], [ms]);
  return won < 0 ? null : won;
}

// The page's side of GenieLamp (https://github.com/fff-ggg-vvv/genielamp): one worker, one question at a time.
import { spinsFrom } from './engine.js';

const version = new URL(import.meta.url).searchParams.get('v');

/** The levels GenieLamp adds, by their value in the list of levels. */
export const LAMPS = { 'lamp-fast': 'fast', 'lamp-max': 'max' };

/** The networks learned the square board with the plain rules only, a pair of them for each of its two tile sets. */
export const lampPlays = (state) => (state.v.id === 'square' || state.v.id === 'square1') && !state.chain && !state.relay && !state.rules && !state.colour;

let worker = null;
let engine = null; // the network the worker holds and the tile set it learned
let current = null;
let seq = 0;

function end() {
  worker?.terminate();
  worker = null;
}

function finish(result) {
  const asked = current;
  current = null;
  asked?.done(result);
}

/** Drops the question on its way; nobody is told. */
export function lampDrop() {
  if (!current) return;
  current = null;
  end();
}

/** Ends the thinking now: the best move found so far is the answer. */
export function lampStop() {
  if (!current?.last) return;
  end();
  finish(current.last);
}

/**
 * Asks for the best move. `ms` 0 thinks until lampStop() or until everything is tried. `onInfo` hears of every finished
 * depth; `done` gets { move, points, depth, certain }, or null when the engine cannot run here.
 */
export function lampThink(state, name, ms, onInfo, done) {
  lampDrop();
  const job = ++seq;
  current = { job, last: null, done };
  try {
    const wanted = `${name} ${state.v.id}`;
    if (!worker || engine !== wanted) {
      end();
      const url = new URL('./genielamp-worker.js', import.meta.url);
      url.searchParams.set('engine', name);
      url.searchParams.set('set', state.v.id);
      if (version) url.searchParams.set('v', version);
      worker = new Worker(url, { type: 'module' });
      engine = wanted;
    }
  } catch { finish(null); return; }
  // The engine counts the turns of the flipped tiles by direction, the page by cell.
  const read = (told) => ({ ...told, move: { ...told.move, spins: told.move.spins ? spinsFrom(state.v, told.move.cell, told.move.spins) : 0 } });
  worker.onmessage = ({ data }) => {
    if (!current || data.job !== current.job) return;
    if (data.info) { current.last = read(data.info); onInfo(current.last); return; }
    if (data.failed) { console.error('GenieLamp:', data.failed); end(); finish(null); return; }
    finish(read(data.answer));
  };
  worker.onerror = () => { end(); if (current) finish(null); };
  worker.postMessage({
    job, ms, turn: state.turn,
    cells: state.board.map((tile) => (tile ? `${tile.owner}:${tile.mask}:${tile.crowns}` : '.')).join(),
    tiles: state.pyramid.map((tile) => tile ?? '-').join(),
  });
}

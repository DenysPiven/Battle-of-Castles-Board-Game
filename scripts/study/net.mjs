// A small network that values a position for the player to move, and what it looks at.
import { availableSlots, captures, legalCells, maskOn, rotate, score } from '../../src/engine.js';
import { exposure } from '../../src/bot.js';

/** Most points `player` could gain with one move now, and how many different placements they have. */
function reach(state, player) {
  const { v } = state;
  const as = state.turn === player ? state : { ...state, turn: player };
  const cells = legalCells(as, player);
  let best = 0;
  let second = 0;
  if (cells.length) {
    for (const slot of availableSlots(as)) {
      const tile = v.tiles[state.pyramid[slot]];
      const seen = new Set();
      for (let rot = 0; rot < v.rotations; rot++) {
        const turned = rotate(tile.mask, rot, v);
        if (seen.has(turned)) continue;
        seen.add(turned);
        for (const cell of cells) {
          let gain = 1 + tile.crowns;
          for (const hit of captures(state.board, cell, maskOn(v, turned, cell), player, v, state.chain, state.relay)) gain += 2 * (1 + state.board[hit].crowns);
          if (gain > best) { second = best; best = gain; } else if (gain > second) second = gain;
        }
      }
    }
  }
  return { best, second, cells: cells.length };
}

const SUMMARY = 18;
// The summary, then every cell as its owner, diamond and arrows, then every tile still in the pyramid (SQUARE: 288).
export const inputsOf = (v) => SUMMARY + v.cellCount * (2 + v.dirCount) + v.tiles.length;

/** What the network sees, from `player`'s side of the board. `wide` adds the cells and the pyramid to the summary. */
export function features(state, player, wide = true) {
  const { v } = state;
  const totals = score(state);
  const me = totals[player];
  const them = totals[1 - player];
  const left = state.pyramid.reduce((n, t) => n + (t !== null), 0);
  const mine = reach(state, player);
  const theirs = reach(state, 1 - player);
  const open = availableSlots(state);
  let diamondsOpen = 0;
  let arrowsOpen = 0;
  for (const slot of open) {
    const tile = v.tiles[state.pyramid[slot]];
    diamondsOpen += tile.crowns;
    arrowsOpen += tile.mask.toString(2).replaceAll('0', '').length;
  }
  const empty = state.board.reduce((n, t) => n + (t === null), 0);
  const toMove = state.turn === player ? 1 : -1;
  const x = [
    (me.tiles - them.tiles) / 6, (me.crowns - them.crowns) / 4, (me.total - them.total) / 8,
    exposure(state, player) / 6, exposure(state, 1 - player) / 6,
    mine.cells / 8, theirs.cells / 8, mine.cells === 0 ? 1 : 0, theirs.cells === 0 ? 1 : 0,
    mine.best / 8, mine.second / 8, theirs.best / 8, theirs.second / 8,
    left / v.tiles.length, toMove * (left % 2 ? 1 : -1), open.length / 6, diamondsOpen / 4 - arrowsOpen / 12, (empty - left) / 6,
  ];
  if (!wide) return x;
  // The second player sees the board turned half way round, so their own castle is always at the same end.
  const per = 2 + v.dirCount;
  const cells = new Array(v.cellCount * per).fill(0);
  for (let cell = 0; cell < v.cellCount; cell++) {
    const tile = state.board[cell];
    if (!tile) continue;
    const at = (player === 0 ? cell : v.cellCount - 1 - cell) * per;
    const side = tile.owner === player ? 1 : -1;
    cells[at] = side;
    cells[at + 1] = side * tile.crowns;
    for (let d = 0; d < v.dirCount; d++) {
      if (tile.mask & (1 << d)) cells[at + 2 + (player === 0 ? d : (d + v.dirCount / 2) % v.dirCount)] = side;
    }
  }
  const tiles = new Array(v.tiles.length).fill(0);
  state.pyramid.forEach((id, slot) => { if (id !== null) tiles[id] = open.includes(slot) ? 1 : 0.5; });
  return [...x, ...cells, ...tiles];
}

const HIDDEN = [48, 16];
export const SCALE = 8; // the network answers in units of this many points

export function freshNet(rng, inputs) {
  const sizes = [inputs, ...HIDDEN, 1];
  const layers = [];
  for (let l = 0; l + 1 < sizes.length; l++) {
    const span = Math.sqrt(2 / (sizes[l] + sizes[l + 1]));
    layers.push({ w: Array.from({ length: sizes[l] * sizes[l + 1] }, () => (rng() * 2 - 1) * span * 1.7), b: Array(sizes[l + 1]).fill(0), ins: sizes[l], outs: sizes[l + 1] });
  }
  return { layers };
}

const filled = (x) => { const at = []; for (let i = 0; i < x.length; i++) if (x[i] !== 0) at.push(i); return at; };

/** Activations of every layer; the last one is the single answer. Most inputs are zero, so the first layer skips them. */
export function forward(net, x, nz = filled(x)) {
  const acts = [x];
  net.layers.forEach((layer, l) => {
    const input = acts[l];
    const out = new Array(layer.outs);
    for (let o = 0; o < layer.outs; o++) {
      let sum = layer.b[o];
      const at = o * layer.ins;
      if (l === 0) for (let k = 0; k < nz.length; k++) sum += layer.w[at + nz[k]] * input[nz[k]];
      else for (let i = 0; i < layer.ins; i++) sum += layer.w[at + i] * input[i];
      out[o] = l + 1 < net.layers.length ? Math.tanh(sum) : sum;
    }
    acts.push(out);
  });
  return acts;
}

export const judgeWith = (net) => {
  const wide = net.layers[0].ins > SUMMARY;
  return (state, player) => SCALE * forward(net, features(state, player, wide)).at(-1)[0];
};

/** One pass of Adam over the samples ({x, y}), in small batches; returns the mean squared error seen. */
export function trainEpoch(net, samples, rng, opt) {
  opt.m ??= net.layers.map((l) => ({ w: new Float64Array(l.w.length), b: new Float64Array(l.b.length) }));
  opt.v ??= net.layers.map((l) => ({ w: new Float64Array(l.w.length), b: new Float64Array(l.b.length) }));
  opt.t ??= 0;
  const order = samples.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const BATCH = 64;
  let loss = 0;
  for (let start = 0; start < order.length; start += BATCH) {
    const grads = net.layers.map((l) => ({ w: new Float64Array(l.w.length), b: new Float64Array(l.b.length) }));
    const end = Math.min(order.length, start + BATCH);
    for (let k = start; k < end; k++) {
      const { x, y } = samples[order[k]];
      const nz = filled(x);
      const acts = forward(net, x, nz);
      let delta = [acts.at(-1)[0] - y];
      loss += delta[0] * delta[0];
      for (let l = net.layers.length - 1; l >= 0; l--) {
        const layer = net.layers[l];
        const input = acts[l];
        if (l === 0) {
          for (let o = 0; o < layer.outs; o++) {
            const d = delta[o];
            grads[0].b[o] += d;
            const at = o * layer.ins;
            for (let k = 0; k < nz.length; k++) grads[0].w[at + nz[k]] += d * input[nz[k]];
          }
          break;
        }
        const back = new Array(layer.ins).fill(0);
        for (let o = 0; o < layer.outs; o++) {
          const d = delta[o];
          grads[l].b[o] += d;
          const at = o * layer.ins;
          for (let i = 0; i < layer.ins; i++) { grads[l].w[at + i] += d * input[i]; back[i] += d * layer.w[at + i]; }
        }
        delta = back.map((d, i) => d * (1 - input[i] * input[i]));
      }
    }
    opt.t += 1;
    const n = end - start;
    const fix = Math.sqrt(1 - 0.999 ** opt.t) / (1 - 0.9 ** opt.t);
    net.layers.forEach((layer, l) => {
      for (const key of ['w', 'b']) {
        const g = grads[l][key], m = opt.m[l][key], v = opt.v[l][key], p = layer[key];
        for (let i = 0; i < p.length; i++) {
          const gi = g[i] / n + (key === 'w' ? opt.decay * p[i] : 0);
          m[i] = 0.9 * m[i] + 0.1 * gi;
          v[i] = 0.999 * v[i] + 0.001 * gi * gi;
          p[i] -= opt.rate * fix * m[i] / (Math.sqrt(v[i]) + 1e-8);
        }
      }
    });
  }
  return loss / order.length;
}

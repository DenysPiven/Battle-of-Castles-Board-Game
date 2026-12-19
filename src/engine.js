// Rules engine for Crests. Pure functions, no DOM: shared by the UI, the bot and the simulator.

export const SIZE = 5;
export const CELLS = SIZE * SIZE;

// Directions as [rowDelta, colDelta], clockwise from north. Bit i of a tile mask = an arrow in DIRS[i].
export const DIRS = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];
const [N, NE, E, SE, S, SW, W, NW] = [0, 1, 2, 3, 4, 5, 6, 7];
const ORTHOGONAL = [N, E, S, W];

const mask = (...dirs) => dirs.reduce((m, d) => m | (1 << d), 0);
const arrowCount = (m) => m.toString(2).replaceAll('0', '').length;

// Fewer arrows = weaker tile = more crowns (bonus points at the end).
export const CROWNS_BY_ARROWS = { 1: 2, 2: 1, 3: 0, 4: 0 };

const TILE_MASKS = [
  mask(N), mask(N), mask(NE), mask(NE),
  mask(N, E), mask(N, S), mask(N, NE), mask(NE, NW), mask(N, SE), mask(NE, SW), mask(NE, SE),
  mask(N, E, W), mask(N, NE, NW), mask(N, E, S), mask(NE, SE, SW), mask(N, SE, SW), mask(N, NE, E),
  mask(N, E, S, W), mask(NE, SE, SW, NW), mask(N, NE, E, NW),
];

export const TILES = TILE_MASKS.map((m, id) => ({ id, mask: m, crowns: CROWNS_BY_ARROWS[arrowCount(m)] }));

// Pyramid rows of 2-3-4-5-6 slots. A slot is covered by the two slots below it in the next (wider) row.
export const PYRAMID_ROWS = [2, 3, 4, 5, 6];
const ROW_START = PYRAMID_ROWS.map((_, r) => PYRAMID_ROWS.slice(0, r).reduce((a, b) => a + b, 0));
export const SLOTS = PYRAMID_ROWS.flatMap((size, row) =>
  Array.from({ length: size }, (_, index) => ({
    row,
    index,
    coveredBy: row + 1 < PYRAMID_ROWS.length ? [ROW_START[row + 1] + index, ROW_START[row + 1] + index + 1] : [],
  })),
);

// Player 0 sits at the bottom and moves first; player 1 sits at the top and wins ties.
export const CASTLE_CELL = [CELLS - Math.ceil(SIZE / 2), Math.floor(SIZE / 2)];

/** Rotates a mask clockwise by a number of quarter turns. */
export function rotate(m, quarters) {
  const shift = ((quarters % 4) + 4) % 4 * 2;
  return ((m << shift) | (m >> (8 - shift))) & 0xff;
}

function neighbour(cell, dir) {
  const row = Math.floor(cell / SIZE) + DIRS[dir][0];
  const col = (cell % SIZE) + DIRS[dir][1];
  return row < 0 || col < 0 || row >= SIZE || col >= SIZE ? -1 : row * SIZE + col;
}

function shuffle(items, rng) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function newGame(rng = Math.random) {
  const board = Array(CELLS).fill(null);
  CASTLE_CELL.forEach((cell, owner) => {
    board[cell] = { owner, mask: 0, crowns: 0, castle: true, id: -1 };
  });
  return { board, pyramid: shuffle(TILES.map((t) => t.id), rng), turn: 0, last: null };
}

export function availableSlots(state) {
  const { pyramid } = state;
  return SLOTS.flatMap((slot, i) =>
    pyramid[i] !== null && slot.coveredBy.every((c) => pyramid[c] === null) ? [i] : [],
  );
}

/** Empty cells orthogonally adjacent to a tile of the player's colour. */
export function legalCells(state, player = state.turn) {
  const cells = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (state.board[cell]) continue;
    if (ORTHOGONAL.some((d) => state.board[neighbour(cell, d)]?.owner === player)) cells.push(cell);
  }
  return cells;
}

/** Cells that flip when `player` places a tile with `m` on `cell`. */
export function captures(board, cell, m, player) {
  const flipped = [];
  for (let d = 0; d < 8; d++) {
    if (!(m & (1 << d))) continue;
    const target = neighbour(cell, d);
    const tile = board[target];
    if (!tile || tile.castle || tile.owner === player) continue;
    const answers = tile.mask & (1 << ((d + 4) % 8));
    if (!answers) flipped.push(target);
  }
  return flipped;
}

/** All moves for the player to act. A move with cell -1 discards the tile (no legal cell). */
export function legalMoves(state) {
  const slots = availableSlots(state);
  const cells = legalCells(state);
  if (!cells.length) return slots.map((slot) => ({ slot, cell: -1, rot: 0 }));
  const moves = [];
  for (const slot of slots) {
    const base = TILES[state.pyramid[slot]].mask;
    const seen = new Set();
    for (let rot = 0; rot < 4; rot++) {
      const m = rotate(base, rot);
      if (seen.has(m)) continue;
      seen.add(m);
      for (const cell of cells) moves.push({ slot, cell, rot });
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const tile = TILES[state.pyramid[move.slot]];
  const pyramid = [...state.pyramid];
  pyramid[move.slot] = null;
  const board = [...state.board];
  let flipped = [];
  if (move.cell >= 0) {
    const m = rotate(tile.mask, move.rot);
    flipped = captures(board, move.cell, m, state.turn);
    board[move.cell] = { owner: state.turn, mask: m, crowns: tile.crowns, castle: false, id: tile.id };
    for (const cell of flipped) board[cell] = { ...board[cell], owner: state.turn };
  }
  return { board, pyramid, turn: 1 - state.turn, last: { ...move, player: state.turn, flipped } };
}

export const isOver = (state) => state.pyramid.every((t) => t === null);

/** Per player: tiles of their colour (castles excluded) and crowns on them. */
export function score(state) {
  const totals = [{ tiles: 0, crowns: 0, total: 0 }, { tiles: 0, crowns: 0, total: 0 }];
  for (const tile of state.board) {
    if (!tile || tile.castle) continue;
    totals[tile.owner].tiles += 1;
    totals[tile.owner].crowns += tile.crowns;
  }
  for (const t of totals) t.total = t.tiles + t.crowns;
  return totals;
}

/** The second player wins ties. */
export function winner(state) {
  const [a, b] = score(state);
  return a.total > b.total ? 0 : 1;
}

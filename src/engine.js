// Rules engine for Battle of Castles. Pure functions, no DOM: shared by the UI, the bot and the simulator.
// The rules are the same on every board; a variant describes the board shape and the tile set.

// Diamonds (bonus points at the end) by number of arrows. On squares a tile with one or two arrows carries
// one, on hexes a tile with up to three; the archived boards keep the older rule, where fewer arrows mean more.
// Both keep the total of points odd, so a game almost never ends level.
export const CROWNS_BY_ARROWS = { 1: 1, 2: 1 };
const HEX_CROWNS = { 1: 1, 2: 1, 3: 1 };
const ARCHIVED_CROWNS = { 1: 2, 2: 1 };

const arrowCount = (m) => m.toString(2).replaceAll('0', '').length;
const mask = (...dirs) => dirs.reduce((m, d) => m | (1 << d), 0);
const makeTiles = (masks, crowns = CROWNS_BY_ARROWS) => masks.map((m, id) => ({ id, mask: m, crowns: crowns[arrowCount(m)] ?? 0 }));

/** Pyramid slots: a slot is covered by the two slots below it in the next (wider) row. */
function makeSlots(rows) {
  const start = rows.map((_, r) => rows.slice(0, r).reduce((a, b) => a + b, 0));
  return rows.flatMap((size, row) =>
    Array.from({ length: size }, (_, index) => ({
      row,
      index,
      coveredBy: row + 1 < rows.length ? [start[row + 1] + index, start[row + 1] + index + 1] : [],
    })),
  );
}

function squareVariant(size) {
  // Directions as [rowDelta, colDelta], clockwise from north.
  const dirs = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];
  const [N, NE, E, SE, S, SW, W, NW] = [0, 1, 2, 3, 4, 5, 6, 7];
  const cellCount = size * size;
  const neighbours = Array.from({ length: cellCount }, (_, cell) =>
    dirs.map(([dr, dc]) => {
      const row = Math.floor(cell / size) + dr;
      const col = (cell % size) + dc;
      return row < 0 || col < 0 || row >= size || col >= size ? -1 : row * size + col;
    }),
  );
  const pyramidRows = [2, 3, 4, 5, 6];
  return {
    id: 'square',
    shape: 'square',
    size,
    dirs,
    dirCount: 8,
    rotations: 4,
    rotStep: 2,
    placeDirs: [N, E, S, W],
    cellCount,
    neighbours,
    layout: Array.from({ length: cellCount }, (_, cell) => ({ col: cell % size, row: Math.floor(cell / size) })),
    // Player 0 sits at the bottom and moves first; player 1 sits at the top and wins ties.
    castleCells: [cellCount - Math.ceil(size / 2), Math.floor(size / 2)],
    pyramidRows,
    slots: makeSlots(pyramidRows),
    // The first tile set; the game's own is given to SQUARE below.
    tiles: makeTiles([
      mask(N), mask(N), mask(NE), mask(NE),
      mask(N, NE), mask(N, E), mask(N, E), mask(NE, E), mask(N, SE), mask(NE, SE), mask(NE, S), mask(NE, S), mask(NE, SW),
      mask(N, NE, E), mask(N, E, SE), mask(NE, E, SW), mask(NE, SE, SW),
      mask(N, NE, SE, S),
      mask(N, NE, E, S, SW), mask(N, NE, SE, S, SW),
    ]),
  };
}

function hexVariant(radius) {
  // Flat-top hexes in axial coordinates [q, r]; directions clockwise from north.
  const dirs = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
  const layout = [];
  for (let r = -radius; r <= radius; r++) {
    for (let q = -radius; q <= radius; q++) {
      if (Math.abs(q + r) <= radius) layout.push({ q, r });
    }
  }
  const index = new Map(layout.map(({ q, r }, i) => [`${q},${r}`, i]));
  const neighbours = layout.map(({ q, r }) => dirs.map(([dq, dr]) => index.get(`${q + dq},${r + dr}`) ?? -1));
  const pyramidRows = [2, 3, 4, 5];
  return {
    id: 'hex',
    shape: 'hex',
    radius,
    dirs,
    dirCount: 6,
    rotations: 6,
    rotStep: 1,
    placeDirs: [0, 1, 2, 3, 4, 5],
    cellCount: layout.length,
    neighbours,
    layout,
    castleCells: [index.get(`0,${radius}`), index.get(`0,${-radius}`)],
    pyramidRows,
    slots: makeSlots(pyramidRows),
    // Found by scripts/tune/tune.mjs: the set that brought the first and second player closest to even.
    tiles: makeTiles([
      mask(0), mask(0), mask(0), mask(0), mask(0),
      mask(0, 1), mask(0, 1), mask(0, 2), mask(0, 3), mask(0, 3),
      mask(0, 1, 2), mask(0, 1, 3), mask(0, 2, 3),
      mask(0, 1, 3, 4),
    ], HEX_CROWNS),
  };
}

function triangleVariant() {
  // A hexagon of 24 triangles in four rows. Directions are the six edge normals, clockwise from north:
  // a point-up triangle has sides facing NE, S and NW (1, 3, 5), a point-down one N, SE and SW (0, 2, 4).
  const rowSizes = [5, 7, 7, 5];
  const layout = [];
  rowSizes.forEach((size, row) => {
    for (let k = 0; k < size; k++) {
      // x counts half sides from the left edge of the board.
      layout.push({ row, x: k + (size === 5 ? 1 : 0), down: (k % 2 === 1) !== (row >= 2) });
    }
  });
  const index = new Map(layout.map(({ row, x }, i) => [`${row},${x}`, i]));
  const at = (row, x) => index.get(`${row},${x}`) ?? -1;
  const neighbours = layout.map(({ row, x, down }) =>
    down
      ? [at(row - 1, x), -1, at(row, x + 1), -1, at(row, x - 1), -1]
      : [-1, at(row, x + 1), -1, at(row + 1, x), -1, at(row, x - 1)],
  );
  const pyramidRows = [2, 3, 4, 5, 6];
  const repeat = (m, n) => Array(n).fill(m);
  return {
    id: 'tri',
    shape: 'tri',
    dirCount: 6,
    rotations: 3,
    rotStep: 2,
    placeDirs: [0, 1, 2, 3, 4, 5],
    cellCount: layout.length,
    neighbours,
    layout,
    castleCells: [at(3, 3), at(0, 3)],
    pyramidRows,
    slots: makeSlots(pyramidRows),
    // Masks are drawn for a point-up tile; a tile laid on a point-down cell is turned half way round.
    orient: (m, cell) => (layout[cell].down ? ((m << 3) | (m >> 3)) & 63 : m),
    tiles: makeTiles([...repeat(mask(3), 7), ...repeat(mask(1, 5), 8), ...repeat(mask(1, 3, 5), 5)], ARCHIVED_CROWNS),
  };
}

function rhombVariant() {
  // "Tumbling blocks": hexagons cut into three rhombi each. The board is the 24 rhombi around a point where
  // six of them meet, so it looks the same from both seats. Coordinates are in sides, x right and y down.
  // Directions are the six edge normals, clockwise: 0 points up-right (30 degrees from north), then every 60.
  // A flat rhombus has sides facing 0, 2, 3 and 5; the two upright kinds are the same tile turned by a third.
  const ROOT3 = Math.sqrt(3);
  const RADIUS = 2.4;
  const key = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const found = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      const cx = ROOT3 * (q + r / 2) - ROOT3 / 2;
      const cy = -1.5 * r + 0.5;
      const corner = (deg) => [cx + Math.cos((deg * Math.PI) / 180), cy - Math.sin((deg * Math.PI) / 180)];
      for (const [a, b, c] of [[30, 90, 150], [150, 210, 270], [270, 330, 30]]) {
        const points = [[cx, cy], corner(a), corner(b), corner(c)];
        const x = (points[0][0] + points[2][0]) / 2;
        const y = (points[0][1] + points[2][1]) / 2;
        if (Math.hypot(x, y) <= RADIUS) found.push({ x, y, points });
      }
    }
  }
  found.sort((a, b) => a.y - b.y || a.x - b.x);
  const sides = found.map(({ x, y, points }) => points.map((p, i) => {
    const o = points[(i + 1) % 4];
    const mx = (p[0] + o[0]) / 2;
    const my = (p[1] + o[1]) / 2;
    // The outward normal of the side: square to it, on the far side from the centre.
    let nx = o[1] - p[1];
    let ny = p[0] - o[0];
    if (nx * (mx - x) + ny * (my - y) < 0) { nx = -nx; ny = -ny; }
    const angle = (Math.atan2(nx, -ny) * 180) / Math.PI;
    return { dir: ((Math.round((angle - 30) / 60) % 6) + 6) % 6, at: key(mx, my) };
  }));
  const owners = new Map();
  sides.forEach((list, cell) => list.forEach(({ at }) => owners.set(at, [...(owners.get(at) ?? []), cell])));
  const neighbours = sides.map((list, cell) => {
    const out = Array(6).fill(-1);
    for (const { dir, at } of list) out[dir] = owners.get(at).find((other) => other !== cell) ?? -1;
    return out;
  });
  const FLAT = 0b101101;
  const turned = (m, thirds) => ((m << (2 * thirds)) | (m >> (6 - 2 * thirds))) & 63;
  const layout = found.map(({ x, y }, cell) => {
    const own = sides[cell].reduce((m, { dir }) => m | (1 << dir), 0);
    return { x, y, turn: [0, 1, 2].find((k) => turned(FLAT, k) === own) };
  });
  const bottom = layout.reduce((best, c, i) => (c.y > layout[best].y + 1e-6 || (Math.abs(c.y - layout[best].y) < 1e-6 && Math.abs(c.x) < Math.abs(layout[best].x)) ? i : best), 0);
  const top = layout.findIndex((c) => key(c.x, c.y) === key(-layout[bottom].x, -layout[bottom].y));
  const pyramidRows = [2, 3, 4, 5, 6];
  const repeat = (m, n) => Array(n).fill(m);
  return {
    id: 'rhomb',
    shape: 'rhomb',
    dirCount: 6,
    rotations: 2,
    rotStep: 3,
    placeDirs: [0, 1, 2, 3, 4, 5],
    cellCount: layout.length,
    neighbours,
    layout,
    castleCells: [bottom, top],
    pyramidRows,
    slots: makeSlots(pyramidRows),
    // Masks are drawn for a flat rhombus; on an upright space the tile lies turned by one or two thirds.
    orient: (m, cell) => turned(m, layout[cell].turn),
    tiles: makeTiles([
      ...repeat(mask(0), 2), ...repeat(mask(2), 2),
      ...repeat(mask(0, 3), 2), ...repeat(mask(2, 5), 2), ...repeat(mask(0, 2), 3), ...repeat(mask(0, 5), 2),
      ...repeat(mask(0, 2, 3), 3), ...repeat(mask(0, 2, 5), 2),
      ...repeat(mask(0, 2, 3, 5), 2),
    ], ARCHIVED_CROWNS),
  };
}

// The first tile set of the game, kept for developer mode: between experts its first player wins about 91 games of 100.
export const SQUARE1 = { ...squareVariant(5), id: 'square1' };
// The game's tile set. A search for a fairer set arrived at it: between experts the first player wins about 57 of 100.
export const SQUARE = {
  ...SQUARE1,
  id: 'square',
  // Whoever flips a tile may lay it turned any way. The other boards and the first tile set play without this.
  freeTurn: true,
  tiles: makeTiles([
    ...Array(4).fill(mask(0)), ...Array(4).fill(mask(1)),
    mask(0, 3), mask(0, 4), mask(1, 4), mask(1, 4), ...Array(4).fill(mask(1, 5)),
    ...Array(3).fill(mask(0, 2, 5)),
    mask(0, 2, 4, 5),
  ]),
};
export const TRI = triangleVariant();
export const HEX = hexVariant(2);
export const RHOMB = rhombVariant();
export const VARIANTS = { square: SQUARE, square1: SQUARE1, hex: HEX, rhomb: RHOMB, tri: TRI };

// Square-board aliases kept for code that only deals with the classic variant.
export const SIZE = SQUARE.size;
export const CELLS = SQUARE.cellCount;
export const DIRS = SQUARE.dirs;
export const TILES = SQUARE.tiles;
export const PYRAMID_ROWS = SQUARE.pyramidRows;
export const SLOTS = SQUARE.slots;

/** The variant a state belongs to; saved snapshots without one are square games. */
export const variantOf = (state) => state.v ?? SQUARE;

/** Rotates a mask clockwise by a number of steps (quarter turns on squares, sixths on hexes). */
export function rotate(m, steps, v = SQUARE) {
  const shift = (((steps % v.rotations) + v.rotations) % v.rotations) * v.rotStep;
  const full = (1 << v.dirCount) - 1;
  return ((m << shift) | (m >> (v.dirCount - shift))) & full;
}

/** The mask as it lies on `cell`: boards whose cells differ in orientation turn the tile to fit. */
export const maskOn = (v, m, cell) => (v.orient ? v.orient(m, cell) : m);

function shuffle(items, rng) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * `rules` switches on experimental rules for the simulator (scripts/study); the game itself passes none.
 *   open: 'all' (every tile may be taken) or a number (only the first that many tiles of the deal are on offer)
 *   diagonal: a tile may also be placed corner to corner with one's own colour
 *   castles: [cell of the first player's castle, cell of the second player's]
 *   diamond: points for a diamond (default 1)
 *   komi: points added to the second player before comparing; tie: 'first' gives level games to the first player
 *   colours: 'random' | 'alt' | 'halves': half of the pyramid lies each colour up and a player takes only their own;
 *     with none of their own open they pass, or with `stuck: 'any'` take any open tile
 *   blocked: what a player with no cell beside their own colour may do instead of ending the game:
 *     'any' places on any empty cell, 'corner' on a cell corner to corner with their own colour (else the game ends)
 *   shield: a tile that shares a side with its own castle cannot be flipped
 *   noFlipBack: a tile flipped by the previous move cannot be flipped straight back
 *   noAnswer: an arrow pointing back does not protect a tile
 *   siege: points for every free side of the enemy castle being taken up by one's own tiles, all of them at once
 */
export function newGame(rng = Math.random, v = SQUARE, chain = false, relay = false, rules = null) {
  const board = Array(v.cellCount).fill(null);
  (rules?.castles ?? v.castleCells).forEach((cell, owner) => {
    board[cell] = { owner, mask: 0, crowns: 0, castle: true, id: -1 };
  });
  const pyramid = shuffle(v.tiles.map((t) => t.id), rng);
  let colour = null;
  if (rules?.colours === 'random') colour = shuffle(pyramid.map((_, i) => i % 2), rng);
  if (rules?.colours === 'alt') colour = v.slots.map((slot) => (slot.row + slot.index) % 2);
  if (rules?.colours === 'halves') colour = v.slots.map((slot) => { const n = v.pyramidRows[slot.row]; return 2 * slot.index + 1 === n ? (slot.row >> 1) % 2 : 2 * slot.index + 1 < n ? 0 : 1; });
  return { board, pyramid, colour, turn: 0, last: null, v, chain, relay, rules };
}

export function availableSlots(state) {
  const { pyramid } = state;
  const open = state.rules?.open;
  if (open) {
    const left = pyramid.flatMap((t, i) => (t !== null ? [i] : []));
    return open === 'all' ? left : left.slice(0, open);
  }
  const free = variantOf(state).slots.flatMap((slot, i) =>
    pyramid[i] !== null && slot.coveredBy.every((c) => pyramid[c] === null) ? [i] : [],
  );
  if (!state.colour) return free;
  const own = free.filter((i) => state.colour[i] === state.turn);
  return own.length || state.rules.stuck !== 'any' ? own : free;
}

/** Empty cells that share a side with a tile of the player's colour. */
export function legalCells(state, player = state.turn) {
  const v = variantOf(state);
  const cells = [];
  for (let cell = 0; cell < v.cellCount; cell++) {
    if (state.board[cell]) continue;
    const sides = state.rules?.diagonal ? v.neighbours[cell].keys() : v.placeDirs;
    if ([...sides].some((d) => state.board[v.neighbours[cell][d]]?.owner === player)) cells.push(cell);
  }
  const escape = state.rules?.blocked;
  if (!cells.length && escape) {
    for (let cell = 0; cell < v.cellCount; cell++) {
      if (state.board[cell]) continue;
      if (escape === 'any' || v.neighbours[cell].some((n) => state.board[n]?.owner === player)) cells.push(cell);
    }
  }
  return cells;
}

/**
 * Cells that flip when `player` places a tile with `m` on `cell`, in the order they flip.
 * With `chain`, every flipped tile attacks in turn with its own arrows, turned as `spins` says.
 * With `relay`, an arrow pointing at a tile of the player's own colour makes that tile attack too.
 * `trail`, if given, is filled with the way the attack went: [from, to, 'flip' | 'relay'] for every arrow that worked.
 */
export function captures(board, cell, m, player, v = SQUARE, chain = false, relay = false, rules = null, locked = null, trail = null, spins = 0) {
  const flipped = [];
  const shielded = (at, owner) => v.placeDirs.some((d) => { const t = board[v.neighbours[at][d]]; return t?.castle && t.owner === owner; });
  const relayed = new Set([cell]);
  const queue = [[cell, m]];
  for (let i = 0; i < queue.length; i++) {
    const [from, mask] = queue[i];
    for (let d = 0; d < v.dirCount; d++) {
      if (!(mask & (1 << d))) continue;
      const target = v.neighbours[from][d];
      const tile = board[target];
      if (!tile || tile.castle || flipped.includes(target)) continue;
      if (locked?.includes(target) || (rules?.shield && tile.owner !== player && shielded(target, tile.owner))) continue;
      if (tile.owner === player) {
        if (relay && !relayed.has(target)) {
          relayed.add(target);
          queue.push([target, tile.mask]);
          trail?.push([from, target, 'relay']);
        }
        continue;
      }
      const answers = tile.mask & (1 << ((d + v.dirCount / 2) % v.dirCount));
      if (answers && !rules?.noAnswer) continue;
      flipped.push(target);
      trail?.push([from, target, 'flip']);
      if (chain) queue.push([target, rotate(tile.mask, spinOf(spins, target), v)]);
    }
  }
  return flipped;
}

/** Whether flipped tiles may be turned here. */
export const freeTurn = (state) => Boolean(variantOf(state).freeTurn);

/**
 * How a move turns the tiles it flips is one number, `spins`: written in base 4, digit n is the quarter turns clockwise
 * of the tile flipped on cell n. All 25 cells fit exactly into a JavaScript number (50 bits), but not into its bit operators.
 */
export const spinOf = (spins, cell) => Math.floor(spins / 4 ** cell) % 4;
export const withSpin = (spins, cell, turns) => spins + ((turns & 3) - spinOf(spins, cell)) * 4 ** cell;
/** The `spins` of an engine that names a flipped tile by its direction from the cell of the move: two bits for each. */
export const spinsFrom = (v, cell, byDirection) => v.neighbours[cell].reduce((spins, n, d) => (n < 0 ? spins : withSpin(spins, n, byDirection >> (2 * d))), 0);

/** All moves for the player to act, each leaving the flipped tiles as they lie (see `spins`); none when they have no legal cell, which ends the game. */
export function legalMoves(state) {
  const v = variantOf(state);
  const slots = availableSlots(state);
  if (!slots.length) return [{ slot: -1, cell: -1, rot: 0 }];
  const cells = legalCells(state);
  const moves = [];
  for (const slot of slots) {
    const base = v.tiles[state.pyramid[slot]].mask;
    const seen = new Set();
    for (let rot = 0; rot < v.rotations; rot++) {
      const m = rotate(base, rot, v);
      if (seen.has(m)) continue;
      seen.add(m);
      for (const cell of cells) moves.push({ slot, cell, rot });
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const v = variantOf(state);
  const tile = v.tiles[state.pyramid[move.slot]];
  const pyramid = [...state.pyramid];
  if (move.slot >= 0) pyramid[move.slot] = null;
  const board = [...state.board];
  let flipped = [];
  if (move.cell >= 0) {
    const m = maskOn(v, rotate(tile.mask, move.rot, v), move.cell);
    const spins = freeTurn(state) ? move.spins ?? 0 : 0;
    flipped = captures(board, move.cell, m, state.turn, v, Boolean(state.chain), Boolean(state.relay), state.rules, state.rules?.noFlipBack ? state.last?.flipped : null, null, spins);
    board[move.cell] = { owner: state.turn, mask: m, crowns: tile.crowns, castle: false, id: tile.id };
    for (const cell of flipped) board[cell] = { ...board[cell], owner: state.turn, mask: rotate(board[cell].mask, spinOf(spins, cell), v) };
  }
  return { board, pyramid, turn: 1 - state.turn, last: { ...move, player: state.turn, flipped }, v, chain: state.chain, relay: state.relay, rules: state.rules, colour: state.colour };
}

/** True when the player to act has tiles to take but no cell to place one on. */
export const isBlocked = (state) => state.pyramid.some((t) => t !== null) && !legalCells(state).length;

/** The game ends when the pyramid is empty, or as soon as the player to act cannot place a tile. */
export const isOver = (state) => state.pyramid.every((t) => t === null) || isBlocked(state);

/** Per player: tiles of their colour (the castle included) and crowns on them. */
export function score(state) {
  const totals = [{ tiles: 0, crowns: 0, total: 0 }, { tiles: 0, crowns: 0, total: 0 }];
  for (const tile of state.board) {
    if (!tile) continue;
    totals[tile.owner].tiles += 1;
    totals[tile.owner].crowns += tile.crowns;
  }
  const diamond = state.rules?.diamond ?? 1;
  for (const t of totals) t.total = t.tiles + diamond * t.crowns;
  if (state.rules?.siege) {
    const v = variantOf(state);
    state.board.forEach((tile, cell) => {
      if (!tile?.castle) return;
      const sides = v.placeDirs.map((d) => v.neighbours[cell][d]).filter((c) => c >= 0);
      if (sides.every((c) => state.board[c] && state.board[c].owner !== tile.owner)) totals[1 - tile.owner].total += state.rules.siege;
    });
  }
  return totals;
}

/** The second player wins ties. */
export function winner(state) {
  const [a, b] = score(state);
  const lead = a.total - b.total - (state.rules?.komi ?? 0);
  if (lead === 0) return state.rules?.tie === 'first' ? 0 : 1;
  return lead > 0 ? 0 : 1;
}

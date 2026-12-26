import {
  VARIANTS, applyMove, availableSlots, captures, freeTurn, isBlocked, isOver, legalCells, legalMoves, maskOn, newGame, rotate, score, spinOf, winner, withSpin,
} from './engine.js';
import { judge, plainMove, playout, turnFlipped } from './bot.js';
import { ahead, recall, think, unthink } from './ponder.js';
import { hostRoom, joinRoom, newRoomId } from './online.js';
import { language, setLanguage, t, translateStatic } from './i18n.js';
import { tileSvg } from './tile.js';
import { LAMPS, lampDrop, lampPlays, lampThink } from './genielamp.js';

const playerName = (player) => t(`player${player}`);
const COLORS = ['var(--azure)', 'var(--or)'];
const BOT_DELAY_MS = 650;
const EDGE_PLAYOUTS = 400;
const EDGE_EXACT = 7; // tiles left in the pyramid when the end is played out exactly
const EDGE_BATCH = 20;
const EDGE_STEP = 5;
const EDGE_FULL = 0.5; // share of the pyramid played from which the bar shows the playouts in full
const RULES_KEY = 'crests-rules';
const VARIANT_KEY = 'crests-variant';
const CHAIN_KEY = 'crests-chain';
const HINT_KEY = 'crests-hint';
const RELAY_KEY = 'crests-relay';
const ONLINE_KEY = 'crests-online';
const SAVE_KEY = 'crests-game-2'; // the number went up with the tile set: a game saved with the first set is not taken up
const REJOIN_TRIES = 8;
const REJOIN_DELAY_MS = 3000;
const SQRT3 = Math.sqrt(3);

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const pyramidEl = $('pyramid');

function readStored(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}

// Developer mode: ten quick taps on the logo turn it on or off, and it is remembered. Only in it are the archived
// boards (hexes, triangles, rhombi), the archived switches (chain reaction, relay, best move) and the choice of
// a tile set under test shown.
const DEV_KEY = 'crests-dev';
const DEV_TAPS = 10;
const ARCHIVED = new Set(['hex', 'tri', 'rhomb', 'square1']);
let dev = readStored(DEV_KEY, 'off') === 'on';
const playable = (id) => (VARIANTS[id] && (dev || !ARCHIVED.has(id)) ? VARIANTS[id] : undefined);
let variant = playable(location.hash.slice(1)) ?? playable(readStored(VARIANT_KEY, 'square')) ?? VARIANTS.square;
let chain = dev && readStored(CHAIN_KEY, 'off') === 'on';
let relay = dev && readStored(RELAY_KEY, 'off') === 'on';
// Who the other side is: 'hotseat' (two players at one screen) or 'bot'. An online game is `net`, set further down.
let mode = 'hotseat';
let game = newGame(Math.random, variant, chain, relay);
let undoStack = [];

// The position is kept through a page reload: only New game, or a change of opponent, board or rules, starts over.
const position = (state) => ({ board: state.board, pyramid: state.pyramid, turn: state.turn, last: state.last });
function saveGame() {
  if (net) return;
  store(SAVE_KEY, JSON.stringify({
    variant: variant.id, chain, relay, mode, side: $('side').value, level: $('level').value,
    game: position(game), undo: undoStack.map(position),
  }));
}
function loadGame() {
  let saved;
  try { saved = JSON.parse(readStored(SAVE_KEY, 'null')); } catch { return; }
  const fits = (state) => Array.isArray(state?.board) && state.board.length === game.board.length
    && Array.isArray(state.pyramid) && state.pyramid.length === game.pyramid.length && (state.turn === 0 || state.turn === 1);
  if (saved?.variant !== variant.id || Boolean(saved.chain) !== chain || Boolean(saved.relay) !== relay) return;
  if (!fits(saved.game) || !Array.isArray(saved.undo) || !saved.undo.every(fits)) return;
  const revive = (state) => ({ ...position(state), v: variant, chain, relay });
  if (saved.mode === 'hotseat' || saved.mode === 'bot') mode = saved.mode;
  if (saved.side === '0' || saved.side === '1') $('side').value = saved.side;
  if ([...$('level').options].some((option) => option.value === saved.level)) $('level').value = saved.level;
  game = revive(saved.game);
  undoStack = saved.undo.map(revive);
}
let selected = null; // pyramid slot index
let rot = 0;
// How the tiles about to flip are turned while a tile is tried (see `spins` in engine.js), and which of them were
// touched in this position: their last flip is not played again.
let spins = 0;
let touched = { game: null, cells: new Set() };
let turning = { until: 0, step: 1, cell: -1 }; // the turn being animated: of a tile on the board, or (-1) of the one in hand
const TURN_MS = 200;
let hover = -1;
let botTimer = 0;
let botJob = 0;
// The best move for the player to act, as the expert sees it; shown when the hint switch is on.
let hintOn = dev && readStored(HINT_KEY, 'off') === 'on';
let hint = { game: null, move: null };
let rulesOpen = readStored(RULES_KEY, 'open') !== 'closed';
// A click pins the tile to a cell to try it there; clicking the pinned cell again turns the tile.
const phone = window.matchMedia('(max-width: 600px)');
let pinned = -1;
let resultSeen = false; // the end-of-game banner was closed to look at the board
const aim = () => (pinned >= 0 ? pinned : hover);

// Online game: { role: 'host' | 'guest', hostSide: 0 | 1, me: 0 | 1, id, room, error }. The host starts as Blue;
// either player can start a new game with the sides swapped.
let net = null;
// What the friend online is trying right now: the tile taken, the cell it is held over, how it is turned.
let theirs = null;
let told = '';
const connected = () => Boolean(net?.room?.open);
// Whoever opened the room runs it: only they start a new game or swap the sides.
const hosting = () => net?.role === 'host';
const botPlayer = () => (net || mode !== 'bot' ? -1 : Number($('side').value));
const botToMove = () => !isOver(game) && game.turn === botPlayer();
/** The local player may not move: the bot is thinking, or it is the friend's turn online. */
const locked = () => botToMove() || (net !== null && (!connected() || game.turn !== net.me));
const draw = (mask, crowns, owner, castle = false, down = false) => tileSvg(mask, crowns, owner, castle, variant.shape, down);
const RULE2 = { square: 'rule2', hex: 'rule2Hex', tri: 'rule2Tri', rhomb: 'rule2Rhomb' };
// How a tile lies on a board cell: point-down on triangle boards, turned by thirds on the rhombus board.
const lie = (cell) => variant.layout[cell].turn ?? Boolean(variant.layout[cell].down);

function buildBoard() {
  boardEl.replaceChildren();
  boardEl.className = `board ${variant.shape}`;
  document.body.dataset.shape = variant.shape;
  if (variant.shape === 'hex') {
    boardEl.style.setProperty('--board-w', String(3 * variant.radius + 2));
    boardEl.style.setProperty('--board-h', String(SQRT3 * (2 * variant.radius + 1)));
  } else if (variant.shape === 'tri') {
    boardEl.style.setProperty('--board-w', '4');
    boardEl.style.setProperty('--board-h', String(2 * SQRT3));
  } else if (variant.shape === 'rhomb') {
    const reach = (axis) => Math.max(...variant.layout.map((c) => Math.abs(c[axis])));
    boardEl.style.setProperty('--board-w', String(2 * reach('x') + SQRT3));
    boardEl.style.setProperty('--board-h', String(2 * reach('y') + 2));
  }
  for (let cell = 0; cell < variant.cellCount; cell++) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cell';
    if (variant.shape === 'hex') {
      const { q, r } = variant.layout[cell];
      el.style.setProperty('--x', String(1.5 * (q + variant.radius)));
      el.style.setProperty('--y', String(SQRT3 * (r + q / 2 + variant.radius)));
    } else if (variant.shape === 'tri') {
      const { row, x, down } = variant.layout[cell];
      el.style.setProperty('--x', String(x / 2));
      el.style.setProperty('--y', String((row * SQRT3) / 2));
      el.dataset.down = String(down);
    } else if (variant.shape === 'rhomb') {
      // Offsets from the middle of the board to the middle of the cell, in sides.
      const { x, y, turn } = variant.layout[cell];
      el.style.setProperty('--x', String(x));
      el.style.setProperty('--y', String(y));
      el.dataset.turn = String(turn);
    }
    el.addEventListener('mouseenter', () => { hover = cell; renderBoard(); });
    el.addEventListener('mouseleave', () => { if (hover === cell) { hover = -1; renderBoard(); } });
    el.addEventListener('click', () => {
      const tile = game.board[cell];
      if (turnable().includes(cell)) { spinTile(cell); return; }
      if (!tile?.castle) { pin(cell); return; }
      // One's own castle: either of them for two at one screen.
      const mine = net ? net.me : botPlayer() >= 0 ? 1 - botPlayer() : tile.owner;
      if (tile.owner === mine) devTap();
    });
    boardEl.append(el);
  }
}

boardEl.addEventListener('wheel', (event) => {
  if (selected === null) return;
  event.preventDefault();
  turnTile(event.deltaY > 0 ? 1 : -1);
}, { passive: false });
boardEl.addEventListener('contextmenu', (event) => { event.preventDefault(); turnTile(1); });

function renderBoard() {
  const humanTurn = !isOver(game) && !locked();
  tell();
  // On the friend's turn online the board shows the tile they are trying, as it shows one's own.
  const shown = watching() ? theirs : { slot: selected, cell: aim(), rot, spins: pinned >= 0 ? spins : 0 };
  // The watcher sees the same marks on the free squares as the player who is choosing.
  const legal = (humanTurn && selected !== null) || watching() ? legalCells(game) : [];
  boardEl.classList.toggle('watching', watching());
  const tile = shown.slot !== null ? variant.tiles[game.pyramid[shown.slot]] : null;
  const target = shown.cell;
  const showPreview = tile && legal.includes(target);
  const previewMask = showPreview ? maskOn(variant, rotate(tile.mask, shown.rot, variant), target) : 0;
  const trail = [];
  const threatened = showPreview ? captures(game.board, target, previewMask, game.turn, variant, chain, relay, null, null, trail) : [];
  // A tap turns the tile laid out for a try, and with the free turn the tiles it is about to flip.
  const canTurn = watching() ? [] : showPreview && pinned === target ? [target, ...turnable()] : turnable();
  // Enemy arrows that point back at the tile being tried: each one keeps its tile from flipping.
  const shields = new Map();
  if (showPreview) {
    for (let d = 0; d < variant.dirCount; d++) {
      if (!(previewMask & (1 << d))) continue;
      const cell = variant.neighbours[target][d];
      const other = game.board[cell];
      const back = (d + variant.dirCount / 2) % variant.dirCount;
      if (other && !other.castle && other.owner !== game.turn && other.mask & (1 << back)) shields.set(cell, [...(shields.get(cell) ?? []), back]);
    }
  }
  const spinning = performance.now() < turning.until;
  const tip = hint.game === game && hint.move?.cell >= 0 ? hint.move : null;
  const tipTile = tip ? variant.tiles[game.pyramid[tip.slot]] : null;

  [...boardEl.children].forEach((el, cell) => {
    const placedTile = game.board[cell];
    const preview = showPreview && target === cell;
    let html = '';
    const down = lie(cell);
    const spun = threatened.includes(cell) && freeTurn(game) ? spinOf(variant, shown.spins ?? 0, target, cell) : 0;
    if (placedTile) html = draw(rotate(placedTile.mask, spun, variant), placedTile.crowns, placedTile.owner, placedTile.castle, down);
    else if (preview) html = draw(previewMask, tile.crowns, game.turn, false, down);
    else if (tip?.cell === cell) html = draw(maskOn(variant, rotate(tipTile.mask, tip.rot, variant), cell), tipTile.crowns, game.turn, false, down);

    // Rewrite only on change so running animations are not restarted by hover updates.
    if (el.dataset.key !== html) {
      el.innerHTML = html;
      el.dataset.key = html;
    }
    for (const mark of el.querySelectorAll('.mark.shield')) mark.classList.remove('shield');
    for (const d of shields.get(cell) ?? []) el.querySelector(`.mark[data-d="${d}"]`)?.classList.add('shield');
    el.className = 'cell';
    el.classList.toggle('turning', spinning && (turning.cell >= 0 ? turning.cell === cell : preview));
    el.classList.toggle('turnable', canTurn.includes(cell));
    el.style.setProperty('--turn-from', `${-turning.step * 360 / variant.rotations}deg`);
    el.classList.toggle('filled', Boolean(placedTile));
    el.classList.toggle('castle', Boolean(placedTile?.castle));
    el.classList.toggle('legal', legal.includes(cell));
    el.classList.toggle('preview', preview);
    el.classList.toggle('tip', !placedTile && !preview && tip?.cell === cell);
    el.classList.toggle('threat', threatened.includes(cell));
    // A tile about to be flipped shows that, even when it is also the tile placed last.
    el.classList.toggle('last', game.last?.cell === cell && !threatened.includes(cell));
    el.classList.toggle('placed', game.last?.cell === cell);
    const flipped = Boolean(game.last?.flipped.includes(cell)) && !(touched.game === game && touched.cells.has(cell));
    el.classList.toggle('flipped', flipped);
    // The bot's flipped tiles are seen turning once they lie on their new side; a player has turned theirs beforehand.
    const by = flipped && freeTurn(game) && game.last.player === botPlayer() ? spinOf(variant, game.last.spins ?? 0, game.last.cell, cell) : 0;
    el.classList.toggle('spun', by > 0);
    el.style.setProperty('--spun-from', `${(by === 3 ? 1 : -by) * 90}deg`);
    // Tiles flipped by one move turn over one after another, in the order the arrows reached them.
    el.style.setProperty('--flip-delay', `${Math.max(0, game.last?.flipped.indexOf(cell) ?? 0) * 110 + 160}ms`);
  });
  drawTrail(chain || relay ? trail : []);
}

/**
 * With chain reaction or relay on, one tile can set off a whole tree of attacks. It is drawn over the board as thin
 * lines through the centres of the tiles: from the tile being tried to what it hits, and on from there.
 */
function drawTrail(trail) {
  const svg = $('trail');
  const frame = svg.getBoundingClientRect();
  const centre = (cell) => {
    const box = boardEl.children[cell].getBoundingClientRect();
    return [box.left + box.width / 2 - frame.left, box.top + box.height / 2 - frame.top];
  };
  const fixed = (n) => n.toFixed(1);
  let html = '';
  const ends = new Set();
  for (const [from, to, kind] of trail) {
    const [x1, y1] = centre(from);
    const [x2, y2] = centre(to);
    html += `<line class="${kind}" x1="${fixed(x1)}" y1="${fixed(y1)}" x2="${fixed(x2)}" y2="${fixed(y2)}"/>`;
    ends.add(from).add(to);
  }
  for (const cell of ends) {
    const [x, y] = centre(cell);
    html += `<circle cx="${fixed(x)}" cy="${fixed(y)}" r="${cell === trail[0][0] ? 5 : 3.5}"/>`;
  }
  if (svg.dataset.key !== html) { svg.innerHTML = html; svg.dataset.key = html; }
}

// The pyramid shows the colour of whoever takes from it next.
const faceUp = () => game.turn;

function renderPyramid() {
  const open = availableSlots(game);
  const humanTurn = !isOver(game) && !locked();
  pyramidEl.replaceChildren();
  let slot = 0;
  for (const size of variant.pyramidRows) {
    const row = document.createElement('div');
    row.className = 'pyramid-row';
    for (let i = 0; i < size; i++, slot++) {
      const index = slot;
      const id = game.pyramid[index];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'slot';
      if (id === null) {
        el.classList.add('gone');
        el.disabled = true;
      } else {
        const tile = variant.tiles[id];
        el.innerHTML = draw(tile.mask, tile.crowns, faceUp());
        const isOpen = open.includes(index);
        el.classList.add(isOpen ? 'open' : 'covered');
        el.classList.toggle('selected', (watching() ? theirs.slot : selected) === index);
        el.classList.toggle('hinted', hint.game === game && hint.move?.slot === index);
        el.disabled = !isOpen || !humanTurn;
        el.setAttribute('aria-label', t(isOpen ? 'slotLabel' : 'slotCovered', { crowns: tile.crowns }));
        el.addEventListener('click', () => select(index));
      }
      el.style.zIndex = String(variant.slots[index].row);
      row.append(el);
    }
    pyramidEl.append(row);
  }
}

/** Phones: the open tiles again as one row of large buttons; the pyramid above stays as a map. */
function renderPicker() {
  const humanTurn = !isOver(game) && !locked();
  // Two at one screen each have a row of their own, at their own edge of a phone: the open tiles in their colour,
  // to be taken on their move only.
  const duel = !net && botPlayer() < 0;
  const row = (owner, mine) => availableSlots(game).map((index) => {
    const tile = variant.tiles[game.pyramid[index]];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pick';
    el.innerHTML = draw(tile.mask, tile.crowns, owner);
    el.classList.toggle('selected', mine && (watching() ? theirs.slot : selected) === index);
    el.classList.toggle('hinted', mine && hint.game === game && hint.move?.slot === index);
    el.disabled = !humanTurn || !mine;
    el.setAttribute('aria-label', t('slotLabel', { crowns: tile.crowns }));
    el.addEventListener('click', () => select(index));
    return el;
  });
  $('picker').replaceChildren(...(duel ? row(0, game.turn === 0) : row(faceUp(), true)));
  $('picker-far').replaceChildren(...(duel ? row(1, game.turn === 1) : []));
}

// Advantage bar: the share of playouts from this position that Blue wins, refined in small batches.
// Near the end of the game a worker plays every line out, and the bar then shows who wins with best play.
let edge = { game: null, wins: 0, played: 0, timer: 0, sure: null };
let edgeWorker = null;
let edgeJob = 0;

function paintEdge() {
  // Even at the start, where the playouts say little; it leans more with every tile, and from mid-game shows them as they are.
  const raw = edge.played ? (100 * edge.wins) / edge.played : 50;
  const progress = game.pyramid.filter((tile) => tile === null).length / game.pyramid.length;
  const trust = Math.min(1, progress / EDGE_FULL);
  const azure = edge.sure !== null ? (edge.sure === 0 ? 100 : 0) : EDGE_STEP * Math.round((50 + (raw - 50) * trust) / EDGE_STEP);
  $('edge').style.setProperty('--azure-share', `${azure}%`);
  $('edge').setAttribute('aria-label', t('edge', { yellow: 100 - azure, blue: azure }));
}

function refineEdge() {
  const { game: position } = edge;
  for (let i = 0; i < EDGE_BATCH; i++) edge.wins += playout(position) === 0 ? 1 : 0;
  edge.played += EDGE_BATCH;
  paintEdge();
  if (edge.played < EDGE_PLAYOUTS) edge.timer = setTimeout(refineEdge, 0);
}

/** With few tiles left, asks a worker who wins with best play; the bar goes all the way to that side. */
function solveEdge() {
  edgeJob += 1;
  if (edgeWorker) { edgeWorker.terminate(); edgeWorker = null; }
  const left = game.pyramid.filter((tile) => tile !== null).length;
  if (left > EDGE_EXACT || typeof Worker === 'undefined' || VARIANTS[variant.id] !== variant) return;
  const job = edgeJob;
  const asked = game;
  try {
    edgeWorker = new Worker(new URL(`./bot-worker.js${new URL(import.meta.url).search}`, import.meta.url), { type: 'module' });
  } catch { return; }
  edgeWorker.onmessage = ({ data }) => {
    if (data.job !== job || edge.game !== asked || data.winner === null) return;
    edge.sure = data.winner;
    paintEdge();
  };
  const { v, ...state } = game;
  edgeWorker.postMessage({ job, solve: true, state, variant: v.id });
}

function renderEdge() {
  if (edge.game !== game) {
    clearTimeout(edge.timer);
    edge = { game, wins: 0, played: 0, timer: 0, sure: isOver(game) ? winner(game) : null };
    if (!isOver(game)) edge.timer = setTimeout(refineEdge, 0);
    solveEdge();
  }
  if (edge.played || edge.sure !== null) paintEdge();
}

function renderInfo() {
  const totals = score(game);
  const over = isOver(game);
  document.documentElement.style.setProperty('--turn', COLORS[game.turn]);
  totals.forEach((total, player) => {
    $(`total-${player}`).textContent = total.total;
    $(`detail-${player}`).textContent = t('detail', { tiles: total.tiles, crowns: total.crowns });
    document.querySelector(`.score[data-player="${player}"]`).classList.toggle('active', over ? winner(game) === player : game.turn === player);
    document.querySelector(`.score[data-player="${player}"]`).classList.toggle('thinking', botToMove() && game.turn === player);
  });

  let status;
  let hint = '';
  let quiet = false; // the move is shown at the board, so the line beside it stays for a screen reader only
  if (over) {
    const w = winner(game);
    const tie = totals[0].total === totals[1].total;
    status = t(tie ? 'winsTie' : 'wins', { name: playerName(w), a: totals[w].total, b: totals[1 - w].total });
  } else if (net && !connected()) {
    status = t(net.error ? 'onlineLost' : net.role === 'host' ? 'onlineWaiting' : 'onlineJoining');
  } else if (net && game.turn !== net.me) {
    status = t('onlineTheirTurn', { name: playerName(game.turn) });
    quiet = true;
  } else if (botToMove()) {
    status = t('thinking', { name: playerName(game.turn) });
    quiet = true;
  } else {
    status = t(net ? 'onlineYourTurn' : 'toMove', { name: playerName(game.turn) });
    quiet = true;
    if (selected === null) hint = t(phone.matches ? 'hintPickRow' : 'hintPick');
    else hint = t(turnable().length ? 'hintSpin' : pinned >= 0 ? 'hintTurn' : 'hintPlace');
  }
  $('result').hidden = !over || resultSeen;
  $('result-swap').hidden = !connected();
  if (over) {
    const w = winner(game);
    $('result').dataset.winner = String(w);
    $('result-title').textContent = t('resultWin', { name: playerName(w) });
    $('result-score').textContent = `${totals[w].total} – ${totals[1 - w].total}`;
    const notes = [];
    if (isBlocked(game)) notes.push(t('resultBlocked', { name: playerName(game.turn) }));
    if (totals[0].total === totals[1].total) notes.push(t('resultTie'));
    $('result-note').textContent = notes.join('. ');
  }
  renderEdge();
  $('status').textContent = status;
  $('hint').textContent = hint;

  const held = watching() ? theirs : { slot: selected, rot };
  const tile = held.slot !== null ? variant.tiles[game.pyramid[held.slot]] : null;
  $('hand-tile').innerHTML = tile ? draw(rotate(tile.mask, held.rot, variant), tile.crowns, game.turn) : '';
  $('hand-tile').classList.toggle('turning', turning.cell < 0 && performance.now() < turning.until);
  $('hand-tile').style.setProperty('--turn-from', `${-turning.step * 360 / variant.rotations}deg`);
  const canAct = selected !== null && legalCells(game).length > 0 && !locked() && !over;
  // Two at one phone: both players' buttons stay where they are, and work on their own move only.
  const still = !net && botPlayer() < 0 && phone.matches;
  $('turn').hidden = !still && !canAct;
  $('place').hidden = !still && !canAct;
  $('turn').disabled = still && !(canAct && game.turn === 0);
  $('place').disabled = pinned < 0 || (still && !(canAct && game.turn === 0));
  $('far-turn').disabled = !(canAct && game.turn === 1);
  $('far-place').disabled = pinned < 0 || !(canAct && game.turn === 1);
  // Online there is nothing to take back and no other mode to switch to: the way out is Leave.
  $('undo').hidden = net !== null;
  $('undo').disabled = !undoStack.length;
  $('far-undo').disabled = !undoStack.length;
  const tally = `<span data-player="1">${playerName(1)} ${totals[1].total}</span><span data-player="0">${playerName(0)} ${totals[0].total}</span>`;
  for (const id of ['tally-far', 'tally-near']) if ($(id).dataset.key !== tally) { $(id).innerHTML = tally; $(id).dataset.key = tally; }
  for (const id of ['level', 'side']) $(id).closest('label').hidden = botPlayer() < 0;
  for (const button of document.querySelectorAll('.modes button')) {
    button.setAttribute('aria-selected', String(button.dataset.mode === (net ? 'online' : mode)));
    // With a friend in the room the other modes are locked, so the game is not left by a slip: the way out is Leave.
    button.disabled = connected() && button.dataset.mode !== 'online';
  }
  $('online-panel').hidden = net === null;
  $('status').classList.toggle('quiet', quiet);
  // Two at one screen sit across it, and each has the line at their own edge of the board, by their buttons:
  // Blue's at the near edge, Yellow's at the far one, turned to face them. Against the bot:
  // above the board on one's own move only. Online: above the board, pulsing on one's own move, still on the friend's.
  const duel = !net && botPlayer() < 0;
  const live = !over && (!net || connected());
  const top = $('cue');
  const near = $('cue-near');
  // On a phone the line is under the board in every mode, with the score at its ends; there it also shows, without
  // pulsing, that the bot or the friend is to move.
  const small = phone.matches;
  const waiting = net ? game.turn !== net.me : botToMove();
  near.hidden = !duel && !small;
  for (const cue of [top, near]) { cue.textContent = t('moveOf', { name: playerName(game.turn) }); cue.dataset.player = String(game.turn); }
  top.classList.toggle('far', duel);
  top.classList.toggle('on', live && (duel ? game.turn === 1 : !small && (net ? true : !botToMove())));
  top.classList.toggle('steady', !duel && waiting);
  near.classList.toggle('on', live && (duel ? game.turn === 0 : small));
  near.classList.toggle('steady', !duel && waiting);
  $('new').hidden = net !== null && !hosting() && !over;
  $('online-swap').hidden = !(hosting() && connected());
  if (net) {
    $('online-note').textContent = t(connected() ? 'onlineSide' : net.error ? 'onlineLost' : hosting() ? 'onlineShare' : 'onlineJoining', { name: playerName(net.me) });
    $('online-link').hidden = !hosting();
    $('online-copy').hidden = !hosting();
    $('online-link').value = inviteLink();
  }
  $('rules-toggle').textContent = t(rulesOpen ? 'rulesHide' : 'rulesShow');
  $('rules-toggle').setAttribute('aria-expanded', String(rulesOpen));
  $('rules-list').hidden = !rulesOpen;
  // Online the developer mode is the host's: the guest sees it, its switches and how they stand, and cannot touch them.
  const guest = net !== null && !hosting();
  const devOn = guest ? Boolean(net.hostDev) : dev;
  for (const id of ['best', 'chain', 'relay']) $(id).disabled = guest;
  document.querySelector('.switches').classList.toggle('shown', guest);
  for (const id of ['best', 'chain', 'relay']) $(id).closest('label').hidden = !devOn;
  document.querySelector('.switches').hidden = !devOn;
  lampLevels(devOn);
  $('tileset').closest('label').hidden = !devOn || variant.shape !== 'square';
  $('tileset').value = variant.id;
  $('tileset').disabled = guest;
  // Outside developer mode there is one board, so its lone tab is not shown either.
  document.querySelector('.tabs').hidden = !devOn && !ARCHIVED.has(variant.id);
  document.body.classList.toggle('dev', devOn);
  $('chain').checked = chain;
  $('best').checked = guest ? Boolean(net.hostHint) : hintOn;
  $('relay').checked = relay;
  $('rule-flip').textContent = t(chain ? 'rule3Chain' : 'rule3') + (freeTurn(game) ? ` ${t('ruleFree')}` : '') + (relay ? ` ${t('ruleRelay')}` : '');
  $('rule-place').textContent = t(RULE2[variant.shape]);
  $('rulebook-link').href = `rulebook/Battle-of-Castles-Rulebook-${language()}.pdf`;
  $('rulebook-link').hidden = !rulesOpen || variant.shape !== 'square';
}

function render() {
  // Whoever plays yellow against the bot or online sees the board from their own side: their castle at the bottom.
  document.body.classList.toggle('far-side', (net ? net.me : botPlayer() === 0 ? 1 : 0) === 1);
  // Two players at one screen sit across it; on a phone the far one, Yellow, picks at their own edge.
  const duel = !net && botPlayer() < 0;
  document.body.classList.toggle('duel', duel);
  document.body.classList.toggle('opposite', duel && game.turn === 1 && !isOver(game));
  saveGame();
  translateStatic();
  for (const button of document.querySelectorAll('.lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === language()));
  }
  for (const tab of document.querySelectorAll('.tabs button')) {
    tab.setAttribute('aria-selected', String(VARIANTS[tab.dataset.variant].shape === variant.shape));
    // A guest online sees the boards the host can switch to, and cannot switch themselves.
    const guest = net !== null && !hosting();
    tab.hidden = !(guest && net.hostDev ? VARIANTS[tab.dataset.variant] : playable(tab.dataset.variant)) && tab.dataset.variant !== variant.id;
    tab.disabled = guest;
  }
  askHint();
  thinkAhead();
  renderPyramid();
  renderPicker();
  renderBoard();
  renderInfo();
}

/** True while the friend online is to move and has a tile in hand. */
function watching() {
  return Boolean(net && theirs && connected() && game.turn !== net.me && !isOver(game) && game.pyramid[theirs.slot] != null);
}

/** Lets the friend online see the tile being tried: sent whenever it is taken, moved, turned or put back. */
function tell() {
  if (!connected()) { told = ''; return; }
  const mine = game.turn === net.me && !isOver(game) && selected !== null ? { slot: selected, cell: aim(), rot, spins: pinned >= 0 ? spins : 0 } : null;
  const key = JSON.stringify(mine);
  if (key === told) return;
  told = key;
  net.room.send({ type: 'aim', aim: mine });
}

/** The friend's tile in hand, as they sent it. */
function watch(aimed) {
  const sound = aimed && Number.isInteger(aimed.slot) && Number.isInteger(aimed.cell) && Number.isInteger(aimed.rot)
    && aimed.slot >= 0 && aimed.slot < game.pyramid.length && aimed.cell < variant.cellCount && aimed.rot >= 0 && aimed.rot < variant.rotations;
  const next = sound ? { slot: aimed.slot, cell: aimed.cell, rot: aimed.rot, spins: Number.isInteger(aimed.spins) ? aimed.spins & 0xffff : 0 } : null;
  if (next && theirs && next.slot === theirs.slot && next.rot !== theirs.rot) {
    const step = (next.rot - theirs.rot + variant.rotations) % variant.rotations;
    turning = { until: performance.now() + TURN_MS, step: step > variant.rotations / 2 ? step - variant.rotations : step, cell: -1 };
  }
  if (next && theirs && next.cell === theirs.cell && next.cell >= 0 && next.spins !== theirs.spins) {
    const cell = variant.neighbours[next.cell].find((n) => n >= 0 && spinOf(variant, next.spins, next.cell, n) !== spinOf(variant, theirs.spins, next.cell, n));
    if (cell !== undefined) animateSpin(cell);
  }
  theirs = next;
  renderBoard();
  renderPyramid();
  renderPicker();
  renderInfo();
}

function select(slot) {
  if (locked() || isOver(game)) return;
  selected = selected === slot ? null : slot;
  rot = 0;
  hover = -1;
  pinned = -1;
  render();
}

function turnTile(step) {
  if (selected === null) return;
  rot = (rot + step + variant.rotations) % variant.rotations;
  turning = { until: performance.now() + TURN_MS, step, cell: -1 };
  followTip();
  renderBoard();
  renderInfo();
}

/** The tiles the player may turn now: those the tile laid out for a try is about to flip. */
function turnable() {
  if (selected === null || pinned < 0 || locked() || isOver(game) || !freeTurn(game) || !legalCells(game).includes(pinned)) return [];
  const tile = variant.tiles[game.pyramid[selected]];
  return captures(game.board, pinned, rotate(tile.mask, rot, variant), game.turn, variant);
}

function animateSpin(cell) {
  if (touched.game !== game) touched = { game, cells: new Set() };
  touched.cells.add(cell);
  turning = { until: performance.now() + TURN_MS, step: 1, cell };
}

/** A tap on a tile about to flip turns it by a quarter. */
function spinTile(cell) {
  spins = withSpin(variant, spins, pinned, cell, spinOf(variant, spins, pinned, cell) + 1);
  animateSpin(cell);
  renderBoard();
  renderInfo();
}

/** Trying the move the hint suggests also turns the tiles it flips the way the hint would. */
function followTip() {
  const tip = hint.game === game ? hint.move : null;
  if (!tip?.spins || spins || selected !== tip.slot || pinned !== tip.cell) return;
  const { mask } = variant.tiles[game.pyramid[selected]];
  if (rotate(mask, rot, variant) === rotate(mask, tip.rot, variant)) spins = tip.spins;
}

function pin(cell) {
  if (selected === null || locked() || !legalCells(game).includes(cell)) return;
  if (pinned === cell) {
    turnTile(1);
    return;
  }
  pinned = cell;
  spins = 0;
  followTip();
  renderBoard();
  renderInfo();
}

function place() {
  if (selected === null || locked() || !legalCells(game).includes(pinned)) return;
  commit({ slot: selected, cell: pinned, rot, spins: freeTurn(game) ? spins : 0 });
}

function commit(move) {
  hover = -1;
  pinned = -1;
  undoStack.push(game);
  game = applyMove(game, move);
  selected = null;
  rot = 0;
  render();
  sync();
  scheduleBot();
}

function dropHint() {
  unthink('hint');
  hint = { game: null, move: null };
}

/** Asks the expert for the best move in the position on the board; it appears when found, at once if remembered. */
function askHint() {
  // Online the hint is the host's to switch, and then both players get it on their own moves.
  const wanted = net && !hosting() ? Boolean(net.hostHint) : hintOn;
  if (!wanted || isOver(game) || locked() || VARIANTS[variant.id] !== variant) { dropHint(); return; }
  if (hint.game === game) return;
  dropHint();
  const asked = game;
  hint = { game, move: recall(game, HINT_LEVEL) };
  if (hint.move) return;
  think(game, 'hint', (move) => {
    if (hint.game !== asked || !move) return;
    hint.move = move;
    renderPyramid();
    renderPicker();
    renderBoard();
  }, HINT_LEVEL);
}

// While the player thinks, the expert thinks too: about its reply to each move the player is likely to make and,
// with the hint on, about the hint that will follow. The answers are remembered, so they come at once.
const AHEAD_MOVES = 8;
const HINT_LEVEL = 'expert'; // the best move is the strongest level's
// The neural networks (GenieLamp Fast and Max, a pair for each tile set) are levels of developer mode only.
const LAMP_MS = { fast: 1000, max: 3000 }; // time for a move
function lampLevels(on) {
  const list = $('level');
  for (const [value, name] of Object.entries(LAMPS)) {
    const option = [...list.options].find((o) => o.value === value);
    if (on && !option) {
      const added = document.createElement('option');
      added.value = value;
      added.dataset.i18n = name === 'max' ? 'levelMax' : 'levelFast';
      added.textContent = t(added.dataset.i18n);
      list.append(added);
    }
    if (!on && option) { if (list.value === value) list.value = 'expert'; option.remove(); }
  }
}
const THINKERS = new Set(['easy', 'medium', 'hard', 'expert', 'super']); // every level thinks in a worker
let likely = { game: null, moves: [] };
function likelyMoves() {
  if (likely.game !== game) {
    const player = game.turn;
    const ranked = legalMoves(game).map((move) => ({ move, value: judge(applyMove(game, move), player) }));
    ranked.sort((a, b) => b.value - a.value);
    likely = { game, moves: ranked.slice(0, AHEAD_MOVES).map((entry) => turnFlipped(game, entry.move)) };
  }
  const best = recall(game, HINT_LEVEL);
  if (!best) return likely.moves;
  const same = JSON.stringify(best);
  return [best, ...likely.moves.filter((move) => JSON.stringify(move) !== same)];
}

function thinkAhead() {
  const level = $('level').value;
  const expertBot = botPlayer() >= 0 && THINKERS.has(level);
  if (net || isOver(game) || (!expertBot && !hintOn) || VARIANTS[variant.id] !== variant) { ahead([]); return; }
  // What is being thought about now is kept, not started over: the bot's move at its level, the hint at the strongest.
  const states = [];
  if (hintOn) states.push({ state: game, level: HINT_LEVEL });
  if (expertBot && botToMove()) states.push({ state: game, level });
  if (!botToMove()) {
    for (const move of likelyMoves()) {
      const next = applyMove(game, move);
      if (isOver(next)) continue;
      if (botPlayer() < 0) { states.push({ state: next, level: HINT_LEVEL }); continue; } // two at one screen: the other player's hint
      if (!expertBot) continue;
      states.push({ state: next, level });
      const reply = hintOn ? recall(next, level) : null;
      const after = reply && applyMove(next, reply);
      if (after && !isOver(after)) states.push({ state: after, level: HINT_LEVEL });
    }
  }
  ahead(states, thinkAhead);
}

/** Stops a bot move that is on its way: a waiting one and one the expert is still thinking about. */
function stopBot() {
  clearTimeout(botTimer);
  botJob += 1;
  unthink('bot');
  lampDrop();
}

function scheduleBot() {
  stopBot();
  if (!botToMove()) return;
  const job = botJob;
  // Where a network cannot play (the other boards, the extra rules) the expert stands in for it.
  const lamp = LAMPS[$('level').value];
  const level = lamp ? 'expert' : $('level').value;
  const play = (move) => {
    if (job !== botJob) return;
    game = applyMove(game, move);
    render();
    scheduleBot();
  };
  const here = () => { botTimer = setTimeout(() => play(plainMove(game)), BOT_DELAY_MS); };
  if (!THINKERS.has(level) || VARIANTS[variant.id] !== variant) { here(); return; }
  // The bot thinks in a worker; a position it thought through ahead of time it answers at once. Either way the
  // move comes no sooner than a short pause after the player's.
  const asked = performance.now();
  if (lamp && lampPlays(game)) {
    lampThink(game, lamp, LAMP_MS[lamp], () => {}, (answer) => {
      if (job !== botJob) return;
      if (!answer) { here(); return; }
      botTimer = setTimeout(() => play(answer.move), Math.max(0, BOT_DELAY_MS - (performance.now() - asked)));
    });
    return;
  }
  const known = recall(game, level);
  if (known) { botTimer = setTimeout(() => play(known), BOT_DELAY_MS); return; }
  // Without a worker it thinks here and the page waits.
  const answered = (move) => {
    if (job !== botJob) return;
    if (!move) { here(); return; }
    botTimer = setTimeout(() => play(move), Math.max(0, BOT_DELAY_MS - (performance.now() - asked)));
  };
  if (!think(game, 'bot', answered, level)) here();
}

function restart(swap = false) {
  // Online the host runs the room; once a game is over the guest may ask for the next one as well.
  if (net && !hosting()) { if (isOver(game)) net.room?.send({ type: 'again', swap: swap === true }); return; }
  if (net && swap === true) seat(1 - net.hostSide);
  stopBot();
  resultSeen = false;
  game = newGame(Math.random, variant, chain, relay);
  undoStack = [];
  selected = null;
  hover = -1;
  pinned = -1;
  render();
  sync();
  scheduleBot();
}

function setVariant(id) {
  if (!playable(id) || VARIANTS[id] === variant || (net && !hosting())) return;
  variant = VARIANTS[id];
  store(VARIANT_KEY, id);
  window.history.replaceState(null, '', `#${id}`);
  buildBoard();
  restart();
}

// ---------- Online play ----------

const inviteLink = () => `${location.origin}${location.pathname}?room=${net?.id ?? ''}`;
const snapshot = () => ({
  variant: variant.id, chain, relay, hostSide: net?.hostSide ?? 0, dev, hint: hintOn,
  game: { board: game.board, pyramid: game.pyramid, turn: game.turn, last: game.last },
});

/** Sends the whole position to the friend after every change; the host also keeps it for a page reload. */
function sync() {
  if (!net) return;
  remember();
  net.room?.send({ type: 'state', ...snapshot() });
}

function remember() {
  if (net?.role !== 'host') return;
  try { sessionStorage.setItem(ONLINE_KEY, JSON.stringify({ id: net.id, ...snapshot() })); } catch { /* storage unavailable */ }
}

/** A guest that lost the host (it reloaded, or the network dropped) tries the same room again a few times. */
function rejoin() {
  if (net?.role !== 'guest' || net.tries >= REJOIN_TRIES || net.rejoining) return;
  net.rejoining = true;
  const { id, tries, hostSide } = net;
  net.room?.close();
  net.room = null;
  setTimeout(() => { if (net?.id === id && !connected()) startOnline('guest', id, tries + 1, hostSide); }, REJOIN_DELAY_MS);
}

function adopt(data, fromFriend = false) {
  if (!VARIANTS[data.variant] || !data.game) return;
  // The guest only makes moves: the host takes from them neither a new game nor another seating.
  const moved = data.game.pyramid?.filter((id) => id !== null).length === game.pyramid.filter((id) => id !== null).length - 1;
  if (fromFriend && hosting() && (data.variant !== variant.id || !moved || game.turn === net.me)) { sync(); return; }
  stopBot();
  if (VARIANTS[data.variant] !== variant) {
    variant = VARIANTS[data.variant];
    window.history.replaceState(null, '', `#${variant.id}`);
    buildBoard();
  }
  chain = Boolean(data.chain);
  relay = Boolean(data.relay);
  game = { ...data.game, v: variant, chain, relay };
  if (net && !hosting() && (data.hostSide === 0 || data.hostSide === 1)) seat(data.hostSide);
  if (net && !hosting()) { net.hostDev = Boolean(data.dev); net.hostHint = Boolean(data.hint); }
  undoStack = [];
  selected = null;
  theirs = null;
  hover = -1;
  pinned = -1;
  resultSeen = false;
  render();
  remember();
}

const onlineHandlers = {
  onOpen() { net.error = false; net.tries = 0; told = ''; theirs = null; if (net.role === 'host') sync(); render(); },
  onData(message) { if (message?.type === 'state') adopt(message, true);
    else if (message?.type === 'aim') watch(message.aim);
    else if (message?.type === 'again' && hosting() && isOver(game)) restart(message.swap === true);
  },
  onClose() { net.error = net.role === 'guest'; render(); rejoin(); },
  onError() { net.error = true; render(); rejoin(); },
};

/** Who plays which colour: the host takes `hostSide`, the guest the other. */
function seat(hostSide) {
  net.hostSide = hostSide;
  net.me = net.role === 'host' ? hostSide : 1 - hostSide;
}

/**
 * Online, the two change colours. In a game the host does it where the game stands: each takes over the other's
 * tiles, castle and turn. After a game either player starts the next one with the colours changed over.
 */
function swapSides() {
  if (!connected()) return;
  if (isOver(game)) { restart(true); return; }
  if (!hosting()) return;
  seat(1 - net.hostSide);
  selected = null;
  pinned = -1;
  theirs = null;
  render();
  sync();
}

async function startOnline(role, id, tries = 0, hostSide = 0) {
  stopBot();
  net = { role, id, room: null, error: tries > 0, tries };
  seat(hostSide);
  const query = role === 'host' ? `?host=${id}` : `?room=${id}`;
  window.history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);
  render();
  try {
    const room = await (role === 'host' ? hostRoom : joinRoom)(id, onlineHandlers);
    if (net?.id !== id) { room.close(); return; }
    net.room = room;
    if (role === 'host') sync();
  } catch {
    if (net?.id === id) { net.error = true; rejoin(); }
  }
  render();
}

function leaveOnline() {
  net?.room?.close();
  net = null;
  try { sessionStorage.removeItem(ONLINE_KEY); } catch { /* storage unavailable */ }
  window.history.replaceState(null, '', `${location.pathname}${location.hash}`);
  // Rules taken from a host's room do not stay with a guest.
  chain = dev && readStored(CHAIN_KEY, 'off') === 'on';
  relay = dev && readStored(RELAY_KEY, 'off') === 'on';
  restart();
}

function resumeOnline() {
  const params = new URLSearchParams(location.search);
  if (params.get('room')) { startOnline('guest', params.get('room')); return; }
  const id = params.get('host');
  if (!id) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(ONLINE_KEY) ?? 'null');
    if (saved?.id === id) { adopt(saved); startOnline('host', id, 0, saved.hostSide === 1 ? 1 : 0); return; }
  } catch { /* nothing saved */ }
  startOnline('host', id);
}

async function copyInvite() {
  const url = inviteLink();
  try {
    if (navigator.share && phone.matches) await navigator.share({ url });
    else await navigator.clipboard.writeText(url);
    $('online-copy').textContent = t('onlineCopied');
    setTimeout(() => { $('online-copy').textContent = t('onlineCopy'); }, 1600);
  } catch {
    $('online-link').select();
  }
}

function undo() {
  if (!undoStack.length) return;
  stopBot();
  resultSeen = false;
  game = undoStack.pop();
  selected = null;
  pinned = -1;
  render();
}

$('new').addEventListener('click', () => restart());
/** One of three: two players at this screen, against the bot, or online with a friend by a link. */
function setMode(next) {
  if (next === (net ? 'online' : mode)) return;
  if (next === 'online') { restart(); startOnline('host', newRoomId()); return; }
  mode = next;
  if (net) leaveOnline(); else restart();
}
for (const button of document.querySelectorAll('.modes button')) {
  button.addEventListener('click', () => setMode(button.dataset.mode));
}
$('online-copy').addEventListener('click', copyInvite);
$('online-leave').addEventListener('click', leaveOnline);
$('online-swap').addEventListener('click', swapSides);
for (const id of ['undo', 'far-undo']) $(id).addEventListener('click', undo);
for (const id of ['place', 'far-place']) $(id).addEventListener('click', place);
for (const id of ['turn', 'far-turn']) $(id).addEventListener('click', () => turnTile(1));
phone.addEventListener('change', () => render());
$('result-new').addEventListener('click', () => restart());
$('result-swap').addEventListener('click', swapSides);
$('result-close').addEventListener('click', () => { resultSeen = true; renderInfo(); });
$('side').addEventListener('change', restart);
$('level').addEventListener('change', () => { render(); scheduleBot(); });
/** The extra rules can be switched in the middle of a game: it goes on from where it stands, by the new rules. */
function setRules() {
  stopBot();
  game = { ...game, chain, relay };
  render();
  sync();
  scheduleBot();
}
$('relay').addEventListener('change', () => {
  relay = $('relay').checked;
  store(RELAY_KEY, relay ? 'on' : 'off');
  setRules();
});
// Ten taps on the logo, none more than a second after the one before, switch developer mode.
let devTaps = 0;
let devTapAt = 0;
// Ten quick taps on the logo, or on one's own castle on the board, switch developer mode.
function devTap() {
  const now = Date.now();
  devTaps = now - devTapAt < 1000 ? devTaps + 1 : 1;
  devTapAt = now;
  if (devTaps < DEV_TAPS) return;
  devTaps = 0;
  if (net && !hosting()) return;
  dev = !dev;
  store(DEV_KEY, dev ? 'on' : 'off');
  if (!dev) {
    // Leaving it puts the game back to what everyone sees.
    chain = false;
    relay = false;
    hintOn = false;
    if (ARCHIVED.has(variant.id) && net === null) {
      variant = VARIANTS.square;
      store(VARIANT_KEY, variant.id);
      window.history.replaceState(null, '', `${location.pathname}${location.search}#${variant.id}`);
      buildBoard();
      restart();
      return;
    }
    setRules();
  } else {
    chain = readStored(CHAIN_KEY, 'off') === 'on';
    relay = readStored(RELAY_KEY, 'off') === 'on';
    hintOn = readStored(HINT_KEY, 'off') === 'on';
    setRules();
  }
}
document.querySelector('.logo').addEventListener('click', devTap);
$('best').addEventListener('change', () => {
  hintOn = $('best').checked;
  store(HINT_KEY, hintOn ? 'on' : 'off');
  render();
  sync();
});
$('chain').addEventListener('change', () => {
  chain = $('chain').checked;
  store(CHAIN_KEY, chain ? 'on' : 'off');
  setRules();
});
$('rules-toggle').addEventListener('click', () => {
  rulesOpen = !rulesOpen;
  store(RULES_KEY, rulesOpen ? 'open' : 'closed');
  renderInfo();
});
for (const button of document.querySelectorAll('.lang button')) {
  button.addEventListener('click', () => { setLanguage(button.dataset.lang); render(); });
}
for (const tab of document.querySelectorAll('.tabs button')) {
  // The tab of the board being played does nothing: its tile sets are chosen in the list below.
  tab.addEventListener('click', () => { if (VARIANTS[tab.dataset.variant].shape !== variant.shape) setVariant(tab.dataset.variant); });
}
$('tileset').addEventListener('change', () => setVariant($('tileset').value));
document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLSelectElement) return;
  if (event.key === 'r' || event.key === 'R') turnTile(1);
  if (event.key === 'Tab' && selected !== null && !locked()) { event.preventDefault(); turnTile(event.shiftKey ? -1 : 1); }
  if (event.key === 'Enter' && pinned >= 0 && !(event.target instanceof HTMLButtonElement)) place();
  if (event.key === 'Escape' && selected !== null) { selected = null; pinned = -1; render(); }
});

lampLevels(dev);
loadGame();
buildBoard();
render();
scheduleBot();
resumeOnline();

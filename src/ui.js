import {
  VARIANTS, applyMove, availableSlots, captures, isOver, legalCells, maskOn, newGame, rotate, score, winner,
} from './engine.js';
import { levelMove, playout } from './bot.js';
import { hostRoom, joinRoom, newRoomId } from './online.js';
import { language, setLanguage, t, translateStatic } from './i18n.js';
import { tileSvg } from './tile.js';

const playerName = (player) => t(`player${player}`);
const COLORS = ['var(--azure)', 'var(--or)'];
const BOT_DELAY_MS = 650;
const EDGE_PLAYOUTS = 200;
const EDGE_BATCH = 20;
const EDGE_STEP = 5;
const RULES_KEY = 'crests-rules';
const VARIANT_KEY = 'crests-variant';
const CHAIN_KEY = 'crests-chain';
const RELAY_KEY = 'crests-relay';
const ONLINE_KEY = 'crests-online';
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

// Archived boards stay in the code but are hidden unless their flag is in the address: ?triangles, ?rhombi
const ARCHIVED = { tri: 'triangles', rhomb: 'rhombi' };
const flags = new URLSearchParams(location.search);
// The chain reaction and relay rules are archived too: their switches show only with ?reactions in the address.
const REACTIONS = 'reactions';
const keptFlags = () => [...Object.values(ARCHIVED), REACTIONS].filter((name) => flags.has(name));
const playable = (id) => (VARIANTS[id] && (!ARCHIVED[id] || flags.has(ARCHIVED[id])) ? VARIANTS[id] : undefined);
let variant = playable(location.hash.slice(1)) ?? playable(readStored(VARIANT_KEY, 'square')) ?? VARIANTS.square;
let chain = flags.has(REACTIONS) && readStored(CHAIN_KEY, 'off') === 'on';
let relay = flags.has(REACTIONS) && readStored(RELAY_KEY, 'off') === 'on';
let game = newGame(Math.random, variant, chain, relay);
let undoStack = [];
let selected = null; // pyramid slot index
let rot = 0;
let turning = { until: 0, step: 1 }; // the turn being animated
const TURN_MS = 200;
let hover = -1;
let botTimer = 0;
let rulesOpen = readStored(RULES_KEY, 'open') !== 'closed';
// A click pins the tile to a cell to try it there; clicking the pinned cell again turns the tile.
const phone = window.matchMedia('(max-width: 600px)');
let pinned = -1;
let resultSeen = false; // the end-of-game banner was closed to look at the board
let counted = null; // the finished game whose final count was already played
let countFrame = 0;
const aim = () => (pinned >= 0 ? pinned : hover);

// Online game: { role: 'host' | 'guest', me: 0 | 1, id, room, error }. The host plays Blue.
let net = null;
const connected = () => Boolean(net?.room?.open);
const botPlayer = () => (net || $('mode').value === 'hotseat' ? -1 : Number($('mode').value.split('-')[1]));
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
    el.addEventListener('click', () => pin(cell));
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
  const legal = humanTurn && selected !== null ? legalCells(game) : [];
  const tile = selected !== null ? variant.tiles[game.pyramid[selected]] : null;
  const target = aim();
  const showPreview = tile && legal.includes(target);
  const previewMask = showPreview ? maskOn(variant, rotate(tile.mask, rot, variant), target) : 0;
  const threatened = showPreview ? captures(game.board, target, previewMask, game.turn, variant, chain, relay) : [];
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

  [...boardEl.children].forEach((el, cell) => {
    const placedTile = game.board[cell];
    const preview = showPreview && target === cell;
    let html = '';
    const down = lie(cell);
    if (placedTile) html = draw(placedTile.mask, placedTile.crowns, placedTile.owner, placedTile.castle, down);
    else if (preview) html = draw(previewMask, tile.crowns, game.turn, false, down);

    // Rewrite only on change so running animations are not restarted by hover updates.
    if (el.dataset.key !== html) {
      el.innerHTML = html;
      el.dataset.key = html;
    }
    for (const mark of el.querySelectorAll('.mark.shield')) mark.classList.remove('shield');
    for (const d of shields.get(cell) ?? []) el.querySelector(`.mark[data-d="${d}"]`)?.classList.add('shield');
    el.className = 'cell';
    el.classList.toggle('turning', preview && spinning);
    el.style.setProperty('--turn-from', `${-turning.step * 360 / variant.rotations}deg`);
    el.classList.toggle('filled', Boolean(placedTile));
    el.classList.toggle('legal', legal.includes(cell));
    el.classList.toggle('preview', preview);
    el.classList.toggle('threat', threatened.includes(cell));
    // A tile about to be flipped shows that, even when it is also the tile placed last.
    el.classList.toggle('last', game.last?.cell === cell && !threatened.includes(cell));
    el.classList.toggle('placed', game.last?.cell === cell);
    el.classList.toggle('flipped', Boolean(game.last?.flipped.includes(cell)));
    // Tiles flipped by one move turn over one after another, in the order the arrows reached them.
    el.style.setProperty('--flip-delay', `${Math.max(0, game.last?.flipped.indexOf(cell) ?? 0) * 110 + 160}ms`);
  });
}

// Tiles in the pyramid lie either side up, as shuffled plastic tiles would; which side is fixed by the deal,
// so it does not change between redraws and both players of an online game see the same.
const faceUp = (slot, id) => (Math.imul(slot * 31 + id * 17 + 7, 0x9e3779b1) >>> 16) & 1;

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
        el.innerHTML = draw(tile.mask, tile.crowns, faceUp(index, id));
        const isOpen = open.includes(index);
        el.classList.add(isOpen ? 'open' : 'covered');
        el.classList.toggle('selected', selected === index);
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
  $('picker').replaceChildren(...availableSlots(game).map((index) => {
    const tile = variant.tiles[game.pyramid[index]];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pick';
    el.innerHTML = draw(tile.mask, tile.crowns, faceUp(index, game.pyramid[index]));
    el.classList.toggle('selected', selected === index);
    el.disabled = !humanTurn;
    el.setAttribute('aria-label', t('slotLabel', { crowns: tile.crowns }));
    el.addEventListener('click', () => select(index));
    return el;
  }));
}

// Advantage bar: the share of playouts from this position that Blue wins, refined in small batches.
let edge = { game: null, wins: 0, played: 0, timer: 0 };

function paintEdge() {
  // Shown on purpose as a rough hint: even at the start, sharper as the pyramid empties, in steps of five.
  const raw = edge.played ? (100 * edge.wins) / edge.played : 50;
  const progress = game.pyramid.filter((tile) => tile === null).length / game.pyramid.length;
  const azure = EDGE_STEP * Math.round((50 + (raw - 50) * progress) / EDGE_STEP);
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

function renderEdge() {
  if (edge.game !== game) {
    clearTimeout(edge.timer);
    edge = { game, wins: 0, played: 0, timer: 0 };
    if (isOver(game)) edge = { game, wins: winner(game) === 0 ? 1 : 0, played: 1, timer: 0 };
    else edge.timer = setTimeout(refineEdge, 0);
  }
  if (edge.played) paintEdge();
}

function renderInfo() {
  const totals = score(game);
  const over = isOver(game);
  document.documentElement.style.setProperty('--turn', COLORS[game.turn]);
  totals.forEach((total, player) => {
    $(`total-${player}`).textContent = total.total;
    $(`detail-${player}`).textContent = t('detail', { tiles: total.tiles, crowns: total.crowns });
    document.querySelector(`.score[data-player="${player}"]`).classList.toggle('active', over ? winner(game) === player : game.turn === player);
  });

  let status;
  let hint = '';
  if (over) {
    const w = winner(game);
    const tie = totals[0].total === totals[1].total;
    status = t(tie ? 'winsTie' : 'wins', { name: playerName(w), a: totals[w].total, b: totals[1 - w].total });
  } else if (net && !connected()) {
    status = t(net.error ? 'onlineLost' : net.role === 'host' ? 'onlineWaiting' : 'onlineJoining');
  } else if (net && game.turn !== net.me) {
    status = t('onlineTheirTurn', { name: playerName(game.turn) });
  } else if (botToMove()) {
    status = t('thinking', { name: playerName(game.turn) });
  } else {
    status = t(net ? 'onlineYourTurn' : 'toMove', { name: playerName(game.turn) });
    if (selected === null) hint = t(phone.matches ? 'hintPickRow' : 'hintPick');
    else if (!legalCells(game).length) hint = t('hintDiscard');
    else hint = t('hintPlace');
  }
  $('result').hidden = !over || resultSeen;
  if (over) {
    const w = winner(game);
    $('result').dataset.winner = String(w);
    $('result-title').textContent = t('resultWin', { name: playerName(w) });
    if (counted !== game && !resultSeen) countUp(totals[w].total, totals[1 - w].total);
    else if (!countFrame) $('result-score').textContent = `${totals[w].total} – ${totals[1 - w].total}`;
    counted = game;
    $('result-note').textContent = totals[0].total === totals[1].total ? t('resultTie') : '';
  }
  renderEdge();
  $('status').textContent = status;
  $('hint').textContent = hint;

  const tile = selected !== null ? variant.tiles[game.pyramid[selected]] : null;
  $('hand-tile').innerHTML = tile ? draw(rotate(tile.mask, rot, variant), tile.crowns, game.turn) : '';
  $('hand-tile').classList.toggle('turning', performance.now() < turning.until);
  $('hand-tile').style.setProperty('--turn-from', `${-turning.step * 360 / variant.rotations}deg`);
  $('turn').hidden = selected === null || !legalCells(game).length || locked() || over;
  $('place').hidden = selected === null || !legalCells(game).length || locked() || over;
  $('place').disabled = pinned < 0;
  $('undo').disabled = !undoStack.length || net !== null;
  $('level').disabled = botPlayer() < 0;
  $('mode').disabled = net !== null;
  $('invite').hidden = net !== null;
  $('online-panel').hidden = net === null;
  if (net) {
    const hosting = net.role === 'host';
    $('online-note').textContent = t(connected() ? 'onlineSide' : net.error ? 'onlineLost' : hosting ? 'onlineShare' : 'onlineJoining', { name: playerName(net.me) });
    $('online-link').hidden = !hosting;
    $('online-copy').hidden = !hosting;
    $('online-link').value = inviteLink();
  }
  $('rules-toggle').textContent = t(rulesOpen ? 'rulesHide' : 'rulesShow');
  $('rules-toggle').setAttribute('aria-expanded', String(rulesOpen));
  $('rules-list').hidden = !rulesOpen;
  for (const id of ['chain', 'relay']) $(id).closest('label').hidden = !flags.has(REACTIONS);
  $('chain').checked = chain;
  $('relay').checked = relay;
  $('rule-flip').textContent = t(chain ? 'rule3Chain' : 'rule3') + (relay ? ` ${t('ruleRelay')}` : '');
  $('rule-place').textContent = t(RULE2[variant.shape]);
  $('rulebook-link').href = `rulebook/Battle-of-Castles-Rulebook-${language()}.pdf`;
  $('rulebook-link').hidden = !rulesOpen || variant.shape !== 'square';
}

/** The final score counts up from zero, both sides at once; the winner's name appears when it stops. */
function countUp(a, b) {
  cancelAnimationFrame(countFrame);
  const el = $('result-score');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = `${a} – ${b}`;
    return;
  }
  const WAIT = 900;
  const RUN = 110 * Math.max(a, b);
  const start = performance.now();
  $('result').classList.add('counting');
  el.textContent = '0 – 0';
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - start - WAIT) / RUN));
    const n = Math.floor(k * Math.max(a, b));
    el.textContent = `${Math.min(a, n)} – ${Math.min(b, n)}`;
    if (k < 1) {
      countFrame = requestAnimationFrame(step);
      return;
    }
    countFrame = 0;
    el.textContent = `${a} – ${b}`;
    $('result').classList.remove('counting');
  };
  countFrame = requestAnimationFrame(step);
}

function render() {
  translateStatic();
  for (const button of document.querySelectorAll('.lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === language()));
  }
  for (const tab of document.querySelectorAll('.tabs button')) {
    tab.setAttribute('aria-selected', String(tab.dataset.variant === variant.id));
    tab.hidden = !playable(tab.dataset.variant) && tab.dataset.variant !== variant.id;
  }
  renderPyramid();
  renderPicker();
  renderBoard();
  renderInfo();
}

function select(slot) {
  if (locked() || isOver(game)) return;
  if (selected === slot && !legalCells(game).length) {
    commit({ slot, cell: -1, rot: 0 });
    return;
  }
  selected = selected === slot ? null : slot;
  rot = 0;
  hover = -1;
  pinned = -1;
  render();
}

function turnTile(step) {
  if (selected === null) return;
  rot = (rot + step + variant.rotations) % variant.rotations;
  turning = { until: performance.now() + TURN_MS, step };
  renderBoard();
  renderInfo();
}

function pin(cell) {
  if (selected === null || locked() || !legalCells(game).includes(cell)) return;
  if (pinned === cell) {
    turnTile(1);
    return;
  }
  pinned = cell;
  renderBoard();
  renderInfo();
}

function place() {
  if (selected === null || locked() || !legalCells(game).includes(pinned)) return;
  commit({ slot: selected, cell: pinned, rot });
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

function scheduleBot() {
  clearTimeout(botTimer);
  if (!botToMove()) return;
  botTimer = setTimeout(() => {
    const move = levelMove(game, $('level').value);
    game = applyMove(game, move);
    render();
    scheduleBot();
  }, BOT_DELAY_MS);
}

function restart() {
  clearTimeout(botTimer);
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
  if (!playable(id) || VARIANTS[id] === variant) return;
  variant = VARIANTS[id];
  store(VARIANT_KEY, id);
  window.history.replaceState(null, '', `#${id}`);
  buildBoard();
  restart();
}

// ---------- Online play ----------

const inviteLink = () => `${location.origin}${location.pathname}?room=${net?.id ?? ''}`;
const snapshot = () => ({
  variant: variant.id, chain, relay,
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
  const { id, tries } = net;
  net.room?.close();
  net.room = null;
  setTimeout(() => { if (net?.id === id && !connected()) startOnline('guest', id, tries + 1); }, REJOIN_DELAY_MS);
}

function adopt(data) {
  if (!VARIANTS[data.variant] || !data.game) return;
  clearTimeout(botTimer);
  if (VARIANTS[data.variant] !== variant) {
    variant = VARIANTS[data.variant];
    window.history.replaceState(null, '', `#${variant.id}`);
    buildBoard();
  }
  chain = Boolean(data.chain);
  relay = Boolean(data.relay);
  game = { ...data.game, v: variant, chain, relay };
  undoStack = [];
  selected = null;
  hover = -1;
  pinned = -1;
  resultSeen = false;
  render();
  remember();
}

const onlineHandlers = {
  onOpen() { net.error = false; net.tries = 0; if (net.role === 'host') sync(); render(); },
  onData(message) { if (message?.type === 'state') adopt(message); },
  onClose() { net.error = net.role === 'guest'; render(); rejoin(); },
  onError() { net.error = true; render(); rejoin(); },
};

async function startOnline(role, id, tries = 0) {
  clearTimeout(botTimer);
  net = { role, me: role === 'host' ? 0 : 1, id, room: null, error: tries > 0, tries };
  const flag = keptFlags().map((name) => `&${name}`).join('');
  const query = `${role === 'host' ? `?host=${id}` : `?room=${id}`}${flag}`;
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
  window.history.replaceState(null, '', `${location.pathname}${keptFlags().length ? `?${keptFlags().join('&')}` : ''}${location.hash}`);
  restart();
}

function resumeOnline() {
  const params = new URLSearchParams(location.search);
  if (params.get('room')) { startOnline('guest', params.get('room')); return; }
  const id = params.get('host');
  if (!id) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(ONLINE_KEY) ?? 'null');
    if (saved?.id === id) adopt(saved);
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
  clearTimeout(botTimer);
  resultSeen = false;
  game = undoStack.pop();
  selected = null;
  pinned = -1;
  render();
}

$('new').addEventListener('click', restart);
$('invite').addEventListener('click', () => { restart(); startOnline('host', newRoomId()); });
$('online-copy').addEventListener('click', copyInvite);
$('online-leave').addEventListener('click', leaveOnline);
$('undo').addEventListener('click', undo);
$('place').addEventListener('click', place);
$('turn').addEventListener('click', () => turnTile(1));
$('result-new').addEventListener('click', restart);
$('result-close').addEventListener('click', () => { resultSeen = true; renderInfo(); });
$('mode').addEventListener('change', restart);
$('relay').addEventListener('change', () => {
  relay = $('relay').checked;
  store(RELAY_KEY, relay ? 'on' : 'off');
  restart();
});
$('chain').addEventListener('change', () => {
  chain = $('chain').checked;
  store(CHAIN_KEY, chain ? 'on' : 'off');
  restart();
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
  tab.addEventListener('click', () => setVariant(tab.dataset.variant));
}
document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLSelectElement) return;
  if (event.key === 'r' || event.key === 'R') turnTile(1);
  if (event.key === 'Tab' && selected !== null && !locked()) { event.preventDefault(); turnTile(event.shiftKey ? -1 : 1); }
  if (event.key === 'Enter' && pinned >= 0 && !(event.target instanceof HTMLButtonElement)) place();
  if (event.key === 'Escape' && selected !== null) { selected = null; pinned = -1; render(); }
});

buildBoard();
render();
scheduleBot();
resumeOnline();

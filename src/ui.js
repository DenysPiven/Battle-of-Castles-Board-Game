import {
  VARIANTS, applyMove, availableSlots, captures, isOver, legalCells, maskOn, newGame, rotate, score, winner,
} from './engine.js';
import { chooseMove } from './bot.js';
import { language, setLanguage, t, translateStatic } from './i18n.js';
import { tileSvg } from './tile.js';

const playerName = (player) => t(`player${player}`);
const COLORS = ['var(--azure)', 'var(--or)'];
const BOT_DELAY_MS = 650;
const RULES_KEY = 'crests-rules';
const VARIANT_KEY = 'crests-variant';
const CHAIN_KEY = 'crests-chain';
const RELAY_KEY = 'crests-relay';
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

let variant = VARIANTS[location.hash.slice(1)] ?? VARIANTS[readStored(VARIANT_KEY, 'square')] ?? VARIANTS.square;
let chain = readStored(CHAIN_KEY, 'off') === 'on';
let relay = readStored(RELAY_KEY, 'off') === 'on';
let game = newGame(Math.random, variant, chain, relay);
let undoStack = [];
let selected = null; // pyramid slot index
let rot = 0;
let hover = -1;
let botTimer = 0;
let rulesOpen = readStored(RULES_KEY, 'open') !== 'closed';
// A click pins the tile to a cell to try it there; clicking the pinned cell again turns the tile.
const phone = window.matchMedia('(max-width: 600px)');
let pinned = -1;
let resultSeen = false; // the end-of-game banner was closed to look at the board
const aim = () => (pinned >= 0 ? pinned : hover);

const botPlayer = () => ($('mode').value === 'hotseat' ? -1 : Number($('mode').value.split('-')[1]));
const botToMove = () => !isOver(game) && game.turn === botPlayer();
const draw = (mask, crowns, owner, castle = false, down = false) => tileSvg(mask, crowns, owner, castle, variant.shape, down);
const RULE2 = { square: 'rule2', hex: 'rule2Hex', tri: 'rule2Tri' };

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
  const humanTurn = !isOver(game) && !botToMove();
  const legal = humanTurn && selected !== null ? legalCells(game) : [];
  const tile = selected !== null ? variant.tiles[game.pyramid[selected]] : null;
  const target = aim();
  const showPreview = tile && legal.includes(target);
  const previewMask = showPreview ? maskOn(variant, rotate(tile.mask, rot, variant), target) : 0;
  const threatened = showPreview ? captures(game.board, target, previewMask, game.turn, variant, chain, relay) : [];

  [...boardEl.children].forEach((el, cell) => {
    const placedTile = game.board[cell];
    const preview = showPreview && target === cell;
    let html = '';
    const down = Boolean(variant.layout[cell].down);
    if (placedTile) html = draw(placedTile.mask, placedTile.crowns, placedTile.owner, placedTile.castle, down);
    else if (preview) html = draw(previewMask, tile.crowns, game.turn, false, down);

    // Rewrite only on change so running animations are not restarted by hover updates.
    if (el.dataset.key !== html) {
      el.innerHTML = html;
      el.dataset.key = html;
    }
    el.className = 'cell';
    el.classList.toggle('filled', Boolean(placedTile));
    el.classList.toggle('legal', legal.includes(cell));
    el.classList.toggle('preview', preview);
    el.classList.toggle('threat', threatened.includes(cell));
    el.classList.toggle('last', game.last?.cell === cell);
    el.classList.toggle('placed', game.last?.cell === cell);
    el.classList.toggle('flipped', Boolean(game.last?.flipped.includes(cell)));
  });
}

function renderPyramid() {
  const open = availableSlots(game);
  const humanTurn = !isOver(game) && !botToMove();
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
        el.innerHTML = draw(tile.mask, tile.crowns, null);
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
  const humanTurn = !isOver(game) && !botToMove();
  $('picker').replaceChildren(...availableSlots(game).map((index) => {
    const tile = variant.tiles[game.pyramid[index]];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pick';
    el.innerHTML = draw(tile.mask, tile.crowns, null);
    el.classList.toggle('selected', selected === index);
    el.disabled = !humanTurn;
    el.setAttribute('aria-label', t('slotLabel', { crowns: tile.crowns }));
    el.addEventListener('click', () => select(index));
    return el;
  }));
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
  } else if (botToMove()) {
    status = t('thinking', { name: playerName(game.turn) });
  } else {
    status = t('toMove', { name: playerName(game.turn) });
    if (selected === null) hint = t(phone.matches ? 'hintPickRow' : 'hintPick');
    else if (!legalCells(game).length) hint = t('hintDiscard');
    else hint = t('hintPlace');
  }
  $('result').hidden = !over || resultSeen;
  if (over) {
    const w = winner(game);
    $('result').dataset.winner = String(w);
    $('result-title').textContent = t('resultWin', { name: playerName(w) });
    $('result-score').textContent = `${totals[w].total} – ${totals[1 - w].total}`;
    $('result-note').textContent = totals[0].total === totals[1].total ? t('resultTie') : '';
  }
  $('status').textContent = status;
  $('hint').textContent = hint;

  const tile = selected !== null ? variant.tiles[game.pyramid[selected]] : null;
  $('hand-tile').innerHTML = tile ? draw(rotate(tile.mask, rot, variant), tile.crowns, game.turn) : '';
  $('place').hidden = selected === null || !legalCells(game).length || botToMove() || over;
  $('place').disabled = pinned < 0;
  $('undo').disabled = !undoStack.length;
  $('level').disabled = botPlayer() < 0;
  $('rules-toggle').textContent = t(rulesOpen ? 'rulesHide' : 'rulesShow');
  $('rules-toggle').setAttribute('aria-expanded', String(rulesOpen));
  $('rules-list').hidden = !rulesOpen;
  $('chain').checked = chain;
  $('relay').checked = relay;
  $('rule-flip').textContent = t(chain ? 'rule3Chain' : 'rule3') + (relay ? ` ${t('ruleRelay')}` : '');
  $('rule-place').textContent = t(RULE2[variant.shape]);
  $('rulebook-link').href = `rulebook/Battle-of-Castles-Rulebook-${language()}.pdf`;
  $('rulebook-link').hidden = variant.shape !== 'square';
}

function render() {
  translateStatic();
  for (const button of document.querySelectorAll('.lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === language()));
  }
  for (const tab of document.querySelectorAll('.tabs button')) {
    tab.setAttribute('aria-selected', String(tab.dataset.variant === variant.id));
  }
  renderPyramid();
  renderPicker();
  renderBoard();
  renderInfo();
}

function select(slot) {
  if (botToMove() || isOver(game)) return;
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
  renderBoard();
  renderInfo();
}

function pin(cell) {
  if (selected === null || botToMove() || !legalCells(game).includes(cell)) return;
  if (pinned === cell) {
    turnTile(1);
    return;
  }
  pinned = cell;
  renderBoard();
  renderInfo();
}

function place() {
  if (selected === null || botToMove() || !legalCells(game).includes(pinned)) return;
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
  scheduleBot();
}

function scheduleBot() {
  clearTimeout(botTimer);
  if (!botToMove()) return;
  botTimer = setTimeout(() => {
    const move = chooseMove(game, Number($('level').value));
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
  scheduleBot();
}

function setVariant(id) {
  if (!VARIANTS[id] || VARIANTS[id] === variant) return;
  variant = VARIANTS[id];
  store(VARIANT_KEY, id);
  window.history.replaceState(null, '', `#${id}`);
  buildBoard();
  restart();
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
$('undo').addEventListener('click', undo);
$('place').addEventListener('click', place);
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
  if (event.key === 'Enter' && pinned >= 0 && !(event.target instanceof HTMLButtonElement)) place();
  if (event.key === 'Escape' && selected !== null) { selected = null; pinned = -1; render(); }
});

buildBoard();
render();
scheduleBot();

import {
  CELLS, PYRAMID_ROWS, SLOTS, TILES,
  applyMove, availableSlots, captures, isOver, legalCells, newGame, rotate, score, winner,
} from './engine.js';
import { chooseMove } from './bot.js';
import { language, setLanguage, t, translateStatic } from './i18n.js';

const playerName = (player) => t(`player${player}`);
const COLORS = ['var(--azure)', 'var(--or)'];
const BOT_DELAY_MS = 650;
const RULES_KEY = 'crests-rules';

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const pyramidEl = $('pyramid');

let game = newGame();
let history = [];
let selected = null; // pyramid slot index
let rot = 0;
let hover = -1;
let botTimer = 0;
let rulesOpen = readRulesOpen();

function readRulesOpen() {
  try { return localStorage.getItem(RULES_KEY) !== 'closed'; } catch { return true; }
}

const botPlayer = () => ($('mode').value === 'hotseat' ? -1 : Number($('mode').value.split('-')[1]));
const botToMove = () => !isOver(game) && game.turn === botPlayer();

function tileSvg(mask, crowns, owner, castle = false) {
  const arrows = [];
  for (let d = 0; d < 8; d++) {
    if (mask & (1 << d)) arrows.push(`<path class="mark" d="M50 7 L62 24 L38 24 Z" transform="rotate(${d * 45} 50 50)"/>`);
  }
  const crownMarks = Array.from({ length: crowns }, (_, i) => {
    const x = 50 + (i - (crowns - 1) / 2) * 16;
    return `<path class="mark" d="M${x} 42 L${x + 6} 50 L${x} 58 L${x - 6} 50 Z"/>`;
  });
  const keep = castle
    ? '<path class="mark" d="M30 72 V34 H38 V42 H46 V34 H54 V42 H62 V34 H70 V72 Z"/>'
    : '';
  const ownerAttr = owner === null ? '' : ` data-owner="${owner}"`;
  return `<svg class="tile"${ownerAttr} viewBox="0 0 100 100" aria-hidden="true">
    <rect class="face" x="3" y="3" width="94" height="94" rx="14"/>
    <rect class="rim" x="7" y="7" width="86" height="86" rx="11"/>
    ${arrows.join('')}${crownMarks.join('')}${keep}</svg>`;
}

function buildBoard() {
  for (let cell = 0; cell < CELLS; cell++) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cell';
    el.addEventListener('mouseenter', () => { hover = cell; renderBoard(); });
    el.addEventListener('mouseleave', () => { if (hover === cell) { hover = -1; renderBoard(); } });
    el.addEventListener('click', () => place(cell));
    boardEl.append(el);
  }
  boardEl.addEventListener('wheel', (event) => {
    if (selected === null) return;
    event.preventDefault();
    turnTile(event.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  boardEl.addEventListener('contextmenu', (event) => { event.preventDefault(); turnTile(1); });
}

function renderBoard() {
  const humanTurn = !isOver(game) && !botToMove();
  const legal = humanTurn && selected !== null ? legalCells(game) : [];
  const tile = selected !== null ? TILES[game.pyramid[selected]] : null;
  const previewMask = tile ? rotate(tile.mask, rot) : 0;
  const showPreview = tile && legal.includes(hover);
  const threatened = showPreview ? captures(game.board, hover, previewMask, game.turn) : [];

  [...boardEl.children].forEach((el, cell) => {
    const placedTile = game.board[cell];
    const preview = showPreview && hover === cell;
    let html = '';
    if (placedTile) html = tileSvg(placedTile.mask, placedTile.crowns, placedTile.owner, placedTile.castle);
    else if (preview) html = tileSvg(previewMask, tile.crowns, game.turn);

    // Rewrite only on change so running animations are not restarted by hover updates.
    if (el.dataset.key !== html) {
      el.innerHTML = html;
      el.dataset.key = html;
    }
    el.className = 'cell';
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
  for (const size of PYRAMID_ROWS) {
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
        el.innerHTML = tileSvg(TILES[id].mask, TILES[id].crowns, null);
        const isOpen = open.includes(index);
        el.classList.add(isOpen ? 'open' : 'covered');
        el.classList.toggle('selected', selected === index);
        el.disabled = !isOpen || !humanTurn;
        el.setAttribute('aria-label', t(isOpen ? 'slotLabel' : 'slotCovered', { crowns: TILES[id].crowns }));
        el.addEventListener('click', () => select(index));
      }
      el.style.zIndex = String(SLOTS[index].row);
      row.append(el);
    }
    pyramidEl.append(row);
  }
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
    if (selected === null) hint = t('hintPick');
    else if (!legalCells(game).length) hint = t('hintDiscard');
    else hint = t('hintPlace');
  }
  $('status').textContent = status;
  $('hint').textContent = hint;

  const tile = selected !== null ? TILES[game.pyramid[selected]] : null;
  $('hand-tile').innerHTML = tile ? tileSvg(rotate(tile.mask, rot), tile.crowns, game.turn) : '';
  $('rotate').disabled = !tile;
  $('undo').disabled = !history.length;
  $('level').disabled = botPlayer() < 0;
  $('rules-toggle').textContent = t(rulesOpen ? 'rulesHide' : 'rulesShow');
  $('rules-toggle').setAttribute('aria-expanded', String(rulesOpen));
  $('rules-list').hidden = !rulesOpen;
}

function render() {
  translateStatic();
  for (const button of document.querySelectorAll('.lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === language()));
  }
  renderPyramid();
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
  render();
}

function turnTile(step) {
  if (selected === null) return;
  rot = (rot + step + 4) % 4;
  renderBoard();
  renderInfo();
}

function place(cell) {
  if (selected === null || botToMove() || !legalCells(game).includes(cell)) return;
  commit({ slot: selected, cell, rot });
}

function commit(move) {
  history.push(game);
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
  game = newGame();
  history = [];
  selected = null;
  render();
  scheduleBot();
}

function undo() {
  if (!history.length) return;
  clearTimeout(botTimer);
  game = history.pop();
  selected = null;
  render();
}

$('new').addEventListener('click', restart);
$('undo').addEventListener('click', undo);
$('rotate').addEventListener('click', () => turnTile(1));
$('mode').addEventListener('change', restart);
$('rules-toggle').addEventListener('click', () => {
  rulesOpen = !rulesOpen;
  try { localStorage.setItem(RULES_KEY, rulesOpen ? 'open' : 'closed'); } catch { /* storage unavailable */ }
  renderInfo();
});
for (const button of document.querySelectorAll('.lang button')) {
  button.addEventListener('click', () => { setLanguage(button.dataset.lang); render(); });
}
document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLSelectElement) return;
  if (event.key === 'r' || event.key === 'R') turnTile(1);
  if (event.key === 'Escape' && selected !== null) { selected = null; render(); }
});

buildBoard();
render();
scheduleBot();

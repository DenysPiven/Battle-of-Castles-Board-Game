// Printable rulebook. Open with ?lang=uk for Ukrainian; scripts/build-rulebook.sh prints both to PDF.
import { DIRS, PYRAMID_ROWS, SIZE, TILES, availableSlots, legalCells, score, winner } from '../src/engine.js';
import { tileSvg } from '../src/tile.js';
import example from './example-game.js';

const lang = new URLSearchParams(location.search).get('lang') === 'uk' ? 'uk' : 'en';
const L = (en, uk) => (lang === 'uk' ? uk : en);

const DIR_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const maskOf = (dirs) => dirs.split(' ').filter(Boolean).reduce((m, d) => m | (1 << DIR_NAMES.indexOf(d)), 0);
const tile = (owner, dirs, crowns = 0) => ({ owner, mask: maskOf(dirs), crowns, castle: false });
const castle = (owner) => ({ owner, mask: 0, crowns: 0, castle: true });
const A = (dirs, crowns) => tile(0, dirs, crowns);
const O = (dirs, crowns) => tile(1, dirs, crowns);
const _ = null;

const draw = (t) => tileSvg(t.mask, t.crowns, t.owner, t.castle);

function grid(cells, cols, marks = {}) {
  const squares = cells.map((cell, i) => `<div class="sq ${marks[i] ?? ''}">${cell ? draw(cell) : ''}</div>`);
  return `<div class="grid" style="--cols:${cols}">${squares.join('')}</div>`;
}

/** Places a tile on a small diagram board and reports what flips and what is shielded. */
function resolve(cells, cols, index, placed) {
  const after = [...cells];
  after[index] = placed;
  const flipped = [];
  const shielded = [];
  for (let d = 0; d < 8; d++) {
    if (!(placed.mask & (1 << d))) continue;
    const row = Math.floor(index / cols) + DIRS[d][0];
    const col = (index % cols) + DIRS[d][1];
    if (row < 0 || col < 0 || col >= cols || row >= cells.length / cols) continue;
    const target = row * cols + col;
    const other = cells[target];
    if (!other || other.castle || other.owner === placed.owner) continue;
    if (other.mask & (1 << ((d + 4) % 8))) shielded.push(target);
    else flipped.push(target);
  }
  for (const i of flipped) after[i] = { ...after[i], owner: placed.owner };
  return { after, flipped, shielded };
}

/** `turns`: how flipped tiles are laid, as their new arrows by square; the others stay as they lay. */
function captureFigure(cells, cols, index, placed, turns = {}) {
  const { after, flipped, shielded } = resolve(cells, cols, index, placed);
  for (const [i, mask] of Object.entries(turns)) after[i] = { ...after[i], mask };
  const before = [...cells];
  before[index] = placed;
  const marks = { [index]: 'new' };
  for (const i of flipped) marks[i] = 'flip';
  for (const i of shielded) marks[i] = 'shield';
  return `<div class="figure">${grid(before, cols, marks)}<span class="then">→</span>${grid(after, cols, { [index]: 'new' })}</div>`;
}

function pyramidFigure(state, highlight = false) {
  const open = availableSlots(state);
  let slot = 0;
  const rows = PYRAMID_ROWS.map((size) => {
    const slots = [];
    for (let i = 0; i < size; i++, slot++) {
      const id = state.pyramid[slot];
      if (id === null) slots.push('<div class="slot gone"></div>');
      else {
        const isOpen = open.includes(slot);
        const cls = isOpen ? (highlight ? 'open' : '') : 'covered';
        slots.push(`<div class="slot ${cls}">${tileSvg(TILES[id].mask, TILES[id].crowns, null)}</div>`);
      }
    }
    return `<div class="row">${slots.join('')}</div>`;
  });
  return `<div class="pyramid">${rows.join('')}</div>`;
}

const boardFigure = (state, marks = {}) => grid(state.board, SIZE, marks);

const sample = (pic, text) => `<div class="sample"><div class="pic">${pic}</div><span class="caption">${text}</span></div>`;

const page = (n, body, cls = '') => `<section class="page ${cls}">${body}${n ? `<div class="folio">${n}</div>` : ''}</section>`;

// Data taken from one real bot game so every diagram is a legal position.
const legalMarks = Object.fromEntries(legalCells(example.early, 0).map((c) => [c, 'legal']));
const totals = score(example.final);
const champion = winner(example.final);
const names = [L('Blue', 'Синій'), L('Yellow', 'Жовтий')];

const title = L('Battle of Castles', 'Битва замків');
document.documentElement.lang = lang;
document.title = L('Battle of Castles — rulebook', 'Битва замків — правила гри');

const pages = [
  page(0, `
    <span class="kind">${L('Rulebook', 'Правила гри')}</span>
    <img src="../assets/logo.svg" alt="">
    <h1>${title}</h1>
    <div class="meta">${L('2 players · 20 minutes · age 8+', '2 гравці · 20 хвилин · від 8 років')}</div>
  `, 'cover'),

  page(2, `
    <h2>${L('The idea', 'Про гру')}</h2>
    <p>${L(
      'Two houses, Blue and Yellow, fight over one field. On your turn you take a tile from a shared pyramid and lay it next to your own colour. Its arrows attack the tiles around it, and later the same arrows protect it.',
      'Два доми, Синій і Жовтий, б\'ються за одне поле. У свій хід ти береш плитку зі спільної піраміди й кладеш її поруч зі своїм кольором. Її стрілки атакують плитки довкола, а потім ці самі стрілки її захищають.')}</p>
    <p>${L(
      'Strong tiles win ground. Weak tiles carry diamonds, which are extra points. Every tile you take also decides which tiles your opponent can take next.',
      'Сильні плитки відвойовують поле. Слабкі несуть діаманти, тобто додаткові очки. А кожна взята плитка ще й визначає, які плитки зможе взяти суперник.')}</p>
    <p class="note">${L(
      '<strong>Goal.</strong> Have more points than your opponent when the game ends. Each tile of your colour is 1 point; each diamond on it is 1 more.',
      '<strong>Мета.</strong> Мати більше очок, ніж суперник, коли гра закінчиться. Кожна плитка твого кольору дає 1 очко, кожен діамант на ній ще 1.')}</p>

    <h3>${L('Components', 'Компоненти')}</h3>
    <ul>
      <li>${L('1 board of 5 × 5 squares', '1 поле 5 × 5 клітинок')}</li>
      <li>${L('20 tiles, blue on one side and yellow on the other, with the same picture on both', '20 плиток: з одного боку сині, з другого жовті, малюнок на обох боках однаковий')}</li>
      <li>${L('2 castles, one per house; they are two-sided too, each lies its own colour up', '2 замки, по одному на дім; вони теж двосторонні, кожен лежить своїм кольором догори')}</li>
    </ul>

    <h3>${L('Reading a tile', 'Як читати плитку')}</h3>
    <p>${L(
      'The triangles at the sides and corners are <strong>arrows</strong>: each points at one of the eight squares around the tile. The marks in the middle are <strong>diamonds</strong>. A tile with one or two arrows carries one diamond; a tile with three or more carries none.',
      'Трикутники біля сторін і кутів — це <strong>стрілки</strong>: кожна вказує на одну з восьми клітинок довкола плитки. Позначки в центрі — це <strong>діаманти</strong>. Плитка з однією чи двома стрілками має один діамант; плитка з трьома й більше — жодного.')}</p>
    <div class="samples">
      ${sample(draw(tile(null, 'N', 1)), L('1 arrow<br>1 diamond', '1 стрілка<br>1 діамант'))}
      ${sample(draw(tile(null, 'N SE', 1)), L('2 arrows<br>1 diamond', '2 стрілки<br>1 діамант'))}
      ${sample(draw(tile(null, 'N E SW', 0)), L('3 arrows<br>no diamonds', '3 стрілки<br>без діамантів'))}
      ${sample(draw(tile(null, 'N E S SW', 0)), L('4 arrows<br>no diamonds', '4 стрілки<br>без діамантів'))}
    </div>
    <div class="samples">
      <div class="sample" style="width:auto"><div class="pair"><div class="pic">${draw(A('N SE', 1))}</div><div class="pic">${draw(O('N SE', 1))}</div></div>
      <span class="caption">${L('Two sides of one tile', 'Два боки однієї плитки')}</span></div>
      <div class="sample" style="width:auto"><div class="pair"><div class="pic">${draw(castle(0))}</div><div class="pic" style="transform:rotate(180deg)">${draw(castle(1))}</div></div>
      <span class="caption">${L('Castles', 'Замки')}</span></div>
    </div>
  `),

  page(3, `
    <h2>${L('Setup', 'Підготовка')}</h2>
    <ol class="steps">
      <li>${L('Put the board between you. Blue sits at one edge, Yellow at the opposite one.', 'Покладіть поле між собою. Синій сідає з одного краю, Жовтий з протилежного.')}</li>
      <li>${L('Each player puts their castle on the middle square of the row nearest to them.', 'Кожен ставить свій замок на середню клітинку найближчого до себе ряду.')}</li>
      <li>${L('Shuffle the 20 tiles and build the pyramid next to the board. Lay a row of 2 tiles, then rows of 3, 4, 5 and 6, each new row overlapping the row before it by half a tile. Either side may face up.', 'Перемішайте 20 плиток і складіть біля поля піраміду. Покладіть ряд із 2 плиток, далі ряди з 3, 4, 5 і 6, щоразу накриваючи попередній ряд на пів плитки. Яким боком догори — неважливо.')}</li>
      <li>${L('Decide who moves first; in this booklet it is Blue.', 'Вирішіть, хто ходить першим; у цій книжці це Синій.')}</li>
    </ol>
    <div class="figure">
      <div class="figure-col">${boardFigure(example.start)}<span class="caption">${L('The board at the start', 'Поле на початку гри')}</span></div>
      <div class="figure-col">${pyramidFigure(example.start)}<span class="caption">${L('The pyramid, drawn in grey: only the bottom row is open', 'Піраміда (на схемах сіра): відкритий лише нижній ряд')}</span></div>
    </div>
    <p class="note azure">${L(
      'Every tile is visible from the start. After the shuffle there is no luck and nothing hidden: the whole game is yours to plan.',
      'Усі плитки видно від початку. Після перемішування в грі немає ні удачі, ні таємниць: усю партію можна планувати.')}</p>
  `),

  page(4, `
    <h2>${L('Your turn', 'Твій хід')}</h2>
    <p>${L('You take turns. A turn has three steps, always in this order.', 'Ходите по черзі. Хід складається з трьох кроків, завжди в такому порядку.')}</p>
    <ol class="steps">
      <li><strong>${L('Take a tile.', 'Візьми плитку.')}</strong> ${L(
        'Take any <strong>open</strong> tile from the pyramid, that is, one no other tile lies on. This may open the tiles beneath it for your opponent.',
        'Візьми з піраміди будь-яку <strong>відкриту</strong> плитку, тобто таку, на якій не лежить жодна інша. Після цього плитки під нею можуть відкритися для суперника.')}</li>
      <li><strong>${L('Place it.', 'Поклади її.')}</strong> ${L(
        'Lay it your colour up on a free square that shares a <strong>side</strong> with a tile of your colour; your castle counts. Turn the tile any way you like first. Once it is down it stays as it lies until somebody flips it.',
        'Поклади її своїм кольором догори на вільну клітинку, що має спільну <strong>сторону</strong> з плиткою твого кольору; замок теж рахується. Перед цим поверни плитку як завгодно. Покладена плитка лежить так, доки її хтось не переверне.')}</li>
      <li><strong>${L('Attack.', 'Атакуй.')}</strong> ${L('Check each arrow of the new tile and flip what it captures, laying each flipped tile any way you like (next page).', 'Перевір кожну стрілку нової плитки й переверни те, що вона захоплює; кожну перевернуту клади, повернувши як завгодно (наступна сторінка).')}</li>
    </ol>
    <div class="figure">
      <div class="figure-col">${pyramidFigure(example.early, true)}<span class="caption">${L('Open tiles are outlined', 'Відкриті плитки обведено')}</span></div>
      <div class="figure-col">${boardFigure(example.early, legalMarks)}<span class="caption">${L('Dots: where Blue may place', 'Крапки: куди може ставити Синій')}</span></div>
    </div>
    <p class="note">${L(
      '<strong>Nowhere to place?</strong> If on your turn no free square shares a side with your colour, the game ends at once. Count the points.',
      '<strong>Нікуди покласти?</strong> Якщо у твій хід жодна вільна клітинка не має спільної сторони з твоїм кольором, гра одразу закінчується. Рахуйте очки.')}</p>
  `),

  page(5, `
    <h2>${L('Capturing', 'Захоплення')}</h2>
    <p>${L(
      'Look at each arrow of the tile you just placed. If it points at an opponent\'s tile, <strong>flip that tile to your colour</strong> and lay it back <strong>turned any way you like</strong>. One thing stops it: an arrow on that tile pointing straight back at yours.',
      'Подивись на кожну стрілку щойно покладеної плитки. Якщо вона вказує на плитку суперника, <strong>переверни ту плитку на свій колір</strong> і поклади назад, <strong>повернувши як завгодно</strong>. Зупиняє це лише одне: стрілка на тій плитці, що дивиться просто у відповідь.')}</p>
    <div class="legend">
      <span><i></i>${L('the tile just placed', 'щойно покладена плитка')}</span>
      <span><i class="flip"></i>${L('gets flipped', 'перевертається')}</span>
      <span><i class="shield"></i>${L('safe: its arrow points back', 'у безпеці: її стрілка дивиться у відповідь')}</span>
    </div>

    <h3>${L('Example 1. A simple capture', 'Приклад 1. Просте захоплення')}</h3>
    ${captureFigure([_, O('E', 1), _, _, _, _, _, A('N SW', 1), _], 3, 4, A('N SE', 1))}
    <p class="caption">${L(
      'Blue\'s up arrow points at a yellow tile that has no down arrow, so it flips, and its diamond now counts for Blue. The other arrow points at an empty square and does nothing.',
      'Стрілка Синього вгору вказує на жовту плитку, яка не має стрілки вниз, тому та перевертається, і її діамант тепер рахується Синьому. Друга стрілка вказує на порожню клітинку й нічого не робить.')}</p>

    <h3>${L('Example 2. An arrow pointing back', 'Приклад 2. Стрілка у відповідь')}</h3>
    ${captureFigure([_, O('NE S', 1), _, _, _, O('N', 1), _, castle(0), _], 3, 4, A('N E SW', 0))}
    <p class="caption">${L(
      'The yellow tile above answers with a down arrow and stays yellow. The yellow tile on the right has no left arrow, so it flips.',
      'Жовта плитка згори відповідає стрілкою вниз і лишається жовтою. Жовта плитка праворуч не має стрілки вліво, тому перевертається.')}</p>
  `),

  page(6, `
    <h3 style="margin-top:0">${L('Example 3. Corners and castles', 'Приклад 3. Кути й замки')}</h3>
    ${captureFigure([_, _, O('S', 1), castle(1), _, A('N', 1), _, O('N', 1), _], 3, 4, A('NE S W', 0), { 2: A('W', 1).mask })}
    <p class="caption">${L(
      'Arrows work diagonally too. The tile at the top right flips, and Blue turns its arrow to the free square on its left. The castle never flips. The tile below points back and is safe.',
      'Стрілки працюють і по діагоналі. Плитка справа вгорі перевертається, і Синій повертає її стрілкою до вільної клітинки ліворуч. Замок не перевертається ніколи. Плитка знизу дивиться у відповідь і лишається в безпеці.')}</p>

    <h3>${L('Details', 'Уточнення')}</h3>
    <ul>
      <li>${L('Only the tile you have just placed attacks. Tiles already on the board never attack again; from now on their arrows only protect them.', 'Атакує лише щойно покладена плитка. Плитки, що вже лежать на полі, більше не атакують: відтепер їхні стрілки тільки захищають.')}</li>
      <li>${L('A flipped tile attacks nothing.', 'Перевернута плитка нікого не атакує.')}</li>
      <li>${L('An arrow protects only against an attack from the square it points at.', 'Стрілка захищає лише від атаки з тієї клітинки, на яку вказує.')}</li>
      <li>${L('A flipped tile is yours in every way: you may place next to it, and its diamonds count for you.', 'Перевернута плитка твоя в усьому: поруч із нею можна класти, а її діаманти рахуються тобі.')}</li>
      <li>${L('Castles have no arrows and never flip.', 'Замки не мають стрілок і ніколи не перевертаються.')}</li>
    </ul>
    <p class="note azure">${L(
      '<strong>How to flip.</strong> First see which tiles flip, then turn them over one by one. You choose how each will lie: point its arrows where your opponent could attack it.',
      '<strong>Як перевертати.</strong> Спершу визнач, які плитки перевертаються, потім переверни їх по одній. Як ляже кожна, обираєш ти: спрямуй її стрілки туди, звідки її може атакувати суперник.')}</p>

    <h3>${L('End of the game', 'Кінець гри')}</h3>
    <p>${L(
      'The game ends when the last tile of the pyramid has been placed, or earlier, as soon as the player to move has nowhere to place a tile.',
      'Гра закінчується, коли покладено останню плитку з піраміди, або раніше: щойно той, чия черга ходити, не має куди покласти плитку.')}</p>
  `),

  page(7, `
    <h2>${L('Scoring', 'Підрахунок')}</h2>
    <ol class="steps">
      <li>${L('Count every tile of your colour on the board, your castle included.', 'Порахуй усі плитки свого кольору на полі разом із замком.')}</li>
      <li>${L('Add every diamond on those tiles.', 'Додай усі діаманти на цих плитках.')}</li>
      <li>${L('The higher total wins. On a tie the second player wins, because the other moved first.', 'Перемагає більша сума. За рівного рахунку перемагає той, хто ходив другим, бо суперник ходив першим.')}</li>
    </ol>
    <div class="two">
      <div>
        <h3 style="margin-top:0">${L('Example', 'Приклад')}</h3>
        <table>
          <tr><th></th><th class="num">${names[0]}</th><th class="num">${names[1]}</th></tr>
          <tr><td>${L('Tiles', 'Плитки')}</td><td class="num">${totals[0].tiles}</td><td class="num">${totals[1].tiles}</td></tr>
          <tr><td>${L('Diamonds', 'Діаманти')}</td><td class="num">${totals[0].crowns}</td><td class="num">${totals[1].crowns}</td></tr>
          <tr class="sum"><td>${L('Total', 'Разом')}</td><td class="num">${totals[0].total}</td><td class="num">${totals[1].total}</td></tr>
        </table>
        <p>${L(
          `${names[champion]} wins ${totals[champion].total} to ${totals[1 - champion].total}.`,
          `Перемагає ${names[champion]}: ${totals[champion].total} проти ${totals[1 - champion].total}.`)}</p>
        <p class="caption">${L(
          'At least three squares stay empty: the board has 25, and the game has 20 tiles and 2 castles.',
          'Щонайменше три клітинки лишаються порожніми: на полі їх 25, а в грі 20 плиток і 2 замки.')}</p>
      </div>
      <div class="figure-col">${boardFigure(example.final)}<span class="caption">${L('The board at the end', 'Поле в кінці гри')}</span></div>
    </div>

    <h3>${L('Turn summary', 'Хід коротко')}</h3>
    <ol>
      <li>${L('Take an open tile from the pyramid.', 'Візьми відкриту плитку з піраміди.')}</li>
      <li>${L('Place it next to your colour, turned any way.', 'Поклади її поруч зі своїм кольором, повернувши як завгодно.')}</li>
      <li>${L('Flip each opponent tile one of its arrows points at, unless that tile points back. Lay it turned any way.', 'Переверни кожну плитку суперника, на яку вказує її стрілка, якщо та не дивиться у відповідь. Клади її, повернувши як завгодно.')}</li>
    </ol>
  `),

  page(8, `
    <h2>${L('Advice for first games', 'Поради для перших партій')}</h2>
    <h3>${L('Look under the tile you take', 'Дивись, що лежить під плиткою')}</h3>
    <p>${L(
      'Taking a tile can open one or two new ones for your opponent. Before you grab the strongest tile, check what it uncovers.',
      'Узята плитка може відкрити суперникові одну або дві нові. Перш ніж хапати найсильнішу, подивись, що вона відкриває.')}</p>
    <h3>${L('Diamonds need a safe place', 'Діамантам потрібне безпечне місце')}</h3>
    <p>${L(
      'A tile with a diamond is worth 2 points, but if it is flipped those 2 points go to your opponent. Put it at the edge or behind your own tiles, and turn an arrow towards the square an attack would come from.',
      'Плитка з діамантом дає 2 очки, але якщо її перевернуть, ці 2 очки дістануться суперникові. Клади її на край або за свої плитки, а стрілку повертай до клітинки, звідки може прийти атака.')}</p>
    <h3>${L('An arrow at an empty square is a guard', 'Стрілка на порожню клітинку — це сторож')}</h3>
    <p>${L(
      'It protects your tile from that side for the rest of the game. Sometimes turning a tile to defend is worth more than a capture.',
      'Вона захищає плитку з цього боку до кінця гри. Іноді повернути плитку для захисту вигідніше, ніж щось захопити.')}</p>
    <h3>${L('Space is a weapon', 'Простір — це зброя')}</h3>
    <p>${L(
      'A player with nowhere to place ends the game. While you are behind, keep at least two free squares beside your colour. When you are ahead, close in: fill the squares around your opponent\'s tiles, or flip the tile that gives them room.',
      'Коли комусь нікуди ходити, гра закінчується. Поки програєш, тримай біля свого кольору щонайменше дві вільні клітинки. Коли ведеш, замикай: займай клітинки біля плиток суперника або переверни плитку, яка дає йому простір.')}</p>
    <h3>${L('Count the ending', 'Рахуй кінцівку')}</h3>
    <p>${L(
      'If the pyramid runs out, Yellow places the last tile, and nobody can answer it. As Blue, near the end leave no free square from which Yellow could reach your tiles with diamonds. As Yellow, keep a strong tile for the last move.',
      'Якщо піраміда скінчиться, останню плитку кладе Жовтий, і відповісти на неї вже ніхто не може. За Синього під кінець не лишай клітинок, з яких Жовтий дістане твої діаманти. За Жовтого прибережи сильну плитку на останній хід.')}</p>

    <h3>${L('Two variants to try', 'Два варіанти для спроби')}</h3>
    <p class="note azure">${L(
      '<strong>Relay.</strong> An arrow of the new tile that points at a tile of your own colour makes that tile attack with its arrows too, and so on along your tiles. Each tile attacks once per turn.',
      '<strong>Передача.</strong> Якщо стрілка нової плитки вказує на плитку твого кольору, та плитка теж атакує своїми стрілками, і так далі по твоїх плитках. Кожна плитка атакує раз за хід.')}</p>
    <p class="note azure">${L(
      '<strong>Chain reaction.</strong> A tile you flip attacks at once with its own arrows, and so do the tiles it flips.',
      '<strong>Ланцюгова реакція.</strong> Перевернута плитка одразу атакує власними стрілками, і плитки, які вона перевернула, теж.')}</p>
  `),
];

document.getElementById('book').innerHTML = pages.join('');

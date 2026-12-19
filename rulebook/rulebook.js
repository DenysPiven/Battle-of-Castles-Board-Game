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

function captureFigure(cells, cols, index, placed) {
  const { after, flipped, shielded } = resolve(cells, cols, index, placed);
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
const names = [L('Azure', 'Лазур'), L('Or', 'Золото')];

const title = L('Battle of Castles', 'Битва замків');
document.documentElement.lang = lang;
document.title = L('Battle of Castles — rulebook', 'Битва замків — правила гри');

const pages = [
  page(0, `
    <span class="kind">${L('Rulebook', 'Правила гри')}</span>
    <img src="../assets/logo.svg" alt="">
    <h1>${title}</h1>
    <p class="tagline">${L('A duel of two houses over one field', 'Дуель двох домів за одне поле')}</p>
    <div class="meta">${L('2 players · 20 minutes · ages 10+', '2 гравці · 20 хвилин · від 10 років')}</div>
  `, 'cover'),

  page(2, `
    <h2>${L('The idea', 'Про гру')}</h2>
    <p>${L(
      'Two houses, Azure and Or, share one field. You take turns drawing tiles from a common pyramid and laying them on the field. The arrows on a tile attack the tiles next to it and guard the tile itself.',
      'Два доми, Лазур і Золото, ділять одне поле. Ви по черзі берете плитки зі спільної піраміди й викладаєте їх на поле. Стрілки на плитці атакують сусідні плитки й водночас захищають її саму.')}</p>
    <p class="note">${L(
      '<strong>Goal.</strong> When the pyramid runs out, have more points than your opponent. Every tile of your colour is 1 point, and every diamond on it is 1 more.',
      '<strong>Мета.</strong> Коли піраміда закінчиться, мати більше очок, ніж суперник. Кожна плитка твого кольору дає 1 очко, кожен діамант на ній ще 1.')}</p>

    <h3>${L('Components', 'Компоненти')}</h3>
    <ul>
      <li>${L('1 board of 5 × 5 squares', '1 поле 5 × 5 клітинок')}</li>
      <li>${L('20 double-sided tiles: azure on one side, gold on the other, same picture on both', '20 двосторонніх плиток: з одного боку лазурні, з другого золоті, малюнок однаковий')}</li>
      <li>${L('2 castles, one per house', '2 замки, по одному на дім')}</li>
    </ul>

    <h3>${L('Reading a tile', 'Як читати плитку')}</h3>
    <p>${L(
      'Triangles on the edges and corners are <strong>arrows</strong>. The marks in the middle are <strong>diamonds</strong>, worth extra points. The fewer arrows a tile has, the more diamonds it carries.',
      'Трикутники на краях і кутах плитки це <strong>стрілки</strong>. Ромби в центрі це <strong>діаманти</strong>, додаткові очки. Що менше в плитки стрілок, то більше на ній діамантів.')}</p>
    <div class="samples">
      ${sample(draw(tile(null, 'N', 2)), L('1 arrow<br>2 diamonds', '1 стрілка<br>2 діаманти'))}
      ${sample(draw(tile(null, 'N SE', 1)), L('2 arrows<br>1 diamond', '2 стрілки<br>1 діамант'))}
      ${sample(draw(tile(null, 'N E W', 0)), L('3 arrows<br>no diamonds', '3 стрілки<br>без діамантів'))}
      ${sample(draw(tile(null, 'NE SE SW NW', 0)), L('4 arrows<br>no diamonds', '4 стрілки<br>без діамантів'))}
    </div>
    <div class="samples">
      <div class="sample" style="width:auto"><div class="pair"><div class="pic">${draw(A('N SE', 1))}</div><div class="pic">${draw(O('N SE', 1))}</div></div>
      <span class="caption">${L('Two sides of one tile', 'Два боки однієї плитки')}</span></div>
      <div class="sample" style="width:auto"><div class="pair"><div class="pic">${draw(castle(0))}</div><div class="pic">${draw(castle(1))}</div></div>
      <span class="caption">${L('Castles', 'Замки')}</span></div>
    </div>
  `),

  page(3, `
    <h2>${L('Setup', 'Підготовка')}</h2>
    <ol class="steps">
      <li>${L('Put the board between you. Azure sits at the bottom edge, Or at the top.', 'Покладіть поле між собою. Лазур сидить біля нижнього краю, Золото біля верхнього.')}</li>
      <li>${L('Each player puts their castle on the middle square of their own edge row.', 'Кожен ставить свій замок на центральну клітинку свого крайнього ряду.')}</li>
      <li>${L('Shuffle the 20 tiles and build the pyramid next to the board: rows of 2, 3, 4, 5 and 6 tiles, each new row half covering the row before it. Which side faces up does not matter yet.', 'Перемішайте 20 плиток і складіть біля поля піраміду: ряди з 2, 3, 4, 5 і 6 плиток, кожен наступний ряд наполовину накриває попередній. Яким боком лежать плитки, поки неважливо.')}</li>
      <li>${L('Azure moves first.', 'Першим ходить Лазур.')}</li>
    </ol>
    <div class="figure">
      <div class="figure-col">${boardFigure(example.start)}<span class="caption">${L('The board at the start', 'Поле на початку гри')}</span></div>
      <div class="figure-col">${pyramidFigure(example.start)}<span class="caption">${L('The pyramid, drawn in grey: only the bottom row is open', 'Піраміда (на схемах сіра): відкритий лише нижній ряд')}</span></div>
    </div>
    <p class="note azure">${L(
      'All tiles are visible from the start. Nothing is hidden and nothing is random after setup.',
      'Усі плитки видно від початку. Після підготовки в грі немає нічого прихованого чи випадкового.')}</p>
  `),

  page(4, `
    <h2>${L('Your turn', 'Твій хід')}</h2>
    <p>${L('Players alternate turns. A turn has three steps.', 'Гравці ходять по черзі. Хід складається з трьох кроків.')}</p>
    <ol class="steps">
      <li><strong>${L('Take a tile.', 'Візьми плитку.')}</strong> ${L(
        'Take any <strong>open</strong> tile from the pyramid: one that no other tile covers. Taking it may open the tiles beneath for your opponent.',
        'Візьми з піраміди будь-яку <strong>відкриту</strong> плитку, тобто таку, яку не накриває жодна інша. Після цього можуть відкритися плитки під нею, і їх зможе взяти суперник.')}</li>
      <li><strong>${L('Place it.', 'Постав її.')}</strong> ${L(
        'Put the tile, your colour up, on a free square that shares a <strong>side</strong> with a tile of your colour. Your castle counts. You may turn the tile any way you like before you let go.',
        'Поклади плитку своїм кольором догори на вільну клітинку, що має спільну <strong>сторону</strong> з плиткою твого кольору. Замок теж рахується. Перед тим як відпустити плитку, поверни її як завгодно.')}</li>
      <li><strong>${L('Capture.', 'Захопи.')}</strong> ${L('Check every arrow of the new tile (next page).', 'Перевір кожну стрілку нової плитки (наступна сторінка).')}</li>
    </ol>
    <div class="figure">
      <div class="figure-col">${pyramidFigure(example.early, true)}<span class="caption">${L('Open tiles are outlined', 'Відкриті плитки обведено')}</span></div>
      <div class="figure-col">${boardFigure(example.early, legalMarks)}<span class="caption">${L('Dots: where Azure may place', 'Крапки: куди може ставити Лазур')}</span></div>
    </div>
    <p class="note">${L(
      '<strong>No free square?</strong> If no free square touches your colour, you still take a tile, but it is discarded and your turn ends.',
      '<strong>Немає клітинки?</strong> Якщо жодна вільна клітинка не торкається твого кольору, ти все одно береш плитку, але вона скидається, і хід закінчується.')}</p>
  `),

  page(5, `
    <h2>${L('Capturing', 'Захоплення')}</h2>
    <p>${L(
      'Each arrow of the tile you just placed points at one of the eight squares around it. If an opponent\'s tile is there, <strong>flip it to your colour</strong>, unless that tile has an arrow pointing straight back at yours.',
      'Кожна стрілка щойно покладеної плитки вказує на одну з восьми клітинок довкола. Якщо там лежить плитка суперника, <strong>переверни її на свій колір</strong>, крім випадку, коли та плитка має стрілку просто у відповідь.')}</p>
    <div class="legend">
      <span><i></i>${L('the tile just placed', 'щойно покладена плитка')}</span>
      <span><i class="flip"></i>${L('gets flipped', 'перевертається')}</span>
      <span><i class="shield"></i>${L('shielded by its own arrow', 'захищена власною стрілкою')}</span>
    </div>

    <h3>${L('Example 1. A simple capture', 'Приклад 1. Просте захоплення')}</h3>
    ${captureFigure([_, O('E', 2), _, _, _, _, _, A('N W', 1), _], 3, 4, A('N E', 1))}
    <p class="caption">${L(
      'Azure\'s up arrow points at a gold tile that has no down arrow, so it flips, and its two diamonds now count for Azure. The right arrow points at an empty square and does nothing.',
      'Стрілка Лазуру вгору вказує на золоту плитку, яка не має стрілки вниз, тому та перевертається, і два її діаманти тепер рахуються Лазуру. Стрілка вправо вказує на порожню клітинку й нічого не робить.')}</p>

    <h3>${L('Example 2. A shield', 'Приклад 2. Щит')}</h3>
    ${captureFigure([_, O('S W', 1), _, _, _, O('N', 2), _, castle(0), _], 3, 4, A('N E', 1))}
    <p class="caption">${L(
      'The gold tile above answers with a down arrow and stays gold. The gold tile on the right has no left arrow, so it flips.',
      'Золота плитка згори відповідає стрілкою вниз і лишається золотою. Золота плитка праворуч не має стрілки вліво, тому перевертається.')}</p>
  `),

  page(6, `
    <h3 style="margin-top:0">${L('Example 3. Corners and castles', 'Приклад 3. Кути й замки')}</h3>
    ${captureFigure([_, _, O('S', 1), A('N', 2), _, castle(1), _, _, O('NW', 1)], 3, 4, A('NE E SE', 0))}
    <p class="caption">${L(
      'Arrows work diagonally too. The top right tile flips. The castle never flips. The bottom right tile points back at the corner and is shielded.',
      'Стрілки працюють і по діагоналі. Плитка справа згори перевертається. Замок не перевертається ніколи. Плитка справа знизу дивиться у відповідь і захищена.')}</p>

    <h3>${L('Details', 'Уточнення')}</h3>
    <ul>
      <li>${L('Only the tile you just placed attacks. Tiles already on the board never capture again; their arrows only shield.', 'Атакує лише щойно покладена плитка. Плитки, що вже лежать на полі, більше не захоплюють: їхні стрілки працюють тільки як щит.')}</li>
      <li>${L('No chains: a tile you flip does not attack anything.', 'Ланцюжків немає: перевернута плитка нікого не атакує.')}</li>
      <li>${L('A shield works only against the direction its arrow points in.', 'Щит діє лише в тому напрямку, куди дивиться стрілка.')}</li>
      <li>${L('A flipped tile is yours in every way: you may place next to it, and its diamonds score for you.', 'Перевернута плитка стає твоєю повністю: поруч із нею можна ставити, а її діаманти рахуються тобі.')}</li>
      <li>${L('Castles never flip and have no arrows.', 'Замки не перевертаються і не мають стрілок.')}</li>
    </ul>
    <p class="note azure">${L(
      '<strong>How to flip.</strong> Always turn a tile over sideways, left to right, without rotating it. Its arrows then point the same way as before.',
      '<strong>Як перевертати.</strong> Завжди перевертай плитку через бік, зліва направо, не обертаючи її. Тоді стрілки дивитимуться туди ж, куди й раніше.')}</p>

    <h3>${L('End of the game', 'Кінець гри')}</h3>
    <p>${L(
      'The game ends when the last tile leaves the pyramid. Each player has taken 10 tiles. Or always makes the last move.',
      'Гра закінчується, коли з піраміди забрано останню плитку. Кожен гравець узяв по 10 плиток. Останній хід завжди робить Золото.')}</p>
  `),

  page(7, `
    <h2>${L('Scoring', 'Підрахунок')}</h2>
    <ol class="steps">
      <li>${L('Count every tile of your colour on the board, your castle included.', 'Порахуй усі плитки свого кольору на полі разом із замком.')}</li>
      <li>${L('Add every diamond on those tiles.', 'Додай усі діаманти на цих плитках.')}</li>
      <li>${L('The higher total wins. If the totals are equal, Or wins, because Azure had the first move.', 'Перемагає більша сума. Якщо суми рівні, перемагає Золото, бо Лазур ходив першим.')}</li>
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
          'Three squares always stay empty: the board has 25 squares, and only 22 tiles are in the game.',
          'Три клітинки завжди лишаються порожніми: на полі 25 клітинок, а плиток у грі 22.')}</p>
      </div>
      <div class="figure-col">${boardFigure(example.final)}<span class="caption">${L('The board at the end', 'Поле в кінці гри')}</span></div>
    </div>

    <h3>${L('Turn summary', 'Хід коротко')}</h3>
    <ol>
      <li>${L('Take an open tile from the pyramid.', 'Візьми відкриту плитку з піраміди.')}</li>
      <li>${L('Place it beside your colour, turned any way.', 'Постав її поруч зі своїм кольором, повернувши як завгодно.')}</li>
      <li>${L('Flip every opponent tile an arrow points at, unless it points back.', 'Переверни кожну плитку суперника, на яку вказує стрілка, якщо та не дивиться у відповідь.')}</li>
    </ol>
  `),

  page(8, `
    <h2>${L('First games: advice', 'Поради для перших партій')}</h2>
    <h3>${L('Look under the tile you take', 'Дивись, що лежить під плиткою')}</h3>
    <p>${L(
      'Every tile you take may open one or two tiles for your opponent. Before grabbing the strongest tile, check what it uncovers.',
      'Кожна взята плитка може відкрити суперникові одну або дві нові. Перш ніж хапати найсильнішу плитку, перевір, що вона відкриває.')}</p>
    <h3>${L('Diamonds need a safe place', 'Діамантам потрібне безпечне місце')}</h3>
    <p>${L(
      'A one-arrow tile is worth 3 points but is easy to flip, and then those 3 points belong to your opponent. Place it at the edge or behind your own tiles, and turn its arrow towards the square an attack is most likely to come from.',
      'Плитка з однією стрілкою дає 3 очки, але її легко перевернути, і тоді ці 3 очки дістануться суперникові. Став її на край або за свої плитки, а стрілку повертай до клітинки, звідки найімовірніше прийде атака.')}</p>
    <h3>${L('Arrows are shields', 'Стрілки це щити')}</h3>
    <p>${L(
      'An arrow pointing at an empty square guards your tile from that side. Sometimes turning a tile for defence is better than capturing with it.',
      'Стрілка, що дивиться на порожню клітинку, захищає плитку з цього боку. Іноді вигідніше повернути плитку для захисту, ніж захопити нею.')}</p>
    <h3>${L('Do not get locked in', 'Не дай себе замкнути')}</h3>
    <p>${L(
      'If no free square touches your colour, your tiles are discarded one after another. Keep at least two free squares next to your tiles, and remember that every capture of your tile also takes away the squares around it.',
      'Якщо жодна вільна клітинка не торкається твого кольору, твої плитки згорають одна за одною. Тримай біля своїх плиток щонайменше дві вільні клітинки й пам\'ятай: коли в тебе захоплюють плитку, ти втрачаєш і клітинки біля неї.')}</p>
    <h3>${L('Lock your opponent in', 'Замикай суперника')}</h3>
    <p>${L(
      'The same works the other way. Filling the squares around the opponent\'s tiles, or flipping the tile that gives them room, can cost them several turns.',
      'Те саме працює у зворотний бік. Зайнявши клітинки навколо плиток суперника або перевернувши плитку, яка дає йому простір, можна забрати в нього кілька ходів.')}</p>
    <h3>${L('Count the ending', 'Рахуй кінцівку')}</h3>
    <p>${L(
      'Or places the last tile, and nobody can answer it. As Azure, leave no gold-reachable square next to your tiles with diamonds near the end. As Or, save a strong tile for the last move.',
      'Золото кладе останню плитку, і відповісти на неї вже ніхто не може. Граючи за Лазур, під кінець не лишай біля своїх плиток із діамантами клітинок, до яких дістає Золото. Граючи за Золото, прибережи сильну плитку на останній хід.')}</p>
  `),
];

document.getElementById('book').innerHTML = pages.join('');

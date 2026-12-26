// One-page sell sheet. Open with ?lang=uk for Ukrainian; scripts/build-sellsheet.sh prints both to PDF.
import { tileSvg } from '../src/tile.js';

const lang = new URLSearchParams(location.search).get('lang') === 'uk' ? 'uk' : 'en';
const L = (en, uk) => (lang === 'uk' ? uk : en);
document.documentElement.lang = lang;

const N = 1, E = 4, S = 16, W = 64, NE = 2, SW = 32;
const t = (mask, crowns, owner, castle = false) => `<div class="t">${tileSvg(mask, crowns, owner, castle)}</div>`;
const pyramid = `<div class="pyr">${[2, 3, 4, 5, 6].map((n, r) => `<div class="${r === 4 ? 'open' : ''}">${'<i></i>'.repeat(n)}</div>`).join('')}</div>`;
const SITE = 'denyspiven.github.io/Battle-of-Castles-Board-Game';

document.getElementById('sheet').innerHTML = `
  <header class="head">
    <img src="../assets/logo.svg" alt="">
    <div>
      <h1>Battle of Castles</h1>
      <div class="line">${L('An abstract duel where every tile is good for both players.', 'Абстрактна дуель, де кожна плитка годиться обом гравцям.')}</div>
    </div>
    <div class="facts">
      <div><b>2</b><span>${L('players', 'гравці')}</span></div>
      <div><b>20</b><span>${L('minutes', 'хвилин')}</span></div>
      <div><b>8+</b><span>${L('age', 'вік')}</span></div>
    </div>
  </header>
  <div class="hero"><img src="img/game-${lang}.jpg" alt=""><div class="tags"><span>${L('The lid', 'Кришка')}</span><span>${L('The tray is the board', 'Коробка — це поле')}</span><span>${L('The shared pyramid', 'Спільна піраміда')}</span><span>${L('Rules inside the lid', 'Правила всередині кришки')}</span><span>${L('Underside of the box', 'Низ коробки')}</span><span>${L('Everything packed', 'Усе складено')}</span></div></div>
  <div class="body">
    <section class="hook">
      <h2>${L('The hook', 'У чому родзинка')}</h2>
      <p>${L(
        'Every tile is blue on one side and yellow on the other, so nothing on the board is ever safely yours. A single arrow turns an enemy tile to your colour, and one move later it may turn back.',
        'Кожна плитка з одного боку синя, з другого жовта, тож ніщо на полі не є твоїм назавжди. Одна стрілка перевертає чужу плитку на твій колір, а вже наступним ходом її можуть перевернути назад.')}</p>
      <p>${L(
        'Both players draw from one shared pyramid. Taking a tile uncovers the ones beneath it, so each choice is also a gift to the rival. Tiles with many arrows win ground; tiles with few arrows carry the diamonds that win the game. Which do you take, and what do you leave?',
        'Обидва гравці беруть плитки зі спільної піраміди. Узявши плитку, відкриваєш ті, що під нею, тож кожен вибір є ще й подарунком суперникові. Плитки з багатьма стрілками захоплюють поле, плитки з кількома стрілками несуть діаманти, які й дають перемогу. Що взяти і що лишити?')}</p>
      <ul class="why">
        <li>${L('<strong>Rules in two minutes.</strong> Three steps a turn, printed inside the lid. No rulebook is needed at the table.', '<strong>Правила за дві хвилини.</strong> Три кроки на хід, надруковані всередині кришки. Книжка правил за столом не потрібна.')}</li>
        <li>${L('<strong>No luck after the shuffle.</strong> All information is open; the pyramid makes every game a new puzzle.', '<strong>Жодного випадку після тасування.</strong> Уся інформація відкрита, а піраміда щоразу складає нову задачу.')}</li>
        <li>${L('<strong>Swingy to the last tile.</strong> In games between strong bots the lead changes hands four to five times.', '<strong>Напруга до останньої плитки.</strong> У партіях сильних ботів лідер змінюється чотири-п’ять разів.')}</li>
        <li>${L('<strong>Cheap to make.</strong> 22 pieces and a box that is also the board. No cards, no dice, no paper.', '<strong>Дешева у виробництві.</strong> 22 деталі й коробка, яка водночас є полем. Без карт, кубиків і паперу.')}</li>
      </ul>
      <p class="mech">${L('<strong>Advanced rules.</strong> Chain reaction: flipped tiles attack too. Relay: your own tile that an attack points at attacks too.', '<strong>Для досвідчених.</strong> Ланцюгова реакція: перевернуті плитки теж атакують. Естафета: твоя плитка, на яку вказує атака, теж атакує.')}</p>
      <p class="mech">${L('Mechanics: tile placement, area control, open drafting from a shared pyramid, flipping.', 'Механіки: викладання плиток, контроль території, відкритий драфт зі спільної піраміди, перевертання.')}</p>
    </section>
    <section>
      <h2>${L('How it plays', 'Як грати')}</h2>
      <div class="step"><div class="pic">${pyramid}</div><div><b>${L('1. Take an open tile', '1. Візьми відкриту плитку')}</b>${L('Any tile of the shared pyramid that no other tile covers.', 'Будь-яку плитку спільної піраміди, яку не накриває інша.')}</div></div>
      <div class="step"><div class="pic">${t(0, 0, 0, true)}${t(N | E, 1, 0)}</div><div><b>${L('2. Place it beside your colour', '2. Поклади біля своїх')}</b>${L('Your colour up, turned any way, side by side with your tile or castle.', 'Своїм кольором догори, повернувши як завгодно, стороною до своєї плитки або замку.')}</div></div>
      <div class="step"><div class="pic">${t(E, 1, 0)}${t(S, 1, 1)}<span class="arrow">→</span>${t(S, 1, 0)}</div><div><b>${L('3. Attack', '3. Атакуй')}</b>${L('Flip the enemy tiles its arrows point at to your colour and turn them any way you like.', 'Чужі плитки, на які вказують її стрілки, переверни на свій колір і розверни як хочеш.')}</div></div>
      <div class="step"><div class="pic">${t(E, 1, 0)}${t(W | S, 0, 1)}</div><div><b>${L('An arrow back is a shield', 'Стрілка у відповідь захищає')}</b>${L('A tile that points back at its attacker is safe. Castles never flip.', 'Плитка, що вказує на нападника, у безпеці. Замки не перевертаються.')}</div></div>
      <div class="step"><div class="pic">${t(NE | SW, 1, 1)}${t(0, 0, 1, true)}</div><div><b>${L('End of the game', 'Кінець гри')}</b>${L('When the pyramid is empty or a player cannot move. Your castle, each of your tiles and each diamond on them score 1 point. On a tie, the second player wins.', 'Коли піраміда порожня або гравець не може походити. Твій замок, кожна твоя плитка й кожен діамант на ній — по 1 очку. Нічия — перемагає другий гравець.')}</div></div>
    </section>
  </div>
  <footer class="foot">
    <div class="parts">
      <p><strong>${L('In the box', 'У коробці')}</strong></p>
      <p>${L('20 two-colour tiles, 2 castles, a tray that is the 5 × 5 board, a lid with the rules inside. Box 14.5 × 14.5 cm, flat.', '20 двоколірних плиток, 2 замки, коробка, дно якої є полем 5 × 5, і кришка з правилами всередині. Розмір 14,5 × 14,5 см, пласка.')}</p>
      <p>${L('Working prototype: printed set and a free digital version with local play, online play and four bot levels. Full rulebook (8 pages, PDF) on the site.', 'Робочий прототип: надрукований комплект і безкоштовна цифрова версія з грою вдвох, онлайн і чотирма рівнями ботів. Книжка правил (PDF) на сайті.')}</p>
    </div>
    <div class="codes">
      <div class="code"><img src="img/qr-play.png" alt=""><b>${L('Play it now', 'Зіграти зараз')}</b>${L('digital prototype', 'цифровий прототип')}</div>
      <div class="code"><img src="img/qr-contacts.png" alt=""><b>${L('Contacts', 'Контакти')}</b>${L('Denys Piven', 'Денис Півень')}</div>
    </div>
  </footer>
  <div class="sign"><span>${L('Author: Denys Piven', 'Автор: Денис Півень')} · denys.piven.my@gmail.com · denyspiven.github.io/Contacts</span><span>${SITE}</span></div>`;

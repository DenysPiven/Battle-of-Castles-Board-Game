const STORAGE_KEY = 'crests-lang';

const STRINGS = {
  en: {
    title: 'Battle of Castles',
    brand: 'Battle of Castles',
    player0: 'Blue',
    player1: 'Yellow',
    place: 'Place',
    turn: 'Turn',
    opponent: 'Opponent',
    modeTwo: '2 players',
    modeBot: 'Bot',
    modeOnline: 'Online',
    botOrder: 'Bot moves',
    orderSecond: 'Second, as Yellow',
    orderFirst: 'First, as Blue',
    bot: 'Difficulty',
    levelEasy: 'Easy',
    levelMedium: 'Medium',
    levelHard: 'Hard',
    levelExpert: 'Expert',
    levelFast: 'Fast (neural network)',
    levelMax: 'Max (neural network)',
    levelSuper: 'Super expert',
    newGame: 'New game',
    chain: 'Chain reaction',
    bestMove: 'Show the best move',
    relay: 'Relay through own tiles',
    tileSet: 'Tile set',
    tileSetV1: 'V1: first player wins 93%',
    tileSetV2: 'V2: first player wins 55%',
    onlineLink: 'Invitation link',
    onlineCopy: 'Copy link',
    onlineCopied: 'Copied',
    onlineLeave: 'Leave',
    moveOf: '{name} move',
    onlineSwap: 'Swap sides',
    onlineShare: 'Send this link to your friend. The game starts when they open it.',
    onlineSide: 'Online game. You play {name}.',
    onlineWaiting: 'Waiting for your friend to join…',
    onlineJoining: 'Connecting to the game…',
    onlineLost: 'No connection to the game. Ask for a new link or reload the page.',
    onlineYourTurn: 'Your move ({name}).',
    onlineTheirTurn: 'Your friend ({name}) is moving…',
    ruleRelay: 'An arrow pointing at a tile of your own colour makes that tile attack with its arrows too.',
    rule3Chain: "Each arrow pointing at an opponent's tile flips it to your colour, unless that tile has an arrow pointing back. A flipped tile keeps its picture and attacks at once with its own arrows, and so on down the chain. Castles never flip.",
    undo: 'Undo',
    rulebook: 'Rulebook (PDF)',
    tabSquare: 'Squares',
    tabHex: 'Hexes',
    tabTri: 'Triangles',
    tabRhomb: 'Rhombi',
    rule2Rhomb: 'Place it, turned either way, on a free rhombus that shares a side with a tile of your colour.',
    rule2Tri: 'Place it, turned any way, on a free triangle that shares a side with a tile of your colour.',
    variant: 'Board',
    rule2Hex: 'Place it, turned any way, on a free hex that shares a side with a tile of your colour.',
    rulesShow: 'Show rules',
    rulesHide: 'Hide rules',
    rule1: 'On your turn take any tile from the pyramid that no other tile covers.',
    rule2: 'Place it, turned any way, on a free square next to a tile of your colour (not diagonally).',
    rule3: "Each arrow pointing at an opponent's tile flips it to your colour, unless that tile has an arrow pointing back. Castles never flip.",
    rule4: 'If you have no free square, the tile you take is discarded.',
    rule5: 'When the pyramid is empty, count every tile of your colour, castle included, then add the diamonds on them. Most points wins; a tie goes to the second player.',
    detail: '{tiles} tiles + {crowns} diamonds',
    toMove: '{name} to move.',
    thinking: '{name} is thinking…',
    edge: 'Chances to win: Yellow {yellow}%, Blue {blue}%',
    resultWin: '{name} wins',
    resultTie: 'Tied score: the second player wins',
    viewBoard: 'View board',
    wins: '{name} wins {a}–{b}.',
    winsTie: '{name} wins {a}–{b} on the tie rule.',
    hintPick: 'Pick an open tile from the bottom of the pyramid.',
    hintPickRow: 'Pick an open tile: in the pyramid or in the row below.',
    hintDiscard: 'No free square: click the tile again to discard it.',
    hintPlace: 'Tap a spot next to your colour to try the tile. Turn it with Turn (or the Tab key), then press Place.',
    slotLabel: 'Tile, diamonds: {crowns}',
    slotCovered: 'Covered tile, diamonds: {crowns}',
    language: 'Language',
  },
  uk: {
    title: 'Битва замків',
    brand: 'Битва замків',
    player0: 'Синій',
    player1: 'Жовтий',
    place: 'Поставити',
    turn: 'Повернути',
    opponent: 'Суперник',
    modeTwo: 'Двоє',
    modeBot: 'Бот',
    modeOnline: 'Онлайн',
    botOrder: 'Бот ходить',
    orderSecond: 'Другим, за Жовтого',
    orderFirst: 'Першим, за Синього',
    bot: 'Складність',
    levelEasy: 'Простий',
    levelMedium: 'Середній',
    levelHard: 'Складний',
    levelExpert: 'Експерт',
    levelFast: 'Fast (нейронка)',
    levelMax: 'Max (нейронка)',
    levelSuper: 'Суперексперт',
    newGame: 'Нова гра',
    chain: 'Ланцюгова реакція',
    bestMove: 'Показувати найкращий хід',
    relay: 'Передача через свої плитки',
    tileSet: 'Набір плиток',
    tileSetV1: 'V1: перший гравець виграє 93%',
    tileSetV2: 'V2: перший гравець виграє 55%',
    onlineLink: 'Посилання-запрошення',
    onlineCopy: 'Скопіювати посилання',
    onlineCopied: 'Скопійовано',
    onlineLeave: 'Вийти',
    moveOf: 'Хід: {name}',
    onlineSwap: 'Помінятись сторонами',
    onlineShare: 'Надішли це посилання другові. Гра почнеться, щойно він його відкриє.',
    onlineSide: 'Гра онлайн. Твій колір: {name}.',
    onlineWaiting: 'Чекаємо, поки друг приєднається…',
    onlineJoining: 'Під\'єднуємось до гри…',
    onlineLost: 'Немає зв\'язку з грою. Попроси нове посилання або онови сторінку.',
    onlineYourTurn: 'Твій хід ({name}).',
    onlineTheirTurn: 'Ходить друг ({name})…',
    ruleRelay: 'Стрілка, що вказує на плитку твого кольору, змушує й ту плитку атакувати своїми стрілками.',
    rule3Chain: 'Кожна стрілка, що вказує на плитку суперника, перевертає її на твій колір, якщо та плитка не має стрілки у відповідь. Перевернута плитка зберігає свій малюнок і одразу атакує своїми стрілками — і так далі ланцюжком. Замки не перевертаються.',
    undo: 'Скасувати',
    rulebook: 'Книжка правил (PDF)',
    tabSquare: 'Квадрати',
    tabHex: 'Гекси',
    tabTri: 'Трикутники',
    tabRhomb: 'Ромби',
    rule2Rhomb: 'Поклади її будь-яким із двох боків уперед на вільний ромб, що має спільну сторону з плиткою твого кольору.',
    rule2Tri: 'Поклади її, повернувши як завгодно, на вільний трикутник, що має спільну сторону з плиткою твого кольору.',
    variant: 'Поле',
    rule2Hex: 'Поклади її, повернувши як завгодно, на вільний гекс, що має спільну сторону з плиткою твого кольору.',
    rulesShow: 'Показати правила',
    rulesHide: 'Сховати правила',
    rule1: 'У свій хід візьми з піраміди будь-яку плитку, яку не накриває інша.',
    rule2: 'Поклади її, повернувши як завгодно, на вільну клітинку поруч із плиткою свого кольору (не по діагоналі).',
    rule3: 'Кожна стрілка, що вказує на плитку суперника, перевертає її на твій колір, якщо та плитка не має стрілки у відповідь. Замки не перевертаються.',
    rule4: 'Якщо вільної клітинки для тебе немає, узята плитка скидається.',
    rule5: 'Коли піраміда порожня, порахуй усі плитки свого кольору разом із замком, потім додай діаманти на них. Перемагає той, у кого більше очок; за нічиєї перемагає той, хто ходив другим.',
    detail: 'плитки: {tiles} · діаманти: {crowns}',
    toMove: 'Хід: {name}.',
    thinking: '{name} думає…',
    edge: 'Шанси на перемогу: Жовтий {yellow}%, Синій {blue}%',
    resultWin: 'Перемога: {name}',
    resultTie: 'Рахунок рівний: перемагає другий гравець',
    viewBoard: 'Показати поле',
    wins: 'Перемога: {name}, {a}–{b}.',
    winsTie: 'Перемога: {name}, {a}–{b} за правилом нічиєї.',
    hintPick: 'Обери відкриту плитку внизу піраміди.',
    hintPickRow: 'Обери відкриту плитку: у піраміді або в ряду нижче.',
    hintDiscard: 'Вільної клітинки немає: клацни плитку ще раз, щоб скинути її.',
    hintPlace: 'Торкнись клітинки поруч зі своїм кольором, щоб приміряти плитку. Поверни її кнопкою «Повернути» (або клавішею Tab) і натисни «Поставити».',
    slotLabel: 'Плитка, діаманти: {crowns}',
    slotCovered: 'Накрита плитка, діаманти: {crowns}',
    language: 'Мова',
  },
};

export const LANGUAGES = Object.keys(STRINGS);

function initialLanguage() {
  let saved = null;
  try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  if (LANGUAGES.includes(saved)) return saved;
  return navigator.language?.toLowerCase().startsWith('uk') ? 'uk' : 'en';
}

let current = initialLanguage();

export const language = () => current;

export function setLanguage(lang) {
  if (!LANGUAGES.includes(lang)) return;
  current = lang;
  try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* storage unavailable */ }
}

export function t(key, params = {}) {
  const template = STRINGS[current][key] ?? STRINGS.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}

/** Fills every element marked with data-i18n and updates document-level language attributes. */
export function translateStatic() {
  document.documentElement.lang = current;
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
}

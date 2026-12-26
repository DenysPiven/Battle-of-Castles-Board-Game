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
    chainNote: 'Flipped tiles attack too.',
    bestMove: 'Show the best move',
    bestMoveNote: 'The move Expert would make. Not available online.',
    relay: 'Relay',
    relayNote: 'Your own tile that an attack points at attacks too.',
    tileSet: 'Tile set',
    tileSetV1: 'V1: first player wins 96%',
    tileSetV2: 'V2: first player wins 65%',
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
    hintTurn: 'Tap the tile with the ring to turn it. Then press Place.',
    hintSpin: 'Tap a tile with a ring to turn it: the new one, or one about to flip. Then press Place.',
    undo: 'Undo',
    rulebook: 'Rulebook (PDF)',
    tabSquare: 'Squares',
    tabHex: 'Hexes',
    tabTri: 'Triangles',
    tabRhomb: 'Rhombi',
    variant: 'Board',
    rulesShow: 'Show rules',
    rulesHide: 'Hide rules',
    rule1: 'Take a tile from the pyramid that no other tile covers.',
    rule2: 'Place it with your colour up, side by side with your tile or castle.',
    rule3: 'Attack: flip the enemy tiles its arrows point at to your colour and turn them any way you like. Castles and tiles with an arrow pointing back do not flip.',
    rule3Fixed: 'Attack: flip the enemy tiles its arrows point at to your colour. Castles and tiles with an arrow pointing back do not flip.',
    rule4: 'The game ends when the pyramid is empty or a player cannot move.',
    rule5: 'Your castle, each of your tiles and each diamond on them score 1 point. On a tie, the second player wins.',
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
    resultBlocked: '{name} has no free square',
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
    chainNote: 'Перевернуті плитки теж атакують.',
    bestMove: 'Показувати найкращий хід',
    bestMoveNote: 'Хід, який зробив би Експерт. Онлайн недоступно.',
    relay: 'Естафета',
    relayNote: 'Твоя плитка, на яку вказує атака, теж атакує.',
    tileSet: 'Набір плиток',
    tileSetV1: 'V1: перший гравець виграє 96%',
    tileSetV2: 'V2: перший гравець виграє 65%',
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
    hintTurn: 'Торкнись плитки з кільцем, щоб її повернути. Потім натисни «Поставити».',
    hintSpin: 'Торкнись плитки з кільцем, щоб її повернути: нову або ту, що перевернеться. Потім натисни «Поставити».',
    undo: 'Скасувати',
    rulebook: 'Книжка правил (PDF)',
    tabSquare: 'Квадрати',
    tabHex: 'Гекси',
    tabTri: 'Трикутники',
    tabRhomb: 'Ромби',
    variant: 'Поле',
    rulesShow: 'Показати правила',
    rulesHide: 'Сховати правила',
    rule1: 'Візьми з піраміди плитку, не накриту іншими.',
    rule2: 'Поклади її своїм кольором догори, стороною до своєї плитки або замку.',
    rule3: 'Атакуй: чужі плитки, на які вказують її стрілки, переверни на свій колір і розверни як хочеш. Замки й плитки зі стрілкою у відповідь не перевертаються.',
    rule3Fixed: 'Атакуй: чужі плитки, на які вказують її стрілки, переверни на свій колір. Замки й плитки зі стрілкою у відповідь не перевертаються.',
    rule4: 'Гра закінчується, коли піраміда порожня або гравець не може походити.',
    rule5: 'Твій замок, кожна твоя плитка й кожен діамант на ній — по 1 очку. Нічия — перемагає другий гравець.',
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
    resultBlocked: '{name} не має куди ходити',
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

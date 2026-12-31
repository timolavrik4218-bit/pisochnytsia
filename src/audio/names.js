// Як називається кожен звук і коли він лунає. За цими назвами гра впізнає файли зі свого набору гравця.
import { BANK, LOOPS } from './bank.js';

export const GROUPS = [
  ['Музика', { 'music-day': 'Музика вдень', 'music-night': 'Музика вночі', 'music-mission': 'Музика під час місії', 'music-menu': 'Музика в меню' }],
  ['Кроки й рух', {
    stepGrass: 'Крок по траві', stepSnow: 'Крок по снігу', stepStone: 'Крок по каменю й бетону', stepWood: 'Крок по дереву', stepMetal: 'Крок по металу',
    stepWater: 'Крок у воді', jump: 'Стрибок', land: 'Приземлення', splash: 'Плюскіт',
  }],
  ['Блоки й скло', {
    dig: 'М’який блок: поставити, зламати', mine: 'Кам’яний чи металевий блок зламано', glassBreak: 'Скло розбилося', glassCrack: 'Скло тріснуло',
  }],
  ['Удари', {
    hitWood: 'Удар об дерево', hitPlank: 'Глухий удар', hitMetal: 'Удар об метал', hitHeavy: 'Важкий метал: машина, плита', hitTin: 'Бляха: бочка, каністра',
    hitStone: 'Удар об камінь', hitGlass: 'Удар об скло', hitBall: 'М’яч, колесо', hitBody: 'Лялька, тварина', hitSoft: 'М’який удар',
  }],
  ['Предмети', {
    spawn: 'Предмет з’явився', remove: 'Предмет зник', copy: 'Скопійовано', grab: 'Хапач узяв', drop: 'Хапач відпустив', throw: 'Кидок', inflate: 'Кулька надулася',
    pop: 'Кулька луснула', gift: 'Подарунок відкрито', score: 'Очки', cheer: 'Гол',
  }],
  ['Інструменти', {
    push: 'Штовхач', gravgun: 'Гравіпушка', freeze: 'Заморозка', ignite: 'Загорілося', fizz: 'Погасло', spray: 'Фарба', install: 'Двигун встановлено', rope: 'Мотузка',
    weld: 'Зварювання', spring: 'Пружина, батут', clamp: 'Кріплення', axle: 'Вісь', link: 'Пульт, вибір точки', unlink: 'Роз’єднано',
    switchOn: 'Увімкнено', switchOff: 'Вимкнено', powerUp: 'Антигравітація ввімкнена', powerDown: 'Антигравітація вимкнена',
  }],
  ['Портали', { portalShot: 'Постріл порталом', portal: 'Портал відкрився', warp: 'Прохід крізь портал', portalOff: 'Портал згас', fail: 'Портал не тримається' }],
  ['Вибухи й зброя', {
    boomSmall: 'Малий вибух', boom: 'Вибух', boomBig: 'Великий вибух', boomSub: 'Низький гул вибуху', nuke: 'Ядерний вибух', firework: 'Феєрверк',
    cannon: 'Гармата, танк', gun: 'Турель', rocket: 'Пуск ракети', pin: 'Запал, чека', hiss: 'Шипіння гнота', beep: 'Писк таймера',
  }],
  ['Техніка', {
    engineStart: 'Двигун завівся', horn: 'Сигнал', nitro: 'Нітро', skid: 'Занос', doorOpen: 'Сісти за кермо', doorClose: 'Вийти',
    lowFuel: 'Паливо закінчується', pour: 'Заправка каністрою', full: 'Повний бак, влучання в мішень',
  }],
  ['Тварини й природа', {
    dog: 'Собака', chick: 'Курча', penguin: 'Пінгвін', robot: 'Робот', slime: 'Слайм', laugh: 'Сніговик', bird: 'Пташка', leaf: 'Листя', treeFall: 'Дерево падає',
  }],
  ['Меню й місії', {
    click: 'Кнопка', slot: 'Вибір клітинки', open: 'Відкрити меню', close: 'Закрити меню', ok: 'Готово', no: 'Не можна', chat: 'Повідомлення', join: 'Друг зайшов',
    leave: 'Друг вийшов', win: 'Місію виконано', lose: 'Місію провалено',
  }],
  ['Безперервні: техніка', {
    'loop-car': 'Машина, снігохід', 'loop-tank': 'Танк', 'loop-plane': 'Літак', 'loop-heli': 'Гелікоптер', 'loop-drone': 'Дрон', 'loop-jet': 'Джетпак, ракета',
  }],
  ['Безперервні: природа', {
    'loop-rain': 'Дощ', 'loop-wind': 'Вітер', 'loop-fire': 'Вогонь', 'loop-water': 'Вода', 'loop-lava': 'Лава', 'loop-quake': 'Землетрус',
  }],
  ['Безперервні: прилади', {
    'loop-fan': 'Вентилятор', 'loop-hum': 'Магніт', 'loop-hole': 'Чорна діра', 'loop-field': 'Антигравітаційна зона', 'loop-lift': 'Ліфт', 'loop-belt': 'Конвеєр',
    'loop-pump': 'Заправка', 'loop-laser': 'Лазер', 'loop-fuse': 'Гніт горить', 'loop-portal': 'Гул порталу',
  }],
];

export const TRACKS = Object.keys(GROUPS[0][1]);
export const isTrack = (n) => TRACKS.includes(n);

// Щось додали в bank.js і забули тут — у списку воно все одно буде, лише без опису.
const told = new Set(GROUPS.flatMap(([, g]) => Object.keys(g))),
  rest = [...Object.keys(BANK), ...LOOPS.map((l) => 'loop-' + l)].filter((n) => !told.has(n));
if (rest.length) GROUPS.push(['Інше', Object.fromEntries(rest.map((n) => [n, n]))]);

export const NAMES = GROUPS.flatMap(([, g]) => Object.keys(g));

// Текст файлу зі списком назв.
export function namesText() {
  const wide = Math.max(...NAMES.map((n) => n.length)) + 2;
  return [
    'ПІСОЧНИЦЯ: НАЗВИ ЗВУКІВ',
    '',
    'Як зробити свій набір:',
    '1. Назви файли так, як у лівій колонці: jump.mp3, stepGrass.ogg, music-day.mp3.',
    '2. Кілька варіантів одного звуку — з номером: stepGrass1.mp3, stepGrass2.mp3. Гра вибиратиме випадково.',
    '3. Склади файли в zip і вибери його в грі: Меню → Звук → Завантажити набір.',
    '',
    'Підходять MP3, OGG, WAV. Усі звуки робити не треба: решта лишиться заводською.',
    'Звуки loop-… грають по колу, найкраще 3–10 секунд рівного звуку. Решта — коротші за 2 секунди.',
    ...GROUPS.flatMap(([t, g]) => ['', '== ' + t + ' ==', ...Object.entries(g).map(([n, d]) => n.padEnd(wide) + d)]),
    '',
  ].join('\r\n');
}

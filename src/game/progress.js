// Статистика й досягнення. Зберігаються на пристрої (pis_ach).
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';

const KEY = 'pis_ach';

// [назва, що зробити, лічильник, скільки]
export const ACH = [
  ['Початок', 'Постав 10 предметів', 'spawn', 10],
  ['Будівельник', 'Постав 200 предметів', 'spawn', 200],
  ['Колекціонер', 'Спробуй 25 різних предметів', 'kinds', 25],
  ['Музей', 'Спробуй 80 різних предметів', 'kinds', 80],
  ['Бабах!', 'Побач 10 вибухів', 'boom', 10],
  ['Підривник', 'Побач 200 вибухів', 'boom', 200],
  ['Прогулянка', 'Пройди пішки 500 м', 'walk', 500],
  ['Марафон', 'Пройди пішки 10 км', 'walk', 10000],
  ['Верхолаз', 'Піднімись пішки або на джетпаку на 60 м', 'high', 60],
  ['Швидше вітру', 'Розженись пішки до 100 км/год', 'fast', 100],
  ['Гонщик', 'Розженися технікою до 150 км/год', 'drive', 150],
  ['Ривок', 'Зроби 20 ривків', 'dash', 20],
  ['М’яка посадка', 'Розкрий парашут 5 разів', 'para', 5],
  ['Людина-павук', 'Полети гаком 10 разів', 'hook', 10],
  ['Скелелаз', 'Пролізь по стінах 50 м', 'climb', 50],
  ['Снайпер кільця', 'Влуч у баскетбольне кільце 5 разів', 'hoop', 5],
  ['Композитор', 'Зіграй 50 нот на піаніно', 'note', 50],
  ['Кря', 'Натисни качку 25 разів', 'quack', 25],
  ['Друг тварин', 'Погладь тварин 10 разів', 'pet', 10],
  ['Мисливець на зомбі', 'Здолай 15 зомбі', 'zombie', 15],
  ['Прес-служба', 'Розчави 10 предметів пресом', 'crush', 10],
  ['Прибирання', 'Згодуй знищувачу 30 предметів', 'shred', 30],
  ['Облога', 'Вистріли катапультою 10 разів', 'fling', 10],
  ['Руйнівник', 'Влуч кулею-руйнівницею 20 разів', 'wreck', 20],
  ['Висока напруга', 'Вдар струмом 30 предметів', 'zap', 30],
  ['Неприступний', 'Відбий щитом 20 предметів', 'shield', 20],
  ['Інженер', 'Увімкни прилади кнопкою чи плитою 15 разів', 'button', 15],
  ['Викрадення', 'Тримай щось у промені тарілки 20 секунд', 'beam', 20],
  ['Сальто', 'Зроби 5 сальто на ховерборді', 'flip', 5],
  ['Чарівник', 'Перетвори паличкою 15 предметів', 'wand', 15],
  ['Повелитель стихій', 'Запусти 10 подій', 'event', 10],
  ['Фотограф', 'Зроби 3 знімки', 'photo', 3],
];

export const STATS = [
  ['spawn', 'Поставлено предметів', ''],
  ['kinds', 'Різних предметів', ''],
  ['boom', 'Вибухів', ''],
  ['walk', 'Пройдено пішки', ' м'],
  ['high', 'Найвище', ' м'],
  ['fast', 'Найшвидше пішки', ' км/год'],
  ['drive', 'Найшвидше технікою', ' км/год'],
  ['zombie', 'Зомбі здолано', ''],
];

let data = { s: {}, a: {}, k: {} },
  dirty = false;

try {
  const d = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (d && typeof d === 'object') data = { s: d.s || {}, a: d.a || {}, k: d.k || {} };
} catch (e) {}

const save = () => {
  if (!dirty) return;
  dirty = false;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {}
};

setInterval(save, 4000);
addEventListener('pagehide', save);

export const stat = (k) => data.s[k] || 0;

export const done = (i) => !!data.a[ACH[i][2] + ACH[i][3]];

export const doneCount = () => ACH.filter((_, i) => done(i)).length;

function check(k) {
  for (const [n, , key, need] of ACH) {
    if (key !== k || data.s[k] < need || data.a[key + need]) continue;
    data.a[key + need] = Date.now();
    // Після звичайного повідомлення про саму дію, щоб воно не затерло досягнення.
    setTimeout(() => {
      toast('🏆 Досягнення: ' + n);
      snd('win', { vol: 0.7 });
    }, 700);
  }
}

export function bump(k, n = 1) {
  data.s[k] = stat(k) + n;
  dirty = true;
  check(k);
}

export function best(k, v) {
  if (!(v > stat(k)) || v > 1e5) return;
  data.s[k] = v;
  dirty = true;
  check(k);
}

export function met(kind) {
  bump('spawn');
  if (data.k[kind]) return;
  data.k[kind] = 1;
  best('kinds', Object.keys(data.k).length);
}

export function forget() {
  data = { s: {}, a: {}, k: {} };
  dirty = true;
  save();
}

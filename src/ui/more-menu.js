// Меню великого доповнення: вміння, вигляд, правила світу, дії з усіма предметами.
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { ents, removeEnt } from '../entities/core.js';
import { burst } from '../entities/kit.js';
import { applyPaint } from '../entities/modifiers.js';
import { SKILLS } from '../game/abilities.js';
import { msFwd } from '../missions/missions.js';
import { setPhys, world } from '../physics/world.js';
import { TOD, applyEnv, cycEnv } from '../render/environment.js';
import { closeSheets, pillRow, twice } from './panels.js';
import { ACC, ACC_N, applyView, toggleOrbit, toggleSelfie, zoomHold } from './view.js';

const comma = (n, d = 1) => n.toFixed(d).replace('.', ',');

const env = () => applyEnv(SET.tod < 4 ? TOD[SET.tod] : cycEnv(S.cycT));

const pct = (v) => v + '%';

const wakeAll = () => {
  for (const e of ents) for (const p of e.parts) p.body.wakeUp();
};

const side = () => {
  world.gravity.x = (SET.gx || 0) * 9.82;
  wakeAll();
};

const DIRS = ['схід', 'південний схід', 'південь', 'південний захід', 'захід', 'північний захід', 'північ', 'північний схід'];

export const RANGES2 = [
  ['Eye', 'eyeH', 1, [0.4, 3, 0.1], (v) => comma(v) + '×', () => {}],
  ['Shk', 'shakeP', 100, [0, 200, 10], pct, () => {}],
  ['Crs', 'crossS', 1, [0.5, 3, 0.25], (v) => comma(v, 2) + '×', applyView],
  ['Bri', 'bri', 100, [50, 160, 5], pct, applyView],
  ['Con', 'con', 100, [50, 170, 5], pct, applyView],
  ['Sat', 'sat', 100, [0, 250, 10], pct, applyView],
  ['Gx', 'gx', 0, [-1, 1, 0.05], (v) => (v ? comma(Math.abs(v), 2) + ' g ' + (v > 0 ? 'на схід' : 'на захід') : 'немає'), side],
  ['Drag', 'drag', 0, [0, 100, 5], (v) => (v ? v + '%' : 'звичайний'), () => {}],
  ['WindA', 'windA', 0, [0, 315, 45], (v) => 'на ' + DIRS[(v / 45) | 0], () => {}],
];

// [рядок, ключ, повідомлення, після]
const SWITCH = [
  ['#wjRow', 'wjump', ['Без стрибків від стін', 'Стрибай біля стіни в повітрі, щоб відштовхнутися']],
  ['#shRow', 'shoes', ['Звичайне взуття', 'Пружинні черевики: що вище падаєш, то вище підлітаєш']],
  ['#wgRow', 'wings', ['Крила складено', 'Стрибни з висоти й тримай «вперед», щоб планерувати']],
  ['#ncRow', 'noclip', ['Стіни знову тверді', 'Лети крізь стіни, куди дивишся']],
  ['#hdRow', 'hide', ['Тебе знову видно', 'Зомбі, павуки й інші хижаки тебе не бачать']],
  ['#bbRow', 'bob', ['Камера рівна', 'Камера похитується в такт крокам']],
  ['#clkRow', 'clock', ['Годинник сховано', 'Годинник угорі ліворуч']],
  ['#nmRow', 'names', ['Підписи сховано', 'Назви предметів над ними']],
  ['#xrRow', 'xray', ['Без підсвітки', 'Предмети видно рамками навіть крізь стіни']],
  ['#wrRow', 'wire', ['Без каркасів', 'Видно справжні форми, з яких рахується фізика']],
  ['#trRow', 'trail', ['Без слідів', 'За швидкими предметами тягнеться кольоровий слід']],
  ['#nsRow', 'nospread', ['Вогонь перекидається на сусідні предмети', 'Вогонь горить лише там, де запалили']],
  ['#hgRow', 'hardGlass', ['Скло знову б’ється', 'Скло не розбити нічим']],
  ['#cmRow', 'calm', ['Усі живі ходять', 'Тварини, зомбі й роботи стоять на місці']],
  ['#cnRow', 'clean', ['Уламки лишаються', 'Дрібні уламки й обгоріле зникають через 25 секунд']],
  ['#bfRow', 'bfloor', ['Звичайна земля', 'Земля підкидає, наче батут']],
];

const TINT = ['Звичайне', 'Червоне', 'Зелене', 'Фіолетове', 'Золоте', 'Чорне'];

const DAY = [1, 4, 10, 30];

export function renderMore() {
  for (const [id, k, say, after] of SWITCH)
    pillRow(id, ['Вимкнено', 'Увімкнено'], SET[k] ? 1 : 0, (i) => {
      SET[k] = i === 1;
      saveSet();
      if (after) after();
      renderMore();
      toast(say[i]);
    });
  const pick = (id, k, list, vals, def, say, after) =>
    pillRow(id, list, Math.max(0, vals.indexOf(SET[k] ?? def)), (i) => {
      SET[k] = vals[i];
      saveSet();
      if (after) after();
      renderMore();
      toast(say(i));
    });
  pick('#jmRow', 'jumps', ['Без', '1', '2', '3', '5'], [0, 1, 2, 3, 5], 0, (i) => (i ? 'Додаткові стрибки в повітрі. Джетпак тепер — утримуй пробіл довше' : 'Пробіл у повітрі одразу вмикає джетпак'));
  pick('#ptRow', 'shotT', ['Одразу', 'За 3 с', 'За 10 с'], [0, 3, 10], 0, (i) => (i ? 'Знімок із затримкою: встигнеш стати в кадр' : 'Знімок одразу'));
  pick('#mrRow', 'miniR', ['35 м', '70 м', '150 м', '300 м'], [35, 70, 150, 300], 70, () => 'Дальність мінімапи змінено');
  pick('#dlRow', 'dayLen', DAY.map((v) => v + ' хв'), DAY, 4, (i) => 'Доба в режимі «Цикл» триває ' + DAY[i] + ' хв');
  pick('#skyRow', 'tint', TINT, [0, 1, 2, 3, 4, 5], 0, (i) => 'Небо: ' + TINT[i].toLowerCase(), env);
  pick('#acRow', 'acc', ACC_N, ACC.map((_, i) => i), 0, () => 'Колір кнопок змінено', applyView);
}

/* Дії з усіма предметами */

const mine = () => ents.filter((e) => !e.remote && !e.dead);

const free = (f) => {
  for (const e of mine()) {
    if (e === S.ctl) continue;
    for (const p of e.parts) if (p.mass > 0 && !p.frozen) f(p.body, e, p);
  }
};

// Переставляє предмет цілком: усі частини разом.
function shift(e, x, y, z) {
  const c = e.parts[0].body.position,
    d = [x - c.x, y - c.y, z - c.z];
  for (const p of e.parts) {
    const b = p.body;
    b.position.x += d[0];
    b.position.y += d[1];
    b.position.z += d[2];
    b.velocity.set(0, 0, 0);
    b.aabbNeedsUpdate = true;
    b.wakeUp();
  }
}

const power = (v) => () => {
  let n = 0;
  for (const e of mine())
    if (typeof e.on === 'boolean' && e.on !== v) {
      e.on = v;
      n++;
    }
  snd(v ? 'switchOn' : 'switchOff', { vol: 0.8 });
  toast(n ? (v ? 'Увімкнено приладів: ' : 'Вимкнено приладів: ') + n : 'Нема чого перемикати');
};

const BULK = {
  aRain() {
    let i = 1;
    for (const e of mine()) {
      if (e.glass) continue;
      e.paint = 1 + (i++ % 6);
      applyPaint(e);
    }
    snd('spray', { vol: 0.8 });
    toast('Усе різнокольорове');
  },
  aOn: power(true),
  aOff: power(false),
  aToss() {
    let n = 0;
    free((b) => {
      b.wakeUp();
      b.velocity.y = 11 + Math.random() * 4;
      b.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
      n++;
    });
    snd('push', { vol: 1 });
    closeSheets();
    if (!n) toast('Нема чого підкидати');
  },
  aGather() {
    const { o, f } = msFwd(),
      l = mine().filter((e) => e !== S.ctl && !e.plant && !e.block && e.parts.every((p) => p.mass > 0 && !p.frozen) && !e.vehicle);
    l.forEach((e, i) => {
      const a = i * 2.4,
        r = Math.sqrt(i) * 0.9;
      shift(e, o.x + f.x * 9 + Math.cos(a) * r, o.y + 2 + i * 0.35, o.z + f.z * 9 + Math.sin(a) * r);
    });
    snd('warp', { vol: 0.8 });
    closeSheets();
    toast('Зібрано перед тобою: ' + l.length);
  },
  aUnburn() {
    let n = 0;
    for (const e of mine()) {
      e.fire = 0;
      if (!e.burnt) continue;
      e.burnt = false;
      e.paint = 0;
      applyPaint(e);
      n++;
    }
    toast(n ? 'Відмито від сажі: ' + n : 'Обгорілих немає');
  },
  aAsh() {
    const l = mine().filter((e) => e.burnt);
    for (const e of l) {
      burst(e.parts[0].body.position, 4, [0x555555], { v: 1 });
      removeEnt(e);
    }
    toast(l.length ? 'Прибрано обгорілих: ' + l.length : 'Обгорілих немає');
  },
  aMix() {
    const l = mine().filter((e) => e !== S.ctl && !e.plant && !e.block && e.parts.every((p) => p.mass > 0 && !p.frozen)),
      p = l.map((e) => e.parts[0].body.position.clone());
    if (p.length < 2) return toast('Замало предметів');
    p.push(p.shift());
    l.forEach((e, i) => shift(e, p[i].x, p[i].y + 0.6, p[i].z));
    snd('warp', { vol: 0.8, rate: 1.2 });
    toast('Предмети помінялися місцями: ' + l.length);
  },
};

export function initMore() {
  for (const id in BULK) if (id !== 'aAsh') $('#' + id).onclick = BULK[id];
  twice($('#aAsh'), 'Точно прибрати?', BULK.aAsh);
  $('#coDef').onclick = () => {
    for (const k of ['bri', 'con', 'sat', 'acc', 'crossS']) delete SET[k];
    saveSet();
    applyView();
    renderMore();
    document.dispatchEvent(new Event('ranges'));
    toast('Кольори знову звичайні');
  };
  const list = [...SKILLS, ['Селфі', toggleSelfie, '`'], ['Камера навколо', toggleOrbit, ''], ['Наблизити', () => zoomHold(!S.zoom), '0']],
    pal = $('#skills');
  for (const el of [pal, $('#skRow')])
    for (const [n, f, key] of list) {
      const b = document.createElement('button');
      b.className = 'pill';
      b.textContent = n;
      if (el !== pal && key) {
        const k = document.createElement('kbd');
        k.textContent = key;
        b.append(' ', k);
      }
      b.onclick = () => {
        pal.classList.remove('on');
        closeSheets();
        f();
      };
      el.append(b);
    }
  $('#qSkill').onclick = () => pal.classList.toggle('on');
}

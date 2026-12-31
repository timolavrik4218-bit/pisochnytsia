// Готові сцени: розкладають набір предметів перед гравцем.
import { CANNON } from '../physics/cannon.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { place, sit } from '../entities/catalog.js';
import { ents, maxEnts } from '../entities/core.js';
import { DOM_STEP } from '../entities/fun.js';
import { msFwd } from '../missions/missions.js';
import { world } from '../physics/world.js';
import { ground } from '../world/terrain.js';

let put = null;

const hit = new CANNON.RaycastResult();

// Верх полігону в цій точці: плити й блоки вищі за землю, але не вищі за 3,2 м.
function floor(x, z) {
  const g = ground(x, z);
  hit.reset();
  world.raycastAll(new CANNON.Vec3(x, g + 3.2, z), new CANNON.Vec3(x, g + 0.02, z), { skipBackfaces: true }, (r) => {
    if (r.body.mass || r.body.ent || r.body.type !== 2) return;
    if (!hit.hasHit || r.hitPointWorld.y > hit.hitPointWorld.y) {
      hit.hasHit = true;
      hit.hitPointWorld.copy(r.hitPointWorld);
    }
  });
  return hit.hasHit ? hit.hitPointWorld.y : g;
}

// Кладе предмет за f метрів уперед і r праворуч; turn — поворот від погляду гравця, up — вище над землею.
function begin() {
  const { o, f, r } = msFwd(),
    yaw = S.yaw,
    ox = o.x,
    oz = o.z;
  put = (id, fw, rt, turn = 0, up = 0) => {
    if (ents.length >= maxEnts()) return null;
    const x = ox + f.x * fw + r.x * rt,
      z = oz + f.z * fw + r.z * rt,
      p = new CANNON.Vec3(x, floor(x, z) + up, z);
    S.yaw = yaw + turn;
    try {
      const e = place(id, p);
      if (!e || !e.parts) return null;
      if (!up) sit(e, p);
      return e;
    } finally {
      S.yaw = yaw;
    }
  };
}

const spin = (e, a) => e && e.parts[0].body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), a);

function dominoes() {
  let a = 0.6;
  const n = 96;
  for (let i = 0; i < n; i++) {
    const r = 1.6 + a * 0.42,
      e = put('dom' + (i % 6), 13 + Math.cos(a) * r, Math.sin(a) * r);
    if (!e) break;
    // Кісточка стоїть упоперек спіралі.
    spin(e, S.yaw - a + Math.PI / 2 + 0.42 / r);
    e.parts[0].body.sleep();
    a += DOM_STEP / r;
  }
  toast('Спіраль доміно: штовхни крайню кісточку');
}

function castle() {
  const c = 24,
    h = 7;
  for (const x of [-h, h])
    for (const z of [-h, h]) for (let i = 0; i < 3; i++) put('bigcrate', c + z, x, 0, i * 2.06);
  for (const x of [-h, h]) for (const d of [-3.6, -1.2, 1.2, 3.6]) for (let i = 0; i < 2; i++) put('bigcrate', c + d, x, 0, i * 2.06);
  for (const d of [-3.6, -1.2, 1.2, 3.6]) for (let i = 0; i < 2; i++) put('bigcrate', c + h, d, 0, i * 2.06);
  for (const d of [-4, 4]) for (let i = 0; i < 2; i++) put('bigcrate', c - h, d, 0, i * 2.06);
  put('door', c - h, 0);
  put('button', c - h - 3, 2.4);
  put('camp', c, 0);
  for (const [f, r] of [[c + 3, -3], [c + 3, 3], [c - 2, 3], [c - 2, -3]]) put('ragdoll', f, r);
  put('xbarrel', c + 2, 0);
  put('xbarrel', c + 3, 0.9);
  put('catapult', 5, -4);
  put('catapult', 5, 4);
  for (let i = 0; i < 6; i++) put('ball', 3.5, -4 + i * 1.6);
  toast('Замок: заряди катапульту або відчини браму кнопкою');
}

function track() {
  for (let i = 0; i < 9; i++) for (const r of [-4, 4]) put('cone', 8 + i * 7, r);
  put('booster', 14, 0);
  put('booster', 20, 0);
  put('ramp', 29, 0, Math.PI * 0);
  put('booster', 50, 0);
  put('ramp', 58, 0);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4 - i; k++) put('crate', 74, -1.6 + k * 1.05 + i * 0.52, 0, i * 1.03);
  put('car', 6, 0);
  put('board', 5, 6);
  put('lamp', 4, -6);
  put('lamp', 32, -7);
  put('lamp', 60, -7);
  toast('Трек: сідай у машину й тисни газ прямо');
}

function farm() {
  put('mill', 26, -8);
  for (const [f, r] of [[14, -4], [17, 3], [21, -1], [12, 5]]) put('cow', f, r);
  for (let i = 0; i < 7; i++) put('chicken', 9 + (i % 3) * 1.4, -7 + i * 0.7);
  put('dog', 7, 2);
  put('cat', 9, 6);
  put('cat', 20, 8);
  put('camp', 8, -1.5);
  put('pool', 20, 13);
  put('duck', 20, 12.4, 0, 1);
  put('duck', 20.6, 13.4, 0, 1);
  put('lamp', 11, 9);
  put('carousel', 27, 5);
  put('crate', 23, -4);
  put('barrel', 23, -3);
  toast('Ферма: погладь корову, отримаєш молоко');
}

function lab() {
  put('plateb', 8, 0);
  put('door', 11.5, 0);
  put('button', 7, 5);
  put('lamp', 8, 8);
  put('tesla', 13, 12);
  for (const [f, r] of [[11, 9], [15, 10]]) put('barrel', f, r);
  put('giver', 12, -16, -Math.PI / 2);
  put('conveyor', 12, -12.2, -Math.PI / 2);
  put('press', 6, -8);
  put('crate', 4.2, -8);
  put('shred', 12, -7.4);
  put('flamer', 18, -5);
  put('shield', 24, 4);
  put('fan', 18, 2);
  put('volcano', 38, -8);
  toast('Лабораторія: стань на плиту — усе поруч увімкнеться');
}

function party() {
  put('disco', 11, 0);
  put('piano', 8, -5);
  for (const r of [-8, 8]) put('lamp', 11, r);
  for (let i = 0; i < 6; i++) put('ragdoll', 11 + Math.sin(i) * 3.4, Math.cos(i * 1.05) * 4.2);
  put('robot', 7, 3);
  put('penguin', 8, 2);
  put('penguin', 14, 2);
  put('dog', 14, -3);
  put('cat', 9, 5);
  put('jelly', 16, 4);
  put('jelly', 16, -4);
  put('hoop', 18, 0);
  put('gift', 6, -2);
  put('gift', 6.5, 5);
  for (let i = 0; i < 6; i++) put('firework', 26, -6 + i * 2.4);
  toast('Вечірка: усі танцюють, а феєрверки чекають на «Дію»');
}

function city() {
  for (const [f, r, h] of [[18, -12, 4], [18, 12, 5], [34, -12, 6], [34, 12, 3]])
    for (let i = 0; i < h; i++) for (const a of [0, 1]) put('bigcrate', f + a * 2.05, r, 0, i * 2.06);
  for (const f of [10, 26, 42]) for (const r of [-7, 7]) put('lamp', f, r);
  put('tlight', 25, -5.2);
  put('tlight', 27, 5.2, Math.PI);
  put('bus', 14, -2.6);
  put('police', 24, 2.8, Math.PI);
  put('firetruck', 36, -2.8);
  put('car', 40, 3, Math.PI);
  put('moto', 8, 4);
  put('kart', 7, -6);
  put('sign', 9, 6.5);
  for (let i = 0; i < 6; i++) put('fence', 46, -7.5 + i * 3);
  for (let i = 0; i < 4; i++) put('ragdoll', 12 + i * 8, i % 2 ? 8.6 : -8.6);
  toast('Місто: сідай в автобус або лови порушників поліцейською машиною');
}

function park() {
  put('ferris', 26, -9);
  put('carousel', 24, 8);
  for (const r of [-3, 3]) put('swing', 14, r * 2.4);
  put('seesaw', 9, 0);
  put('slide', 13, 13);
  put('tramp', 9, -8);
  put('slots', 7, 6);
  put('punchbag', 7, -5);
  put('golf', 18, 0);
  put('confetti', 6, 3);
  put('bubbler', 6, -2);
  put('bumper', 32, 3);
  put('bumper', 34, 0);
  put('bumper', 32, -2);
  put('icecream', 5, 1);
  for (const r of [-14, 14]) put('lamp', 18, r);
  toast('Парк розваг: у колесо огляду сідай інструментом «Дія»');
}

function zoo() {
  [['bear', 14, -12], ['horse', 14, 0], ['dragon', 29, 13], ['sheep', 14, 13], ['pig', 27, 0]].forEach(([id, f, r]) => {
    for (const s of [-1, 1]) {
      put('fence', f - 4, r + s * 1.5);
      put('fence', f + 4, r + s * 1.5);
      put('fence', f + s * 1.5, r - 3.6, Math.PI / 2);
      put('fence', f + s * 1.5, r + 3.6, Math.PI / 2);
    }
    put(id, f, r);
    if (id === 'sheep' || id === 'pig') put(id, f + 1.4, r + 1);
  });
  put('pool', 37, -12);
  for (const [f, r] of [[7, -4], [8, -3]]) put('rabbit', f, r);
  put('goose', 6, 5);
  put('frog', 34, -7);
  put('aquarium', 5, -7);
  put('apple', 4.5, 2);
  put('banana', 4.5, 3);
  put('sign', 7, 0);
  toast('Зоопарк: погладь когось «Дією» або погодуй');
}

function kitchen() {
  for (const [f, r, a] of [[7, -6, 0], [7, -3.6, 0], [15, -6, 0], [15, -3.6, 0], [15, -1.2, 0], [15, 1.2, 0], [15, 3.6, 0], [15, 6, 0], [7, 6, 0], [7, 3.6, 0]]) put('glassfrost', f, r, a);
  put('fridge', 13.6, -5);
  put('washer', 13.6, -3.4);
  put('toaster', 13.4, -2);
  put('radio', 13.4, -1);
  put('tv', 13.8, 3.6, Math.PI);
  put('sofa', 9.6, 3.6);
  put('chair', 10.6, -1.4);
  put('chair', 12.4, 0.8, Math.PI);
  put('bed', 10, -4.8);
  put('clock', 13.8, 1.4);
  put('candle', 11.4, 0);
  put('aquarium', 13.4, 6);
  put('cat', 9, 1);
  // Їжа тут стоїть на підлозі, тож пилосос чекає, поки його ввімкнуть.
  const vac = put('vacuum', 8.6, -1);
  if (vac) vac.on = false;
  for (const [i, id] of ['cake', 'coffee', 'apple', 'soda', 'egg', 'melon'].entries()) put(id, 11.6, -1.5 + i * 0.6);
  toast('Дім: їж, спи, дивись телевізор. Прибере пилосос, увімкни його «Дією»');
}

function music() {
  put('piano', 9, 0);
  put('drums', 9, -4);
  put('xylo', 13, 0);
  put('bell', 12, 6);
  for (let i = 0; i < 8; i++) {
    const e = put('noteblk', 6, -4 + i * 1.15);
    if (e && e.setAux) e.setAux([[0, 2, 4, 5, 7, 9, 11, 12][i]]);
  }
  put('disco', 16, 0);
  for (let i = 0; i < 6; i++) put('chair', 4 - 0.2, -5 + i * 2);
  for (let i = 0; i < 4; i++) put('ragdoll', 17, -4 + i * 2.6);
  toast('Музичний клас: нотні блоки зліва направо — до, ре, мі…');
}

function logic() {
  put('lever', 7, -9);
  for (let i = 0; i < 3; i++) put('piston', 10, -10.5 + i * 1.6);
  put('sensor', 8, 0);
  put('tlight', 12, -1.6);
  put('door', 12, 1.6);
  put('timer', 8, 9);
  put('jumppad', 11, 8);
  put('crate', 11, 8, 0, 0.8);
  put('confetti', 12, 11);
  put('turntable', 20, -8);
  put('robot', 20, -8, 0, 0.6);
  put('conveyor', 20, 0);
  put('painter', 22, 0);
  put('crate', 18.6, 0, 0, 0.8);
  put('saw', 27, 0);
  put('plank', 28, 4);
  put('freezer', 20, 9);
  put('spikes', 27, -7);
  put('ragdoll', 27, -7, 0, 5);
  put('scale', 14, -5);
  put('copier', 14, 5);
  put('rod', 34, 0);
  toast('Полігон логіки: важіль, таймер і датчик вмикають усе, що поруч');
}

export const SCENES = [
  ['Спіраль доміно', dominoes],
  ['Замок', castle],
  ['Трек', track],
  ['Ферма', farm],
  ['Лабораторія', lab],
  ['Вечірка', party],
  ['Місто', city],
  ['Парк розваг', park],
  ['Зоопарк', zoo],
  ['Дім', kitchen],
  ['Музичний клас', music],
  ['Полігон логіки', logic],
];

export function buildScene(i) {
  if (maxEnts() - ents.length < 60) {
    toast('Замало місця для сцени. Прибери щось або збільш межу предметів');
    return false;
  }
  begin();
  // «Скасувати» прибирає всю сцену одразу.
  const grp = ++S.grpN,
    old = new Set(ents);
  SCENES[i][1]();
  for (const e of ents) if (!old.has(e)) e.grp = grp;
  put = null;
  return true;
}

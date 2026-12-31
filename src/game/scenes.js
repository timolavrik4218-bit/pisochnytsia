// Готові сцени: розкладають набір предметів перед гравцем.
import { CANNON } from '../physics/cannon.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { place, sit } from '../entities/catalog.js';
import { ents, maxEnts } from '../entities/core.js';
import { DOM_STEP } from '../entities/fun.js';
import { msFwd } from '../missions/missions.js';
import { ground } from '../world/terrain.js';

let put = null;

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
      p = new CANNON.Vec3(x, ground(x, z) + up, z);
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

export const SCENES = [
  ['Спіраль доміно', dominoes],
  ['Замок', castle],
  ['Трек', track],
  ['Ферма', farm],
  ['Лабораторія', lab],
  ['Вечірка', party],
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

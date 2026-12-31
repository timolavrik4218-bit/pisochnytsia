// Вміння гравця: стрибки в повітрі й від стін, приземлення-удар, блимання, перемотка, крила, крізь стіни, крик.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { bodiesFor, ents } from '../entities/core.js';
import { breathe } from '../entities/kit.js';
import { world } from '../physics/world.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { ground } from '../world/terrain.js';
import { boostTick, buff } from './boost.js';
import { goHome } from './home.js';
import { jumpK } from './moves.js';
import { bump } from './progress.js';
import { seatTick, seated, stand } from './seat.js';
import { setWalk, walk } from './walk.js';

const V3 = (x, y, z) => new CANNON.Vec3(x, y, z);

const need = () => {
  if (S.ctl) return toast('Спершу вийди з техніки'), false;
  if (!walk) setWalk(true);
  return !!walk;
};

const pow = (r, k, c) => {
  const p = walk.b.position;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * 6.28;
    puff(p.x, p.y - 0.2, p.z, c, 0.2, 0.6, 1, Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6);
  }
  let n = 0;
  bodiesFor((b, m, t) => {
    if (!t) return;
    const d = b.position.vsub(p),
      l = d.length();
    if (l > r) return;
    d.y = 0;
    d.normalize();
    const s = (1 - l / r) * k * Math.min(1, 40 / m + 0.15);
    b.velocity.vadd(V3(d.x * s, s * 0.6, d.z * s), b.velocity);
    b.wakeUp();
    if (t.hurt) t.hurt(4 * (1 - l / r));
    if (t.balloon) t.pop = true;
    if (t.glass) t.shatter = true;
    n++;
  });
  return n;
};

/* Удар об землю */

let slamming = false;

export function slam() {
  if (!need()) return;
  if (walk.gT > 0) return toast('Удар об землю роби в повітрі: підстрибни й натисни ще раз');
  slamming = true;
  walk.b.velocity.set(0, -38, 0);
  snd('throw', { vol: 0.9, rate: 0.6 });
}

/* Блимання: миттєво на 12 м уперед */

let blinkCd = 0;

const ray = new CANNON.RaycastResult();

export function blink() {
  if (!need() || blinkCd > 0) return;
  blinkCd = 1;
  stand(0);
  const b = walk.b,
    d = V3(-Math.sin(S.yaw) * Math.cos(S.pitch), Math.max(-0.2, Math.sin(S.pitch)), -Math.cos(S.yaw) * Math.cos(S.pitch)),
    a = V3(b.position.x, b.position.y + 0.8, b.position.z),
    g = b.collisionFilterGroup;
  d.normalize();
  ray.reset();
  b.collisionFilterGroup = 0;
  world.raycastClosest(a, a.vadd(d.scale(12.6)), { skipBackfaces: true }, ray);
  b.collisionFilterGroup = g;
  const l = ray.hasHit ? Math.max(0, ray.distance - 0.7) : 12;
  for (let i = 0; i < 14; i++) puff(b.position.x + d.x * l * (i / 14), b.position.y + 0.5 + d.y * l * (i / 14), b.position.z + d.z * l * (i / 14), 0x9a7aff, 0.18, 0.5, 0.3);
  b.position.vadd(d.scale(l), b.position);
  b.position.y = Math.max(b.position.y, ground(b.position.x, b.position.z) + 0.45);
  b.previousPosition.copy(b.position);
  b.velocity.y = Math.max(0, b.velocity.y);
  snd('warp', { vol: 0.6, rate: 1.5 });
  bump('blink');
}

/* Перемотка: назад на 5 секунд */

const trail = [];

let tt = 0,
  back = null;

export function rewind() {
  if (!need() || back || trail.length < 5) return;
  stand(0);
  back = trail.splice(0).reverse();
  snd('powerDown', { vol: 0.8, rate: 1.4 });
  bump('rewind');
}

/* Крик */

let cryCd = 0;

export function shout() {
  if (!need() || cryCd > 0) return;
  cryCd = 1.6;
  const p = walk.b.position,
    d = V3(-Math.sin(S.yaw) * Math.cos(S.pitch), Math.sin(S.pitch), -Math.cos(S.yaw) * Math.cos(S.pitch));
  snd('zombie', { vol: 1.1, rate: 1.5 });
  snd('push', { vol: 1, rate: 0.6 });
  S.shake = Math.max(S.shake, 0.15);
  for (let i = 0; i < 22; i++) puff(p.x, p.y + 0.8, p.z, 0xeef4ff, 0.16, 0.6, d.y * 18 + (Math.random() - 0.5) * 6, d.x * 18 + (Math.random() - 0.5) * 9, d.z * 18 + (Math.random() - 0.5) * 9);
  let n = 0;
  bodiesFor((b, m, t) => {
    if (!t) return;
    const q = b.position.vsub(V3(p.x, p.y + 0.8, p.z)),
      l = q.length();
    if (l > 16 || q.dot(d) < l * 0.6) return;
    const s = (1 - l / 18) * 20 * Math.min(1, 40 / m + 0.1);
    b.velocity.vadd(V3(d.x * s, d.y * s + s * 0.35, d.z * s), b.velocity);
    b.wakeUp();
    if (t.hurt || t.beast) t.stun = 3;
    if (t.balloon) t.pop = true;
    n++;
  });
  bump('shout');
}

/* Крізь стіни */

const flip = (k, say) => () => {
  SET[k] = !SET[k];
  saveSet();
  toast(say[SET[k] ? 1 : 0]);
};

export const toggleClip = () => {
  if (!need()) return;
  stand(0);
  flip('noclip', ['Стіни знову тверді', 'Проходиш крізь стіни: лети, куди дивишся'])();
  if (!SET.noclip) walk.b.position.y = Math.max(walk.b.position.y, ground(walk.b.position.x, walk.b.position.z) + 0.45);
};

export const toggleWings = flip('wings', ['Крила складено', 'Крила: стрибни з висоти й тримай «вперед», щоб планерувати']);

export const toggleHide = flip('hide', ['Тебе знову видно', 'Невидимка: зомбі, павуки й інші хижаки тебе не бачать']);

export const toggleAuto = () => {
  if (!need()) return;
  S.auto = !S.auto;
  toast(S.auto ? 'Автобіг: назад — зупинитися' : 'Автобіг вимкнено');
};

// Зріст: від ефектів і повзунка.
export const tall = () => (Number.isFinite(SET.eyeH) ? SET.eyeH : 1) * buff('tall');

let was = false,
  left = 0,
  fall = 0,
  hopHeld = false,
  solid = true,
  bobT = 0;

const br = {};

// Перед звичайною ходьбою. true — рухом цього кадру керує вміння (сидіння, перемотка, політ крізь стіни).
export function abilityIn(dt, { jx, jy, up, dn }) {
  const b = walk.b,
    v = b.velocity,
    tap = up && !was;
  was = up;
  hopHeld = hopHeld && up;
  blinkCd -= dt;
  cryCd -= dt;
  if (seatTick(dt, tap)) return true;
  if (!SET.noclip !== solid) {
    solid = !SET.noclip;
    b.collisionResponse = solid;
  }
  if (back) {
    // Три кадри запису за кадр гри: п’ять секунд минають за півтори.
    for (let i = 0; i < 2 && back.length; i++) b.position.set(...back.shift());
    v.set(0, 0, 0);
    puff(b.position.x, b.position.y + 0.5, b.position.z, 0x6affc0, 0.16, 0.4, 0);
    if (!back.length) back = null;
    return true;
  }
  tt += dt;
  if (tt > 1 / 30) {
    tt = 0;
    trail.push([b.position.x, b.position.y, b.position.z]);
    if (trail.length > 150) trail.shift();
  }
  if (SET.noclip) {
    const s = 14 * buff('speed'),
      c = Math.cos(S.pitch);
    v.set((-Math.sin(S.yaw) * c * jy + Math.cos(S.yaw) * jx) * s, (Math.sin(S.pitch) * jy + (up ? 1 : 0) - (dn ? 1 : 0)) * s - world.gravity.y * dt, (-Math.cos(S.yaw) * c * jy - Math.sin(S.yaw) * jx) * s);
    const g = ground(b.position.x, b.position.z) + 0.45;
    if (b.position.y < g) b.position.y = g;
    walk.gT = 0;
    return true;
  }
  const air = walk.gT <= 0,
    us = world.gravity.y <= 0 ? 1 : -1;
  if (!air) {
    left = SET.jumps | 0;
    if (slamming) {
      slamming = false;
      snd('hitHeavy', { vol: 1.2, rate: 0.6 });
      S.shake = Math.max(S.shake, 0.4);
      pow(7, 15, 0xc8b890);
      bump('slam');
    } else if (SET.shoes && fall * us < -5 && !up) {
      v.y = Math.min(16, -fall * us * 0.85) * us;
      walk.gT = 0;
      walk.jcd = 0.2;
      snd('spring', { vol: 0.6 });
      bump('shoes');
    }
  } else if (tap && walk.jcd <= 0.2) {
    if (SET.wjump && walk.wallT > 0) {
      v.set(walk.wall.x * 8, 7.5 * us, walk.wall.z * 8);
      walk.slip = 0.35;
      walk.jcd = 0.25;
      walk.wallT = 0;
      hopHeld = true;
      snd('jump', { vol: 0.6, rate: 1.2 });
      bump('wjump');
    } else if (left > 0) {
      left--;
      v.y = 6.8 * us * Math.sqrt(jumpK());
      walk.jcd = 0.2;
      hopHeld = true;
      snd('jump', { vol: 0.5, rate: 1.3 });
      for (let i = 0; i < 7; i++) puff(b.position.x, b.position.y - 0.3, b.position.z, 0xe8eef6, 0.13, 0.4, -1, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
      bump('hop');
    }
  }
  fall = v.y;
  // Крила: швидкість падіння переходить у політ уперед.
  if (SET.wings && air && jy > 0 && !up && v.y * us < 0.5 && !slamming && us > 0) {
    const sp = Math.min(30, Math.max(9, Math.hypot(v.x, v.z)) + (-S.pitch * 9 - 0.6) * dt),
      k = Math.min(1, dt * 4);
    v.x += (-Math.sin(S.yaw) * sp - v.x) * k;
    v.z += (-Math.cos(S.yaw) * sp - v.z) * k;
    v.y += (Math.min(1.5, S.pitch * sp * 0.55) - 1.4 - v.y) * k - world.gravity.y * dt;
    walk.slip = 0.1;
    hold('wings', 'wind', { vol: Math.min(0.5, sp / 50), rate: 1.2 });
    bump('glide', sp * dt);
    if (Math.random() < 0.4) for (const s of [-1.1, 1.1]) puff(b.position.x + Math.cos(S.yaw) * s, b.position.y + 0.7, b.position.z - Math.sin(S.yaw) * s, 0xffffff, 0.06, 0.5);
  }
  return false;
}

// Доки тримаєш кнопку після стрибка в повітрі, джетпак не вмикається.
export const jetFree = () => !hopHeld;

// Після ходьби: подих, похитування камери.
export function abilityOut(dt) {
  boostTick(dt);
  if (S.ctl) return;
  for (const [k, kind] of [['fire', 'fire'], ['frost', 'ice']])
    if (buff(k, 0)) {
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      breathe(br, dt, { x: cam.position.x + d.x * 0.7, y: cam.position.y - 0.25 + d.y * 0.7, z: cam.position.z + d.z * 0.7 }, d, 9, kind, S.grab && S.grab.ent);
      hold('breath', kind === 'fire' ? 'fire' : 'wind', { vol: 0.7, rate: 1.3 });
    }
  if (!walk || seated()) return;
  const v = walk.b.velocity,
    s = Math.hypot(v.x, v.z);
  if (SET.bob && walk.gT > 0 && s > 1) {
    bobT += dt * Math.min(14, 4 + s * 1.1);
    cam.position.y += Math.sin(bobT) * 0.055;
    cam.position.x += Math.cos(S.yaw) * Math.cos(bobT / 2) * 0.035;
    cam.position.z -= Math.sin(S.yaw) * Math.cos(bobT / 2) * 0.035;
  }
}

export function abilityOff() {
  stand(0);
  S.auto = false;
  slamming = false;
  back = null;
}

export const SKILLS = [
  ['Блимання', blink, 'Y'],
  ['Удар об землю', slam, ','],
  ['Крик', shout, '.'],
  ['Перемотка', rewind, 'U'],
  ['Додому', goHome, 'Home'],
  ['Автобіг', toggleAuto, 'Caps'],
  ['Крила', toggleWings, ''],
  ['Крізь стіни', toggleClip, ''],
  ['Невидимка', toggleHide, ''],
];

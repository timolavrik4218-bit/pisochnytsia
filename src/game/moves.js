// Рух пішки: ривок, лазіння, парашут, гак, вигляд збоку.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { mesh } from '../entities/core.js';
import { MP, mkAvatar } from '../multiplayer/room.js';
import { world } from '../physics/world.js';
import { std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam, scene } from '../render/renderer.js';
import { ground } from '../world/terrain.js';
import { buff } from './boost.js';
import { best, bump } from './progress.js';
import { tall } from './abilities.js';
import { setWalk, walk } from './walk.js';

const num = (v, lo, hi, d) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

// Значення повзунків, без тимчасових ефектів.
export const jumpSet = () => num(SET.jumpK, 0.5, 10, 1);

export const walkSet = () => num(SET.walkK, 0.5, 5, 1);

export const jumpK = () => jumpSet() * buff('jump');

export const walkK = () => walkSet() * buff('speed') * buff('slow');

/* Ривок */

let want = false,
  dashCd = 0;

export function dash() {
  if (!walk) {
    toast('Ривок працює пішки: спершу ввімкни «Ходьба»');
    return;
  }
  want = true;
}

/* Парашут */

let chute = null;

function canopy() {
  const g = new THREE.Group(),
    geo = new THREE.SphereGeometry(2.2, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.42),
    c = [0xff7a1a, 0xffffff].map((x) => new THREE.Color(x)),
    n = geo.toNonIndexed(),
    a = n.attributes.position,
    col = [];
  for (let i = 0; i < a.count; i += 3) {
    const w = Math.atan2(a.getZ(i) + a.getZ(i + 1) + a.getZ(i + 2), a.getX(i) + a.getX(i + 1) + a.getX(i + 2)),
      q = c[Math.floor(((w + Math.PI) / (Math.PI * 2)) * 8) % 2];
    for (let k = 0; k < 3; k++) col.push(q.r, q.g, q.b);
  }
  n.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const dome = mesh(n, std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
  dome.position.y = 2.4;
  g.add(dome);
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const w = (i / 8) * Math.PI * 2;
    pts.push(0, -0.2, 0, Math.cos(w) * 2.12, 2.95, Math.sin(w) * 2.12);
  }
  const l = new THREE.BufferGeometry();
  l.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: 0xeeeeee })));
  return g;
}

export const chuteOpen = () => !!chute && chute.visible;

function setChute(on) {
  if (on && !chute) {
    chute = canopy();
    chute.visible = false;
    scene.add(chute);
  }
  if (!chute || chute.visible === on) return;
  chute.visible = on;
  snd(on ? 'throw' : 'close', { vol: 0.7, rate: 0.7 });
  if (on) bump('para');
}

export function chuteKey() {
  if (chuteOpen()) {
    setChute(false);
    return;
  }
  if (!walk || walk.gT > 0) {
    toast(walk ? 'Парашут розкривається лише в повітрі' : 'Парашут працює пішки: спершу ввімкни «Ходьба»');
    return;
  }
  setChute(true);
}

/* Гак */

const lineG = new THREE.BufferGeometry();
lineG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
const line = new THREE.Line(lineG, new THREE.LineBasicMaterial({ color: 0xffd08a }));
line.frustumCulled = false;
line.visible = false;
scene.add(line);

let hook = null;

export function hookOff() {
  hook = null;
  line.visible = false;
}

export function hookTo(h) {
  if (hook) {
    hookOff();
    return;
  }
  if (!h.point || h.distance > 90) {
    toast('Гак дістає на 90 м: наведи на стіну, дерево чи предмет');
    return;
  }
  if (!walk) setWalk(true);
  if (!walk) return;
  const part = h.ent && h.ent.parts[h.part],
    b = part && part.body;
  hook = {
    p: new CANNON.Vec3(h.point.x, h.point.y, h.point.z),
    n: h.normal,
    ent: h.ent,
    b,
    lp: b ? b.pointToLocalFrame(new CANNON.Vec3(h.point.x, h.point.y, h.point.z)) : null,
    // Легкий предмет летить до гравця, важкий і стіна тягнуть гравця до себе.
    pull: !!(b && part.mass > 0 && part.mass < 45 && !part.frozen),
    t: 0,
  };
  walk.gT = 0;
  bump('hook');
  snd('grab', { vol: 0.8, rate: 1.3 });
}

function hookTick(dt) {
  if (!hook) return;
  if (!walk || (hook.ent && hook.ent.dead)) {
    hookOff();
    return;
  }
  const me = walk.b,
    p = hook.b ? hook.b.pointToWorldFrame(hook.lp) : hook.p,
    at = new CANNON.Vec3(me.position.x, me.position.y + 0.7, me.position.z),
    d = p.vsub(at),
    l = d.length();
  hook.t += dt;
  if (l < 1.7 || hook.t > 9) {
    // Долетів: підскакуємо, щоб вилізти на край.
    if (!hook.pull && l < 1.7) me.velocity.y = Math.max(me.velocity.y, 5.5);
    hookOff();
    return;
  }
  d.scale(1 / l, d);
  if (hook.pull) {
    const v = hook.b.velocity,
      k = Math.min(1, dt * 7);
    v.x += (d.x * -20 - v.x) * k;
    v.y += (d.y * -20 + 1.5 - v.y) * k;
    v.z += (d.z * -20 - v.z) * k;
    hook.b.wakeUp();
  } else {
    const v = me.velocity,
      s = Math.min(26, 10 + hook.t * 30),
      k = Math.min(1, dt * 6);
    v.x += (d.x * s - v.x) * k;
    v.y += (d.y * s - v.y) * k - world.gravity.y * dt * 0.8;
    v.z += (d.z * s - v.z) * k;
    walk.slip = 0.15;
    walk.gT = 0;
  }
  const a = lineG.attributes.position;
  a.setXYZ(0, at.x + Math.cos(S.yaw) * 0.25, at.y + 0.1, at.z - Math.sin(S.yaw) * 0.25);
  a.setXYZ(1, p.x, p.y, p.z);
  a.needsUpdate = true;
  line.visible = true;
  hold('hook', 'jet', { at, vol: 0.15, rate: 1.7 });
}

/* Щокадру, після звичайної ходьби */

let was = null;

export function movesTick(dt, { jx, jy, up }) {
  if (walk.slip > 0) walk.slip -= dt;
  const b = walk.b,
    v = b.velocity,
    us = world.gravity.y <= 0 ? 1 : -1;
  dashCd -= dt;
  if (want && dashCd <= 0 && !(walk.frozenT > 0)) {
    dashCd = 0.7;
    const still = Math.hypot(jx, jy) < 0.2,
      f = still ? 1 : jy,
      r = still ? 0 : jx,
      n = Math.hypot(f, r),
      dx = (-Math.sin(S.yaw) * f + Math.cos(S.yaw) * r) / n,
      dz = (-Math.cos(S.yaw) * f - Math.sin(S.yaw) * r) / n,
      s = 21 * Math.max(1, Math.sqrt(walkK()));
    v.x = dx * s;
    v.z = dz * s;
    if (v.y * us < 1.5) v.y = 1.5 * us;
    walk.slip = 0.24;
    snd('push', { vol: 0.6, rate: 1.2 });
    bump('dash');
    for (let i = 0; i < 9; i++) puff(b.position.x, b.position.y + Math.random() * 1.2 - 0.2, b.position.z, 0xdfe6ee, 0.14, 0.4, 0, -dx * 4 + Math.random() * 2 - 1, -dz * 4 + Math.random() * 2 - 1);
  }
  want = false;
  // Лазіння: іде впритул до стіни — лізе вгору, назад — униз, стоїть — тримається.
  if (walk.wallT > 0) walk.wallT -= dt;
  if (SET.climb && walk.wallT > 0 && !walk.gTnow && us > 0) {
    const w = walk.wall,
      go = (-Math.sin(S.yaw) * jy + Math.cos(S.yaw) * jx) * w.x + (-Math.cos(S.yaw) * jy - Math.sin(S.yaw) * jx) * w.z;
    if (go < -0.25) {
      v.y = Math.max(v.y, 4);
      walk.gT = 0;
      bump('climb', 4 * dt);
    } else if (walk.gT <= 0 && !up) v.y = go > 0.25 ? Math.min(v.y, -2) : Math.max(v.y, -0.4);
  }
  // Парашут
  if (SET.para && !chuteOpen() && walk.gT <= 0 && v.y * us < -17 && !hook && b.position.y - ground(b.position.x, b.position.z) > 7) setChute(true);
  if (chuteOpen()) {
    if (walk.gT > 0 || hook || up || walk.slip > 0) setChute(false);
    else {
      const k = Math.min(1, dt * 5);
      if (v.y * us < -3.4) v.y += (-3.4 * us - v.y) * k;
      const tx = (-Math.sin(S.yaw) * jy + Math.cos(S.yaw) * jx) * 9,
        tz = (-Math.cos(S.yaw) * jy - Math.sin(S.yaw) * jx) * 9;
      v.x += (tx - v.x) * Math.min(1, dt * 1.6);
      v.z += (tz - v.z) * Math.min(1, dt * 1.6);
      chute.position.set(b.position.x, b.position.y + 0.9, b.position.z);
      chute.rotation.set(jy * 0.12, S.yaw, -jx * 0.12, 'YXZ');
    }
  }
  hookTick(dt);
  // Статистика
  if (was) {
    const d = Math.hypot(b.position.x - was[0], b.position.z - was[1]);
    if (d < 3 && walk.gT > 0) bump('walk', d);
  }
  was = [b.position.x, b.position.z];
  best('fast', Math.hypot(v.x, v.y, v.z) * 3.6);
  best('high', b.position.y - ground(b.position.x, b.position.z));
}

// Стіна, до якої гравець торкається (рахує цикл за контактами).
export function touchWall(n) {
  walk.wallT = 0.12;
  walk.wall = n;
}

export function movesOff() {
  if (hook) hookOff();
  if (chuteOpen()) setChute(false);
  was = null;
}

/* Вигляд збоку: камера відходить лише на час малювання, тож прицілюється все так само з очей */

let av = null,
  dist = 0,
  turnA = 0,
  aim = 20,
  step = 0,
  lastAt = null;

const eye = new THREE.Vector3(),
  rot = new THREE.Quaternion(),
  ray = new CANNON.RaycastResult();

export const setAim = (d) => (aim += (Math.max(3, Math.min(80, d || 40)) - aim) * 0.6);

export function toggleThird() {
  SET.third = !SET.third;
  saveSet();
  toast(SET.third ? 'Вигляд збоку' + (walk ? '' : ': видно, коли йдеш пішки') : 'Вигляд з очей');
}

export function thirdIn(dt) {
  const own = S.selfie || S.orbit;
  if ((!SET.third && !own) || !walk || S.ctl) {
    if (av) av.g.visible = false;
    dist = 0;
    return false;
  }
  const col = MP.col || '#ff7a1a';
  if (!av || av.own !== col) {
    if (av) scene.remove(av.g);
    av = mkAvatar(col, '');
    av.own = col;
    av.g.children.forEach((o) => o.isSprite && (o.visible = false));
  }
  const b = walk.b,
    us = world.gravity.y <= 0 ? 1 : -1;
  av.g.visible = true;
  av.g.scale.setScalar(tall());
  av.g.position.set(b.position.x, b.position.y - 0.4 * us, b.position.z);
  av.g.rotation.set(0, S.yaw, us > 0 ? 0 : Math.PI);
  const at = av.g.position,
    sp = lastAt ? Math.min(12, Math.hypot(at.x - lastAt.x, at.z - lastAt.z) / Math.max(dt, 0.004)) : 0;
  lastAt = at.clone();
  step += sp * dt * 2.6;
  const [, hd, l1, l2, a1, a2] = av.g.children,
    air = walk.gT <= 0,
    w = air ? 0.35 : Math.sin(step) * Math.min(0.8, sp * 0.13);
  hd.rotation.x = S.pitch * 0.7;
  l1.rotation.x = w;
  l2.rotation.x = -w;
  a1.rotation.x = air && !chuteOpen() ? -0.5 : chuteOpen() ? 2.8 : -w;
  a2.rotation.x = chuteOpen() ? 2.8 : S.pitch * 0.8 + 1.2;
  eye.copy(cam.position);
  rot.copy(cam.quaternion);
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(rot),
    r = new THREE.Vector3(1, 0, 0).applyQuaternion(rot),
    to = eye.clone().addScaledVector(f, -4.3).addScaledVector(r, 1.05);
  to.y += 0.35 * us;
  if (S.selfie) to.copy(eye).addScaledVector(f, 2.6);
  else if (S.orbit) {
    turnA += dt * 0.6;
    to.set(eye.x + Math.cos(turnA) * 6, eye.y + 1.6, eye.z + Math.sin(turnA) * 6);
  }
  // Стіна за спиною підсуває камеру ближче.
  ray.reset();
  const g = b.collisionFilterGroup;
  b.collisionFilterGroup = 0;
  world.raycastClosest(new CANNON.Vec3(eye.x, eye.y, eye.z), new CANNON.Vec3(to.x, to.y, to.z), { skipBackfaces: true }, ray);
  b.collisionFilterGroup = g;
  const free = ray.hasHit ? Math.max(0.12, ray.distance / eye.distanceTo(to) - 0.08) : 1;
  dist = free < dist ? free : dist + (free - dist) * Math.min(1, dt * 7);
  cam.position.lerpVectors(eye, to, dist);
  cam.position.y = Math.max(cam.position.y, ground(cam.position.x, cam.position.z) + 0.3);
  if (dist < 0.25) av.g.visible = false;
  if (own) cam.lookAt(eye.x, eye.y - 0.35 * us, eye.z);
  else cam.lookAt(eye.x + f.x * aim, eye.y + f.y * aim, eye.z + f.z * aim);
  cam.updateMatrixWorld();
  return true;
}

export function thirdOut() {
  cam.position.copy(eye);
  cam.quaternion.copy(rot);
  cam.updateMatrixWorld();
}

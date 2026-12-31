// Ховерборд і літаюча тарілка.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { addPart, bodiesFor, mesh, mkEnt } from '../entities/core.js';
import { block, orb, tube, vbox } from '../entities/fun.js';
import { explode } from '../game/explosions.js';
import { best, bump } from '../game/progress.js';
import { UP, world } from '../physics/world.js';
import { bolt } from '../render/bolt.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { ground } from '../world/terrain.js';
import { joy, keys } from '../ui/input.js';
import { control, exitCtl } from './control.js';

const from = new CANNON.Vec3(),
  to = new CANNON.Vec3(),
  ray = new CANNON.RaycastResult();

// Висота опори під точкою: земля або те, що на ній стоїть.
function floorAt(b, deep) {
  let y = ground(b.position.x, b.position.z);
  from.set(b.position.x, b.position.y - 0.25, b.position.z);
  to.set(b.position.x, b.position.y - deep, b.position.z);
  ray.reset();
  const g = b.collisionFilterGroup;
  b.collisionFilterGroup = 0;
  world.raycastClosest(from, to, { skipBackfaces: true }, ray);
  b.collisionFilterGroup = g;
  if (ray.hasHit && ray.body !== b) y = Math.max(y, ray.hitPointWorld.y);
  return y;
}

/* Ховерборд */

function rider() {
  const g = new THREE.Group();
  g.add(block(0.24, 0.52, 0.42, MT.coat, 0, 1.05, 0), block(0.26, 0.26, 0.26, MT.skin, 0, 1.46, 0), block(0.28, 0.12, 0.28, MT.mobil, 0, 1.6, 0));
  for (const s of [-1, 1]) {
    const l = block(0.15, 0.7, 0.15, MT.jeans, 0, 0.45, s * 0.2),
      a = block(0.1, 0.1, 0.5, MT.coat, 0, 1.16, s * 0.42);
    l.rotation.x = s * -0.22;
    a.rotation.x = s * 0.25;
    g.add(l, a);
  }
  g.visible = false;
  g.traverse((o) => (o.userData.noPaint = true));
  return g;
}

export function boardVis() {
  const g = new THREE.Group();
  g.add(block(0.46, 0.07, 1.2, MT.mobil), block(0.4, 0.02, 0.5, MT.dark, 0, 0.045, 0));
  for (const s of [-1, 1]) {
    const n = tube(0.23, 0.23, 0.07, MT.mobil, 0, 0, s * 0.6),
      f = tube(0.15, 0.12, 0.08, MT.cyan, 0, -0.06, s * 0.45);
    g.add(n, f);
  }
  return g;
}

export function board(p) {
  const e = mkEnt('Ховерборд', { yaw: S.yaw, vehicle: true, camDist: 5, camH: 2 }),
    g = boardVis(),
    man = rider(),
    b = new CANNON.Body({ mass: 12, angularDamping: 0.6 });
  man.rotation.y = 0;
  man.position.y = 0.02;
  g.add(man);
  vbox(b, 0.46, 0.14, 1.5);
  b.position.set(p.x, p.y + 0.7, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  let t = 0,
    jump = 0,
    lean = 0;
  e.aux = () => [S.ctl === e ? 1 : 0];
  e.setAux = (a) => (man.visible = !!a[0]);
  e.use = () => control(e);
  e.ctlHint = 'Ховерборд: джойстик — газ і віражі, свайп — поворот, ▲ — стрибок.';
  e.engF = () => [150 + b.velocity.length() * 7, 0.03];
  e.modeText = () => 'Ховерборд · ' + Math.round(Math.hypot(b.velocity.x, b.velocity.z) * 3.6) + ' км/год';
  e.buttons = [
    ['Стрибок', () => (jump = 1), true],
    [
      'Прискорення',
      () => {
        const s = Math.sin(e.yaw),
          c = Math.cos(e.yaw);
        b.velocity.x -= s * 16;
        b.velocity.z -= c * 16;
        snd('nitro', { vol: 0.7 });
      },
    ],
    [
      'Сальто',
      () => {
        t = 0.8;
        b.velocity.y += 7;
        snd('jump', { vol: 0.6 });
        bump('flip');
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    const mine = S.ctl === e,
      v = b.velocity,
      gap = b.position.y - floorAt(b, 3);
    man.visible = mine;
    const near = gap < 1.7;
    if (near) {
      // Пружина на висоті 0,65 м.
      v.y += ((0.65 - gap) * 60 - v.y * 6) * dt - world.gravity.y * dt;
      if (Math.random() < dt * (mine ? 14 : 4)) puff(b.position.x + (Math.random() - 0.5) * 0.4, b.position.y - 0.12, b.position.z + (Math.random() - 0.5) * 0.4, 0x5ad1ff, 0.06, 0.3, -1.6);
    }
    let jx = 0,
      jy = 0;
    if (mine) {
      jx = joy.x;
      jy = joy.y;
      e.yaw -= jx * dt * 1.5;
      if ((keys.up || jump) && near && v.y < 3) {
        v.y = 7.5;
        snd('jump', { vol: 0.4, gap: 300 });
      }
      best('board', Math.hypot(v.x, v.z) * 3.6);
    }
    jump = 0;
    const s = Math.sin(e.yaw),
      c = Math.cos(e.yaw),
      k = Math.min(1, dt * (mine ? 1.7 : 2.5));
    v.x += (-s * jy * 19 - v.x) * k;
    v.z += (-c * jy * 19 - v.z) * k;
    lean += (jx - lean) * Math.min(1, dt * 7);
    t = Math.max(0, t - dt);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-jy * 0.12 + (t > 0 ? (1 - t / 0.8) * Math.PI * 2 : 0), e.yaw, -lean * 0.4, 'YXZ'));
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
    b.wakeUp();
  };
  return e;
}

/* Літаюча тарілка */

const BEAM = 14;

export function ufoVis() {
  const g = new THREE.Group(),
    hull = orb(1.7, MT.steel);
  hull.scale.y = 0.24;
  const dome = orb(0.75, MT.glass2, 0, 0.3, 0),
    al = new THREE.Group();
  al.add(orb(0.2, MT.slime, 0, 0.62, 0), block(0.2, 0.3, 0.16, MT.slime, 0, 0.36, 0));
  for (const x of [-0.08, 0.08]) al.add(orb(0.055, MT.black, x, 0.66, -0.16));
  g.add(hull, al, dome, tube(0.55, 0.75, 0.16, MT.carbon, 0, -0.38, 0));
  const ls = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2,
      m = new THREE.MeshBasicMaterial({ color: 0x5aff9a });
    g.add(orb(0.08, m, Math.cos(a) * 1.5, -0.12, Math.sin(a) * 1.5));
    ls.push(m);
  }
  g.userData.ls = ls;
  return g;
}

export function ufo(p) {
  const e = mkEnt('Літаюча тарілка', { yaw: S.yaw, rev: false, vehicle: true, camDist: 9, camH: 3 }),
    g = ufoVis(),
    b = new CANNON.Body({ mass: 90, angularDamping: 0.6 }),
    cone = mesh(new THREE.CylinderGeometry(0.6, 2.6, BEAM, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  cone.position.y = -BEAM / 2 - 0.4;
  cone.raycast = () => {};
  const q = new CANNON.Quaternion();
  q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
  b.addShape(new CANNON.Cylinder(1.7, 1.7, 0.4, 14), new CANNON.Vec3(), q);
  b.addShape(new CANNON.Sphere(0.7), new CANNON.Vec3(0, 0.35, 0));
  b.position.set(p.x, p.y + 0.55, p.z);
  g.add(cone);
  addPart(e, g, b);
  cone.castShadow = cone.receiveShadow = false;
  let t = 0,
    cd = 0,
    tilt = [0, 0];
  e.use = () => control(e);
  e.ctlHint = 'Тарілка: джойстик — політ, свайп — поворот, ▲▼ — висота. Промінь піднімає все, що під тобою.';
  e.engF = () => [140 + b.velocity.length() * 5, 0.03];
  e.modeText = () => 'Тарілка · висота ' + Math.max(0, b.position.y - ground(b.position.x, b.position.z)).toFixed(0) + ' м · ' + Math.round(b.velocity.length() * 3.6) + ' км/год';
  e.buttons = [
    [
      'Промінь',
      () => {
        e.rev = !e.rev;
        toast(e.rev ? 'Промінь тягне все вгору' : 'Промінь вимкнено');
      },
      true,
    ],
    [
      'Розряд',
      () => {
        if (cd > 0) return;
        cd = 0.8;
        const y = ground(b.position.x, b.position.z),
          s = Math.sin(e.yaw),
          c = Math.cos(e.yaw),
          h = Math.min(60, b.position.y - y) * 0.6,
          at = { x: b.position.x - s * h, z: b.position.z - c * h };
        at.y = ground(at.x, at.z) + 0.3;
        bolt(b.position, at, { col: 0x5aff9a, w: 0.1, life: 0.25 });
        snd('zap', { at: b.position, vol: 1, far: 80 });
        explode(new CANNON.Vec3(at.x, at.y, at.z), 0.8);
      },
      true,
    ],
    [
      'Ривок',
      () => {
        b.velocity.x -= Math.sin(e.yaw) * 45;
        b.velocity.z -= Math.cos(e.yaw) * 45;
        snd('warp', { vol: 0.7 });
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    g.userData.ls.forEach((m, i) => m.color.setHex(((t * 9) | 0) % 5 === i % 5 ? 0xffffff : e.rev ? 0x5aff9a : 0x2a8a5a));
    cone.visible = e.rev;
    cone.material.opacity = 0.16 + Math.sin(t * 9) * 0.05;
    if (e.rev) {
      hold('beam', 'field', { at: b.position, vol: 0.6, rate: 1.3, far: 40 });
      let any = false;
      bodiesFor((o, m, x) => {
        if (x === e) return;
        const dx = b.position.x - o.position.x,
          dz = b.position.z - o.position.z,
          d = b.position.y - o.position.y,
          r = 0.8 + Math.max(0, d) * 0.16;
        if (d < 0.6 || d > BEAM + 1 || Math.hypot(dx, dz) > r) return;
        const k = Math.min(1, dt * 5) * Math.min(1, 900 / m),
          v = o.velocity;
        v.x += (b.velocity.x + dx * 3 - v.x) * k;
        v.z += (b.velocity.z + dz * 3 - v.z) * k;
        v.y += (b.velocity.y + Math.max(-2, Math.min(5, (d - 2.2) * 1.6)) - v.y) * k - world.gravity.y * dt * Math.min(1, 900 / m);
        o.wakeUp();
        any = true;
      });
      if (any && S.ctl === e) bump('beam', dt);
      if (Math.random() < dt * 14) {
        const a = Math.random() * 6.28,
          r = Math.random() * 1.6;
        puff(b.position.x + Math.cos(a) * r, b.position.y - 3 - Math.random() * 8, b.position.z + Math.sin(a) * r, 0x9dffc4, 0.07, 1, 4);
      }
    }
    if (e.remote) return;
    const mine = S.ctl === e,
      v = b.velocity,
      y = ground(b.position.x, b.position.z);
    // Порожня тарілка плавно сідає.
    if (!mine) {
      if (e.rev) e.rev = false;
      if (b.position.y - y < 1.2) return;
      v.x *= 1 - Math.min(1, dt * 2);
      v.z *= 1 - Math.min(1, dt * 2);
      v.y += (-3 - v.y) * Math.min(1, dt * 3) - world.gravity.y * dt;
    } else {
      const s = Math.sin(e.yaw),
        c = Math.cos(e.yaw),
        up = (keys.up ? 1 : 0) - (keys.dn ? 1 : 0),
        k = Math.min(1, dt * 2.6);
      v.x += ((-s * joy.y + c * joy.x) * 26 - v.x) * k;
      v.z += ((-c * joy.y - s * joy.x) * 26 - v.z) * k;
      v.y += (up * 13 - v.y) * Math.min(1, dt * 5) - world.gravity.y * dt;
      if (b.position.y > 240 && v.y > 0) v.y = 0;
    }
    tilt = [tilt[0] + ((mine ? joy.y : 0) - tilt[0]) * Math.min(1, dt * 4), tilt[1] + ((mine ? joy.x : 0) - tilt[1]) * Math.min(1, dt * 4)];
    const w = new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt[0] * 0.28, e.yaw, -tilt[1] * 0.28, 'YXZ'));
    b.quaternion.set(w.x, w.y, w.z, w.w);
    b.angularVelocity.set(0, 0, 0);
    b.wakeUp();
  };
  return e;
}

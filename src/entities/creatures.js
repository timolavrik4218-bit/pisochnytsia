// Кіт, корова, зомбі.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { buff } from '../game/boost.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { MC, UP, world } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { holdSlope } from '../world/terrain.js';
import { addPart, ents, mkEnt } from './core.js';
import { block, orb, tube, vbox } from './fun.js';
import { addScore } from './sport.js';

Object.assign(MT, {
  cat: std({ color: 0x5f626b, roughness: 0.9 }),
  catL: std({ color: 0xb5b0a4, roughness: 0.9 }),
  cowW: std({ color: 0xc4bdb0, roughness: 0.9 }),
  cowB: std({ color: 0x2b2624, roughness: 0.9 }),
  pink: std({ color: 0xc77470, roughness: 0.8 }),
  zskin: std({ color: 0x4b7038, roughness: 0.9 }),
  zshirt: std({ color: 0x26404f, roughness: 0.95 }),
  zpants: std({ color: 0x2a2430, roughness: 0.95 }),
});

export function legs(g, w, h, m, list) {
  const out = [];
  for (const [x, y, z] of list) {
    const q = new THREE.Group();
    q.position.set(x, y, z);
    q.add(block(w, h, w, m, 0, -h / 2, 0));
    g.add(q);
    out.push(q);
  }
  return (g.userData.legs = out);
}

export const stride = (ls, t, k) => ls.forEach((l, i) => (l.rotation.x = Math.sin(t * 11 + (i === 1 || i === 2 ? Math.PI : 0)) * Math.min(0.7, k * 0.16)));

export function body(p, mass, half, y) {
  const b = new CANNON.Body({ mass, material: MC, linearDamping: 0.05 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(...half)), new CANNON.Vec3(0, y, 0));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.position.set(p.x, p.y + half[1] - y + 0.03, p.z);
  return b;
}

// Іде до точки (dx, dz) зі швидкістю s; dir === null — стоїть.
export function go(b, dx, dz, s, dt) {
  const d = Math.hypot(dx, dz) || 1,
    v = b.velocity,
    k = Math.min(1, dt * 9),
    e = b.ent;
  // Приголомшені й приспані стоять на місці.
  if (e && e.stun > 0) e.stun -= dt;
  if (SET.calm || (e && e.stun > 0)) s = 0;
  v.x += ((dx / d) * s - v.x) * k;
  v.z += ((dz / d) * s - v.z) * k;
  holdSlope(b, -world.gravity.y, dt);
  if (s > 0.1) b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
}

const FAR = { x: 1e5, y: 0, z: 1e5 };

// Невидимку ніхто не бачить.
export const me = () => (SET.hide || buff('hide', 0) || S.hidden > performance.now() ? FAR : walk ? walk.b.position : cam.position);

/* Кіт */

export function catVis() {
  const g = new THREE.Group();
  g.add(block(0.22, 0.22, 0.52, MT.cat), block(0.14, 0.06, 0.4, MT.catL, 0, -0.1, 0), block(0.24, 0.21, 0.2, MT.cat, 0, 0.18, -0.32), block(0.12, 0.08, 0.05, MT.catL, 0, 0.13, -0.43), block(0.035, 0.03, 0.02, MT.pink, 0, 0.16, -0.46));
  for (const x of [-0.075, 0.075]) {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), MT.cat);
    e.position.set(x, 0.33, -0.31);
    g.add(e, block(0.04, 0.045, 0.015, MT.arrow, x * 0.9, 0.21, -0.425));
  }
  const tl = new THREE.Group();
  tl.position.set(0, 0.08, 0.26);
  const t = block(0.05, 0.05, 0.42, MT.cat, 0, 0, 0.2);
  tl.add(t);
  tl.rotation.x = -0.9;
  g.add(tl);
  g.userData.tail = tl;
  legs(g, 0.065, 0.22, MT.cat, [[-0.075, -0.08, -0.19], [0.075, -0.08, -0.19], [-0.075, -0.08, 0.19], [0.075, -0.08, 0.19]]);
  return g;
}

export function cat(p) {
  const e = mkEnt('Кіт'),
    b = body(p, 5, [0.12, 0.2, 0.28], -0.09),
    g = catVis();
  addPart(e, g, b);
  let t = 0,
    w = 0,
    dx = 0,
    dz = 1,
    sp = 0,
    say = 4 + Math.random() * 8;
  e.use = () => {
    snd('cat', { at: b.position, vol: 0.9, gap: 250 });
    if (b.velocity.y < 1) b.velocity.y += 4;
    toast('Мяу!');
    bump('pet');
  };
  e.tick = (dt) => {
    t += dt;
    w -= dt;
    say -= dt;
    if (say < 0) {
      say = 9 + Math.random() * 12;
      snd('cat', { at: b.position, vol: 0.5, far: 25 });
    }
    // Від собаки тікає, за курчам крадеться, решту часу гуляє сам по собі.
    let foe = null,
      prey = null,
      best = 9;
    for (const o of ents) {
      if (o.kind !== 'Собака' && o.kind !== 'Курча' && o.kind !== 'Зомбі') continue;
      const d = o.parts[0].body.position.distanceTo(b.position);
      if (d < best) {
        best = d;
        foe = o.kind === 'Курча' ? foe : o;
        prey = o.kind === 'Курча' ? o : prey;
      }
    }
    if (foe) {
      const q = foe.parts[0].body.position;
      dx = b.position.x - q.x;
      dz = b.position.z - q.z;
      sp = 7;
      w = 0.4;
    } else if (prey) {
      const q = prey.parts[0].body.position;
      dx = q.x - b.position.x;
      dz = q.z - b.position.z;
      sp = best > 1.1 ? 2.6 : 0;
      w = 0.3;
    } else if (w <= 0) {
      w = 1.2 + Math.random() * 3;
      const q = me(),
        far = Math.hypot(q.x - b.position.x, q.z - b.position.z),
        a = Math.random() * 6.28;
      dx = far > 9 && far < 60 ? q.x - b.position.x : Math.cos(a);
      dz = far > 9 && far < 60 ? q.z - b.position.z : Math.sin(a);
      sp = Math.random() < 0.45 ? 0 : 1.8;
    }
    go(b, dx, dz, sp, dt);
    stride(g.userData.legs, t * 1.4, Math.hypot(b.velocity.x, b.velocity.z) * 1.5);
    g.userData.tail.rotation.y = Math.sin(t * 2.3) * 0.5;
  };
  return e;
}

/* Корова */

export function cowVis() {
  const g = new THREE.Group();
  g.add(block(0.72, 0.72, 1.5, MT.cowW), block(0.74, 0.4, 0.5, MT.cowB, 0, 0.18, 0.2), block(0.3, 0.74, 0.36, MT.cowB, 0.22, 0, -0.45), block(0.36, 0.16, 0.36, MT.pink, 0, -0.42, 0.42));
  const h = new THREE.Group();
  h.position.set(0, 0.42, -0.86);
  h.add(block(0.42, 0.42, 0.44, MT.cowW), block(0.44, 0.44, 0.2, MT.cowB, 0, 0, 0.13), block(0.34, 0.2, 0.14, MT.pink, 0, -0.12, -0.27));
  for (const x of [-1, 1]) h.add(block(0.06, 0.17, 0.06, MT.catL, x * 0.17, 0.28, 0), block(0.18, 0.09, 0.05, MT.cowB, x * 0.29, 0.1, 0.05), block(0.05, 0.06, 0.02, MT.black, x * 0.13, 0.06, -0.225), block(0.04, 0.04, 0.02, MT.black, x * 0.08, -0.1, -0.345));
  g.add(h, block(0.05, 0.6, 0.05, MT.cowB, 0, 0.02, 0.78));
  g.userData.head = h;
  legs(g, 0.18, 0.58, MT.cowW, [[-0.24, -0.34, -0.56], [0.24, -0.34, -0.56], [-0.24, -0.34, 0.56], [0.24, -0.34, 0.56]]);
  return g;
}

export function cow(p) {
  const e = mkEnt('Корова'),
    b = body(p, 180, [0.38, 0.64, 0.8], -0.28),
    g = cowVis();
  addPart(e, g, b);
  let t = 0,
    w = 0,
    dx = 0,
    dz = 1,
    sp = 0,
    milk = 0,
    say = 6 + Math.random() * 12;
  e.use = () => {
    snd('cow', { at: b.position, vol: 1, gap: 600, far: 60 });
    if (milk > 0) return toast('Корова ще відпочиває');
    milk = 20;
    addScore(5);
    bump('pet');
    toast('Му-у! Літр молока: +5');
    const q = b.position;
    for (let i = 0; i < 10; i++) puff(q.x, q.y - 0.4, q.z, 0xffffff, 0.07, 0.6, 1, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
  };
  e.tick = (dt) => {
    t += dt;
    w -= dt;
    milk -= dt;
    say -= dt;
    if (say < 0) {
      say = 14 + Math.random() * 18;
      snd('cow', { at: b.position, vol: 0.6, far: 50 });
    }
    if (w <= 0) {
      w = 3 + Math.random() * 5;
      const a = Math.random() * 6.28;
      dx = Math.cos(a);
      dz = Math.sin(a);
      sp = Math.random() < 0.6 ? 0 : 1;
    }
    go(b, dx, dz, sp, dt);
    // Стоїть — отже, пасеться.
    const h = g.userData.head;
    h.rotation.x += ((sp ? 0 : -0.7 + Math.sin(t * 5) * 0.08) - h.rotation.x) * Math.min(1, dt * 3);
    h.position.y = 0.42 + h.rotation.x * 0.75;
    stride(g.userData.legs, t * 0.7, Math.hypot(b.velocity.x, b.velocity.z) * 2);
  };
  return e;
}

/* Зомбі */

export function zombieVis() {
  const g = new THREE.Group();
  g.add(block(0.52, 0.72, 0.28, MT.zshirt, 0, 0.22, 0), block(0.4, 0.4, 0.4, MT.zskin, 0, 0.79, 0), block(0.42, 0.1, 0.42, MT.cowB, 0, 0.97, 0.01), block(0.2, 0.05, 0.02, MT.black, 0, 0.68, -0.205));
  for (const x of [-0.1, 0.1]) g.add(block(0.09, 0.07, 0.02, MT.tail, x, 0.83, -0.205));
  const arms = [];
  for (const x of [-0.34, 0.34]) {
    const a = new THREE.Group();
    a.position.set(x, 0.5, 0);
    a.add(block(0.15, 0.15, 0.3, MT.zshirt, 0, 0, -0.12), block(0.13, 0.13, 0.36, MT.zskin, 0, 0, -0.42));
    g.add(a);
    arms.push(a);
  }
  g.userData.arms = arms;
  legs(g, 0.2, 0.7, MT.zpants, [[-0.13, -0.14, 0], [0.13, -0.14, 0]]);
  return g;
}

export function zombie(p) {
  const e = mkEnt('Зомбі', { hp: 6, zombie: true }),
    b = body(p, 60, [0.27, 0.92, 0.2], 0.08),
    g = zombieVis();
  addPart(e, g, b);
  let t = Math.random() * 5,
    cd = 0,
    say = 1 + Math.random() * 6,
    hurtT = 0;
  e.info = () => 'здоров’я: ' + Math.max(0, Math.ceil(e.hp));
  e.hurt = (n) => {
    if (e.dead || e.gone) return;
    e.hp -= n;
    hurtT = 0.35;
    if (e.hp > 0) return;
    const q = b.position;
    for (let i = 0; i < 18; i++) puff(q.x, q.y + Math.random() - 0.4, q.z, i % 2 ? 0x6f9a52 : 0x3a4a34, 0.16, 0.9, 1 + Math.random() * 2, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    snd('zombie', { at: q, vol: 0.9, rate: 0.65 });
    addScore(10);
    bump('zombie');
    e.quiet = e.gone = true;
  };
  b.addEventListener('collide', (ev) => {
    const v = ev.contact ? Math.abs(ev.contact.getImpactVelocityAlongNormal()) : 0;
    if (v > 7 && !(ev.body.ent && ev.body.ent.zombie)) e.hurt(v / 5);
  });
  e.use = () => {
    snd('zombie', { at: b.position, vol: 0.8 });
    toast('Зомбі хоче обійматися. Бий чимось важким, вогнем чи вибухом');
  };
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    say -= dt;
    hurtT -= dt;
    if (e.fire > 0) e.hurt(dt * 1.2);
    if (e.gone) return;
    if (say < 0) {
      say = 5 + Math.random() * 9;
      snd('zombie', { at: b.position, vol: 0.6, far: 35 });
    }
    // Іде до найближчого: гравця чи ляльки.
    let q = me(),
      d = Math.hypot(q.x - b.position.x, q.z - b.position.z),
      bait = null;
    for (const o of ents) {
      if (o.kind !== 'Лялька' && o.kind !== 'Корова') continue;
      const l = o.parts[0].body.position,
        k = Math.hypot(l.x - b.position.x, l.z - b.position.z);
      if (k < d && k < 14) {
        d = k;
        q = l;
        bait = o;
      }
    }
    // Відкинуло вибухом — летить, а не йде.
    if (Math.hypot(b.velocity.x, b.velocity.z) > 6) b.velocity.scale(1 - Math.min(1, dt * 1.5), b.velocity);
    else go(b, q.x - b.position.x, q.z - b.position.z, d > 60 || hurtT > 0 ? 0 : d > 0.9 ? 2.1 : 0, dt);
    if (d < 1.35 && Math.abs(q.y - b.position.y) < 1.6 && cd <= 0 && !SET.calm && !(e.stun > 0)) {
      cd = 1.3;
      const k = 1 / (d || 1),
        dx = (q.x - b.position.x) * k,
        dz = (q.z - b.position.z) * k,
        o = bait ? (bait.remote ? null : bait.parts[0].body) : walk && walk.b;
      snd('hitBody', { at: b.position, vol: 0.9 });
      if (o) {
        o.velocity.x += dx * 8;
        o.velocity.z += dz * 8;
        o.velocity.y += 3.5;
        if (!bait) {
          walk.gT = 0;
          toast('Зомбі вдарив тебе!');
        }
      }
    }
    g.userData.arms.forEach((a, i) => (a.rotation.x = 0.1 + Math.sin(t * 2 + i * 1.7) * 0.14 + Math.max(0, cd - 1) * 2));
    g.rotation.z = 0;
    g.userData.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 5 + i * Math.PI) * Math.min(0.5, Math.hypot(b.velocity.x, b.velocity.z) * 0.25)));
  };
  return e;
}

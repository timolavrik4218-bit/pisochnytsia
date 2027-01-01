// Зимові предмети: сніжка, сніговик, снігова куля, ковзанка, подарунок, пінгвін, новорічна ялинка, снігова гармата.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { walk } from '../game/walk.js';
import { MC, MI, UP, world } from '../physics/world.js';
import { Glow } from '../render/lights.js';
import { MT, mirror, std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { pile, snowAhead, snowAt } from '../world/snow.js';
import { ground, holdSlope, rideY, slope } from '../world/terrain.js';
import { place } from './catalog.js';
import { addPart, hist, mesh, mkEnt, removeEnt } from './core.js';
import { plantVis } from './plants.js';

Object.assign(MT, {
  snow: std({ color: 0x6d7580, roughness: 0.95 }),
  coal: std({ color: 0x1c1c1e, roughness: 0.8 }),
  carrot: std({ color: 0xf07a1c, roughness: 0.7 }),
  scarf: std({ color: 0xd3322c, roughness: 0.9 }),
  ice: mirror(std({ color: 0x4f8fb5, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.86 })),
  wrap: std({ color: 0xd8262f, roughness: 0.35 }),
  ribbon: std({ color: 0xffd23c, roughness: 0.3, metalness: 0.2 }),
  beak: std({ color: 0xffa41c, roughness: 0.6 }),
  tux: std({ color: 0x1b2230, roughness: 0.5 }),
});

const ball = (r, m, x = 0, y = 0, z = 0, s = 14) => {
  const o = mesh(new THREE.SphereGeometry(r, s + 4, s), m);
  o.position.set(x, y, z);
  return o;
};

const cube = (w, h, d, m, x = 0, y = 0, z = 0) => {
  const o = mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  return o;
};

const plain = (o) => {
  o.traverse((q) => (q.userData.noPaint = true));
  return o;
};

const poof = (p, n, r) => {
  for (let i = 0; i < n; i++)
    puff(p.x + (Math.random() - 0.5) * r, p.y + (Math.random() - 0.5) * r, p.z + (Math.random() - 0.5) * r, 0xf4f8ff, 0.05 + Math.random() * 0.08, 0.6, 1.2, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
};

/* Сніжка */

export function snowball(p, d) {
  const e = mkEnt('Сніжка', { col: 0xf4f8ff, life: 6 }),
    b = new CANNON.Body({ mass: 0.4, linearDamping: 0.02 });
  hist.pop();
  b.addShape(new CANNON.Sphere(0.11));
  b.position.set(p.x, p.y, p.z);
  if (d) b.velocity.set(d.x * 24, d.y * 24 + 2, d.z * 24);
  const v = b.velocity.clone(); // після удару власна швидкість уже інша
  addPart(e, ball(0.11, MT.snow, 0, 0, 0, 8), b);
  e.nsid = 'snowball';
  b.addEventListener('collide', (ev) => {
    if (e.hit) return;
    e.hit = true;
    const o = ev.body;
    if (o && o.type === CANNON.Body.DYNAMIC) {
      const k = Math.min(3, 12 / o.mass);
      o.velocity.x += v.x * 0.12 * k;
      o.velocity.z += v.z * 0.12 * k;
      o.wakeUp();
    }
  });
  e.tick = (dt) => {
    e.life -= dt;
    if (e.hit || e.life <= 0) {
      const q = b.position;
      poof(q, 6, 0.2);
      if (q.y - ground(q.x, q.z) < 0.5) pile(q.x, q.z, 0.35, 0.05);
      e.gone = true;
    }
  };
  return e;
}

/* Сніговик: три кулі, що тримаються, доки не вдарять */

const RS = [0.52, 0.38, 0.27];

function manPart(i) {
  const g = new THREE.Group();
  g.add(ball(RS[i], MT.snow));
  if (i === 1) {
    for (const y of [-0.12, 0.04, 0.2]) g.add(plain(ball(0.035, MT.coal, 0, y, -Math.sqrt(RS[1] ** 2 - y * y), 6)));
    for (const s of [-1, 1]) {
      const a = plain(mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.62, 5), MT.woodb));
      a.position.set(s * 0.58, 0.16, 0);
      a.rotation.z = -s * 1.05;
      g.add(a);
    }
  }
  if (i === 2) {
    const n = plain(mesh(new THREE.ConeGeometry(0.045, 0.3, 8), MT.carrot));
    n.position.set(0, 0, -0.38);
    n.rotation.x = -Math.PI / 2;
    const sc = mesh(new THREE.TorusGeometry(0.22, 0.06, 7, 18), MT.scarf);
    sc.rotation.x = Math.PI / 2;
    sc.position.y = -0.2;
    g.add(n, sc, cube(0.1, 0.34, 0.05, MT.scarf, 0.13, -0.36, -0.25));
    for (const x of [-0.09, 0.09]) g.add(plain(ball(0.033, MT.coal, x, 0.08, -0.245, 6)));
    for (let k = -2; k <= 2; k++) g.add(plain(ball(0.018, MT.coal, k * 0.05, -0.1 + Math.abs(k) * 0.02, -0.245, 5)));
    const brim = plain(mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 18), MT.coal)),
      top = plain(mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.26, 18), MT.coal));
    brim.position.y = 0.22;
    top.position.y = 0.35;
    g.add(brim, top);
  }
  return g;
}

const MY = [0.44, 1.14, 1.63];

export function snowmanVis() {
  const g = new THREE.Group();
  MY.forEach((y, i) => {
    const q = manPart(i);
    q.position.y = y;
    g.add(q);
  });
  return g;
}

export function snowman(p) {
  const e = mkEnt('Сніговик', { melt: 1 }),
    q = new CANNON.Quaternion();
  q.setFromAxisAngle(UP, S.yaw + Math.PI);
  MY.forEach((y, i) => {
    // Форма — брусок на висоту просвіту між кулями, щоб вежа стояла.
    const lo = i ? (MY[i] - MY[i - 1]) / 2 : MY[0],
      hi = i < 2 ? (MY[i + 1] - MY[i]) / 2 : RS[2],
      b = new CANNON.Body({ mass: [30, 14, 6][i], linearDamping: 0.05, angularDamping: 0.3 }),
      w = RS[i] * 0.72;
    b.addShape(new CANNON.Box(new CANNON.Vec3(w, (lo + hi) / 2 - 0.004, w)), new CANNON.Vec3(0, (hi - lo) / 2, 0));
    b.position.set(p.x, p.y + y + 0.01, p.z);
    b.quaternion.copy(q);
    b.ride = 0.8;
    addPart(e, manPart(i), b);
    b.sleep();
  });
  e.use = () => {
    snd('laugh', { at: e.parts[0].body.position, vol: 0.6 });
    toast(['Сніговик махає гілкою', 'Сніговик просить ще снігу', 'Бр-р, гарна погода!'][(Math.random() * 3) | 0]);
  };
  e.tick = (dt) => {
    if (!(e.fire > 0)) return;
    // Тане від вогню.
    e.melt -= dt / 5;
    for (const pt of e.parts) pt.mesh.scale.setScalar(Math.max(0.2, 0.3 + e.melt * 0.7));
    if (e.melt <= 0) {
      const c = e.parts[0].body.position;
      for (let i = 0; i < 10; i++) puff(c.x, c.y, c.z, 0x9fd3ff, 0.12, 0.9, 1.5, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      e.gone = true;
    }
  };
  return e;
}

/* Снігова куля, що росте */

export const rollVis = () => ball(0.35, MT.snow, 0, 0, 0, 18);

export function rollBall(p) {
  const e = mkEnt('Снігова куля', { r: 0.35 }),
    b = new CANNON.Body({ mass: 6, linearDamping: 0.12, angularDamping: 0.12 }),
    s = new CANNON.Sphere(0.35),
    m = rollVis();
  b.addShape(s);
  b.position.set(p.x, p.y + 0.36, p.z);
  addPart(e, m, b);
  const size = (r) => {
    const up = r - e.r;
    e.r = r;
    s.radius = r;
    s.updateBoundingSphereRadius();
    b.updateBoundingRadius();
    m.scale.setScalar(r / 0.35);
    const k = 40 * r * r * r + 4;
    e.parts[0].mass = k;
    if (b.type === CANNON.Body.DYNAMIC) {
      b.mass = k;
      b.updateMassProperties();
      b.position.y += up;
    }
    b.aabbNeedsUpdate = true;
  };
  e.aux = () => [Math.round(e.r * 100) / 100];
  e.setAux = (a) => {
    if (a[0] >= 0.2 && a[0] <= 1.6 && Math.abs(a[0] - e.r) > 0.005) size(a[0]);
  };
  e.keep = true; // розмір іде в збереження
  let step = 0;
  e.tick = (dt) => {
    const v = Math.hypot(b.velocity.x, b.velocity.z),
      h = b.position.y - e.r - ground(b.position.x, b.position.z);
    if (e.fire > 0) {
      if (e.r < 0.25) e.gone = true;
      else size(e.r - dt * 0.12);
      return;
    }
    if (h > 0.25 || v < 0.3 || e.r >= 1.5) return;
    step += v * dt;
    if (step < 0.25) return;
    const deep = snowAhead(b, e.r * 0.5 + 0.2);
    if (deep > 0.03) size(Math.min(1.5, e.r + step * Math.min(0.05, deep * 0.2)));
    step = 0;
  };
  e.use = () => toast('Котни її по снігу: вона росте. Розмір ' + Math.round(e.r * 200) + ' см');
  return e;
}

/* Ковзанка */

export function rinkVis() {
  const g = new THREE.Group();
  g.add(cube(9, 0.2, 9, MT.ice));
  for (const [w, d, x, z] of [[9.3, 0.15, 0, 4.57], [9.3, 0.15, 0, -4.57], [0.15, 9.3, 4.57, 0], [0.15, 9.3, -4.57, 0]]) g.add(cube(w, 0.3, d, MT.snow, x, 0.03, z));
  return g;
}

export function rink(p) {
  const e = mkEnt('Ковзанка'),
    b = new CANNON.Body({ mass: 0, material: MI });
  b.addShape(new CANNON.Box(new CANNON.Vec3(4.6, 0.1, 4.6)));
  b.position.set(p.x, p.y + 0.06, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  b.ice = true;
  addPart(e, rinkVis(), b);
  return e;
}

/* Подарунок */

export function giftVis() {
  const g = new THREE.Group();
  g.add(cube(0.7, 0.55, 0.7, MT.wrap), cube(0.76, 0.12, 0.76, MT.wrap, 0, 0.3, 0));
  g.add(plain(cube(0.12, 0.69, 0.775, MT.ribbon, 0, 0.045, 0)), plain(cube(0.775, 0.69, 0.12, MT.ribbon, 0, 0.045, 0)));
  for (const s of [-1, 1]) {
    const t = plain(mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 14), MT.ribbon));
    t.position.set(s * 0.11, 0.46, 0);
    t.rotation.z = s * 0.5;
    g.add(t);
  }
  return g;
}

const INSIDE = ['ledyanka', 'sani', 'penguin', 'snowman', 'xmas', 'ball', 'bigball', 'dog', 'robot', 'chicken', 'firework', 'tramp', 'slime', 'drone', 'rollball', 'car', 'mobil', 'bomb'];

export function gift(p) {
  const e = mkEnt('Подарунок'),
    b = new CANNON.Body({ mass: 6 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.37, 0.32, 0.37)));
  b.position.set(p.x, p.y + 0.34, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  b.ride = 0.6;
  addPart(e, giftVis(), b);
  const open = () => (e.open = true);
  e.use = open;
  b.addEventListener('collide', (ev) => {
    if (ev.contact && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 9) open();
  });
  e.tick = () => {
    if (!e.open || e.dead) return;
    const q = b.position.clone();
    removeEnt(e);
    for (let i = 0; i < 26; i++)
      puff(q.x, q.y + 0.3, q.z, [0xe8483b, 0xf4c430, 0x2ecc71, 0x2f8fff, 0xff7ac0][i % 5], 0.06, 1.1, 3 + Math.random() * 2, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
    const n = place(INSIDE[(Math.random() * INSIDE.length) | 0], new CANNON.Vec3(q.x, Math.max(q.y - 0.3, ground(q.x, q.z)), q.z));
    if (n) toast('У подарунку: ' + n.kind + '!');
  };
  return e;
}

/* Пінгвін */

export function penguinVis() {
  const g = new THREE.Group(),
    r = new THREE.Group();
  const bd = ball(0.26, MT.tux);
  bd.scale.set(1, 1.35, 0.95);
  const bl = plain(ball(0.22, MT.white, 0, -0.02, -0.075));
  bl.scale.set(0.9, 1.35, 0.9);
  const hd = ball(0.17, MT.tux, 0, 0.42, -0.02);
  r.add(bd, bl, hd);
  for (const x of [-0.075, 0.075]) r.add(plain(ball(0.05, MT.white, x, 0.45, -0.14, 6)), plain(ball(0.024, MT.coal, x, 0.455, -0.185, 5)));
  const bk = plain(mesh(new THREE.ConeGeometry(0.045, 0.16, 8), MT.beak));
  bk.position.set(0, 0.39, -0.24);
  bk.rotation.x = -Math.PI / 2;
  r.add(bk);
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group();
    w.position.set(s * 0.25, 0.18, 0);
    w.add(cube(0.05, 0.36, 0.16, MT.tux, 0, -0.16, 0));
    w.rotation.z = s * 0.25;
    r.add(w);
    return w;
  });
  const feet = [-1, 1].map((s) => {
    const f = plain(cube(0.13, 0.05, 0.2, MT.beak, s * 0.1, -0.35, -0.06));
    r.add(f);
    return f;
  });
  g.add(r);
  Object.assign(g.userData, { r, wings, feet });
  return g;
}

export function penguin(p) {
  const e = mkEnt('Пінгвін', { sl: 0 }),
    g = penguinVis(),
    { r, wings, feet } = g.userData,
    b = new CANNON.Body({ mass: 9, material: MC, linearDamping: 0.03 });
  b.addShape(new CANNON.Sphere(0.3));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.ride = 0.85;
  b.position.set(p.x, p.y + 0.4, p.z);
  addPart(e, g, b);
  let t = Math.random() * 9,
    lie = 0,
    a = Math.random() * 6.28,
    turn = 0;
  e.aux = () => [e.sl];
  e.setAux = (x) => (e.sl = x[0] ? 1 : 0);
  e.use = () => {
    b.velocity.y += 4;
    snd('penguin', { at: b.position, vol: 0.9 });
    toast('Кря! Пінгвін радий');
  };
  // Рухає його лише власник, а вигляд оновлюється в усіх.
  e.look = (dt) => {
    lie += (e.sl - lie) * Math.min(1, dt * 7);
    t += dt * (2 + Math.min(12, Math.hypot(b.velocity.x, b.velocity.z) * 5));
    r.rotation.x = -lie * 1.45;
    r.position.y = 0.08 - lie * 0.12;
    r.rotation.z = Math.sin(t) * 0.14 * (1 - lie);
    wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (0.25 + lie * 0.9 + Math.abs(Math.sin(t * 0.5)) * 0.2)));
    feet.forEach((f, i) => (f.position.y = -0.35 + Math.max(0, Math.sin(t + i * 3.14)) * 0.06 * (1 - lie)));
  };
  e.tick = (dt) => {
    const c = b.position,
      v = b.velocity;
    if (!e.remote) {
      const me = walk ? walk.b.position : cam.position,
        dx = me.x - c.x,
        dz = me.z - c.z,
        d = Math.hypot(dx, dz),
        h = c.y - 0.3 - ground(c.x, c.z),
        hh = rideY(b),
        st = Math.hypot(slope.x, slope.z),
        slick = snowAt(c.x, c.z) > 0.01 || e.iceT > 0;
      if (e.iceT > 0) e.iceT -= dt;
      const sp = Math.hypot(v.x, v.z);
      e.sl = h - hh < 0.6 && ((st > 0.13 && slick) || (e.sl && sp > 2.2) || (d > 9 && d < 40 && slick)) ? 1 : 0;
      turn -= dt;
      if (turn <= 0) {
        turn = 1.5 + Math.random() * 2.5;
        a = d > 6 && d < 40 ? Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.4 : Math.random() * 6.28;
      }
      if (h - hh < 0.25) {
        const want = e.sl ? 7 : d < 2.2 ? 0 : 1.1,
          k = Math.min(1, dt * (e.sl ? 0.9 : 5));
        v.x += (Math.cos(a) * want - v.x) * k;
        v.z += (Math.sin(a) * want - v.z) * k;
        if (!e.sl) holdSlope(b, -world.gravity.y, dt);
        else if (Math.random() < 0.3) puff(c.x, c.y - 0.2, c.z, 0xf4f8ff, 0.06, 0.5, 1);
      }
      if (sp > 0.2) b.quaternion.setFromAxisAngle(UP, Math.atan2(-v.x, -v.z));
      else if (d < 5) b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
    }
    e.look(dt);
  };
  return e;
}

/* Новорічна ялинка */

const BULBS = [0xff3b30, 0xffcc00, 0x34c759, 0x32ade6, 0xff5ad1].map((c) => new THREE.MeshBasicMaterial({ color: c }));

export function xmasVis() {
  const g = plantVis('pine'),
    dots = new THREE.Group(),
    n = 64;
  g.userData.sway.position.y = -2.6;
  for (let i = 0; i < n; i++) {
    const t = i / n,
      a = t * 34,
      r = 1.95 * (1 - t) ** 0.85 + 0.2,
      o = mesh(new THREE.SphereGeometry(i % 4 ? 0.055 : 0.12, 8, 6), BULBS[i % 5].clone());
    o.position.set(Math.cos(a) * r, -1.75 + t * 6, Math.sin(a) * r);
    dots.add(o);
  }
  const star = mesh(new THREE.OctahedronGeometry(0.32), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  star.position.y = 5.05;
  star.scale.set(1, 1.35, 0.5);
  g.add(plain(dots), plain(star));
  Object.assign(g.userData, { dots, star });
  return g;
}

export function xmas(p) {
  const e = mkEnt('Новорічна ялинка', { on: true }),
    g = xmasVis(),
    b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.18, 3.2, 0.18)), new CANNON.Vec3(0, 0.6, 0));
  b.addShape(new CANNON.Sphere(1), new CANNON.Vec3(0, -0.2, 0));
  b.position.set(p.x, p.y + 2.6, p.z);
  addPart(e, g, b);
  const L = new Glow(0xffc070, 1.1, 13, 1.4);
  L.position.y = 1.4;
  g.add(L);
  const { dots, star } = g.userData;
  let t = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Гірлянда сяє' : 'Гірлянду вимкнено');
  };
  e.tick = (dt) => {
    t += dt;
    star.rotation.y += dt;
    const mode = Math.floor(t / 7) % 3;
    dots.children.forEach((o, i) => {
      const k = !e.on ? 0.12 : mode === 0 ? 0.35 + 0.65 * +((i + Math.floor(t * 4)) % 5 < 2) : mode === 1 ? 0.55 + 0.45 * Math.sin(t * 5 - i * 0.35) : 0.3 + 0.7 * +(Math.floor(t * 2 + i) % 2);
      o.material.color.copy(BULBS[i % 5].color).multiplyScalar(k);
    });
    L.intensity = e.on ? 1 + Math.sin(t * 3) * 0.2 : 0;
  };
  return e;
}

/* Снігова гармата */

export function snowgunVis() {
  const g = new THREE.Group(),
    t = new THREE.Group(),
    tube = mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.75, 20, 1, true), std({ color: 0xffb21c, roughness: 0.4, side: THREE.DoubleSide }));
  tube.rotation.x = -Math.PI / 2;
  const fan = plain(new THREE.Group());
  for (let i = 0; i < 4; i++) {
    const w = cube(0.7, 0.1, 0.02, MT.steel);
    w.rotation.z = (i * Math.PI) / 4;
    fan.add(w);
  }
  t.add(tube, fan);
  t.rotation.x = 0.45;
  t.position.y = 0.45;
  g.add(t, plain(cube(0.7, 0.12, 0.8, MT.metal, 0, -0.3, 0)), plain(cube(0.1, 0.6, 0.1, MT.metal, 0, 0.02, 0.05)));
  for (const x of [-0.38, 0.38]) {
    const w = plain(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14), MT.tire));
    w.rotation.z = Math.PI / 2;
    w.position.set(x, -0.3, 0.1);
    g.add(w);
  }
  g.userData.fan = fan;
  return g;
}

export function snowgun(p) {
  const e = mkEnt('Снігова гармата', { on: true }),
    g = snowgunVis(),
    b = new CANNON.Body({ mass: 60, angularDamping: 0.4 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.42, 0.24, 0.42)), new CANNON.Vec3(0, -0.26, 0));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.4, 0.35)), new CANNON.Vec3(0, 0.4, 0));
  b.ride = 0.5;
  b.position.set(p.x, p.y + 0.52, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Гармата сипле сніг' : 'Гармату вимкнено');
  };
  let k = 0;
  e.tick = (dt) => {
    if (!e.on) return;
    g.userData.fan.rotation.z += dt * 30;
    const f = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1)),
      c = b.position,
      l = Math.hypot(f.x, f.z) || 1,
      a = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 0.5,
      sp = 6 + Math.random() * 5;
    if (Math.random() < 0.8) puff(c.x + f.x * 0.5, c.y + 0.7, c.z + f.z * 0.5, 0xf4f8ff, 0.07 + Math.random() * 0.1, 1.1, 1 - Math.random() * 1.2, Math.sin(a) * sp * l, Math.cos(a) * sp * l);
    k += dt;
    if (k < 0.12) return;
    const d = 3 + Math.random() * 7;
    pile(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d, 0.7 + Math.random() * 0.7, k * 0.5);
    k = 0;
  };
  return e;
}

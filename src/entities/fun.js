// Розваги й дрібниці: доміно, конус, рампа, желе, качка, кільце, піаніно, багаття, ліхтар, диско-куля.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { bump } from '../game/progress.js';
import { M0, MB, UP, world } from '../physics/world.js';
import { Glow } from '../render/lights.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { addPart, ballEnt, boxBody, boxEnt, ents, hist, maxEnts, mesh, mkEnt } from './core.js';
import { FWC } from './explosives.js';
import { setFire } from './modifiers.js';
import { addScore } from './sport.js';

Object.assign(MT, {
  cone: std({ color: 0xff5a14, roughness: 0.6 }),
  jelly: std({ color: 0xff4f9a, transparent: true, opacity: 0.72, roughness: 0.12 }),
  duck: std({ color: 0xffd21f, roughness: 0.35 }),
  hoop: std({ color: 0xff7a2a, roughness: 0.5 }),
  ivory: std({ color: 0x17181c, roughness: 0.18, metalness: 0.2 }),
  mirror: std({ color: 0xdfe6ee, roughness: 0.12, metalness: 0.75, flatShading: true }),
});

const at = (m, x, y, z) => {
  m.position.set(x, y, z);
  return m;
};
export const block = (w, h, d, m, x = 0, y = 0, z = 0) => at(mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z);
export const tube = (r1, r2, h, m, x = 0, y = 0, z = 0, n = 20) => at(mesh(new THREE.CylinderGeometry(r1, r2, h, n), m), x, y, z);
export const orb = (r, m, x = 0, y = 0, z = 0) => at(mesh(new THREE.SphereGeometry(r, 20, 14), m), x, y, z);

export const vbox = (b, w, h, d, x = 0, y = 0, z = 0) => b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), new CANNON.Vec3(x, y, z));

// Тіло, що стоїть на місці й дивиться туди ж, куди гравець.
export function fixed(p, h = 0, turn = 0) {
  const b = new CANNON.Body({ mass: 0 });
  b.position.set(p.x, p.y + h, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw + turn);
  return b;
}

/* Доміно */

const DOM = [0xe8483b, 0xf4a13a, 0xf4d430, 0x2ecc71, 0x2f9fd8, 0x7a5cf0],
  domM = DOM.map((color) => std({ color, roughness: 0.4 }));

// Кісточки ковзають одна по одній, але міцно стоять на землі — інакше ряд застрягає.
const MD = new CANNON.Material('dom');
world.addContactMaterial(new CANNON.ContactMaterial(MD, MD, { friction: 0.02, restitution: 0.05 }));
world.addContactMaterial(new CANNON.ContactMaterial(MD, M0, { friction: 0.7, restitution: 0 }));

export const DOM_STEP = 0.55;

export function dominoVis() {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const m = block(0.6, 1.2, 0.16, domM[i], 0, 0.6, i * -0.55);
    if (i < 2) m.rotation.x = -0.5 + i * 0.25;
    g.add(m);
  }
  return g;
}

export function domPiece(p, i = 0) {
  const e = boxEnt('Кісточка доміно', [0.6, 1.2, 0.16], { x: p.x, y: p.y + 0.61, z: p.z }, domM[i % 6], 3);
  e.dom = true;
  const b = e.parts[0].body,
    top = (q) => q.quaternion.vmult(UP);
  b.material = MD;
  // Падаючи, перекидає сусідню: самих зіткнень рушія для цього замало, ряд зупинявся на півдорозі.
  b.addEventListener('collide', (ev) => {
    const o = ev.body,
      t = o.ent;
    if (!t || !t.dom || t.remote || t.parts[0].frozen || top(o).y < 0.97) return;
    const u = top(b);
    if (u.y > 0.985 || u.y < 0.2) return;
    const n = Math.hypot(u.x, u.z),
      dx = u.x / n,
      dz = u.z / n;
    if ((o.position.x - b.position.x) * dx + (o.position.z - b.position.z) * dz < 0.1) return;
    o.wakeUp();
    o.velocity.set(dx * 1.2, 0, dz * 1.2);
    o.angularVelocity.set(dz * 2, 0, -dx * 2);
  });
  return e;
}

export function domino(p) {
  S.curGrp = ++S.grpN;
  const fx = -Math.sin(S.yaw),
    fz = -Math.cos(S.yaw);
  for (let i = 0; i < 12 && ents.length < maxEnts(); i++) {
    const e = domPiece(new CANNON.Vec3(p.x + fx * i * DOM_STEP, p.y, p.z + fz * i * DOM_STEP), i),
      b = e.parts[0].body;
    e.sid = 'dom' + (i % 6);
    // Рівнісінько вирівняні грані рушій зіштовхує погано, тож кожна кісточка трішки повернута.
    b.quaternion.setFromAxisAngle(UP, S.yaw + (i % 2 ? 0.035 : -0.035));
    b.sleep();
  }
  S.curGrp = 0;
  toast('Доміно: штовхни крайню кісточку');
  return {};
}

/* Дорожній конус */

export function coneVis() {
  const g = new THREE.Group();
  g.add(block(0.52, 0.06, 0.52, MT.dark, 0, -0.32, 0), tube(0.05, 0.2, 0.62, MT.cone, 0, 0.02, 0), tube(0.101, 0.137, 0.15, MT.white, 0, 0.05, 0));
  return g;
}

export function cone(p) {
  const e = mkEnt('Дорожній конус'),
    b = new CANNON.Body({ mass: 2, angularDamping: 0.2 });
  vbox(b, 0.52, 0.06, 0.52, 0, -0.32, 0);
  vbox(b, 0.2, 0.6, 0.2, 0, 0.02, 0);
  b.position.set(p.x, p.y + 0.36, p.z);
  addPart(e, coneVis(), b);
  return e;
}

/* Рампа для трюків */

const RW = 3,
  RH = 1.3,
  RL = 4.4;

const wedge = [[-RW / 2, 0, RL / 2], [RW / 2, 0, RL / 2], [-RW / 2, 0, -RL / 2], [RW / 2, 0, -RL / 2], [-RW / 2, RH, -RL / 2], [RW / 2, RH, -RL / 2]].map(([x, y, z]) => [x, y - 0.45, z]);

export function rampVis() {
  const s = new THREE.Shape();
  s.moveTo(-RL / 2, 0);
  s.lineTo(RL / 2, 0);
  s.lineTo(RL / 2, RH);
  const geo = new THREE.ExtrudeGeometry(s, { depth: RW, bevelEnabled: false });
  geo.translate(0, -0.45, -RW / 2);
  geo.rotateY(Math.PI / 2);
  const g = new THREE.Group();
  g.add(mesh(geo, MT.slat));
  const a = Math.atan2(RH, RL);
  for (const x of [-1.38, 1.38]) {
    const m = block(0.16, 0.04, Math.hypot(RH, RL), MT.hazard, x, RH / 2 - 0.44, 0);
    m.rotation.x = a;
    g.add(m);
  }
  for (const z of [0.9, -0.2, -1.3]) {
    const m = block(0.9, 0.03, 0.22, MT.white, 0, ((RL / 2 - z) / RL) * RH - 0.44, z);
    m.rotation.x = a;
    g.add(m);
  }
  return g;
}

export function ramp(p) {
  const e = mkEnt('Рампа'),
    b = new CANNON.Body({ mass: 220 }),
    vertices = wedge.map((v) => new CANNON.Vec3(...v));
  b.addShape(new CANNON.ConvexPolyhedron({ vertices, faces: [[0, 2, 3, 1], [2, 4, 5, 3], [0, 1, 5, 4], [0, 4, 2], [1, 3, 5]] }));
  b.position.set(p.x, p.y + 0.46, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, rampVis(), b);
  return e;
}

/* Желе */

export function jellyVis() {
  const g = new THREE.Group();
  g.add(block(1.3, 1.1, 1.3, MT.jelly), block(0.5, 0.4, 0.5, MT.red, 0, -0.1, 0));
  return g;
}

export function jelly(p) {
  const e = mkEnt('Желе'),
    b = boxBody([1.3, 1.1, 1.3], 6);
  b.material = MB;
  b.position.set(p.x, p.y + 0.57, p.z);
  const g = jellyVis();
  addPart(e, g, b);
  let k = 0,
    t = 0;
  b.addEventListener('collide', (ev) => {
    const v = ev.contact ? Math.abs(ev.contact.getImpactVelocityAlongNormal()) : 0;
    if (v < 1.5) return;
    k = Math.min(0.32, k + v * 0.03);
    t = 0;
    const o = ev.body;
    if (o.type === 1 && !e.remote && o.position.y > b.position.y + 0.5) o.velocity.y = Math.max(o.velocity.y, Math.min(11, 3 + v));
    snd('slime', { at: b.position, vol: Math.min(0.7, v / 12), gap: 130, rate: 0.8 });
  });
  e.use = () => {
    k = 0.3;
    t = 0;
    snd('slime', { at: b.position, vol: 0.6, rate: 0.8 });
  };
  e.tick = (dt) => {
    if (k < 0.004) return;
    t += dt;
    k *= Math.exp(-2.4 * dt);
    const s = Math.sin(t * 17) * k;
    g.scale.set(1 + s * 0.6, 1 - s, 1 + s * 0.6);
  };
  return e;
}

/* Гумова качка */

export function duckVis() {
  const g = new THREE.Group(),
    bd = orb(0.34, MT.duck, 0, -0.08, 0.04);
  bd.scale.set(0.95, 0.72, 1.18);
  const tl = mesh(new THREE.ConeGeometry(0.12, 0.26, 12), MT.duck);
  tl.rotation.x = 0.9;
  at(tl, 0, 0.08, 0.4);
  g.add(bd, orb(0.21, MT.duck, 0, 0.26, -0.16), tl);
  const bk = orb(0.09, MT.orange2, 0, 0.23, -0.38);
  bk.scale.set(1.1, 0.42, 1.1);
  g.add(bk);
  for (const x of [-0.09, 0.09]) g.add(orb(0.032, MT.black, x, 0.32, -0.33));
  return g;
}

export function duck(p) {
  const e = mkEnt('Гумова качка'),
    b = new CANNON.Body({ mass: 1, linearDamping: 0.1, angularDamping: 0.5, material: MB });
  b.addShape(new CANNON.Sphere(0.27), new CANNON.Vec3(0, -0.05, 0));
  b.addShape(new CANNON.Sphere(0.2), new CANNON.Vec3(0, 0.26, -0.16));
  b.position.set(p.x, p.y + 0.34, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw + Math.PI);
  addPart(e, duckVis(), b);
  const quack = (vol) => snd('quack', { at: b.position, vol, gap: 160, rate: 0.9 + Math.random() * 0.3 });
  b.addEventListener('collide', (ev) => {
    if (ev.contact && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 4) quack(0.6);
  });
  e.use = () => {
    quack(0.9);
    b.wakeUp();
    b.velocity.y += 3;
    bump('quack');
  };
  return e;
}

/* Баскетбольне кільце */

const RIM = [0, 2.62, -0.72],
  HR = 0.42;

export function hoopVis() {
  const g = new THREE.Group();
  g.add(block(1, 0.14, 1, MT.carbon, 0, 0.07, 0.35), tube(0.07, 0.07, 3, MT.metal, 0, 1.5, 0.35), block(0.08, 0.08, 0.5, MT.metal, 0, 2.9, 0.12));
  g.add(block(1.7, 1.1, 0.05, MT.white, 0, 3.05, -0.1), block(0.62, 0.05, 0.02, MT.red, 0, 3.22, -0.14), block(0.62, 0.05, 0.02, MT.red, 0, 2.82, -0.14));
  for (const x of [-0.3, 0.3]) g.add(block(0.05, 0.42, 0.02, MT.red, x, 3.02, -0.14));
  const r = mesh(new THREE.TorusGeometry(HR, 0.03, 8, 28), MT.hoop);
  r.rotation.x = Math.PI / 2;
  g.add(at(r, ...RIM), block(0.12, 0.05, 0.24, MT.hoop, 0, RIM[1], -0.22));
  const net = mesh(new THREE.CylinderGeometry(HR, 0.26, 0.5, 16, 1, true), MT.net);
  net.userData.net = true;
  g.add(at(net, 0, RIM[1] - 0.26, RIM[2]));
  return g;
}

const ballTex = (() => {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e0762a';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#2a1810';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(0, 64);
  g.lineTo(256, 64);
  for (const x of [0, 64, 128, 192, 256]) {
    g.moveTo(x, 0);
    g.lineTo(x, 128);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
MT.basket = std({ map: ballTex, roughness: 0.7 });

export const hball = (p) => ballEnt('Баскетбольний м’яч', 0.24, { x: p.x, y: p.y + 0.25, z: p.z }, MT.basket, 1.2, true);

export function hoop(p) {
  const e = mkEnt('Баскетбольне кільце'),
    b = fixed(p, 0, Math.PI),
    g = hoopVis();
  vbox(b, 1, 0.14, 1, 0, 0.07, 0.35);
  vbox(b, 0.14, 3, 0.14, 0, 1.5, 0.35);
  vbox(b, 1.7, 1.1, 0.06, 0, 3.05, -0.1);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.addShape(new CANNON.Sphere(0.035), new CANNON.Vec3(RIM[0] + Math.cos(a) * HR, RIM[1], RIM[2] + Math.sin(a) * HR));
  }
  addPart(e, g, b);
  g.traverse((o) => {
    if (o.userData.net) o.castShadow = false;
  });
  e.use = () => {
    const mine = ents.filter((t) => t.sid === 'hball');
    let t = mine.length >= 4 ? mine[0] : null;
    const q = b.pointToWorldFrame(new CANNON.Vec3(0, 0.6, -3));
    if (!t) {
      if (ents.length >= maxEnts()) return toast('Забагато предметів');
      t = hball(q);
      t.sid = 'hball';
    } else if (!t.remote) {
      t.parts[0].body.position.copy(q);
      t.parts[0].body.velocity.set(0, 0, 0);
      t.parts[0].body.wakeUp();
    }
    toast('Лови м’яч! Кидай Хапачем');
  };
  const was = new Map();
  e.tick = () => {
    for (const t of ents) {
      if (t === e || t.parts.length !== 1 || !(t.parts[0].mass > 0)) continue;
      const q = t.parts[0].body.position;
      if (Math.abs(q.x - b.position.x) + Math.abs(q.z - b.position.z) > 4) continue;
      const l = b.pointToLocalFrame(q),
        d = l.y - RIM[1],
        w = was.get(t);
      was.set(t, d);
      if (w === undefined || !(w > 0 && d <= 0) || Math.hypot(l.x - RIM[0], l.z - RIM[2]) > HR - 0.04) continue;
      addScore(t.sid === 'hball' ? 3 : 1);
      bump('hoop');
      toast('Влучно! +' + (t.sid === 'hball' ? 3 : 1));
      snd('cheer', { at: b.position, vol: 0.7, gap: 900 });
      const c = b.pointToWorldFrame(new CANNON.Vec3(...RIM));
      for (let i = 0; i < 18; i++) puff(c.x, c.y, c.z, FWC[i % FWC.length], 0.08, 0.8, 1 + Math.random() * 3, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
    }
    for (const t of was.keys()) if (t.dead) was.delete(t);
  };
  return e;
}

/* Піаніно */

const KEYS = 15,
  KW = 0.13,
  WHITE = [0, 2, 4, 5, 7, 9, 11],
  semi = (i) => ((i / 7) | 0) * 12 + WHITE[i % 7];

export function pianoVis() {
  const g = new THREE.Group(),
    w = KEYS * KW + 0.2;
  g.add(block(w, 1.25, 0.42, MT.ivory, 0, 0.05, 0.22), block(w, 0.1, 0.5, MT.ivory, 0, 0.06, -0.2), block(w * 0.7, 0.34, 0.03, MT.slat, 0, 0.42, 0));
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) g.add(block(0.1, 0.62, 0.1, MT.ivory, x, -0.27, -0.38));
  const ks = [];
  for (let i = 0; i < KEYS; i++) {
    const k = block(KW - 0.012, 0.05, 0.36, MT.white, (i - (KEYS - 1) / 2) * KW, 0.13, -0.24);
    g.add(k);
    ks.push(k);
    if (![2, 6].includes(i % 7) && i < KEYS - 1) g.add(block(0.06, 0.05, 0.2, MT.ivory, (i - (KEYS - 1) / 2 + 0.5) * KW, 0.17, -0.15));
  }
  g.userData.ks = ks;
  return g;
}

export function piano(p) {
  const e = mkEnt('Піаніно'),
    g = pianoVis(),
    ks = g.userData.ks,
    down = ks.map(() => 0),
    w = KEYS * KW + 0.2,
    b = new CANNON.Body({ mass: 90 });
  vbox(b, w, 1.25, 0.42, 0, 0.05, 0.22);
  vbox(b, w, 0.75, 0.46, 0, -0.21, -0.2);
  b.position.set(p.x, p.y + 0.6, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw + Math.PI);
  addPart(e, g, b);
  let n = 0,
    key = 0,
    tune = null,
    tt = 0;
  const play = (i, vol = 0.9) => {
    i = Math.max(0, Math.min(KEYS - 1, i));
    down[i] = 0.16;
    snd('note', { at: b.position, vol, gap: 0, rate: Math.pow(2, (semi(i) - 5) / 12), pure: true, far: 60 });
  };
  const hit = (i) => {
    n++;
    key = i;
    play(i);
    bump('note');
  };
  const keyAt = (q) => Math.round(q.x / KW + (KEYS - 1) / 2);
  // Дотик до клавіші — нота, до корпусу — мелодія.
  e.use = (h) => {
    const l = h && h.point ? b.pointToLocalFrame(new CANNON.Vec3(h.point.x, h.point.y, h.point.z)) : null;
    if (l && l.z < -0.02 && l.y > 0.05 && l.y < 0.3) hit(keyAt(l));
    else {
      tune = tune ? null : [7, 7, 8, 7, 10, 9, -1, 7, 7, 8, 7, 11, 10, -1, 7, 7, 14, 12, 10, 9, 8, -1, 13, 13, 12, 10, 11, 10];
      tt = 0;
      toast(tune ? 'Піаніно грає саме. Торкайся клавіш, щоб грати' : 'Тиша');
    }
  };
  b.addEventListener('collide', (ev) => {
    const c = ev.contact;
    if (!c || e.remote || Math.abs(c.getImpactVelocityAlongNormal()) < 0.8) return;
    const r = c.bi === b ? c.ri : c.rj,
      l = b.vectorToLocalFrame(r);
    if (l.z < 0 && l.y > 0.1) hit(keyAt(l));
  });
  // Ноти чують і друзі: разом зі станом іде номер останньої.
  e.aux = () => [n, key];
  let heard = -1;
  e.setAux = (a) => {
    if (heard >= 0 && a[0] !== heard && a[1] >= 0 && a[1] < KEYS) play(a[1] | 0);
    heard = n = a[0];
  };
  e.tick = (dt) => {
    ks.forEach((k, i) => {
      down[i] = Math.max(0, down[i] - dt);
      k.position.y = 0.13 - (down[i] > 0 ? 0.025 : 0);
    });
    if (!tune) return;
    tt -= dt;
    if (tt > 0) return;
    tt = 0.36;
    const i = tune.shift();
    if (i >= 0) {
      n++;
      key = i;
      play(i);
    }
    if (!tune.length) tune = null;
  };
  return e;
}

/* Багаття */

export function campVis() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = orb(0.13, MT.basalt, Math.cos(a) * 0.62, -0.06, Math.sin(a) * 0.62);
    s.scale.y = 0.75;
    g.add(s);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2,
      m = tube(0.06, 0.08, 0.85, MT.woodb, Math.cos(a) * 0.2, 0.16, Math.sin(a) * 0.2, 8);
    m.rotation.set(Math.sin(a) * -0.75, 0, Math.cos(a) * 0.75);
    g.add(m);
  }
  return g;
}

export function camp(p) {
  const e = mkEnt('Багаття', { on: true, saveOn: true }),
    b = new CANNON.Body({ mass: 14 }),
    g = campVis();
  vbox(b, 1.1, 0.3, 1.1);
  b.position.set(p.x, p.y + 0.16, p.z);
  const L = new Glow(0xff8a3a, 2.4, 14, 1.2);
  L.position.y = 0.9;
  g.add(L);
  addPart(e, g, b);
  let t = 0,
    ft = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Багаття палає' : 'Багаття погасло');
  };
  e.tick = (dt) => {
    t += dt;
    L.intensity = e.on ? 2.2 + Math.sin(t * 13) * 0.3 + Math.sin(t * 7.3) * 0.3 : 0;
    if (!e.on) return;
    const q = b.position;
    if (Math.random() < dt * 40) {
      const a = Math.random() * 6.28,
        r = Math.random() * 0.28;
      puff(q.x + Math.cos(a) * r, q.y + 0.25, q.z + Math.sin(a) * r, [0xff7a1a, 0xffcc33, 0xff4a1a][(Math.random() * 3) | 0], 0.12 + Math.random() * 0.1, 0.5, 1.8);
    }
    if (Math.random() < dt * 4) puff(q.x, q.y + 1.2, q.z, 0x55585c, 0.16, 1.8, 1.3);
    ft -= dt;
    if (ft > 0) return;
    ft = 0.4;
    for (const o of ents)
      if (o !== e && !o.remote && !(o.fire > 0) && !o.burnt && !o.block && !o.plant && o.parts[0].body.position.distanceTo(q) < 1.45) setFire(o);
  };
  return e;
}

/* Вуличний ліхтар */

export function lampVis() {
  const g = new THREE.Group(),
    bulb = orb(0.2, new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), 0.75, 4.02, 0);
  g.add(tube(0.2, 0.26, 0.3, MT.carbon, 0, 0.15, 0), tube(0.06, 0.09, 4.2, MT.carbon, 0, 2.2, 0), block(0.95, 0.07, 0.07, MT.carbon, 0.42, 4.28, 0), tube(0.1, 0.32, 0.2, MT.carbon, 0.75, 4.18, 0), bulb);
  g.userData.bulb = bulb;
  return g;
}

export function lamp(p) {
  const e = mkEnt('Ліхтар', { on: true, saveOn: true }),
    b = fixed(p),
    g = lampVis(),
    L = new Glow(0xffe2a8, 2.6, 22, 1);
  L.position.set(0.75, 3.7, 0);
  g.add(L);
  vbox(b, 0.4, 0.3, 0.4, 0, 0.15, 0);
  vbox(b, 0.16, 4.2, 0.16, 0, 2.2, 0);
  addPart(e, g, b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Ліхтар світить' : 'Ліхтар вимкнено');
  };
  e.tick = () => {
    L.intensity = e.on ? 2.6 : 0;
    g.userData.bulb.material.color.setHex(e.on ? 0xfff1c8 : 0x555048);
  };
  return e;
}

/* Диско-куля */

export function discoVis() {
  const g = new THREE.Group(),
    ball = at(mesh(new THREE.SphereGeometry(0.5, 18, 12), MT.mirror), 0, 3.1, 0);
  g.add(tube(0.6, 0.7, 0.12, MT.carbon, 0, 0.06, 0), tube(0.05, 0.05, 3.9, MT.metal, 0.62, 1.95, 0), block(0.66, 0.05, 0.05, MT.metal, 0.31, 3.88, 0), tube(0.012, 0.012, 0.4, MT.metal, 0, 3.7, 0), ball);
  g.userData.ball = ball;
  return g;
}

const DANCE = /лялька|собака|курча|пінгвін|робот|кіт|корова|зомбі|слайм|качка/i,
  RIFF = [0, 0, 7, 0, 5, 5, 3, 7];

export function disco(p) {
  const e = mkEnt('Диско-куля', { on: true, saveOn: true }),
    b = fixed(p),
    g = discoVis(),
    ls = [0xff3a8a, 0x3aa8ff].map((c) => new Glow(c, 2.4, 16, 1));
  ls.forEach((l) => g.add(l));
  vbox(b, 1.1, 0.12, 1.1, 0, 0.06, 0);
  vbox(b, 0.1, 3.9, 0.1, 0.62, 1.95, 0);
  b.addShape(new CANNON.Sphere(0.5), new CANNON.Vec3(0, 3.1, 0));
  addPart(e, g, b);
  let t = 0,
    beat = -1;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Танці! Усі живі поруч стрибають у такт' : 'Вечірку закінчено');
  };
  e.tick = (dt) => {
    ls.forEach((l) => (l.intensity = e.on ? 2.4 : 0));
    if (!e.on) return;
    t += dt;
    g.userData.ball.rotation.y = t * 1.1;
    ls.forEach((l, i) => {
      const a = t * 1.4 + i * Math.PI;
      l.position.set(Math.cos(a) * 2.6, 1.6, Math.sin(a) * 2.6);
      l.color.setHSL((t * 0.13 + i * 0.4) % 1, 1, 0.55);
    });
    const k = Math.floor(t * 4);
    if (k === beat) return;
    beat = k;
    const q = b.position;
    if (k % 2 === 0) snd('drum', { at: q, vol: 0.9, gap: 0, pure: true, far: 40 });
    else snd('switchOn', { at: q, vol: 0.25, rate: 2.4, gap: 0, far: 30 });
    snd('note', { at: q, vol: 0.4, gap: 0, pure: true, far: 40, rate: Math.pow(2, (RIFF[k % 8] + (k % 32 < 16 ? 0 : -4) - 14) / 12) });
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * 6.28,
        r = 1 + Math.random() * 5;
      puff(q.x + Math.cos(a) * r, q.y + 0.1, q.z + Math.sin(a) * r, FWC[(Math.random() * FWC.length) | 0], 0.09, 0.7, 1.4);
    }
    if (k % 2) return;
    const up = world.gravity.y <= 0 ? 1 : -1;
    for (const o of ents) {
      if (o.remote || !DANCE.test(o.kind)) continue;
      const pt = o.parts[0];
      if (pt.frozen || pt.body.position.distanceTo(q) > 9 || Math.abs(pt.body.velocity.y) > 1.5) continue;
      for (const x of o.parts) {
        x.body.wakeUp();
        x.body.velocity.y += (o.parts.length > 1 ? 3 : 2.6) * up;
      }
      pt.body.angularVelocity.y += (Math.random() - 0.5) * 8;
    }
  };
  return e;
}

// Прибирає з «Скасувати» те, що з'явилося саме.
export const auto = (e) => {
  if (hist[hist.length - 1] === e) hist.pop();
  return e;
};

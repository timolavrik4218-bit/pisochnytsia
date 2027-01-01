// Скло: кольорове, вітраж, загартоване, броньоване, світне та інше.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { SET } from '../core/settings.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, ents, hist, mesh, mkEnt, removeEnt } from './core.js';
import { mpClaim } from '../multiplayer/room.js';
import { UP, world } from '../physics/world.js';
import { glassBits } from '../render/debris.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';

// size — ширина, висота, товщина. th — від якої швидкості удару страждає, м/с. hp — запас міцності (0 — б'ється одразу).
const pane = (id, name, m, o) => ({ id, name, m, size: [2, 1.6, 0.08], mass: 6, th: 5, hp: 0, ...o });

export const GLASS = [
  pane('glass', 'Скло', 'glass2'),
  pane('glassred', 'Червоне скло', 'glassRed'),
  pane('glassorange', 'Помаранчеве скло', 'glassOrange'),
  pane('glassyellow', 'Жовте скло', 'glassYellow'),
  pane('glassgreen', 'Зелене скло', 'glassGreen'),
  pane('glassblue', 'Синє скло', 'glassBlue'),
  pane('glasspurple', 'Фіолетове скло', 'glassPurple'),
  pane('glasspink', 'Рожеве скло', 'glassPink'),
  pane('glassdark', 'Тоноване скло', 'glassDark'),
  pane('glassfrost', 'Матове скло', 'glassFrost'),
  pane('glassart', 'Вітраж', 'glassArt', { art: true }),
  pane('glasstemper', 'Загартоване скло', 'glassTemper', { th: 11, hp: 25, mass: 10, crumbs: true }),
  pane('glassarmor', 'Броньоване скло', 'glassArmor', { size: [2, 1.6, 0.16], th: 12, hp: 100, mass: 60, frame: true }),
  pane('glassarmorbig', 'Броньована вітрина', 'glassArmor', { size: [4, 2.6, 0.22], th: 12, hp: 220, mass: 200, frame: true }),
  pane('glasshard', 'Незламне скло', 'glassHard', { size: [2, 1.6, 0.12], th: Infinity, hp: Infinity, mass: 40, frame: true }),
  pane('glassglow', 'Світне скло', 'glassGlow', { glow: true }),
  pane('glasssmart', 'Розумне скло', 'glassFrost', { smart: true }),
];

const GLOWS = [
  ['блакитне', 0x5fe0ff],
  ['рожеве', 0xff6ad5],
  ['зелене', 0x7dff8a],
  ['жовте', 0xffd75f],
  ['червоне', 0xff5a4a],
  ['біле', 0xffffff],
];

const ART = ['glassRed', 'glassYellow', 'glassGreen', 'glassBlue', 'glassPurple', 'glassOrange'];

const MARKS = 6; // стільки тріщин пам'ятаємо

/* Тріщини */

// Однакові в усіх гравців: випадковість залежить лише від місця удару.
function rng(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function star(g, x, y, R, rnd) {
  const n = 9 + ((rnd() * 5) | 0),
    rays = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.7) / n) * Math.PI * 2,
      L = R * (0.45 + rnd() * 0.55),
      pts = [[x, y]];
    let b = a;
    for (let k = 1; k <= 5; k++) {
      b += (rnd() - 0.5) * 0.25;
      pts.push([x + Math.cos(b) * L * (k / 5), y + Math.sin(b) * L * (k / 5)]);
    }
    rays.push(pts);
    g.lineWidth = 0.8 + rnd() * 1.4;
    g.beginPath();
    pts.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p)));
    g.stroke();
  }
  g.lineWidth = 0.9;
  for (let k = 1; k <= 3; k++)
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.3) continue;
      g.beginPath();
      g.moveTo(...rays[i][k]);
      g.lineTo(...rays[(i + 1) % n][k]);
      g.stroke();
    }
  const c = g.createRadialGradient(x, y, 0, x, y, R * 0.16);
  c.addColorStop(0, 'rgba(255,255,255,0.95)');
  c.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = c;
  g.fillRect(x - R, y - R, R * 2, R * 2);
}

function drawCracks(e) {
  const [w, h, d] = e.size,
    k = 420 / Math.max(w, h);
  if (!e.crack) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = MT.crack.clone();
    m.map = t;
    const geo = new THREE.BoxGeometry(w + 0.008, h + 0.008, d + 0.008);
    // На пласкому склі тріщина з обох боків в одному місці.
    if (!e.block) {
      const p = geo.attributes.position,
        uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    }
    const o = mesh(geo, m);
    o.raycast = () => {};
    o.renderOrder = 1;
    o.userData.own = true; // «Заморозка» не копіює матеріал
    e.parts[0].mesh.add(o);
    e.crack = { c, t, o, m };
    if (e.sides != null) showSides(geo, e.sides);
  }
  const { c, t } = e.crack,
    g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineJoin = 'round';
  for (const [x, y, s] of e.marks) star(g, x * c.width, (1 - y) * c.height, s * k, rng(Math.round(x * 100) * 131 + Math.round(y * 100) * 7919 + 1));
  t.needsUpdate = true;
  e.crack.o.visible = e.marks.length > 0;
}

function dropCracks(e) {
  if (!e.crack) return;
  e.crack.t.dispose();
  e.crack.m.dispose();
  e.crack.o.geometry.dispose();
  e.crack = null;
}

// Де саме вдарило: частки ширини й висоти від лівого нижнього кута.
function spot(e, at) {
  const b = e.parts[0].body,
    [w, h, d] = e.size,
    l = at ? b.pointToLocalFrame(new CANNON.Vec3(at.x, at.y, at.z)) : new CANNON.Vec3((Math.random() - 0.5) * w * 0.7, (Math.random() - 0.5) * h * 0.7, 0);
  let x = l.x / w,
    y = l.y / h;
  if (e.block) {
    const X = Math.abs(l.x),
      Y = Math.abs(l.y),
      Z = Math.abs(l.z);
    if (X >= Y && X >= Z) x = (-l.z / d) * Math.sign(l.x);
    else if (Y >= X && Y >= Z) y = (-l.z / d) * Math.sign(l.y);
    else x *= Math.sign(l.z) || 1;
  }
  const f = (v) => Math.round(Math.max(0.03, Math.min(0.97, v + 0.5)) * 100) / 100;
  return [f(x), f(y)];
}

/* Суцільне скло з блоків */

const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const FULL = 63;
const joints = new Map(); // набір видимих граней → спільна геометрія
let joined = 0;

function showSides(geo, mask) {
  const idx = [];
  for (let i = 0; i < 6; i++) if (mask & (1 << i)) idx.push(...[0, 2, 1, 2, 3, 1].map((k) => i * 4 + k));
  geo.setIndex(idx);
  return geo;
}

function setSides(e, mask) {
  if ((e.sides ?? FULL) === mask) return;
  e.sides = mask;
  if (!joints.has(mask)) joints.set(mask, showSides(new THREE.BoxGeometry(1, 1, 1), mask));
  e.parts[0].mesh.geometry = joints.get(mask);
  if (e.crack) showSides(e.crack.o.geometry, mask);
}

// Ховає грані між сусідніми блоками однакового скла, щоб усередині не було перегородок.
export function joinGlass() {
  const list = [];
  let dirty = false;
  for (const e of ents) {
    if (!e.glass || !e.block || e.dead) continue;
    const { body: b, frozen } = e.parts[0],
      p = b.position,
      fits = frozen && Math.abs(b.quaternion.w) > 0.99999,
      paint = e.paint || 0,
      o = e.joint;
    if (!o || o.fits !== fits || o.paint !== paint || (fits && (o.x !== p.x || o.y !== p.y || o.z !== p.z))) {
      e.joint = { x: p.x, y: p.y, z: p.z, fits, paint };
      dirty = true;
    }
    list.push(e);
  }
  if (!dirty && list.length === joined) return;
  joined = list.length;
  const near = (a, b) => Math.abs(a - b) < 0.02;
  for (const e of list) {
    const a = e.joint;
    let mask = FULL;
    if (a.fits)
      for (const f of list) {
        const b = f.joint;
        if (f === e || !b.fits || f.sid !== e.sid || b.paint !== a.paint || Math.abs(b.x - a.x) > 1.1 || Math.abs(b.z - a.z) > 1.1) continue;
        SIDES.forEach((d, i) => {
          if (near(b.x - a.x, d[0]) && near(b.y - a.y, d[1]) && near(b.z - a.z, d[2])) mask &= ~(1 << i);
        });
      }
    setSides(e, mask);
  }
}

/* Пошкодження */

// Удар по склу силою n. Звичайне б'ється одразу, міцне тріскається.
export function glassHit(e, n, at) {
  if (!e.glass || e.remote || e.dead || e.shatter || !(n > 0) || e.max === Infinity || SET.hardGlass) return;
  if (!e.max || (e.hp -= n) <= 0) {
    e.shatter = true;
    return;
  }
  if (n < 1) return;
  const last = e.marks[e.marks.length - 1];
  // Предмет торкається скла кількома кутами водночас: це одна велика тріщина, а не кілька дрібних.
  if (last && world.time - e.markT < 0.08) last[2] = Math.min(1, Math.round((last[2] + 0.12) * 100) / 100);
  else {
    e.marks.push([...spot(e, at), Math.round((0.35 + Math.min(1, n / 50) * 0.6) * 100) / 100]);
    if (e.marks.length > MARKS) e.marks.shift();
    e.markT = world.time;
  }
  drawCracks(e);
  snd('glassCrack', { at: at || e.parts[0].body.position, vol: 0.8 });
  const p = at || e.parts[0].body.position;
  for (let i = 0; i < 4; i++) puff(p.x, p.y, p.z, 0xe8f4f8, 0.05, 0.5, Math.random() * 1.5, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
}

// Лазер: звичайне ріже одразу, міцне плавить поступово.
export function glassLaser(e, dt, at) {
  if (!e.max) {
    glassHit(e, 1, at);
    return;
  }
  e.burnT = (e.burnT || 0) + dt;
  if (e.burnT < 0.5) return;
  e.burnT = 0;
  glassHit(e, 8, at);
}

// Робить предмет скляним. o — рядок із GLASS або такі самі поля.
export function makeGlass(e, o) {
  const b = e.parts[0].body;
  Object.assign(e, { glass: true, size: o.size, max: o.hp || 0, hp: o.hp || 0, marks: [], look: o });
  if (o.th !== Infinity)
    b.addEventListener('collide', (ev) => {
      const c = ev.contact;
      if (!c || !e.glass) return;
      const v = Math.abs(c.getImpactVelocityAlongNormal());
      if (v <= o.th) return;
      // Важче б'є сильніше; об землю скло б'ється власною вагою.
      const other = ev.body,
        kg = (other.ent && other.ent.parts.find((p) => p.body === other)?.mass) || other.mass || o.mass,
        at = c.bi === b ? b.position.vadd(c.ri) : b.position.vadd(c.rj);
      const n = (v - o.th) * (0.4 + Math.min(kg, 60) / 25);
      // Закріплене скло друга не відчуває моїх предметів у нього в грі, тож удар рахую я.
      if (e.remote && e.parts[0].frozen && other.ent && !other.ent.remote)
        queueMicrotask(() => {
          mpClaim(e);
          glassHit(e, n, at);
        });
      else glassHit(e, n, at);
    });
  e.info = () => (e.max === Infinity ? 'незламне' : e.max && e.hp < e.max ? 'міцність ' + Math.max(1, Math.round((e.hp / e.max) * 100)) + '%' : '');
  if (e.max && e.max !== Infinity) {
    e.keep = true;
    e.aux = () => [Math.round(e.hp), ...e.marks.flat()];
    e.setAux = (a) => {
      if (!Array.isArray(a) || !a.every(Number.isFinite) || a.length > 1 + MARKS * 3 || a.length % 3 !== 1) return;
      const key = a.join();
      if (key === e.auxKey) return;
      e.auxKey = key;
      e.hp = Math.max(1, Math.min(e.max, a[0]));
      e.marks = [];
      for (let i = 1; i < a.length; i += 3) e.marks.push([a[i], a[i + 1], Math.max(0.1, Math.min(1, a[i + 2]))]);
      if (e.marks.length || e.crack) drawCracks(e);
    };
  }
  const gone = e.onGone;
  e.onGone = () => {
    if (gone) gone();
    dropCracks(e);
  };
}

/* Предмети */

function visOf(o) {
  const g = new THREE.Group(),
    [w, h, d] = o.size;
  g.add(mesh(new THREE.BoxGeometry(w, h, d), MT[o.m]));
  if (o.frame) {
    const t = 0.07,
      bar = (a, b, x, y) => {
        const m = mesh(new THREE.BoxGeometry(a, b, d + 0.05), MT.metal);
        m.position.set(x, y, 0);
        m.userData.noPaint = true;
        g.add(m);
      };
    for (const s of [-1, 1]) {
      bar(w, t, 0, s * (h / 2 - t / 2));
      bar(t, h - t * 2, s * (w / 2 - t / 2), 0);
    }
  }
  return g;
}

function make(o, p) {
  const e = mkEnt(o.name),
    [w, h, d] = o.size,
    b = new CANNON.Body({ mass: o.mass }),
    g = visOf(o),
    sheet = g.children[0];
  b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
  b.position.set(p.x, p.y + h / 2 + 0.02, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  sheet.castShadow = false;
  makeGlass(e, o);
  if (o.glow || o.smart) {
    sheet.material = sheet.material.clone();
    sheet.userData.own = true; // «Фарба» не копіює матеріал удруге
    let mode = 0,
      L = null;
    if (o.glow) {
      L = new Glow(GLOWS[0][1], 3, 9, 1.4);
      g.add(L);
    }
    const show = () => {
      if (L) {
        sheet.material.color.setHex(GLOWS[mode][1]);
        L.color.setHex(GLOWS[mode][1]);
      } else {
        sheet.material.opacity = mode ? 0.16 : 0.92;
        sheet.material.roughness = mode ? 0.05 : 0.95;
      }
    };
    show();
    e.use = () => {
      mode = (mode + 1) % (L ? GLOWS.length : 2);
      show();
      snd('link', { vol: 0.4 });
      toast(L ? 'Світло: ' + GLOWS[mode][0] : mode ? 'Скло прозоре' : 'Скло непрозоре');
    };
    e.keep = true;
    e.aux = () => [mode];
    e.setAux = (a) => {
      const n = Array.isArray(a) ? a[0] : -1;
      if (!Number.isInteger(n) || n < 0 || n >= (L ? GLOWS.length : 2) || n === mode) return;
      mode = n;
      show();
    };
  } else
    e.use = () =>
      toast(
        e.max === Infinity
          ? 'Це скло ніщо не розіб’є'
          : e.max
            ? o.name + ': міцність ' + Math.round((e.hp / e.max) * 100) + '%'
            : o.name + ' б’ється від сильного удару. Перефарбувати можна інструментом «Фарба»',
      );
  return e;
}

export const GLASS_SP = GLASS.map((o) => ({ id: o.id, name: o.name, vis: () => visOf(o), make: (p) => make(o, p) }));

/* Уламки */

export function shatterEnt(e) {
  const b = e.parts[0].body,
    pos = b.position.clone(),
    q = b.quaternion.clone(),
    v = b.velocity.clone(),
    [W, H, D] = e.size || [2, 1.6, 0.08],
    o = e.look || {},
    root = e.parts[0].mesh,
    own = (root.isMesh ? root : root.children[0]).material;
  e.quiet = true;
  removeEnt(e);
  snd('glassBreak', { at: pos, vol: e.max ? 1.1 : 0.85, rate: o.crumbs ? 1.25 : W > 3 ? 0.8 : 1 });
  glassBits(pos, q, W, H, v);
  const n = o.crumbs ? 22 : W > 3 ? 20 : 12;
  for (let i = 0; i < n; i++) {
    const s0 = o.crumbs ? 0.08 : 0.2,
      s1 = o.crumbs ? 0.08 : 0.3,
      w = s0 + Math.random() * s1,
      h = s0 + Math.random() * s1,
      t = o.crumbs ? 0.08 : Math.min(D, 0.16),
      wp = pos.vadd(q.vmult(new CANNON.Vec3((Math.random() - 0.5) * (W - 0.2), (Math.random() - 0.5) * (H - 0.2), (Math.random() - 0.5) * (D - t))));
    const s = mkEnt('Уламок скла', { life: 8 });
    hist.pop();
    const sb = new CANNON.Body({ mass: 0.4 });
    sb.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, t / 2)));
    sb.position.copy(wp);
    sb.quaternion.copy(q);
    sb.velocity.set(v.x + (Math.random() - 0.5) * 4, v.y + Math.random() * 3, v.z + (Math.random() - 0.5) * 4);
    sb.angularVelocity.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    const m = mesh(new THREE.BoxGeometry(w, h, t), o.art ? MT[ART[i % ART.length]] : own);
    addPart(s, m, sb);
    m.castShadow = false;
    s.tick = (dt) => {
      s.life -= dt;
      if (s.life <= 0) s.gone = true;
    };
  }
}

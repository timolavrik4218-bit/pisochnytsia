// Дерева й кущі: вигляд, фізичне тіло, предмет для інвентаря.
// Поки рослина росте, її частина «заморожена». Удар, вибух, хапач чи «Заморозка» виривають її з землі.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CANNON } from '../physics/cannon.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { ANI } from '../render/renderer.js';
import { addPart, mkEnt } from './core.js';
import { setFrozen } from './modifiers.js';

// h — висота, cy — центр мас, hard — який удар (маса × швидкість) ламає.
export const KIND = {
  oak: { name: 'Дуб', bark: 'barkOak', h: 6.2, cy: 2.5, mass: 160, hard: 900, leaf: 0x5f9a35, box: [0.24, 3.4], balls: [[4.5, 1.5]] },
  birch: { name: 'Береза', bark: 'barkBirch', h: 7, cy: 2.8, mass: 90, hard: 500, leaf: 0x8fb545, box: [0.15, 3.6], balls: [[4.8, 0.95]] },
  pine: { name: 'Ялинка', bark: 'barkPine', h: 7.6, cy: 2.6, mass: 130, hard: 750, leaf: 0x3d7040, box: [0.17, 6.4], balls: [[2.4, 1], [4.4, 0.6]] },
  bush: { name: 'Кущ', bark: 'barkOak', h: 1.2, cy: 0.55, mass: 8, hard: 0, leaf: 0x5c9440, soft: true, balls: [[0.55, 0.5]] },
};

export const SIZES = { s: 0.75, '': 1, l: 1.3 };

/* Випадковість, однакова в усіх гравців */

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Текстури */

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  return { c, g };
}

function barkTex(base, dark, birch) {
  const r = rng(7),
    { c } = canvas(128, 128, (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < (birch ? 26 : 150); i++) {
        g.fillStyle = `rgba(${dark},${birch ? 0.45 + r() * 0.4 : 0.1 + r() * 0.3})`;
        if (birch) g.fillRect(r() * w - 8, r() * h, 8 + r() * 26, 1.5 + r() * 3.5);
        else g.fillRect(r() * w, r() * h - 12, 1.5 + r() * 3, 14 + r() * 34);
      }
    }),
    t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Ліворуч гілка з листям, праворуч ялинова лапа.
function leafTex() {
  const r = rng(11),
    S = 256,
    { g } = canvas(S * 2, S, (g) => {
      for (let i = 0; i < 150; i++) {
        const a = r() * 6.28,
          d = Math.sqrt(r()) * 104,
          l = 13 + r() * 9,
          v = 120 + (i / 150) * 95 + r() * 40;
        g.save();
        g.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
        g.rotate(a + (r() - 0.5) * 2);
        g.fillStyle = `rgb(${v * 0.94},${v},${v * 0.86})`;
        g.beginPath();
        g.moveTo(-l, 0);
        g.quadraticCurveTo(0, -l * 0.8, l, 0);
        g.quadraticCurveTo(0, l * 0.8, -l, 0);
        g.fill();
        g.strokeStyle = 'rgba(40,50,25,.35)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(-l, 0);
        g.lineTo(l * 0.8, 0);
        g.stroke();
        g.restore();
      }
      const needles = (x0, y0, x1, y1, len) => {
        const n = Math.hypot(x1 - x0, y1 - y0) / 2.6,
          a = Math.atan2(y1 - y0, x1 - x0);
        for (let i = 0; i < n; i++)
          for (const s of [-1, 1]) {
            const k = i / n,
              x = x0 + (x1 - x0) * k,
              y = y0 + (y1 - y0) * k,
              q = a + s * (0.7 + r() * 0.4),
              l = len * (1 - k * 0.45),
              v = 110 + r() * 120;
            g.strokeStyle = `rgb(${v * 0.9},${v},${v * 0.92})`;
            g.lineWidth = 2.4;
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l);
            g.stroke();
          }
      };
      g.lineCap = 'round';
      for (let i = 0; i < 11; i++) {
        const x = S + 8 + i * 19,
          l = 104 * (1 - i / 13);
        for (const s of [-1, 1]) needles(x, S / 2, x + l * 0.62, S / 2 + s * l, 15);
      }
      needles(S + 2, S / 2, S * 2 - 18, S / 2, 20);
    }),
    d = g.getImageData(0, 0, S * 2, S);
  // Прозорі точки теж зелені, щоб краї листя не темніли.
  for (let i = 0; i < d.data.length; i += 4)
    if (d.data[i + 3] < 100) {
      d.data[i] = 150;
      d.data[i + 1] = 160;
      d.data[i + 2] = 138;
    }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), S * 2, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, ANI);
  t.needsUpdate = true;
  return t;
}

const lam = (o) => new THREE.MeshLambertMaterial(o);

Object.assign(MT, {
  barkOak: lam({ map: barkTex('#7d6248', '40,26,14') }),
  barkPine: lam({ map: barkTex('#6e4c36', '34,20,12') }),
  barkBirch: lam({ map: barkTex('#e4e2d8', '34,32,30', true) }),
  leaf: lam({ map: leafTex(), alphaTest: 0.38, vertexColors: true }),
});

/* Форми */

function trunkGeo(k) {
  const r = rng(3),
    list = [],
    tube = (from, to, r0, r1, seg) => {
      const d = new THREE.Vector3().subVectors(to, from),
        l = d.length(),
        g = new THREE.CylinderGeometry(r1, r0, l, seg, 1, true),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r0 * 6)), uv.getY(i) * l * 0.7);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
      list.push(g);
    },
    v = (x, y, z) => new THREE.Vector3(x, y, z);
  if (k === 'bush') for (let i = 0; i < 5; i++) tube(v(0, 0, 0), v(Math.cos(i * 1.26) * 0.4, 0.75, Math.sin(i * 1.26) * 0.4), 0.035, 0.012, 4);
  else {
    const K = KIND[k],
      R = K.box[0],
      top = k === 'pine' ? K.h - 0.3 : K.h * 0.82;
    tube(v(0, -0.15, 0), v(0, 0.45, 0), R * 1.55, R * 1.08, 8);
    tube(v(0, 0.45, 0), v(0, top * 0.55, 0), R * 1.08, R * 0.72, 8);
    tube(v(0, top * 0.55, 0), v(0, top, 0), R * 0.72, R * 0.16, 7);
    if (k !== 'pine')
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4,
          y = top * (0.42 + i * 0.06),
          l = (k === 'oak' ? 1.15 : 0.6) * (0.8 + r() * 0.4);
        tube(v(0, y, 0), v(Math.cos(a) * l, y + l * 0.75, Math.sin(a) * l), R * 0.42, R * 0.1, 5);
      }
  }
  return mergeGeometries(list);
}

const BLOBS = {
  oak: [[0, 4.5, 0, 1.45, 18], [1.25, 3.9, 0.35, 1.05, 13], [-1.15, 4, 0.55, 1.1, 13], [0.2, 3.95, -1.25, 1.05, 13], [-0.25, 5.4, 0.05, 1.05, 13], [0.15, 3.85, 1.35, 1, 12]],
  birch: [[0.35, 3.3, 0.2, 0.8, 10], [-0.35, 4, -0.2, 0.9, 12], [0.3, 4.8, -0.1, 0.9, 12], [-0.1, 5.6, 0.15, 0.8, 11], [0, 6.35, 0, 0.55, 7]],
  bush: [[0, 0.62, 0, 0.42, 12], [0.4, 0.45, 0.1, 0.34, 8], [-0.3, 0.45, 0.3, 0.34, 8], [-0.1, 0.45, -0.4, 0.34, 8]],
};

function leafGeo(k) {
  const r = rng(k.length * 17 + 5),
    pos = [],
    nor = [],
    uv = [],
    col = [],
    idx = [],
    tint = new THREE.Color(KIND[k].leaf),
    c = new THREE.Vector3(),
    n = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    q = new THREE.Vector3(),
    H = KIND[k].h,
    mid = new THREE.Vector3(0, k === 'pine' ? H * 0.3 : k === 'bush' ? 0.3 : H * 0.6, 0);
  // Картка з листям: центр c, півсторони a і b. Нормалі дивляться від середини крони, тож світло лягає м'яко.
  const card = (u0, shade) => {
    const s = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      q.copy(c).addScaledVector(a, x).addScaledVector(b, y);
      pos.push(q.x, q.y, q.z);
      n.subVectors(q, mid).normalize();
      n.y += 0.35;
      n.normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(u0 + ((x + 1) / 2) * 0.5, (y + 1) / 2);
      const l = shade * (0.62 + 0.5 * Math.min(1, Math.max(0, (q.y - mid.y * 0.6) / (H - mid.y * 0.6))));
      col.push(tint.r * l, tint.g * l, tint.b * l);
    }
    idx.push(s, s + 1, s + 2, s, s + 2, s + 3, s, s + 2, s + 1, s, s + 3, s + 2);
  };
  if (k === 'pine') {
    for (let j = 0; j < 11; j++) {
      const t = j / 10,
        y = 1.15 + t * 5.9,
        R = 2.1 * (1 - t) ** 0.85 + 0.3,
        m = Math.round(9 - t * 4);
      for (let i = 0; i < m; i++) {
        const f = (i / m) * 6.283 + j * 1.3 + r() * 0.35,
          l = R * (0.88 + r() * 0.24),
          dx = Math.cos(f),
          dz = Math.sin(f),
          drop = 0.3 + (1 - t) * 0.2;
        a.set(dx * l * 0.5, -drop * l * 0.5, dz * l * 0.5);
        b.set(-dz * l * 0.46, (r() - 0.5) * 0.35 * l, dx * l * 0.46);
        c.set(dx * l * 0.5, y - drop * l * 0.5 + 0.12, dz * l * 0.5);
        card(0.5, 0.85 + r() * 0.35);
      }
    }
    for (const f of [0, 1.57]) {
      a.set(0, 0.45, 0);
      b.set(Math.cos(f) * 0.3, 0, Math.sin(f) * 0.3);
      c.set(0, H - 0.45, 0);
      card(0.5, 1.1);
    }
  } else
    for (const [x, y, z, R, m] of BLOBS[k])
      for (let i = 0; i < m; i++) {
        const h = 1 - (2 * (i + 0.5)) / m,
          w = Math.sqrt(1 - h * h),
          f = i * 2.39996 + r() * 0.5,
          size = R * (k === 'bush' ? 0.95 : 0.72) * (0.85 + r() * 0.35);
        n.set(Math.cos(f) * w, h, Math.sin(f) * w);
        c.set(x, y, z).addScaledVector(n, R * 0.62);
        n.x += (r() - 0.5) * 1.1;
        n.y += (r() - 0.5) * 1.1;
        n.z += (r() - 0.5) * 1.1;
        n.normalize();
        a.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(n).normalize();
        b.crossVectors(n, a).multiplyScalar(size);
        a.multiplyScalar(size);
        card(0, 0.82 + r() * 0.36);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export const GEO = {};

for (const k in KIND) GEO[k] = { trunk: trunkGeo(k), leaves: leafGeo(k) };

/* Предмет */

export function plantVis(k, s = 1) {
  const K = KIND[k],
    g = new THREE.Group(),
    sway = new THREE.Group(),
    t = new THREE.Mesh(GEO[k].trunk, MT[K.bark]),
    l = new THREE.Mesh(GEO[k].leaves, MT.leaf);
  sway.add(t, l);
  sway.scale.setScalar(s);
  sway.position.y = -K.cy * s;
  g.add(sway);
  Object.assign(g.userData, { sway, leaves: l });
  return g;
}

export function plantBody(k, s, mass) {
  const K = KIND[k],
    b = new CANNON.Body({ mass, linearDamping: 0.04, angularDamping: 0.22 });
  if (K.box) {
    const [r, h] = K.box;
    b.addShape(new CANNON.Box(new CANNON.Vec3(r * s, (h * s) / 2, r * s)), new CANNON.Vec3(0, (h / 2 - K.cy) * s, 0));
  }
  for (const [y, r] of K.balls) b.addShape(new CANNON.Sphere(r * s), new CANNON.Vec3(0, (y - K.cy) * s, 0));
  return b;
}

export const newSway = () => ({ lx: 0, lz: 0, vx: 0, vz: 0 });

export function plant(p, k, s = 1) {
  const K = KIND[k],
    e = mkEnt(K.name, { plant: { k, s, ...newSway() } }),
    b = plantBody(k, s, Math.round(K.mass * s ** 2.5)),
    g = plantVis(k, s);
  b.position.set(p.x, p.y + K.cy * s, p.z);
  b.quaternion.setFromAxisAngle(UP, Math.random() * 6.28);
  addPart(e, g, b);
  setFrozen(e.parts[0], true);
  e.use = () => {
    const a = Math.random() * 6.28;
    e.plant.vx += Math.cos(a) * 2;
    e.plant.vz += Math.sin(a) * 2;
  };
  return e;
}

const up = new CANNON.Vec3(),
  Y = new CANNON.Vec3(0, 1, 0);

// Чи рослина ще стоїть у землі.
export function rooted(e) {
  const p = e.parts[0];
  if (!e.plant || !p || !p.frozen) return false;
  p.body.quaternion.vmult(Y, up);
  return up.y > 0.95;
}

// Валить рослину в бік (dx, dz): низ лишається на місці, верх падає.
export function topple(e, dx, dz, power) {
  const p = e.parts[0],
    b = p.body,
    l = Math.hypot(dx, dz) || 1,
    w = Math.min(3, 0.75 + power),
    K = KIND[e.plant.k],
    v = w * K.cy * e.plant.s;
  dx /= l;
  dz /= l;
  if (p.frozen) setFrozen(p, false);
  b.angularVelocity.set(dz * w, 0, -dx * w);
  b.velocity.set(dx * v, K.soft ? 2 + power * 2 : power * 0.8, dz * v);
  b.wakeUp();
}

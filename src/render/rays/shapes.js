// Форми для променів. Кулі, коробки й циліндри рахуємо формулами, решту — трикутниками з власним деревом коробок.
import { Sheet } from './sheet.js';
import { grow } from './tree.js';

export const ROOM = 16384; // стільки перших вузлів займає дерево предметів (world.js)

export const nodes = new Sheet(64), // по дві точки на вузол
  tris = new Sheet(64); // по чотири точки на трикутник

const KIND = { box: 0, ball: 1, cone: 2, mesh: 3 };

let nodeTop = ROOM,
  triTop = 0,
  known = new WeakMap(), // геометрія → форма
  same = new Map(), // однакові сітки ділять одне дерево
  busy = 0; // скільки трикутників перечитано за цей кадр

// Сітки зниклих предметів колись заповнять пам'ять: тоді забуваємо все, а потрібне складеться наново.
export function forget() {
  nodeTop = ROOM;
  triTop = 0;
  known = new WeakMap();
  same = new Map();
}

export const crowded = () => triTop > 600000;

export const newFrame = () => (busy = 0);

const near = (a, b, e) => Math.abs(a - b) <= e;

// Форма за формулою, якщо сітка справді така, або null.
function simple(g, b) {
  const p = g.parameters,
    at = g.attributes.position,
    w = b.max.x - b.min.x,
    h = b.max.y - b.min.y,
    d = b.max.z - b.min.z,
    c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2];
  if (!p) return null;
  if (g.type === 'BoxGeometry') {
    for (let i = 0; i < at.count; i++)
      if (!(near(Math.abs(at.getX(i) - c[0]), w / 2, 1e-3) && near(Math.abs(at.getY(i) - c[1]), h / 2, 1e-3) && near(Math.abs(at.getZ(i) - c[2]), d / 2, 1e-3))) return null;
    return { kind: KIND.box, c, s: [w / 2, h / 2, d / 2] };
  }
  if (g.type === 'SphereGeometry' || (g.type === 'IcosahedronGeometry' && p.detail > 1)) {
    const r = p.radius;
    if (g.type === 'SphereGeometry' && p.widthSegments < 8) return null;
    for (let i = 0; i < at.count; i += 3) if (!near(Math.hypot(at.getX(i) - c[0], at.getY(i) - c[1], at.getZ(i) - c[2]), r, r * 0.03)) return null;
    return Math.min(w, h, d) < r * 1.85 ? null : { kind: KIND.ball, c, s: [r, r, r] };
  }
  if ((g.type === 'CylinderGeometry' || g.type === 'ConeGeometry') && !p.openEnded && p.radialSegments >= 10 && p.thetaLength > 6.28) {
    const top = g.type === 'ConeGeometry' ? 0 : p.radiusTop,
      bottom = g.type === 'ConeGeometry' ? p.radius : p.radiusBottom,
      R = Math.max(top, bottom);
    // Перша точка сітки лежить на верхньому краю з боку z: так видно, що циліндр не повертали.
    if (!near(h, p.height, 1e-3) || !near(at.getY(0) - c[1], h / 2, 1e-3) || !near(Math.hypot(at.getX(0) - c[0], at.getZ(0) - c[2]), top, R * 0.06 + 1e-3)) return null;
    return { kind: KIND.cone, c, s: [R, h / 2, R], k: (top - bottom) / R };
  }
  return null;
}

/* Трикутники */

// Два числа від −8 до 8 в одному.
const pair = (a, b) => {
  const q = (v) => Math.max(0, Math.min(4095, Math.round((v + 8) * 256)));
  return q(a) * 4096 + q(b);
};

// Напрям в одному числі: розгортка кулі на квадрат.
const way = (x, y, z) => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / s,
    b = z / s;
  if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
  const q = (v) => Math.round((v * 0.5 + 0.5) * 4095);
  return q(a) * 4096 + q(b);
};

// old — місце тієї самої сітки, якщо вона лише ворухнулася. Повертає { root, from, n } або null.
function meshed(g, thin, old) {
  const P = g.attributes.position,
    N = g.attributes.normal,
    T = g.attributes.uv,
    C = g.attributes.color,
    idx = g.index,
    all = (idx ? idx.count : P.count) / 3,
    box = [],
    keep = [],
    v = new Float64Array(9),
    at = (i) => (idx ? idx.getX(i) : i);
  for (let t = 0; t < all; t++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let j = 0; j < 3; j++) {
      const i = at(t * 3 + j),
        x = P.getX(i),
        y = P.getY(i),
        z = P.getZ(i);
      v[j * 3] = x;
      v[j * 3 + 1] = y;
      v[j * 3 + 2] = z;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    const ax = v[3] - v[0], ay = v[4] - v[1], az = v[5] - v[2], bx = v[6] - v[0], by = v[7] - v[1], bz = v[8] - v[2];
    if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) < 1e-9) continue;
    // Листя намальоване з обох боків, а променю досить одного.
    if (thin && t % 4 > 1) continue;
    keep.push(t);
    box.push(x0, y0, z0, x1, y1, z1);
  }
  const n = keep.length;
  if (!n) return null;
  const here = old && old.n === n,
    root = here ? old.root : nodeTop,
    from = here ? old.from : triTop;
  nodes.fit((root + n * 2) * 2);
  tris.fit((from + n) * 4);
  const order = new Uint32Array(n),
    many = grow(Float64Array.from(box), n, 3, nodes.data, root, order);
  for (let i = 0; i < many; i++) {
    const o = (root + i) * 8 + 7;
    if (nodes.data[o] >= 0) nodes.data[o] += from * 8;
  }
  nodes.touch(root * 2, (root + many) * 2);
  const D = tris.data;
  for (let k = 0; k < n; k++) {
    const t = keep[order[k]],
      o = (from + k) * 16;
    let r = 0,
      gr = 0,
      b = 0;
    for (let j = 0; j < 3; j++) {
      const i = at(t * 3 + j);
      for (let a = 0; a < 3; a++) D[o + j * 4 + a] = P.getComponent(i, a) - (j ? D[o + a] : 0);
      D[o + j * 4 + 3] = T ? pair(T.getX(i), T.getY(i)) : pair(0.5, 0.5);
      D[o + 12 + j] = N ? way(N.getX(i), N.getY(i), N.getZ(i)) : 0;
      if (C) {
        r += C.getX(i) / 3;
        gr += C.getY(i) / 3;
        b += C.getZ(i) / 3;
      }
    }
    if (!C) r = gr = b = 1;
    const q = (x) => Math.max(0, Math.min(127, Math.round(Math.sqrt(x) * 127))),
      part = g.groups.length > 1 ? Math.max(0, g.groups.findIndex((x) => t * 3 >= x.start && t * 3 < x.start + x.count)) & 7 : 0;
    D[o + 15] = ((q(r) * 128 + q(gr)) * 128 + q(b)) * 8 + part;
  }
  tris.touch(from * 4, (from + n) * 4);
  if (!here) {
    nodeTop += old === undefined ? many : n * 2;
    triTop += n;
  }
  return { root, from, n };
}

// Що це за сітка для променів: { kind, c — середина, s — півсторони, k — звуження або корінь дерева, b — межі }.
export function shapeOf(g, thin) {
  let s = known.get(g);
  const v = g.attributes.position && g.attributes.position.version;
  // Прапор майорить щокадру: його сітку перечитуємо на тому самому місці. Якщо таких забагато, решта зачекає.
  if (s && (s.v === v || busy > 3000)) return s.ok ? s : null;
  const was = s;
  if (!g.boundingBox || was) g.computeBoundingBox();
  const b = g.boundingBox,
    q = simple(g, b);
  if (q) s = q;
  else if (was) {
    const own = meshed(g, thin, was.own || null);
    s = { kind: KIND.mesh, c: [0, 0, 0], s: [1, 1, 1], k: own && own.root, own, off: !own };
    busy += own ? own.n : 0;
  } else {
    // Однакові деталі різних предметів мають однакові точки.
    const P = g.attributes.position;
    let key = g.type + P.count + ':' + (g.index ? g.index.count : 0);
    for (let i = 0; i < P.count; i += Math.max(1, P.count >> 5)) key += ',' + P.getX(i).toFixed(3) + ',' + P.getY(i).toFixed(3) + ',' + P.getZ(i).toFixed(3);
    let p = same.get(key);
    if (p === undefined) {
      p = meshed(g, thin);
      same.set(key, p);
    }
    s = { kind: KIND.mesh, c: [0, 0, 0], s: [1, 1, 1], k: p && p.root, off: !p };
  }
  s.ok = !s.off;
  s.v = v;
  s.b = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
  s.size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  known.set(g, s);
  return s.ok ? s : null;
}


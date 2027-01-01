// Що бачать промені: предмети, дерева й стіни сцени, їхні матеріали й текстури.
import * as THREE from 'three';
import { stumpMesh, wildMeshes } from '../../world/forest.js';
import { FROST } from '../materials.js';
import { R, cam, scene } from '../renderer.js';
import { crowded, forget, newFrame, nodes, shapeOf, tris } from './shapes.js';
import { Sheet } from './sheet.js';
import { grow } from './tree.js';

const MAX = 5400, // предметів у дереві
  PANES = 2700, // зі скла й води
  OBJ = 7, // точок на предмет
  MAT = 4, // точок на матеріал
  FOREST = 85; // далі дерева без променів, як і без звичайних тіней

// Позначки предметів: світиться сам, скло, листя, багато матеріалів, вода.
const SHINES = 1,
  GLASS = 2,
  LEAF = 4,
  MANY = 8,
  WATER = 16;

export const objs = new Sheet(16),
  mats = new Sheet(4);

/* Текстури */

const SIDE = 256,
  LAYERS = 128,
  pages = new Map(), // картинка → { i — шар, v — версія }
  waiting = [];

export const atlas = new THREE.DataArrayTexture(null, SIDE, SIDE, LAYERS);

atlas.colorSpace = THREE.SRGBColorSpace;
atlas.wrapS = atlas.wrapT = THREE.RepeatWrapping;
atlas.magFilter = THREE.LinearFilter;
atlas.minFilter = THREE.LinearMipmapLinearFilter;
atlas.generateMipmaps = true;
atlas.source.dataReady = false; // картинки допишемо самі, по одному шару
atlas.needsUpdate = true;

const canvas = () => {
  const c = document.createElement('canvas');
  c.width = c.height = SIDE;
  return c;
};

const sheet = canvas(),
  ink = sheet.getContext('2d');

function pageOf(t) {
  const s = t.source;
  let p = pages.get(s);
  if (!p) {
    if (pages.size >= LAYERS) return -1;
    p = { i: pages.size, v: -1, on: false };
    pages.set(s, p);
  }
  if (p.v !== s.version) {
    p.v = s.version;
    waiting.push([p, t]);
  }
  return p.on ? p.i : -1;
}

// Кілька картинок за кадр, щоб гра не смикалася.
function paint() {
  if (!waiting.length) return;
  const gl = R.getContext(),
    s = R.state;
  if (!R.properties.get(atlas).__webglTexture) R.initTexture(atlas);
  s.activeTexture(gl.TEXTURE0);
  s.bindTexture(gl.TEXTURE_2D_ARRAY, R.properties.get(atlas).__webglTexture);
  s.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  s.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  s.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const [p, t] of waiting.splice(0, 8)) {
    let im = t.source.data;
    if (!im || !im.width) continue;
    if (im.data) {
      const c = canvas();
      c.width = im.width;
      c.height = im.height;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data.buffer, im.data.byteOffset, im.width * im.height * 4), im.width, im.height), 0, 0);
      im = c;
    }
    ink.setTransform(1, 0, 0, t.flipY ? -1 : 1, 0, t.flipY ? SIDE : 0);
    ink.clearRect(0, 0, SIDE, SIDE);
    ink.drawImage(im, 0, 0, SIDE, SIDE);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, p.i, SIDE, SIDE, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    p.on = true;
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  s.unbindTexture();
}

/* Матеріали */

const places = new Map(); // матеріал → рядок; складається щокадру

let matN = 0;

function write(m) {
  mats.fit((matN + 1) * MAT);
  const D = mats.data,
    o = matN++ * MAT * 4,
    t = m.map,
    c = m.color,
    e = m.emissive,
    k = e && e.getHex() !== FROST ? m.emissiveIntensity : 0, // замерзле лише синіє, а не світить довкола
    basic = m.isMeshBasicMaterial;
  D[o] = c ? c.r : 1;
  D[o + 1] = c ? c.g : 1;
  D[o + 2] = c ? c.b : 1;
  D[o + 3] = t ? pageOf(t) : -1;
  D[o + 4] = t ? t.repeat.x : 1;
  D[o + 5] = t ? t.repeat.y : 1;
  D[o + 6] = t ? t.offset.x : 0;
  D[o + 7] = t ? t.offset.y : 0;
  // Карта шорсткості нерівна, тож беремо щось середнє.
  D[o + 8] = m.roughnessMap ? 0.8 : m.roughness ?? (m.isMeshPhongMaterial ? 0.1 : 1);
  D[o + 9] = m.metalness || 0;
  D[o + 10] = m.transparent ? m.opacity : 1;
  D[o + 11] = basic ? 1 : 0;
  D[o + 12] = e ? e.r * k : 0;
  D[o + 13] = e ? e.g * k : 0;
  D[o + 14] = e ? e.b * k : 0;
  D[o + 15] = 0;
}

function place(m) {
  let i = places.get(m);
  if (i === undefined) {
    i = matN;
    places.set(m, i);
    if (Array.isArray(m)) for (let k = 0; k < 8; k++) write(m[Math.min(k, m.length - 1)]);
    else write(m);
  }
  return i;
}

// Вода й лід (mirror у materials.js).
const wet = (m) => m.blending === THREE.CustomBlending && m.blendDstAlpha === THREE.OneFactor;

// Чим предмет є для променів, або −1, якщо він для них не існує.
function flagsOf(o, m) {
  if (!m || !m.visible || m.isShaderMaterial || m.wireframe || m.blending === THREE.AdditiveBlending) return -1;
  if (m.transparent && m.opacity < 0.97) {
    if (wet(m)) return WATER | GLASS;
    return m.isMeshBasicMaterial || !m.depthWrite || m.opacity < 0.05 ? -1 : GLASS;
  }
  if (m.transparent && !m.depthWrite) return -1;
  if (!o.frustumCulled && !o.castShadow) return -1; // небо, земля, трава, сніг
  return m.isMeshBasicMaterial ? SHINES : m.alphaTest > 0 ? LEAF : 0;
}

/* Предмети */

class Thing {
  constructor() {
    this.a = new Float32Array(OBJ * 4); // те, що читає відеокарта
    this.b = new Float64Array(6); // межі у світі
    this.M = new Float64Array(16).fill(NaN); // де був
    this.s = null;
    this.step = -9; // коли востаннє рухався
  }

  // Повертає true, якщо щось змінилося.
  set(E, at, s, now) {
    const M = this.M,
      a = this.a;
    let same = this.s === s;
    for (let i = 0; same && i < 16; i++) same = M[i] === E[at + i];
    if (same) {
      if (this.step !== now - 1) return false;
      // Щойно зупинився: попереднє місце тепер таке саме.
      a.set(this.f, 12);
      return true;
    }
    const first = this.s !== s;
    for (let i = 0; i < 16; i++) M[i] = E[at + i];
    this.s = s;
    this.step = now;
    const [x, y, z] = s.c,
      [p, q, r] = s.s,
      m00 = M[0] * p, m10 = M[1] * p, m20 = M[2] * p,
      m01 = M[4] * q, m11 = M[5] * q, m21 = M[6] * q,
      m02 = M[8] * r, m12 = M[9] * r, m22 = M[10] * r,
      m03 = M[0] * x + M[4] * y + M[8] * z + M[12],
      m13 = M[1] * x + M[5] * y + M[9] * z + M[13],
      m23 = M[2] * x + M[6] * y + M[10] * z + M[14],
      c0 = m11 * m22 - m12 * m21,
      c1 = m12 * m20 - m10 * m22,
      c2 = m10 * m21 - m11 * m20,
      det = m00 * c0 + m01 * c1 + m02 * c2,
      k = Math.abs(det) > 1e-18 ? 1 / det : 0;
    const put = (o, u, v, w) => {
      a[o] = u;
      a[o + 1] = v;
      a[o + 2] = w;
      a[o + 3] = -(u * m03 + v * m13 + w * m23);
    };
    put(0, c0 * k, (m02 * m21 - m01 * m22) * k, (m01 * m12 - m02 * m11) * k);
    put(4, c1 * k, (m00 * m22 - m02 * m20) * k, (m02 * m10 - m00 * m12) * k);
    put(8, c2 * k, (m01 * m20 - m00 * m21) * k, (m00 * m11 - m01 * m10) * k);
    const was = this.f;
    this.f = [m00, m01, m02, m03, m10, m11, m12, m13, m20, m21, m22, m23];
    a.set(first || !was ? this.f : was, 12);
    const B = this.b;
    if (s.kind === 3) {
      const [u0, v0, w0, u1, v1, w1] = s.b,
        cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cw = (w0 + w1) / 2,
        hu = (u1 - u0) / 2, hv = (v1 - v0) / 2, hw = (w1 - w0) / 2;
      for (let i = 0; i < 3; i++) {
        const c = M[i] * cu + M[i + 4] * cv + M[i + 8] * cw + M[i + 12],
          h = Math.abs(M[i]) * hu + Math.abs(M[i + 4]) * hv + Math.abs(M[i + 8]) * hw + 1e-3;
        B[i] = c - h;
        B[i + 3] = c + h;
      }
    } else {
      const h = (u, v, w) => (s.kind === 1 ? Math.hypot(u, v, w) : Math.abs(u) + Math.abs(v) + Math.abs(w)) + 1e-3,
        hx = h(m00, m01, m02), hy = h(m10, m11, m12), hz = h(m20, m21, m22);
      B[0] = m03 - hx; B[1] = m13 - hy; B[2] = m23 - hz;
      B[3] = m03 + hx; B[4] = m13 + hy; B[5] = m23 + hz;
    }
    a[24] = s.kind;
    a[25] = s.k || 0;
    this.scale = Math.hypot(M[0], M[1], M[2]) * s.size || 1;
    return true;
  }
}

const things = new WeakMap(), // сітка або рослина → Thing
  list = new Array(MAX),
  boxes = new Float64Array(MAX * 6),
  order = new Uint32Array(MAX),
  panes = new Uint32Array(MAX);

let n = 0,
  was = 0,
  glass = 0,
  turn = 0,
  changed = false;

export const count = { all: 0, nodes: 0, pane: -1, ms: 0 };

function add(key, part, geo, mat, flags, E, at, tint) {
  if (n >= MAX) return;
  const s = shapeOf(geo, !!(flags & LEAF));
  if (!s) return;
  let t = things.get(key);
  if (part >= 0) {
    if (!t) things.set(key, (t = []));
    t = t[part] = t[part] || new Thing();
  } else if (!t) things.set(key, (t = new Thing()));
  if (t.set(E, at, s, turn)) changed = true;
  if (Array.isArray(mat)) flags |= MANY;
  const a = t.a,
    i = place(mat),
    head = s.kind + flags * 4,
    one = Array.isArray(mat) ? mat[0] : mat,
    tail = tint === undefined ? (256 * (one.map ? Math.max(one.map.repeat.x, one.map.repeat.y) : 1)) / t.scale : tint;
  if (a[24] !== head || a[26] !== i || a[27] !== Math.fround(tail)) {
    a[24] = head;
    a[26] = i;
    a[27] = tail;
    changed = true;
  }
  if (list[n] !== t) {
    list[n] = t;
    changed = true;
  }
  if (flags & GLASS && glass < PANES) panes[glass++] = n;
  n++;
}

// Предмети, які кадр малює окремо, поверх готового світла: скло, вода, дим, іскри.
export const clear = [];

// Вода, без льоду.
export const wets = [];

function visit(o) {
  if (!o.visible) return;
  if ((o.isMesh || o.isSprite || o.isPoints || o.isLine) && o.layers.mask & 1) {
    const many = Array.isArray(o.material),
      m = many ? o.material[0] : o.material;
    if (m && m.transparent) clear.push(o);
    if (o.isMesh && !o.isInstancedMesh) {
      const f = flagsOf(o, m);
      if (f > 0 && f & WATER && !(m.roughness < 0.08)) wets.push(o);
      if (f >= 0) add(o, -1, o.geometry, o.material, f, o.matrixWorld.elements, 0);
    }
  }
  for (const c of o.children) visit(c);
}

const pack = (c) => {
  const q = (v) => Math.max(0, Math.min(255, Math.round(v * 127)));
  return (q(c[0]) * 256 + q(c[1])) * 256 + q(c[2]);
};

function forest() {
  const x = cam.position.x,
    z = cam.position.z;
  for (const m of wildMeshes) {
    if (!m.castShadow || !m.visible) continue;
    const E = m.instanceMatrix.array,
      leaf = m.material.alphaTest > 0;
    for (let i = 0; i < m.count; i++) {
      const p = m.userData.wild[i];
      if (!p || Math.hypot(E[i * 16 + 12] - x, E[i * 16 + 14] - z) > FOREST) continue;
      add(p, leaf ? 1 : 0, m.geometry, m.material, leaf ? LEAF : 0, E, i * 16, leaf ? pack(p.tint) : undefined);
    }
  }
  const s = stumpMesh();
  if (!s || !s.visible) return;
  const E = s.instanceMatrix.array;
  for (let i = 0; i < s.count; i++) if (Math.hypot(E[i * 16 + 12] - x, E[i * 16 + 14] - z) < FOREST) add(s, i, s.geometry, s.material, 0, E, i * 16);
}

// Щокадру: збирає сцену й шле на відеокарту те, що змінилося. Матриці предметів уже мають бути свіжі.
export function gather() {
  const from = performance.now();
  if (crowded()) forget();
  newFrame();
  turn++;
  changed = false;
  n = glass = matN = 0;
  places.clear();
  clear.length = wets.length = 0;
  visit(scene);
  forest();
  paint();
  mats.touch(0, matN * MAT);
  mats.send();
  if (changed || n !== was) {
    was = n;
    for (let i = 0; i < n; i++) boxes.set(list[i].b, i * 6);
    const top = grow(boxes, n, 1, nodes.data, 0, order),
      N = nodes.data;
    for (let i = 0; i < top; i++) if (N[i * 8 + 7] >= 0) N[i * 8 + 7] = order[N[i * 8 + 7] >> 3];
    // Друге дерево, лише зі склом і водою: чи є щось прозоре перед очима.
    let end = top;
    if (glass) {
      for (let i = 0; i < glass; i++) boxes.set(list[panes[i]].b, i * 6);
      const k = grow(boxes, glass, 1, N, top, order);
      for (let i = top; i < top + k; i++) if (N[i * 8 + 7] >= 0) N[i * 8 + 7] = panes[order[N[i * 8 + 7] >> 3]];
      end += k;
    }
    nodes.touch(0, end * 2);
    objs.fit(n * OBJ);
    for (let i = 0; i < n; i++) objs.data.set(list[i].a, i * OBJ * 4);
    objs.touch(0, n * OBJ);
    count.all = n;
    count.nodes = top;
    count.pane = glass ? top : -1;
  }
  nodes.send();
  tris.send();
  objs.send();
  count.ms += (performance.now() - from - count.ms) * 0.1;
}

// Відпускає предмети й картинки, коли промені вимкнено.
export function release() {
  list.fill(undefined);
  clear.length = wets.length = waiting.length = 0;
  pages.clear();
  atlas.dispose();
  for (const s of [nodes, tris, objs, mats]) s.free();
  was = -1;
}

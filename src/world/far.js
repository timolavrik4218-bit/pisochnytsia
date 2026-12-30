// Дальній ліс: за межею близьких чанків кожна рослина — лише плаский знімок, повернутий до камери.
// Знімки складені в ділянки 8×8 чанків; ділянка — це один виклик малювання.
import * as THREE from 'three';
import { GEO, KIND } from '../entities/plants.js';
import { MT } from '../render/materials.js';
import { R, cam, scene } from '../render/renderer.js';
import { chunkOf, gap, plantsOf } from './chunks.js';
import { uSA } from './snow.js';
import { CHUNK, nearChunks, viewChunks } from './view.js';

const N = 8,
  SIDE = N * CHUNK,
  KINDS = Object.keys(KIND);

const U = { uEye: { value: new THREE.Vector2() }, uNear: { value: 0 }, uSA, uWide: { value: [] }, uTall: { value: [] } };

const parts = new Map(); // ключ → { rx, rz, mesh, ids, list }

let mat = null;

/* Знімки */

function shoot() {
  const W = 128,
    H = 256,
    n = KINDS.length,
    rt = new THREE.WebGLRenderTarget(W * n, H),
    sc = new THREE.Scene(),
    eye = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 40),
    px = new Uint8Array(W * n * H * 4),
    was = R.getClearColor(new THREE.Color()).clone(),
    alpha = R.getClearAlpha(),
    auto = R.autoClear;
  eye.position.z = 20;
  R.setRenderTarget(rt);
  R.setClearColor(0x000000, 0);
  R.clear();
  R.autoClear = false;
  KINDS.forEach((k, i) => {
    const { trunk, leaves } = GEO[k],
      box = new THREE.Box3().setFromBufferAttribute(leaves.attributes.position),
      wide = Math.max(-box.min.x, box.max.x),
      g = new THREE.Group();
    g.add(
      new THREE.Mesh(trunk, new THREE.MeshBasicMaterial({ map: MT[KIND[k].bark].map, fog: false })),
      new THREE.Mesh(leaves, new THREE.MeshBasicMaterial({ map: MT.leaf.map, alphaTest: 0.38, vertexColors: true, fog: false })),
    );
    U.uWide.value.push(wide);
    U.uTall.value.push(box.max.y);
    Object.assign(eye, { left: -wide, right: wide, top: box.max.y, bottom: 0 });
    eye.updateProjectionMatrix();
    rt.viewport.set(i * W, 0, W, H);
    rt.scissor.set(i * W, 0, W, H);
    R.setRenderTarget(rt);
    sc.add(g);
    R.render(sc, eye);
    sc.remove(g);
    for (const m of g.children) m.material.dispose();
  });
  R.readRenderTargetPixels(rt, 0, 0, W * n, H, px);
  R.setRenderTarget(null);
  R.setClearColor(was, alpha);
  R.autoClear = auto;
  rt.dispose();
  // Порожні точки фарбуємо в середній колір рослини, щоб здалеку краї не темніли.
  for (let i = 0; i < n; i++) {
    const at = (x, y) => (y * W * n + i * W + x) * 4,
      sum = [0, 0, 0];
    let c = 0;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const q = at(x, y);
        if (px[q + 3] < 128) continue;
        c++;
        for (let j = 0; j < 3; j++) sum[j] += px[q + j];
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const q = at(x, y);
        if (px[q + 3] < 128) for (let j = 0; j < 3; j++) px[q + j] = sum[j] / (c || 1);
      }
  }
  const t = new THREE.DataTexture(px, W * n, H);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function material() {
  const m = new THREE.MeshLambertMaterial({ map: shoot(), alphaTest: 0.3 }),
    n = KINDS.length;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aPos;
attribute vec4 aTint;
varying vec3 vTint;
varying float vUp;
uniform vec2 uEye;
uniform float uNear;
uniform float uWide[${n}];
uniform float uTall[${n}];`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `int kind = int(aTint.w + 0.5);
vec2 toCam = normalize(cameraPosition.xz - aPos.xz + 1e-4);
vec3 side = vec3(toCam.y, 0.0, -toCam.x);
vec3 objectNormal = normalize(vec3(toCam.x, 0.0, toCam.y) * 0.45 + side * position.x * 0.6 + vec3(0.0, 0.8, 0.0));
// Близькі чанки малює forest.js: та сама перевірка відстані, що й у gap().
vec2 lo = floor(aPos.xz / ${CHUNK}.0) * ${CHUNK}.0;
vec2 out2 = max(max(lo - uEye, uEye - lo - ${CHUNK}.0), 0.0);
float size = length(out2) <= uNear ? 0.0 : aPos.w;
vTint = aTint.rgb;
vUp = position.y;
vMapUv = vec2((float(kind) + 0.5 + position.x * 0.48) / ${n}.0, position.y);`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = aPos.xyz + side * position.x * uWide[kind] * size + vec3(0.0, position.y * uTall[kind] * size, 0.0);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;\nvarying float vUp;\nuniform float uSA;')
      .replace(
        '#include <color_fragment>',
        `diffuseColor.rgb *= vTint;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.56, 0.62), min(1.0, uSA * 6.0) * smoothstep(0.1, 0.7, vUp) * 0.7);`,
      );
  };
  m.customProgramCacheKey = () => 'far-forest';
  return m;
}

const quad = {
  position: new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
  normal: new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3),
  uv: new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2),
};

/* Ділянки */

const key = (x, z) => x * 65536 + z;

function finish(q) {
  const { list } = q,
    n = list.length;
  q.list = null;
  if (!n) return;
  const a = new Float32Array(n * 4),
    t = new Float32Array(n * 4),
    g = new THREE.InstancedBufferGeometry();
  q.ids = new Float64Array(n);
  list.forEach((p, i) => {
    a.set([p.x, p.y, p.z, p.s], i * 4);
    t.set(p.tint, i * 4);
    t[i * 4 + 3] = KINDS.indexOf(p.k);
    q.ids[i] = p.i;
  });
  for (const k in quad) g.setAttribute(k, quad[k]);
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(t, 4));
  g.instanceCount = n;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((q.rx + 0.5) * SIDE, 12, (q.rz + 0.5) * SIDE), SIDE * 0.75 + 20);
  q.mesh = new THREE.Mesh(g, mat);
  q.mesh.raycast = () => {};
  scene.add(q.mesh);
}

function drop(k, q) {
  parts.delete(k);
  if (!q.mesh) return;
  scene.remove(q.mesh);
  for (const n of ['aPos', 'aTint', 'index']) q.mesh.geometry.deleteAttribute(n);
  q.mesh.geometry.dispose();
}

// Забути все: змінилася густота лісу або зламане виросло знову.
export function resetFar() {
  for (const [k, q] of parts) drop(k, q);
  queue.length = 0;
  lastX = null;
}

// Рослину зламали: прибираємо її знімок.
export function farGone(i, home) {
  const [cx, cz] = home ? [Math.floor(home.x / CHUNK), Math.floor(home.z / CHUNK)] : chunkOf(i),
    q = parts.get(key(Math.floor(cx / N), Math.floor(cz / N)));
  if (!q) return;
  if (q.list) q.list = q.list.filter((p) => p.i !== i);
  const n = q.ids ? q.ids.indexOf(i) : -1;
  if (n < 0) return;
  const a = q.mesh.geometry.attributes.aPos;
  a.setW(n, 0);
  a.needsUpdate = true;
}

const queue = [];

let lastX = null,
  lastZ = 0,
  lastR = 0;

export const farCount = () => (parts.size - queue.length) * N * N;

// want(p) — чи рослина росте; home — рослини біля полігона.
export function farTick(want, home) {
  const v = viewChunks(),
    R = v > nearChunks() ? v * CHUNK : 0,
    { x, z } = cam.position;
  if (R && !mat) mat = material();
  U.uEye.value.set(x, z);
  U.uNear.value = nearChunks() * CHUNK;
  if (lastX === null || R !== lastR || Math.hypot(x - lastX, z - lastZ) > 24) {
    lastX = x;
    lastZ = z;
    lastR = R;
    const away = (rx, rz) => gap(rx, rz, x, z, SIDE);
    queue.length = 0;
    for (const [k, q] of parts) if (!R || !q.done || away(q.rx, q.rz) > R + SIDE * 0.5) drop(k, q);
    const n = R ? Math.ceil(R / SIDE) + 1 : -1,
      ox = Math.floor(x / SIDE),
      oz = Math.floor(z / SIDE);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const q = { rx: ox + i, rz: oz + j, d: away(ox + i, oz + j), at: 0, list: [], done: false };
        if (q.d > R + 24 || parts.has(key(q.rx, q.rz))) continue;
        parts.set(key(q.rx, q.rz), q);
        queue.push(q);
      }
    queue.sort((a, b) => b.d - a.d); // найближчі — з кінця
  }
  // Потроху щокадру, щоб гра не смикалась.
  const t0 = performance.now();
  for (let n = 0; queue.length && n < 192 && performance.now() - t0 < 2; n++) {
    const q = queue[queue.length - 1],
      cx = q.rx * N + (q.at % N),
      cz = q.rz * N + ((q.at / N) | 0);
    for (const p of plantsOf(cx, cz)) if (want(p)) q.list.push(p);
    if (++q.at < N * N) continue;
    for (const p of home) if (want(p) && Math.floor(p.x / SIDE) === q.rx && Math.floor(p.z / SIDE) === q.rz) q.list.push(p);
    finish(q);
    q.done = true;
    queue.pop();
  }
  const see = scene.fog.far;
  for (const q of parts.values()) if (q.mesh) q.mesh.visible = gap(q.rx, q.rz, x, z, SIDE) < see;
}

// Трасування променів: тіні від сонця й ламп, світло від усього довкола, відбиття. Лише в exe (core/exe.js).
// Сцена малюється як завжди, але без тіней, а промені рахують, скільки світла насправді доходить до кожної точки.
import * as THREE from 'three';
import { SET } from '../../core/settings.js';
import { grassMode } from '../../world/grass.js';
import { snowTop } from '../../world/snow.js';
import { curEnv } from '../environment.js';
import { points, spots } from '../lights.js';
import { cloudU, livingOn } from '../living.js';
import { jit } from '../past.js';
import { buffer, draw, drop, pass, prepare } from '../post.js';
import { R, cam, hemi, scene, sun, uHaze } from '../renderer.js';
import { AIR, AIRY, BLEND, CAST, EASE, FACE, LIT, METER, PANE, SHOW, TIDY } from './code.js';
import { nodes, tris } from './shapes.js';
import { atlas, clear, count, gather, mats, objs, release, wets } from './world.js';

// size — частка кадру, у якій рахуються промені; reach — як далеко шукаємо світло від предметів; most — кроків променя.
const MODES = [
  null,
  { size: 0.4, reach: 25, most: 160, hill: 14, long: 28, ease: 4, air: 0.5, airN: 1, half: true },
  { size: 0.5, reach: 90, most: 260, hill: 24, long: 32, ease: 4, air: 0.5, airN: 2, half: true },
  { size: 1, reach: 140, most: 340, hill: 30, long: 32, ease: 3, air: 0.33, airN: 2 },
];

const FAR = 150, // далі світло звичайне
  PASS = 7; // шар прозорих предметів

/* Дані шейдерів */

const num = (v = 0) => ({ value: v }),
  tex = () => ({ value: null }),
  v2 = () => ({ value: new THREE.Vector2() }),
  v3 = () => ({ value: new THREE.Vector3() }),
  m4 = () => ({ value: new THREE.Matrix4() });

const U = {
  ...cloudU,
  uCam: m4(), uWas: m4(), uNF: v3(), uTan: v2(), uR: v2(), uAt: v2(), uH: v2(), uJit: { value: jit },
  uSunD: v3(), uSunE: v3(), uSky: v3(), uSoilL: v3(), uTop_: v3(), uHor_: v3(), uBot_: v3(), uDisc: v3(), uMist: v3(), uGrass: v3(),
  uHaze, uClouds: num(true), uLamp: { value: Array.from({ length: 28 }, () => new THREE.Vector4()) }, uLamps: num(),
  uTree: tex(), uTri: tex(), uObj: tex(), uMat: tex(), uTex: { value: atlas },
  uRoot: num(), uPane: num(-1), uMost: num(), uHill: num(), uFar: num(FAR), uReach: num(), uDisk: num(0.011),
  uD: tex(), uC: tex(), uL: tex(), uOld: tex(), uOldZ: tex(), uG0: tex(), uG1: tex(), uG2: tex(), uG3: tex(),
  uD_: tex(), uV_: tex(), uS_: tex(), uM_: tex(), uOD: tex(), uOV: tex(), uOS: tex(), uOM: tex(), uOG: tex(),
  uTurn: num(), uUse: num(7), uKinds: num(8), uHad: num(false), uLong: num(), uStep: num(), uGain: num(1), uSunW: v3(), uA: tex(), uAO: tex(), uEye: tex(), uEyeO: tex(), uAirN: num(1), uHalf: num(false), uMurk: num(0.01), uBeam: num(1), uKey: num(0.2),
  uPools: num(), uPool: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uPoolC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
};

/* Шейдери */

let M = null,
  ready = false;

export const raysMode = () => (MODES[SET.rays] ? SET.rays : 0);

export function raysReady() {
  if (M) return ready;
  const mix = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  M = { face: pass(FACE, U), cast: pass(CAST, U), blend: pass(BLEND, U), ease: pass(EASE, U), lit: pass(LIT, U), tidy: pass(TIDY, U), air: pass(AIR, U), airy: pass(AIRY, U), meter: pass(METER, U) };
  under.material = pass(SHOW, U, { transparent: true, blending: THREE.NoBlending });
  over.material = pass(PANE, U, mix);
  prepare([...Object.values(M), under.material, over.material]).then(() => (ready = true));
  return false;
}

// Прозоре домальовуємо одним заходом: спершу освітлений кадр, тоді скло, вода й дим, а насамкінець відбиття на склі й воді.
const sheet = (order) => {
  const m = new THREE.Mesh(new THREE.BufferGeometry());
  m.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  m.frustumCulled = m.visible = false;
  m.renderOrder = order;
  m.raycast = () => {};
  m.layers.set(PASS);
  return m;
};

const under = sheet(-1e9),
  over = sheet(1e9);

/* Глибина */

// Через згладжування країв глибину взято не з середини точки кадру, а за 12 м це вже кілька сантиметрів помилки.
// Тож міряємо, де саме: ліва точка похила вбік, права — вгору, і глибина кожної показує місце.
function probe(samples) {
  const t = new THREE.WebGLRenderTarget(2, 1, { samples, depthTexture: new THREE.DepthTexture(2, 1) }),
    f = buffer({ type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
    m = new THREE.Mesh(
      new THREE.BufferGeometry(),
      pass('precision highp float; out vec4 o; void main(){ o = vec4(1.0); }', {}, {
        vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position, 1.0); }',
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: true,
      }),
    ),
    copy = pass('precision highp float; uniform highp sampler2D uD; in vec2 v; out vec4 o; void main(){ o = vec4(textureLod(uD, v, 0.0).r); }', { uD: { value: t.depthTexture } }),
    got = new Float32Array(8);
  m.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, -0.5, 0, -1, 0.5, 0, 1, 0.5, -1, 1, -0.5, 0, -1, -0.5, 1, -1, -0.5, 1, 1, 0.5, 0, 1, 0.5]), 3));
  m.geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  m.frustumCulled = false;
  f.setSize(2, 1);
  R.setRenderTarget(t);
  R.render(m, new THREE.Camera());
  draw(copy, f);
  R.readRenderTargetPixels(f, 0, 0, 2, 1, got);
  const at = [got[0] * 2 - 0.5, got[4] * 2 - 0.5];
  U.uAt.value.fromArray(at.every((x) => x > 0.01 && x < 0.99) ? at : [0.5, 0.5]);
  drop({ t, f });
  m.geometry.dispose();
  m.material.dispose();
  copy.dispose();
}

/* Буфери */

let T = null,
  turn = 0,
  had = false; // чи є попередній кадр

function fit(w, h, k, samples, air) {
  const a = Math.max(1, Math.ceil(w * k)),
    b = Math.max(1, Math.ceil(h * k));
  if (!T) {
    const sharp = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter },
      half = { type: THREE.HalfFloatType },
      many = (n, o) => buffer({ count: n, ...half, ...o }),
      face = () => {
        const t = many(4, sharp);
        t.textures[0].type = t.textures[1].type = THREE.FloatType;
        return t;
      };
    T = { face: [face(), face()], cast: many(3), sum: [many(4), many(4)], ease: [many(3), many(3)], lit: [buffer(half), buffer(half)], air: [buffer(half), buffer(half)], airy: buffer(half), eye: [buffer(half), buffer(half)] };
    for (const t of T.eye) t.setSize(1, 1);
    for (const t of T.sum) t.textures[3].minFilter = t.textures[3].magFilter = THREE.NearestFilter;
    scene.add(under, over);
    probe(samples);
  }
  if (T.w === w && T.h === h && T.k === k) return;
  Object.assign(T, { w, h, k });
  for (const t of [...T.face, T.cast, ...T.sum, ...T.ease]) t.setSize(a, b);
  for (const t of T.lit) t.setSize(w, h);
  for (const t of [...T.air, T.airy]) t.setSize(Math.ceil(a * air), Math.ceil(b * air));
  U.uH.value.set(a, b);
  had = false;
}

export function raysFree() {
  if (!T) return;
  drop(T);
  T = null;
  had = false;
  scene.remove(under, over);
  release();
}

/* Світло сцени */

const col = new THREE.Color(),
  dir = new THREE.Vector3(),
  hex = (u, h) => u.value.setFromColor(col.setHex(h));

function lights() {
  U.uSunD.value.copy(sun.position).sub(sun.target.position).normalize();
  U.uSunW.value.setFromColor(sun.color).multiplyScalar(sun.intensity);
  // Сонце справді набагато яскравіше за небо, а низьке ще й тепліше.
  const low = 1 - THREE.MathUtils.smoothstep(U.uSunD.value.y, 0.2, 0.65);
  U.uSunE.value.copy(U.uSunW.value).multiplyScalar(1.45 + low * 0.9);
  const thick = scene.fog && scene.fog.far < 150 ? 1.6 : 1;
  U.uMurk.value = (0.003 + low * 0.009) * thick;
  U.uBeam.value = 0.3;
  U.uKey.value = 0.022 + 0.14 * Math.min(1, (hemi.intensity * (hemi.color.r + hemi.color.g + hemi.color.b)) / 2);
  U.uSky.value.setFromColor(hemi.color).multiplyScalar(hemi.intensity);
  U.uSoilL.value.setFromColor(hemi.groundColor).multiplyScalar(hemi.intensity);
  hex(U.uTop_, curEnv.top);
  hex(U.uHor_, curEnv.hor);
  hex(U.uBot_, curEnv.bot);
  hex(U.uDisc, curEnv.dc);
  const f = scene.fog;
  U.uMist.value.set(f ? f.near : 0, f ? f.far : 0, 0);
  U.uClouds.value = livingOn();
  // Земля поза кадром: трава, голий ґрунт або сніг.
  if (snowTop() >= 0.02) U.uGrass.value.set(0.33, 0.36, 0.415);
  else if (grassMode() < 2) U.uGrass.value.set(0.1, 0.18, 0.035);
  else U.uGrass.value.set(0.13, 0.15, 0.06);
  let n = 0;
  for (const l of [...points, ...spots]) {
    if (!l.visible || l.intensity < 0.005) continue;
    const q = U.uLamp.value;
    q[n * 4].set(l.position.x, l.position.y, l.position.z, l.distance);
    q[n * 4 + 1].set(l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, l.decay);
    if (l.target) {
      dir.copy(l.position).sub(l.target.position).normalize();
      q[n * 4 + 2].set(dir.x, dir.y, dir.z, Math.cos(l.angle));
      q[n * 4 + 3].set(Math.cos(l.angle * (1 - l.penumbra)), 0, 0, 0);
    } else q[n * 4 + 2].set(0, 0, 0, -2);
    n++;
  }
  U.uLamps.value = n;
}

// Вода, яку домальовує SHOW: прямокутники на рівній поверхні. Якщо камера пірнула, лишається звичайна вода.
const box = new THREE.Vector3(),
  mid = new THREE.Vector3();

function pools() {
  const used = [];
  for (const o of wets) {
    const E = o.matrixWorld.elements,
      b = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
    b.getSize(box).multiplyScalar(0.5);
    b.getCenter(mid).applyMatrix4(o.matrixWorld);
    // Котра вісь предмета дивиться вгору.
    const up = [0, 1, 2].find((i) => Math.abs(E[i * 4 + 1]) > 0.999 * Math.hypot(E[i * 4], E[i * 4 + 1], E[i * 4 + 2]));
    if (up === undefined || used.length === 4) continue;
    const [i, j] = [0, 1, 2].filter((k) => k !== up),
      len = (k) => Math.hypot(E[k * 4], E[k * 4 + 1], E[k * 4 + 2]),
      h = box.getComponent(up) * len(up),
      L = len(i),
      x = [E[i * 4] / L, E[i * 4 + 2] / L, box.getComponent(i) * L, box.getComponent(j) * len(j)],
      dx = cam.position.x - mid.x,
      dz = cam.position.z - mid.z;
    if (cam.position.y < mid.y + h + 0.02 && Math.abs(dx * x[0] + dz * x[1]) < x[2] && Math.abs(dz * x[0] - dx * x[1]) < x[3]) {
      used.length = 0;
      break;
    }
    const k = used.length;
    U.uPool.value[k * 3].set(mid.x, mid.y + h, mid.z, 0);
    U.uPool.value[k * 3 + 1].set(...x);
    const c = o.material.color;
    U.uPoolC.value[k].set(c.r * 0.35, c.g * 0.75, c.b * 0.7);
    used.push(o);
  }
  U.uPools.value = used.length;
  return used;
}

/* Кадр */

const size = new THREE.Vector2();

const show = (t) => {
  U.uD_.value = t.textures[0];
  U.uV_.value = t.textures[1];
  U.uS_.value = t.textures[2];
};

// main — буфер сцени. Малює сцену, освітлює її променями й повертає той самий буфер із готовим кадром.
// keep — комусь іще потрібна звичайна карта тіней.
export function raysDraw(main, keep) {
  const mode = MODES[raysMode()],
    sm = R.shadowMap,
    auto = [sm.autoUpdate, sm.needsUpdate, R.autoClear, scene.matrixWorldAutoUpdate, cam.layers.mask];
  size.set(main.width, main.height);
  fit(size.x, size.y, mode.size, main.samples, mode.air);
  scene.updateMatrixWorld();
  cam.updateMatrixWorld();
  scene.matrixWorldAutoUpdate = false;
  gather();
  // Спершу лише непрозоре й без тіней: прозоре ляже зверху вже на освітлений кадр.
  const masks = clear.map((o) => o.layers.mask);
  for (const o of clear) o.layers.set(PASS);
  for (const l of [hemi, sun, ...points, ...spots]) l.layers.enable(PASS);
  if (!keep && count.pane < 0) sm.autoUpdate = sm.needsUpdate = false;
  sun.shadow.intensity = 0;
  R.setRenderTarget(main);
  R.render(scene, cam);
  // На склі й воді тіні звичайні: їх малюють уже після променів.
  const shade = keep || count.pane >= 0;
  sm.autoUpdate = sm.needsUpdate = false;

  lights();
  const wet = pools();
  turn++;
  const [near, far] = [cam.near, cam.far],
    t = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom,
    a = turn & 1,
    b = 1 - a;
  U.uCam.value.copy(cam.matrixWorld);
  U.uNF.value.set(near * far, far, far - near);
  U.uTan.value.set(t * cam.aspect, t);
  U.uR.value.copy(size);
  U.uTree.value = nodes.tex;
  U.uTri.value = tris.tex;
  U.uObj.value = objs.tex;
  U.uMat.value = mats.tex;
  U.uRoot.value = count.all ? 0 : 1e7;
  U.uPane.value = count.pane;
  U.uMost.value = mode.most;
  U.uHill.value = mode.hill;
  U.uReach.value = mode.reach;
  U.uLong.value = mode.long;
  U.uHalf.value = !!mode.half;
  U.uTurn.value = turn % 4096;
  U.uUse.value = (sun.intensity > 0.01 ? 1 : 0) + 2 + 4;
  U.uHad.value = had;
  U.uD.value = main.depthTexture;
  U.uOG.value = U.uOldZ.value = T.face[b].textures[0];
  U.uOld.value = T.lit[b].texture;
  draw(M.face, T.face[a]);
  T.face[a].textures.forEach((x, i) => (U['uG' + i].value = x));
  draw(M.cast, T.cast);
  show(T.cast);
  const was = T.sum[b].textures;
  U.uOD.value = was[0];
  U.uOV.value = was[1];
  U.uOS.value = was[2];
  U.uOM.value = was[3];
  draw(M.blend, T.sum[a]);
  show(T.sum[a]);
  U.uM_.value = T.sum[a].textures[3];
  for (let i = 0; i < mode.ease; i++) {
    U.uStep.value = 1 << i;
    draw(M.ease, T.ease[i & 1]);
    show(T.ease[i & 1]);
  }
  U.uAirN.value = mode.airN;
  U.uAO.value = T.air[b].texture;
  draw(M.air, T.air[a]);
  U.uA.value = T.air[a].texture;
  draw(M.airy, T.airy);
  U.uA.value = T.airy.texture;
  // Попередній кадр уже не потрібен, тож чернетку малюємо поверх нього.
  U.uC.value = main.texture;
  draw(M.lit, T.lit[b]);
  U.uL.value = T.lit[b].texture;
  draw(M.tidy, T.lit[a]);

  // Освітлений кадр повертаємо в буфер сцени й домальовуємо прозоре: скло, воду, дим, вогонь.
  U.uC.value = T.lit[a].texture;
  U.uEyeO.value = T.eye[b].texture;
  draw(M.meter, T.eye[a]);
  U.uEye.value = T.eye[a].texture;
  for (const o of wet) o.layers.mask = 0;
  under.visible = true;
  over.visible = count.pane >= 0;
  cam.layers.set(PASS);
  R.autoClear = false;
  if (shade) sun.shadow.intensity = 1;
  R.setRenderTarget(main);
  R.render(scene, cam);
  under.visible = over.visible = false;

  U.uWas.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  had = true;
  clear.forEach((o, i) => (o.layers.mask = masks[i]));
  sun.shadow.intensity = 1;
  [sm.autoUpdate, sm.needsUpdate, R.autoClear, scene.matrixWorldAutoUpdate, cam.layers.mask] = auto;
  R.setRenderTarget(null);
  return main;
}

export const raysInfo = count;

// Де кожна точка була на попередньому кадрі (g1 у FACE).
export const raysMoves = () => T.face[turn & 1].textures[1];

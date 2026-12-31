// Вигляд: наближення, підписи, підсвітка, каркаси тіл, годинник, кольори екрана, камера навколо.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { ents } from '../entities/core.js';
import { cam, cv, scene } from '../render/renderer.js';

const num = (v, lo, hi, d) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

/* Кольори екрана */

export const ACC = ['#ff7a1a', '#3aa8ff', '#34c759', '#ff4a8a', '#b07aff', '#ffd21f'];

export const ACC_N = ['Помаранчевий', 'Синій', 'Зелений', 'Рожевий', 'Фіолетовий', 'Жовтий'];

export function filterCss() {
  const b = num(SET.bri, 50, 160, 100),
    c = num(SET.con, 50, 170, 100),
    s = num(SET.sat, 0, 250, 100);
  return b === 100 && c === 100 && s === 100 ? '' : `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
}

export function applyView() {
  cv.style.filter = filterCss();
  document.documentElement.style.setProperty('--acc', ACC[SET.acc] || ACC[0]);
  $('#cross').style.scale = num(SET.crossS, 0.5, 3, 1);
}

/* Наближення */

let zoom = 0,
  fov = 0;

export const zoomHold = (on) => (S.zoom = on);

export const zoomK = () => 1 - zoom * 0.7;

/* Підписи й підсвітка */

const layer = document.createElement('div'),
  tags = [];

layer.id = 'tags';

const v = new THREE.Vector3();

const near = (r) =>
  ents
    .filter((e) => !e.dead && !e.block)
    .map((e) => [e, e.parts[0].body.position.distanceTo(cam.position)])
    .filter((x) => x[1] < r)
    .sort((a, b) => a[1] - b[1]);

function names() {
  let i = 0;
  if (SET.names)
    for (const [e, d] of near(35)) {
      if (i >= 14) break;
      const p = e.parts[0].body.position;
      v.set(p.x, p.y + Math.min(2.4, (e.parts[0].body.boundingRadius || 0.5) + 0.35), p.z).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      if (!tags[i]) layer.append((tags[i] = document.createElement('span')));
      const t = tags[i++],
        s = e.kind + (e.info && e.info() ? ' · ' + e.info() : '');
      if (t.textContent !== s) t.textContent = s;
      t.style.display = '';
      t.style.transform = `translate(-50%,-50%) translate(${((v.x + 1) / 2) * innerWidth}px,${((1 - v.y) / 2) * innerHeight}px) scale(${Math.max(0.65, 1.1 - d / 60)})`;
    }
  for (; i < tags.length; i++) tags[i].style.display = 'none';
}

// Лінії поверх усього: каркаси тіл або рамки предметів.
const MAX = 24000,
  lg = new THREE.BufferGeometry(),
  arr = new Float32Array(MAX * 3),
  la = new THREE.BufferAttribute(arr, 3);

la.setUsage(THREE.DynamicDrawUsage);
lg.setAttribute('position', la);

const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3affc8, depthTest: false, transparent: true, opacity: 0.85 }));

lines.frustumCulled = false;
lines.renderOrder = 30;
lines.visible = false;
lines.raycast = () => {};
scene.add(lines);

let n = 0;

const seg = (a, b) => {
  if (n + 2 > MAX) return;
  arr[n * 3] = a.x;
  arr[n * 3 + 1] = a.y;
  arr[n * 3 + 2] = a.z;
  n++;
  arr[n * 3] = b.x;
  arr[n * 3 + 1] = b.y;
  arr[n * 3 + 2] = b.z;
  n++;
};

const EDG = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

const V3 = (x, y, z) => new CANNON.Vec3(x, y, z);

function shape(b, s, i) {
  const o = b.shapeOffsets[i],
    q = b.shapeOrientations[i],
    at = (p) => b.pointToWorldFrame(q.vmult(p).vadd(o));
  if (s.halfExtents) {
    const h = s.halfExtents,
      c = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) c.push(at(V3(x * h.x, y * h.y, z * h.z)));
    for (const [a, d] of EDG) seg(c[a], c[d]);
  } else if (s.radius) {
    const m = 16;
    for (const f of [(c, d) => V3(c, d, 0), (c, d) => V3(c, 0, d), (c, d) => V3(0, c, d)]) {
      let last = null;
      for (let k = 0; k <= m; k++) {
        const a = (k / m) * 6.2832,
          p = at(f(Math.cos(a) * s.radius, Math.sin(a) * s.radius));
        if (last) seg(last, p);
        last = p;
      }
    }
  } else if (s.faces && s.vertices) {
    const w = s.vertices.map(at);
    for (const f of s.faces) for (let k = 0; k < f.length; k++) if (f[k] < f[(k + 1) % f.length]) seg(w[f[k]], w[f[(k + 1) % f.length]]);
  }
}

function boxes() {
  const on = SET.xray || SET.wire;
  lines.visible = !!on;
  if (!on) return;
  n = 0;
  for (const [e] of near(SET.wire ? 40 : 150)) {
    if (n > MAX - 400) break;
    for (const p of e.parts) {
      const b = p.body;
      if (SET.wire) b.shapes.forEach((s, i) => shape(b, s, i));
      else {
        if (b.aabbNeedsUpdate) b.updateAABB();
        const { lowerBound: l, upperBound: u } = b.aabb,
          c = [];
        for (const x of [l.x, u.x]) for (const y of [l.y, u.y]) for (const z of [l.z, u.z]) c.push({ x, y, z });
        for (const [a, d] of EDG) seg(c[a], c[d]);
      }
    }
  }
  lines.material.color.setHex(SET.wire ? 0x3affc8 : 0xffb03a);
  lg.setDrawRange(0, n);
  la.needsUpdate = true;
}

/* Годинник */

const clock = document.createElement('div');
clock.id = 'clk';

const t0 = Date.now();

let ct = 0;

function tickClock(dt) {
  clock.style.display = SET.clock ? '' : 'none';
  if (!SET.clock) return;
  ct -= dt;
  if (ct > 0) return;
  ct = 1;
  const m = ((Date.now() - t0) / 60000) | 0;
  clock.textContent = new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) + ' · у грі ' + (m >= 60 ? ((m / 60) | 0) + ' год ' : '') + (m % 60) + ' хв';
}

/* Камера спереду й навколо */

const camMode = (k, say) => () => {
  const on = !S[k];
  S.selfie = S.orbit = false;
  S[k] = on;
  toast(on ? say : 'Звичайна камера');
};

export const toggleSelfie = camMode('selfie', 'Селфі-камера: дивишся на себе. Натисни ще раз, щоб вийти');

export const toggleOrbit = camMode('orbit', 'Камера літає навколо тебе');

/* Знімок із затримкою */

export function photoIn(sec, shot) {
  if (!sec) return shot();
  let k = sec;
  const f = () => {
    if (k <= 0) return shot();
    toast('Знімок за ' + k-- + '…');
    setTimeout(f, 1000);
  };
  f();
}

export const flipSet = (k, say) => () => {
  SET[k] = !SET[k];
  saveSet();
  toast(say[SET[k] ? 1 : 0]);
};

export function viewTick(dt) {
  zoom += ((S.zoom ? 1 : 0) - zoom) * Math.min(1, dt * 12);
  if (zoom < 0.002 && !S.zoom) zoom = 0;
  const f = SET.fov * (1 - zoom * 0.72);
  if (Math.abs(f - (fov || SET.fov)) > 0.01 || (fov && !zoom && cam.fov !== SET.fov)) {
    fov = f;
    cam.fov = f;
    cam.updateProjectionMatrix();
  }
  names();
  boxes();
  tickClock(dt);
}

export function initView() {
  document.body.append(layer, clock);
  applyView();
}

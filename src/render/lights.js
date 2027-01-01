// Ліхтарі, фари, спалахи й лава світять через постійний набір джерел світла.
// Коли кількість джерел змінюється, рушій наново збирає всі шейдери, і гра завмирає на секунди.
// Тому наборів лише три, і їхні шейдери готуються заздалегідь у фоні.
import * as THREE from 'three';
import { MT } from './materials.js';
import { scG } from './particles.js';
import { R, cam, scene } from './renderer.js';

const glows = new Set();

// Місце, звідки йде світло. Чіпляється до предмета, як звичайне джерело.
export class Glow extends THREE.Object3D {
  constructor(color, intensity, distance, decay, angle, penumbra) {
    super();
    this.color = new THREE.Color(color);
    Object.assign(this, { intensity, distance, decay, angle, penumbra });
    if (angle) this.target = new THREE.Object3D();
    glows.add(this);
  }
}

const SETS = [
  [0, 0], // удень: зайвого світла немає
  [2, 1],
  [4, 3],
];

const pool = (n, f) =>
  Array.from({ length: n }, () => {
    const l = f();
    l.visible = false;
    scene.add(l);
    if (l.target) scene.add(l.target);
    return l;
  });

export const points = pool(4, () => new THREE.PointLight(0xffffff, 0)),
  spots = pool(3, () => new THREE.SpotLight(0xffffff, 0));

const ready = [true, false, false];

function useSet(n) {
  points.forEach((l, i) => (l.visible = i < SETS[n][0]));
  spots.forEach((l, i) => (l.visible = i < SETS[n][1]));
}

const wp = new THREE.Vector3();

function shown(g) {
  let o = g;
  for (; o && o !== scene; o = o.parent) if (!o.visible) return false;
  return !!o;
}

function attached(g) {
  let o = g;
  while (o.parent) o = o.parent;
  return o === scene;
}

function fill(list, src) {
  list.forEach((l, i) => {
    const g = src[i];
    if (!g) {
      l.intensity = 0;
      return;
    }
    l.color.copy(g.color);
    l.intensity = g.intensity;
    l.distance = g.distance;
    l.decay = g.decay;
    g.getWorldPosition(l.position);
    if (l.target) {
      l.angle = g.angle;
      l.penumbra = g.penumbra;
      g.target.getWorldPosition(l.target.position);
    }
  });
}

// Щокадру перед малюванням: найпомітніше світло отримує джерела з набору.
export function lightsTick() {
  drawOne();
  const pt = [],
    sp = [];
  for (const g of glows) {
    if (!attached(g)) {
      if (g.used) glows.delete(g);
      continue;
    }
    g.used = true;
    if (g.intensity < 0.01 || !shown(g)) continue;
    g.rank = g.intensity / (1 + g.getWorldPosition(wp).distanceToSquared(cam.position) / (g.distance * g.distance));
    (g.target ? sp : pt).push(g);
  }
  const rank = (a, b) => b.rank - a.rank;
  pt.sort(rank);
  sp.sort(rank);
  let n = !pt.length && !sp.length ? 0 : pt.length <= SETS[1][0] && sp.length <= SETS[1][1] ? 1 : 2;
  while (!ready[n]) n--;
  useSet(n);
  if (!n) return;
  fill(points, pt);
  fill(spots, sp);
}

/* Підготовка шейдерів */

let samples = null;

// Матеріали, яких на сцені ще немає, але які можуть з'явитися.
function sampleGroup() {
  const g = new THREE.Group(),
    box = new THREE.BoxGeometry(1, 1, 1),
    basic = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
  for (const m of Object.values(MT)) {
    const q = new THREE.Mesh(box, m);
    q.receiveShadow = q.castShadow = true;
    g.add(q);
  }
  const std = new THREE.MeshStandardMaterial();
  g.add(
    new THREE.Mesh(box, std),
    new THREE.Mesh(box, basic({ opacity: 0.7 })),
    new THREE.Mesh(box, basic({ opacity: 0.7, side: THREE.DoubleSide })),
    new THREE.Mesh(scG, basic({ vertexColors: true, polygonOffset: true })),
    new THREE.Line(new THREE.BufferGeometry().setFromPoints([wp, wp]), new THREE.LineBasicMaterial()),
    new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.Texture(), depthWrite: false })),
  );
  return g;
}

// Драйвер доробляє шейдер, коли вперше ним малює, тож кожен треба ще й раз намалювати.
// Робимо це по одному за кадр, у куточку екрана, який справжній кадр одразу перекриє.
const WARM = 5, // окремий шар: звичайна камера його не бачить
  warmCam = new THREE.PerspectiveCamera(),
  drawn = new WeakSet(),
  view = new THREE.Vector4();

warmCam.layers.set(WARM);

let queue = [];

function drawOne() {
  const job = queue.shift();
  if (!job) return;
  if (job.done) {
    job.done();
    return;
  }
  const { o, n } = job;
  if (!attached(o)) return;
  const sm = R.shadowMap,
    was = [sm.autoUpdate, sm.needsUpdate, R.autoClear, o.layers.mask, o.frustumCulled],
    hidden = [];
  for (let q = o; q; q = q.parent)
    if (!q.visible) {
      q.visible = true;
      hidden.push(q);
    }
  useSet(n);
  sm.autoUpdate = sm.needsUpdate = R.autoClear = false;
  o.layers.enable(WARM);
  o.frustumCulled = false;
  R.getViewport(view);
  R.setViewport(0, 0, 2, 2);
  R.render(scene, warmCam);
  R.setViewport(view);
  [sm.autoUpdate, sm.needsUpdate, R.autoClear, o.layers.mask, o.frustumCulled] = was;
  for (const q of hidden) q.visible = false;
}

let turn = 0;

export async function warm() {
  const mine = ++turn;
  queue = [];
  if (!samples) {
    samples = sampleGroup();
    samples.traverse((o) => o.layers.set(WARM + 1));
    scene.add(samples);
    for (const l of [...points, ...spots]) l.layers.enable(WARM);
    scene.traverse((o) => o.isLight && o.layers.enable(WARM));
  }
  ready[1] = ready[2] = false;
  for (const n of [0, 1, 2]) {
    const had = new Set(R.info.programs);
    useSet(n);
    R.compile(scene, cam);
    useSet(0);
    const jobs = [];
    scene.traverse((o) => {
      if (!o.material || Array.isArray(o.material)) return;
      const p = R.properties.get(o.material).currentProgram;
      if (!p || drawn.has(p)) return;
      drawn.add(p);
      jobs.push({ o, n });
    });
    const fresh = R.info.programs.filter((p) => !had.has(p));
    while (fresh.some((p) => !p.isReady())) await new Promise((ok) => setTimeout(ok, 60));
    if (mine !== turn) return;
    queue.push(...jobs);
    await new Promise((done) => queue.push({ done }));
    if (mine !== turn) return;
    ready[n] = true;
  }
}
export const lightsReady = () => ready.every(Boolean);

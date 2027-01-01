// Ліс: дерева й кущі гнуться, ламаються й горять. Біля полігона вони посаджені раз і назавжди,
// далі ростуть у чанках (chunks.js), що завантажуються навколо гравця.
// Поки рослина ціла, це лише екземпляр в InstancedMesh. Щойно з нею щось стається, вона стає справжнім предметом.
import * as THREE from 'three';
import { hitSnd, snd } from '../audio/audio.js';
import { pc } from '../core/device.js';
import { SET, saveSet } from '../core/settings.js';
import { place } from '../entities/catalog.js';
import { ents, hist, removeEnt } from '../entities/core.js';
import { setFire } from '../entities/modifiers.js';
import { GEO, KIND, SIZES, plantBody, rng, rooted, topple } from '../entities/plants.js';
import { walk } from '../game/walk.js';
import { MP, mpClaim, mpEmit } from '../multiplayer/room.js';
import { links } from '../physics/links.js';
import { world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { woodBits } from '../render/debris.js';
import { puff } from '../render/particles.js';
import { cam, scene } from '../render/renderer.js';
import { chunks, gap, newPlant, plantsOf, streamChunks, wildId } from './chunks.js';
import { farGone, farTick, resetFar } from './far.js';
import { snowCap } from './snow.js';
import { ground } from './terrain.js';
import { CHUNK, nearChunks, viewChunks, sights } from './view.js';

const FAR = 70, // далі рослини не хитаються
  MAX_ENTS = 150,
  MAX_LYING = 30;

/* Де що росте: однаково в усіх гравців */

const P = []; // біля полігона; номер — це місце в списку, на ньому тримаються збереження

const wild = new Map(); // номер → рослина із завантажених чанків

const gone = new Map(); // номер → 1 вирвана, 2 лишився пень; пам'ятає й чанки, яких зараз немає

const byId = (i) => P[i] || wild.get(i);

{
  const r = rng(2026),
    kinds = ['oak', 'birch', 'pine'],
    sizes = Object.keys(SIZES),
    add = (k, x, z, yard, few) => {
      const size = sizes[(r() * 3) | 0];
      P.push(newPlant(P.length, k, x, z, yard, few, size, r() * 6.28));
    },
    // Смуга для розгону літака лишається вільною.
    free = (x, z, d) => !(Math.abs(x - 30) < 11 && z < 0) && P.every((p) => Math.hypot(p.x - x, p.z - z) > d);
  for (const [k, x, z] of [
    ['oak', 17, 19], ['birch', 23, 25], ['birch', 11, 28], ['pine', -29, 27], ['oak', -36, 16],
    ['pine', 41, -14], ['birch', 40, 0], ['pine', -37, -9], ['oak', 3, 31], ['pine', -33, -24],
    ['bush', 14, 14], ['bush', 20, 15], ['bush', -11, 4], ['bush', 2, 21], ['bush', -24, 13], ['bush', 24, 4],
    ['bush', -14, 13], ['bush', 9, 21], ['bush', -30, 20], ['bush', 27, 21], ['bush', -13.5, 29], ['bush', 36, 7],
  ])
    add(k, x, z, true, P.length % 2 === 0);
  for (let n = 0, t = 0; n < 175 && t < 6000; t++) {
    const bush = n >= 105,
      a = r() * 6.283,
      d = 47 + (bush ? r() : r() ** 1.3) * 55,
      x = 4 + Math.cos(a) * d,
      z = Math.sin(a) * d;
    if (!free(x, z, bush ? 2.6 : 5.2)) continue;
    // Ялинки ростуть гуртом з одного боку, листяні — з іншого.
    const side = Math.sin(a * 2 + 0.6) + (r() - 0.5) * 1.4;
    add(bush ? 'bush' : side > 0.35 ? kinds[2] : kinds[r() < 0.55 ? 0 : 1], x, z, false, r() < 0.4);
    n++;
  }
}

/* Малювання */

const U = { uLeafT: { value: 0 }, uLeafW: { value: 0 } };

const sets = {}; // вид → { list, meshes, moved }: намальовані рослини, найближчі спершу. «вид~» — далекі

export const wildMeshes = [];

let stumps = null;

export const stumpMesh = () => stumps;

function flutter(m) {
  const c = m.clone();
  c.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLeafT;\nuniform float uLeafW;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float ph = uLeafT * 2.4 + dot(position, vec3(2.1, 3.3, 1.7));
#ifdef USE_INSTANCING
ph += instanceMatrix[3].x + instanceMatrix[3].z;
#endif
transformed += vec3(sin(ph), sin(ph * 1.3) * 0.5, cos(ph * 0.8)) * (0.02 + uLeafW * 0.004);`,
      );
  };
  c.customProgramCacheKey = () => 'flutter';
  return c;
}

export const forestMode = () => (SET.forest >= 0 && SET.forest <= 2 ? SET.forest : pc() ? 0 : 1);

// Для рослин із чанків, яких немає в пам'яті поруч.
const alive = (p) => !gone.has(p.i) && wanted(p);

const wanted = (p) => !p.gone && forestMode() < (p.few ? 2 : 1) && !(p.yard && SET.map);

const M = new THREE.Matrix4(),
  pos = new THREE.Vector3(),
  scl = new THREE.Vector3(),
  q1 = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  axis = new THREE.Vector3(),
  Yv = new THREE.Vector3(0, 1, 0);

// Поворот, що нахиляє рослину.
function lean(q, w) {
  const a = Math.hypot(w.lx, w.lz);
  return a < 1e-5 ? q.identity() : q.setFromAxisAngle(axis.set(w.lz / a, 0, -w.lx / a), a);
}

const squash = (w, k) => (k === 'bush' ? 1 - 0.35 * Math.min(1, Math.hypot(w.lx, w.lz)) : 1);

function put(p) {
  if (p.n < 0) return;
  const S = p.set;
  lean(q2, p).multiply(q1.setFromAxisAngle(Yv, p.yaw));
  M.compose(pos.set(p.x, p.y, p.z), q2, scl.set(p.s, p.s * squash(p, p.k), p.s));
  for (const m of S.meshes) m.setMatrixAt(p.n, M);
  S.moved = Math.max(S.moved, p.n + 1);
}

const hasStump = (p) => p.k !== 'bush' && p.gone === 2 && !(p.yard && SET.map) && forestMode() < (p.few ? 2 : 1);

/* Що видно камері */

const MAX_KIND = 1200, // стільки рослин одного виду малюємо щонайбільше
  MAX_STUMPS = 400,
  SHADE = 45, // дерева за спиною теж кидають тінь
  NEAR = 80; // далі дерева простіші й без тіней

const groves = new Map(); // чанк → рослини біля полігона, що стоять у ньому

const cells = []; // усі групи рослин: чанки й гаї полігона

const frustum = new THREE.Frustum(),
  ball = new THREE.Sphere(),
  sight = new THREE.Matrix4();

let stale = true; // список намальованих треба скласти наново

function newCell(cx, cz, plants) {
  const x = (cx + 0.5) * CHUNK,
    z = (cz + 0.5) * CHUNK;
  return { cx, cz, x, z, y: ground(x, z) + 3, plants, seen: false, far: false };
}

function look() {
  cam.updateMatrixWorld();
  frustum.setFromProjectionMatrix(sight.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const far = scene.fog.far + CHUNK,
    edge = viewChunks() > nearChunks() ? nearChunks() * CHUNK : Infinity; // далі малює far.js
  for (const c of cells) {
    const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z);
    c.d = d;
    ball.center.set(c.x, c.y, c.z);
    ball.radius = 36;
    if (d > NEAR !== c.far) {
      c.far = d > NEAR;
      stale = true;
    }
    const on = gap(c.cx, c.cz, cam.position.x, cam.position.z) <= edge && (d < SHADE + CHUNK || (d < far && (frustum.intersectsSphere(ball) || sights.some((s) => s.f.intersectsSphere(ball) || Math.hypot(c.x - s.x, c.z - s.z) < 30))));
    if (on !== c.seen) {
      c.seen = on;
      stale = true;
    }
  }
}

function layout() {
  stale = false;
  for (const k in sets) {
    for (const p of sets[k].list) p.n = -1;
    sets[k].list.length = 0;
  }
  cells.sort((a, b) => a.d - b.d);
  let st = 0;
  for (const c of cells) {
    if (!c.seen) continue;
    for (const p of c.plants) {
      const S = sets[c.far ? p.k + '~' : p.k];
      if (p.shown && S.list.length < MAX_KIND) {
        p.n = S.list.length;
        p.set = S;
        S.list.push(p);
        put(p);
        S.meshes[1].setColorAt(p.n, tint.fromArray(p.tint));
      } else if (st < MAX_STUMPS && hasStump(p)) {
        M.compose(pos.set(p.x, p.y, p.z), q2.setFromAxisAngle(Yv, p.yaw), scl.setScalar(KIND[p.k].box[0] * p.s));
        stumps.setMatrixAt(st++, M);
      }
    }
  }
  stumps.count = st;
  stumps.instanceMatrix.needsUpdate = true;
  for (const k in sets) {
    const { list, meshes } = sets[k],
      c = meshes[1].instanceColor;
    for (const m of meshes) {
      m.count = list.length;
      m.visible = list.length > 0;
      m.userData.wild = list;
    }
    c.clearUpdateRanges();
    c.addUpdateRange(0, list.length * 3);
    c.needsUpdate = true;
  }
}

const tint = new THREE.Color();

/* Тіла дерев */

// Дерева в чанках тверді лише поруч із гравцем і з тим, що рухається: зайві тіла гальмують фізику.
const SOLID = 56;

let solidT = 0;

function grow(p) {
  if (p.b) return p.b;
  p.b = plantBody(p.k, p.s, 0);
  p.b.material = MB0;
  p.b.position.set(p.x, p.y + KIND[p.k].cy * p.s, p.z);
  p.b.quaternion.setFromAxisAngle(world.gravity.clone().set(0, 1, 0), p.yaw);
  p.b.addEventListener('collide', hitSnd);
  p.b.addEventListener('collide', (ev) => struck(ev, p, null));
  return p.b;
}

function solid(p) {
  if (KIND[p.k].soft) return;
  const on = p.shown && (p.i < P.length || !!p.hard);
  if (on === !!p.solid) return;
  p.solid = on;
  if (on) world.addBody(grow(p));
  else world.removeBody(p.b);
}

function solidify(dt) {
  solidT -= dt;
  if (solidT > 0) return;
  solidT = 0.2;
  const at = [cam.position];
  if (walk) at.push(walk.b.position);
  for (const e of ents)
    for (const p of e.parts) if (p.mass > 0 && !p.frozen && p.body.sleepState !== 2 && !e.plant) at.push(p.body.position);
  for (const c of chunks.values()) {
    const x = (c.cx + 0.5) * CHUNK,
      z = (c.cz + 0.5) * CHUNK,
      hard = at.some((q) => Math.abs(q.x - x) < SOLID && Math.abs(q.z - z) < SOLID);
    if (hard === !!c.hard) continue;
    c.hard = hard;
    for (const p of c.plants) {
      p.hard = hard;
      solid(p);
    }
  }
}

/* Чанки з'являються й зникають */

function enter(c) {
  for (const p of c.plants) {
    p.gone = gone.get(p.i) || 0;
    p.shown = wanted(p);
    wild.set(p.i, p);
  }
  if (c.plants.length) {
    c.cell = newCell(c.cx, c.cz, c.plants);
    cells.push(c.cell);
  }
}

function leave(c) {
  for (const p of c.plants) {
    p.shown = false;
    solid(p);
    wild.delete(p.i);
  }
  if (c.cell) cells.splice(cells.indexOf(c.cell), 1);
}

const stream = (all) => {
  if (streamChunks(cam.position.x, cam.position.z, enter, leave, all)) {
    solidT = 0;
    stale = true;
  }
};

function refresh(p) {
  p.shown = wanted(p);
  solid(p);
  stale = true;
}

export function refreshForest() {
  if (!stumps) return;
  P.forEach(refresh);
  wild.forEach(refresh);
  resetFar();
}

// Крона для далеких дерев: третина карток із листям, зате більших.
function sparse(geo) {
  const g = geo.clone(),
    p = g.attributes.position,
    idx = [],
    c = new THREE.Vector3(),
    v = new THREE.Vector3();
  for (let q = 0; q < p.count / 4; q += 3) {
    c.set(0, 0, 0);
    for (let i = 0; i < 4; i++) c.add(v.fromBufferAttribute(p, q * 4 + i));
    c.multiplyScalar(0.25);
    for (let i = 0; i < 4; i++) {
      v.fromBufferAttribute(p, q * 4 + i).sub(c).multiplyScalar(1.5).add(c);
      p.setXYZ(q * 4 + i, v.x, v.y, v.z);
    }
    for (let i = 0; i < 12; i++) idx.push(geo.index.getX(q * 12 + i));
  }
  g.setIndex(idx);
  return g;
}

let MB0 = null;

export function initForest() {
  MB0 = world.bodies[0].material;
  const leaf = snowCap(flutter(MT.leaf), 'leaf');
  for (const k in KIND) {
    const bark = MT[KIND[k].bark].clone();
    for (const far of [false, true]) {
      const meshes = [
        new THREE.InstancedMesh(GEO[k].trunk, bark, MAX_KIND),
        new THREE.InstancedMesh(far ? sparse(GEO[k].leaves) : GEO[k].leaves, leaf, MAX_KIND),
      ];
      meshes[1].setColorAt(0, tint);
      for (const m of meshes) {
        m.castShadow = !far;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.userData.wild = [];
        scene.add(m);
        wildMeshes.push(m);
      }
      sets[far ? k + '~' : k] = { list: [], meshes, moved: 0 };
    }
  }
  const g = new THREE.CylinderGeometry(1.1, 1.6, 1.4, 9);
  g.translate(0, 0.6, 0);
  stumps = new THREE.InstancedMesh(g, snowCap(MT.barkOak.clone(), 'stump'), MAX_STUMPS);
  stumps.frustumCulled = false;
  stumps.castShadow = stumps.receiveShadow = true;
  scene.add(stumps);
  for (const p of P) {
    const cx = Math.floor(p.x / CHUNK),
      cz = Math.floor(p.z / CHUNK),
      k = cx + ',' + cz;
    if (!groves.has(k)) {
      groves.set(k, newCell(cx, cz, []));
      cells.push(groves.get(k));
    }
    groves.get(k).plants.push(p);
  }
  stream(true);
  refreshForest();
}

export const wildName = (i) => KIND[byId(i).k].name;

/* Листя й звук */

let rustleT = 0;

function rustle(v) {
  const now = performance.now();
  if (now - rustleT < 230) return;
  rustleT = now;
  snd('leaf', { vol: Math.min(0.8, v * 5) });
}

function shed(w, x, z, n) {
  const K = KIND[w.k],
    top = K.h * w.s,
    y = ground(x, z),
    R = K.soft ? 0.7 : 1.6;
  if (Math.hypot(x - cam.position.x, z - cam.position.z) > 60) return;
  for (let i = 0; i < n; i++)
    puff(
      x + (Math.random() - 0.5) * R * 2,
      y + top * (K.soft ? 0.6 : 0.45 + Math.random() * 0.4),
      z + (Math.random() - 0.5) * R * 2,
      K.leaf,
      0.05 + Math.random() * 0.05,
      1 + Math.random() * 1.2,
      -0.8 - Math.random() * 1.6,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
    );
}

function kick(w, x, z) {
  w.vx += x;
  w.vz += z;
}

/* Рослина стає предметом */

const lying = [];

let told = []; // що сталося за кадр: розповімо друзям

function lose(p, cut) {
  p.gone = cut ? 2 : 1;
  gone.set(p.i, p.gone);
  farGone(p.i, P[p.i]);
  refresh(p);
  if (MP.on && !MP.applying) told.push([p.i, p.gone]);
}

// Повертає предмет на місці рослини або null, коли предметів забагато.
export function awaken(i, cut) {
  const p = byId(i);
  if (!p || !p.shown) return null;
  lose(p, cut);
  if (ents.length >= MAX_ENTS) {
    shed(p, p.x, p.z, 10);
    return null;
  }
  const e = place(p.k + p.size, { x: p.x, y: p.y, z: p.z }),
    h = hist.indexOf(e),
    { body, mesh } = e.parts[0];
  if (h >= 0) hist.splice(h, 1);
  body.quaternion.setFromAxisAngle(world.gravity.clone().set(0, 1, 0), p.yaw);
  mesh.quaternion.copy(body.quaternion);
  for (const k of ['lx', 'lz', 'vx', 'vz']) e.plant[k] = p[k];
  lying.push(e);
  return e;
}

function fell(w, e, dx, dz, power) {
  const x = e ? e.parts[0].body.position.x : w.x,
    z = e ? e.parts[0].body.position.z : w.z;
  shed(w, x, z, KIND[w.k].soft ? 6 : 12);
  if (!KIND[w.k].soft) woodBits({ x, y: ground(x, z) + 0.5, z }, 14 + Math.min(20, power * 9));
  rustle(0.14);
  if (!e) e = awaken(w.i, true);
  else if (e.remote) mpClaim(e);
  if (e) {
    snd('treeFall', { at: e.parts[0].body.position, vol: 0.9, far: 80, gap: 120 });
    topple(e, dx, dz, power);
  }
}

/* Удари */

const hits = [];

// Під час кроку фізики світ міняти не можна, тож лише запам'ятовуємо.
function struck(ev, w, e) {
  const o = ev.body;
  if (!o || !ev.contact || (e && !rooted(e)) || (o.ent && o.ent.remote)) return;
  const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
  if (v > 0.4 && o.mass > 0) hits.push({ w, e, o, v, vel: o.velocity.clone() });
}

function strike({ w, e, o, v, vel }) {
  if (e ? e.dead || !rooted(e) : !w.shown) return;
  const x = e ? e.parts[0].body.position.x : w.x,
    z = e ? e.parts[0].body.position.z : w.z,
    me = walk && o === walk.b,
    J = v * o.mass,
    l = Math.hypot(vel.x, vel.z),
    dx = l > 0.5 ? vel.x / l : x - o.position.x,
    dz = l > 0.5 ? vel.z / l : z - o.position.z;
  if (!me && (J > KIND[w.k].hard * w.s * w.s || (o.ent && o.ent.kind === 'Танк'))) {
    fell(w, e, dx, dz, Math.min(1.6, J / 2500));
    // Важке пробивається далі, а не стає, мов об стіну.
    const k = o.mass >= 100 ? 0.8 : 0.4;
    o.velocity.set(vel.x * k, vel.y, vel.z * k);
  } else {
    const k = Math.min(1.2, J / 500);
    kick(w, dx * k, dz * k);
    if (J > 60) shed(w, x, z, Math.min(6, 1 + ((J / 120) | 0)));
  }
}

/* Кадр */

const near = []; // рослини, що зараз ростуть поруч: { w, e, x, z }

const movers = [];

function gather() {
  near.length = movers.length = 0;
  for (const c of cells) {
    if (Math.abs(c.x - cam.position.x) > FAR + CHUNK / 2 || Math.abs(c.z - cam.position.z) > FAR + CHUNK / 2) continue;
    for (const p of c.plants)
      if (p.shown && Math.abs(p.x - cam.position.x) < FAR && Math.abs(p.z - cam.position.z) < FAR)
        near.push({ w: p, e: null, x: p.x, z: p.z });
  }
  for (const e of ents) {
    if (e.dead) continue;
    const stands = e.plant && rooted(e);
    if (stands) near.push({ w: e.plant, e, x: e.parts[0].body.position.x, z: e.parts[0].body.position.z });
    else
      for (const p of e.parts) {
        const b = p.body;
        if (b.position.y - ground(b.position.x, b.position.z) > 2.6 || b.collisionFilterGroup === 0 || p.mass <= 0) continue;
        movers.push({ x: b.position.x, z: b.position.z, vx: b.velocity.x, vz: b.velocity.z, r: Math.min(1.4, b.boundingRadius), b: e.remote || p.frozen ? null : b, m: p.mass, tank: e.kind === 'Танк' });
      }
  }
  if (walk) {
    const { position: q, velocity: v } = walk.b;
    if (q.y - ground(q.x, q.z) < 2.2) movers.push({ x: q.x, z: q.z, vx: v.x, vz: v.z, r: 0.35, b: walk.b, m: 70, me: true });
  }
  for (const a of MP.av.values()) {
    const q = a.g.position;
    if (a.g.visible && q.y - ground(q.x, q.z) < 1.8) movers.push({ x: q.x, z: q.z, vx: 0, vz: 0, r: 0.35, b: null, m: 70 });
  }
}

function brush(o, dt) {
  const { w, e, x, z } = o;
  for (const m of movers) {
    const dx = x - m.x,
      dz = z - m.z,
      R = 0.62 * w.s + m.r;
    if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
    const d = Math.hypot(dx, dz);
    if (d >= R) continue;
    const k = 1 - d / R,
      sp = Math.hypot(m.vx, m.vz);
    if (m.b && !m.me && ((m.m >= 100 && sp > 5) || (m.tank && sp > 0.7))) {
      fell(w, e, m.vx, m.vz, Math.min(2, sp * 0.12));
      return;
    }
    // Гілки розходяться від тіла й тягнуться за рухом.
    let tx = dx / (d || 1) + m.vx * 0.12,
      tz = dz / (d || 1) + m.vz * 0.12;
    const l = Math.hypot(tx, tz) || 1,
      a = Math.min(1.05, k * 1.7);
    tx = (tx / l) * a;
    tz = (tz / l) * a;
    const f = Math.min(1, dt * 14);
    w.vx += (tx - w.lx) * f * 12;
    w.vz += (tz - w.lz) * f * 12;
    if (m.b && sp > 0.3) {
      const c = 1 - Math.min(0.5, dt * k * (m.me ? 14 : 5 * Math.min(1, 40 / m.m)));
      m.b.velocity.x *= c;
      m.b.velocity.z *= c;
    }
    if (sp > 1.5) {
      rustle(Math.min(0.06, 0.015 + sp * 0.004));
      if (Math.random() < dt * 4) shed(w, x, z, 1);
    }
  }
}

function air(e, dt) {
  const c = e.parts[0].body.position,
    y = c.y - ground(c.x, c.z),
    storm = e.kind === 'Торнадо',
    hole = e.kind === 'Чорна діра',
    heli = e.kind === 'Гелікоптер' && y < 12,
    fan = e.kind === 'Вентилятор' && y < 3;
  if (!e.on || !(storm || hole || heli || fan)) return;
  const R = storm ? 9 : hole ? 14 : heli ? 9 : 8,
    d0 = fan ? e.parts[0].body.vectorToWorldFrame(world.gravity.clone().set(0, 0, -1)) : null;
  for (const o of near) {
    const dx = o.x - c.x,
      dz = o.z - c.z,
      d = Math.hypot(dx, dz) || 0.1;
    if (d > R) continue;
    const k = (1 - d / R) * dt * (0.5 + Math.random()) * (KIND[o.w.k].soft ? 60 : 14),
      ux = dx / d,
      uz = dz / d;
    if (storm) kick(o.w, (-uz - ux * 0.4) * k, (ux - uz * 0.4) * k);
    else if (hole) kick(o.w, -ux * k, -uz * k);
    else if (heli) kick(o.w, ux * k * 0.6, uz * k * 0.6);
    else if (ux * d0.x + uz * d0.z > 0.7) kick(o.w, d0.x * k, d0.z * k);
    if (!e.remote && !(o.e && (o.e.dead || !rooted(o.e))) && (o.e || o.w.shown))
      if ((storm && d < 4 && Math.random() < dt * 2.5) || (hole && d < 7 && Math.random() < dt * 1.5))
        fell(o.w, o.e, hole ? -ux : -uz, hole ? -uz : ux, 1.2);
  }
}

// Пружина: рослина хитається й повертається рівно.
function spring(w, x, z, t, dt) {
  const soft = KIND[w.k].soft,
    wind = SET.wind || 0,
    g = Math.sin(t * 1.3 + x * 0.12) * 0.6 + Math.sin(t * 2.7 + z * 0.3) * 0.4,
    tx = wind * (soft ? 0.016 : 0.004) * (1 + g * 0.6) + g * (soft ? 0.02 : 0.006),
    tz = g * (soft ? 0.012 : 0.004),
    k = (soft ? 80 : 34 / w.s) * dt,
    c = Math.exp(-dt * (soft ? 4.5 : 1.5)),
    top = soft ? 1.15 : 0.16;
  w.vx = (w.vx - (w.lx - tx) * k) * c;
  w.vz = (w.vz - (w.lz - tz) * k) * c;
  w.lx += w.vx * dt;
  w.lz += w.vz * dt;
  const l = Math.hypot(w.lx, w.lz);
  if (l > top) {
    w.lx *= top / l;
    w.lz *= top / l;
    w.vx *= 0.5;
    w.vz *= 0.5;
  }
}

let time = 0,
  fireT = 0;

const inv = new THREE.Quaternion(),
  bq = new THREE.Quaternion();

function burnTick(dt) {
  fireT -= dt;
  const spread = fireT <= 0;
  if (spread) fireT = 0.5;
  for (const e of ents.slice()) {
    if (e.dead) continue;
    const c = e.parts[0].body.position;
    if (e.plant) {
      e.parts[0].mesh.userData.leaves.visible = !e.burnt;
      const b = e.parts[0].body;
      if (e.burnt && KIND[e.plant.k].box) while (b.shapes.length > 1) b.removeShape(b.shapes[1]); // крони вже немає
      // Полум'я по всій кроні.
      if (e.fire > 0 && Math.random() < dt * 40) {
        const K = KIND[e.plant.k],
          u = e.parts[0].body.pointToWorldFrame(
            world.gravity.clone().set((Math.random() - 0.5) * (K.soft ? 1 : 2.4), Math.random() * (K.h - K.cy) * e.plant.s * 0.9, (Math.random() - 0.5) * (K.soft ? 1 : 2.4)),
          );
        puff(u.x, u.y, u.z, Math.random() < 0.6 ? 0xff7a1a : 0xffcc33, 0.25 + Math.random() * 0.3, 0.6, 2.2);
      }
      if (e.burnt && !e.remote && !e.charred) {
        e.charred = true;
        if (rooted(e)) topple(e, Math.random() - 0.5, Math.random() - 0.5, 0);
      }
    }
    if (!spread || !(e.fire > 0) || e.remote || c.y - ground(c.x, c.z) > 6) continue;
    const R = e.plant && !KIND[e.plant.k].soft ? 3.4 : 2.2;
    for (const o of near)
      if (!o.e && o.w.shown && Math.hypot(o.x - c.x, o.z - c.z) < R && Math.random() < 0.13) setFire(awaken(o.w.i));
  }
}

// Старі повалені дерева зникають, щоб не забити світ.
function tidy() {
  for (let i = lying.length - 1; i >= 0; i--) if (lying[i].dead) lying.splice(i, 1);
  if (lying.length <= MAX_LYING) return;
  const i = lying.findIndex((e) => !e.remote && !e.parts[0].frozen && !e.paint && !e.hasThr && !links.some((l) => l.A.ent === e || (l.B && l.B.ent === e)));
  if (i < 0) return;
  const e = lying.splice(i, 1)[0];
  shed(e.plant, e.parts[0].body.position.x, e.parts[0].body.position.z, 6);
  e.quiet = true;
  removeEnt(e);
}

export function forestTick(dt) {
  time += dt;
  U.uLeafT.value = time;
  U.uLeafW.value = SET.wind || 0;
  stream();
  solidify(dt);
  for (const h of hits.splice(0)) strike(h);
  for (const e of ents)
    if (e.plant) {
      const b = e.parts[0].body,
        stands = rooted(e);
      if (!e.ears) {
        e.ears = true;
        b.addEventListener('collide', (ev) => struck(ev, e.plant, e));
      }
      // Крізь кущ, що росте, можна пройти.
      if (KIND[e.plant.k].soft) b.collisionFilterMask = stands ? 0 : -1;
    }
  gather();
  for (const e of ents.slice()) if (!e.dead) air(e, dt);
  for (const o of near) {
    if (KIND[o.w.k].soft) brush(o, dt);
    spring(o.w, o.x, o.z, time, dt);
    if (!o.e && o.w.shown) put(o.w);
  }
  for (const e of ents) {
    if (!e.plant) continue;
    const w = e.plant,
      { sway } = e.parts[0].mesh.userData;
    if (!rooted(e)) {
      const c = Math.exp(-dt * 6);
      w.lx *= c;
      w.lz *= c;
      w.vx = w.vz = 0;
    }
    bq.copy(e.parts[0].body.quaternion);
    sway.quaternion.copy(inv.copy(bq).invert()).multiply(lean(q2, w)).multiply(bq);
    sway.scale.y = w.s * squash(w, w.k);
  }
  burnTick(dt);
  tidy();
  look();
  if (stale) layout();
  farTick(alive, P);
  for (const k in sets) {
    const S = sets[k];
    if (!S.moved) continue;
    // На відеокарту йдуть лише рослини, що ворухнулися: найближчі лежать на початку списку.
    for (const m of S.meshes) {
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, S.moved * 16);
      m.instanceMatrix.needsUpdate = true;
    }
    S.moved = 0;
  }
  if (told.length) {
    mpEmit('ev', { i: 2, k: told });
    told = [];
  }
}

/* Події ззовні */

export function forestBlast(p, power) {
  const r = 6 * power;
  let n = 0;
  gather();
  for (const { w, e, x, z } of near.slice()) {
    const dx = x - p.x,
      dz = z - p.z,
      top = ground(x, z) + KIND[w.k].h * w.s,
      d = Math.hypot(dx, dz, Math.max(0, p.y - top)) || 0.1;
    if (d > r * 2) continue;
    const k = 1 - d / r;
    if (k > (KIND[w.k].soft ? 0.25 : 0.32) && (e ? !e.remote : !MP.applying)) {
      if (++n > 14 && !e) {
        shed(w, x, z, 3);
        lose(w, true);
      } else fell(w, e, dx, dz, k * power * 2.2);
    } else kick(w, (dx / d) * (1 - d / r / 2) * 2.2 * power, (dz / d) * (1 - d / r / 2) * 2.2 * power);
  }
}

export function forestShake(dt) {
  for (const { w } of near) kick(w, (Math.random() - 0.5) * 60 * dt, (Math.random() - 0.5) * 60 * dt);
}

// Легкий поштовх: «Дія», штовхач, водомет.
export function nudge(h, power) {
  const w = h.wild != null ? byId(h.wild) : h.ent && h.ent.plant;
  if (!w) return;
  kick(w, h.dir.x * power, h.dir.z * power);
  if (power > 0.5) {
    shed(w, h.point.x, h.point.z, 3);
    rustle(0.05);
  }
}

/* Налаштування, збереження, друзі */

export function setForest(i) {
  SET.forest = i;
  saveSet();
  refreshForest();
}

const reset = () => {
  gone.clear();
  for (const l of [P, wild.values()])
    for (const p of l) {
      p.gone = 0;
      p.lx = p.lz = p.vx = p.vz = 0;
    }
  refreshForest();
};

export function regrowForest() {
  reset();
  told = [];
  if (MP.on && !MP.applying) mpEmit('ev', { i: 2, r: 1 });
}

export const goneList = () => [...gone];

const MAX_GONE = 4000;

function markGone(list) {
  for (const it of list.slice(0, MAX_GONE)) {
    if (!Array.isArray(it) || (it[1] !== 1 && it[1] !== 2) || gone.size >= MAX_GONE) continue;
    const [i, how] = it;
    if (!(P[i] || wildId(i)) || gone.has(i)) continue;
    gone.set(i, how);
    farGone(i, P[i]);
    const p = byId(i);
    if (!p) continue; // чанк ще не завантажено: згадаємо, коли з'явиться
    p.gone = how;
    refresh(p);
  }
}

// Прибирає рослини, що стали б поверх предметів.
function clearUnder(plants) {
  for (const p of plants)
    if (ents.some((e) => e.parts.some(({ body: b }) => Math.hypot(b.position.x - p.x, b.position.z - p.z) < 2.5 + Math.min(4, b.boundingRadius))))
      markGone([[p.i, 1]]);
}

// Сцена зі збереження. У старих збереженнях лісу або чанків не було.
export function restoreForest(list, chunked) {
  if (Array.isArray(list)) markGone(list);
  else clearUnder(P);
  if (!chunked) {
    const seen = new Set();
    for (const e of ents)
      for (const { body: b } of e.parts)
        for (const dx of [-8, 8])
          for (const dz of [-8, 8]) {
            const cx = Math.floor((b.position.x + dx) / CHUNK),
              cz = Math.floor((b.position.z + dz) / CHUNK);
            if (seen.has(cx + ',' + cz)) continue;
            seen.add(cx + ',' + cz);
            clearUnder(plantsOf(cx, cz));
          }
  }
  if (MP.on && !MP.applying) forestHello(mpEmit);
}

export function forestHello(emit) {
  const l = goneList();
  // Частинами: сервер не пропускає повідомлень, більших за 16 КБ.
  for (let i = 0; i < l.length; i += 400) emit('ev', { i: 2, k: l.slice(i, i + 400) });
}

export function forestOn(d) {
  if (d.r === 1) reset();
  if (Array.isArray(d.k)) markGone(d.k);
}

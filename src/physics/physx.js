// PhysX — рушій фізики від NVIDIA (physx/bridge.cpp, зібраний у physx.wasm) замість розрахунків cannon.
// Предмети гри лишаються об'єктами cannon, а тут у кожного є двійник у PhysX. Щокроку PhysX рахує
// зіткнення, тертя, з'єднання й рух, а гра бачить ті самі місця, швидкості й події, що й раніше.
import { CANNON } from './cannon.js';
import { M0, world } from './world.js';
import { rideY, soil } from '../world/terrain.js';
import url from './physx.wasm?url';

const { Body, Quaternion, Shape, Vec3, World } = CANNON;

const ONE = 24, // чисел на тіло
  HIT = 12, // чисел на зіткнення
  KINDS = 64, // матеріалів
  MOST = 8192; // тіл

const QUIET = 1,
  AWAKE = 2,
  DOOR = 4;

let E = null, // функції мосту
  S, // стан тіл
  H, // зіткнення
  X, // усе інше
  T, // тертя й пружність
  B, // уламки
  on = false;

const V0 = new Float64Array(MOST * 3); // швидкості до зіткнень

/* Завантаження */

const view = (k) => new Float32Array(E.memory.buffer, E.px_memory(k));

// Пам'ять могла вирости: старі вікна в неї тоді порожні.
function look() {
  if (S && S.buffer === E.memory.buffer) return;
  S = view(0);
  H = view(1);
  X = view(2);
  T = view(3);
  B = view(4);
}

let wait = null;

export function loadPhysx() {
  return (wait = wait || fetchIt().catch((e) => {
    wait = E = null;
    throw e;
  }));
}

async function fetchIt() {
  const r = await fetch(url);
  if (!r.ok) throw new Error('PhysX: ' + r.status);
  let x = null;
  const clock = (a, b, p) => {
      new DataView(x.memory.buffer).setBigUint64(p, BigInt(Math.round(performance.now() * 1e6)), true);
      return 0;
    },
    { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {
      env: { emscripten_notify_memory_growth() {} },
      wasi_snapshot_preview1: { clock_time_get: clock },
    });
  x = instance.exports;
  x._initialize();
  const bad = x.px_start();
  if (bad) throw new Error('PhysX: ' + bad);
  E = x;
  look();
  X.set(soil.form);
  E.px_land((soil.form.length - 9) / 4);
}

/* Матеріали */

const mats = new Map([[M0, 0]]),
  none = {},
  GRIP = 2; // cannon рахує тертя для кожної точки дотику окремо, тож його числа тримають удвічі міцніше

let sum = NaN;

function matOf(m) {
  const k = m || none;
  let i = mats.get(k);
  if (i === undefined) {
    i = Math.min(mats.size, KINDS - 1);
    mats.set(k, i);
    sum = NaN;
  }
  return i;
}

// Тертя й пружність кожної пари, як їх знає гра. Меню може змінити їх будь-коли.
function table() {
  let k = mats.size;
  for (const c of world.contactmaterials) k = k * 1.37 + c.friction * 7 + c.restitution * 13;
  if (k === sum) return;
  sum = k;
  for (const [a, i] of mats)
    for (const [b, j] of mats) {
      const c = (a !== none && b !== none && world.getContactMaterial(a, b)) || world.defaultContactMaterial,
        own = a.friction >= 0 && b.friction >= 0,
        o = (i * KINDS + j) * 2;
      T[o] = (own ? a.friction * b.friction : c.friction) * GRIP;
      T[o + 1] = a.restitution >= 0 && b.restitution >= 0 ? a.restitution * b.restitution : c.restitution;
    }
  E.px_usual();
}

/* Форми */

const hulls = new Map(), // вершини → { k — номер у PhysX, n — скільки форм його вживає }
  q0 = new Quaternion();

function hullOf(s) {
  const key = s.vertices.map((v) => v.x.toFixed(3) + ',' + v.y.toFixed(3) + ',' + v.z.toFixed(3)).join(';');
  let h = hulls.get(key);
  if (!h) {
    if (hulls.size > 700)
      for (const [k, x] of hulls)
        if (!x.n) {
          E.px_hull_free(x.k);
          hulls.delete(k);
        }
    s.vertices.slice(0, 255).forEach((v, i) => X.set([v.x, v.y, v.z], i * 3));
    h = { k: E.px_hull(Math.min(255, s.vertices.length)), n: 0 };
    look();
    hulls.set(key, h);
  }
  return h;
}

function shapes(b, t) {
  for (const h of t.hulls) h.n--;
  t.hulls.length = 0;
  t.n = b.shapes.length;
  t.old = false;
  for (let i = 0; i < t.n; i++) {
    const s = b.shapes[i],
      o = b.shapeOffsets[i],
      q = b.shapeOrientations[i] || q0,
      at = [o.x, o.y, o.z, q.x, q.y, q.z, q.w];
    let h = null;
    if (s.type === Shape.types.PLANE && b === soil.body) {
      E.px_soil(t.id);
      continue;
    }
    if (s.type !== Shape.types.BOX && s.vertices) h = hullOf(s);
    X.set(at);
    if (s.type === Shape.types.PLANE) E.px_plane(t.id);
    else if (s.type === Shape.types.SPHERE) {
      X[7] = s.radius;
      E.px_ball(t.id);
    } else if (h && h.k >= 0) {
      h.n++;
      t.hulls.push(h);
      E.px_convex(t.id, h.k);
    } else {
      // Коробка, а ще все, чого тут немає: його заступає коробка того самого розміру.
      const e = s.halfExtents || new Vec3(s.boundingSphereRadius || 0.05, s.boundingSphereRadius || 0.05, s.boundingSphereRadius || 0.05);
      X[7] = e.x;
      X[8] = e.y;
      X[9] = e.z;
      E.px_box(t.id);
    }
  }
  look();
}

// Розмір чи форми змінилися.
for (const name of ['updateBoundingRadius']) {
  const f = Body.prototype[name];
  Body.prototype[name] = function () {
    f.call(this);
    if (this.twin) this.twin.old = true;
  };
}

/* Тіла */

const free = [],
  byId = [];

const kindOf = (b) => (b.type === Body.DYNAMIC && b.mass > 0 ? 1 : b.type === Body.KINEMATIC ? 2 : 0);

const flagsOf = (b) => (b.collisionResponse === false ? QUIET : 0) | (b.allowSleep ? 0 : AWAKE) | (doors.has(b) ? DOOR : 0);

const doors = new Set(); // тіла, що зараз у порталах

function write(b, o) {
  const p = b.position,
    q = b.quaternion,
    v = b.velocity,
    w = b.angularVelocity;
  S[o] = p.x;
  S[o + 1] = p.y;
  S[o + 2] = p.z;
  S[o + 3] = q.x;
  S[o + 4] = q.y;
  S[o + 5] = q.z;
  S[o + 6] = q.w;
  S[o + 7] = v.x;
  S[o + 8] = v.y;
  S[o + 9] = v.z;
  S[o + 10] = w.x;
  S[o + 11] = w.y;
  S[o + 12] = w.z;
}

function make(b) {
  const id = free.length ? free.pop() : byId.length;
  if (id >= MOST) return null;
  const t = { id, b, hulls: [], n: 0, old: false, kind: kindOf(b), firm: false, mass: NaN, ix: 0, still: false, group: 0, mask: 0, mat: 0, flags: 0, x: 0, y: 0, z: 0, q: 0 };
  t.firm = t.kind === 0;
  byId[id] = t;
  b.twin = t;
  const o = id * ONE;
  S.fill(0, o, o + ONE);
  write(b, o);
  if (E.px_add(id, t.kind)) {
    byId[id] = null;
    free.push(id);
    b.twin = null;
    return null;
  }
  // Перший крок має прочитати все, тож сон і гальмування двійник дізнається вже з нього.
  sieve(b, t);
  shapes(b, t);
  weigh(b, t);
  E.px_ready(id);
  look();
  place(b, t);
  return t;
}

function place(b, t) {
  t.x = b.position.x;
  t.y = b.position.y;
  t.z = b.position.z;
  t.q = b.quaternion.x + b.quaternion.y * 3 + b.quaternion.z * 7 + b.quaternion.w * 11;
}

function weigh(b, t) {
  t.kind = kindOf(b);
  t.mass = b.mass;
  t.ix = b.inertia.x;
  t.still = b.fixedRotation;
  X[0] = b.inertia.x;
  X[1] = b.inertia.y;
  X[2] = b.inertia.z;
  E.px_mass(t.id, t.kind, b.mass, b.fixedRotation ? 1 : 0);
}

function sieve(b, t) {
  t.group = b.collisionFilterGroup;
  t.mask = b.collisionFilterMask;
  t.mat = matOf(b.material);
  t.flags = flagsOf(b);
  t.m = b.material;
  E.px_filter(t.id, t.group | 0, t.mask | 0, t.mat, t.flags);
}

function drop(t) {
  for (const c of [...joints.keys()]) {
    const j = joints.get(c);
    if (j.a === t || j.b === t) part(c, j);
  }
  for (const h of t.hulls) h.n--;
  E.px_drop(t.id);
  byId[t.id] = null;
  free.push(t.id);
  if (t.b.twin === t) t.b.twin = null;
}

world.addEventListener('removeBody', (ev) => {
  if (on && ev.body && ev.body.twin) drop(ev.body.twin);
});

/* З'єднання */

const joints = new Map(); // з'єднання cannon → двійник

const LOCK = 0,
  BALL = 1,
  HINGE = 2,
  ROD = 3;

// Поворот, що кладе осі X, Y, Z на три задані.
function turn(x, y, z) {
  const t = x.x + y.y + z.z;
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4];
  } else if (x.x > y.y && x.x > z.z) {
    const s = Math.sqrt(1 + x.x - y.y - z.z) * 2;
    q = [s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s];
  } else if (y.y > z.z) {
    const s = Math.sqrt(1 + y.y - x.x - z.z) * 2;
    q = [(y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s];
  } else {
    const s = Math.sqrt(1 + z.z - x.x - y.y) * 2;
    q = [(z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s];
  }
  return q;
}

const AX = new Vec3(1, 0, 0),
  flat = [0, 0, 0, 1];

const along = (a) => {
  const q = new Quaternion().setFromVectors(AX, a);
  return [q.x, q.y, q.z, q.w];
};

function part(c, j) {
  if (j.k >= 0) E.px_part(j.k);
  joints.delete(c);
}

function join(c, a, b) {
  const pa = c.pivotA,
    pb = c.pivotB;
  let kind = BALL,
    qa = flat,
    qb = flat;
  if (c.xA) {
    kind = LOCK;
    qa = turn(c.xA, c.yA, c.zA);
    qb = turn(c.xB, c.yB, c.zB);
  } else if (c.axisA && c.motorEquation) {
    kind = HINGE;
    qa = along(c.axisA);
    qb = along(c.axisB);
  } else if (c.distanceEquation) kind = ROD;
  const j = { kind, a, b, k: -1, ka: a.kind, kb: b.kind, turn: '', len: c.distance, force: 1e6 };
  joints.set(c, j);
  // Двом нерухомим тілам з'єднання ні до чого.
  if (a.kind !== 1 && b.kind !== 1) return j;
  X.set([pa ? pa.x : 0, pa ? pa.y : 0, pa ? pa.z : 0, ...qa, pb ? pb.x : 0, pb ? pb.y : 0, pb ? pb.z : 0, ...qb, c.distance || 0]);
  j.k = E.px_join(kind, a.id, b.id, c.collideConnected ? 1 : 0);
  look();
  return j;
}

let mark = 0;

function tie(dt) {
  mark++;
  for (const c of world.constraints) {
    const a = c.bodyA.twin,
      b = c.bodyB.twin;
    let j = joints.get(c);
    if (!a || !b || c.equations[0].enabled === false) continue;
    if (j && (j.a !== a || j.b !== b || (j.k < 0 && (a.kind === 1 || b.kind === 1)))) {
      part(c, j);
      j = null;
    }
    if (!j) j = join(c, a, b);
    j.mark = mark;
    if (j.k < 0) continue;
    if (j.kind === HINGE) {
      const m = c.motorEquation;
      if (m.enabled || j.run) {
        if (j.run !== m.enabled || j.speed !== m.targetVelocity || j.force !== m.maxForce) {
          j.run = m.enabled;
          j.speed = m.targetVelocity;
          j.force = m.maxForce;
          // Обертає перше тіло відносно другого, а сила в cannon — це поштовх за крок.
          E.px_motor(j.k, j.run ? 1 : 0, -j.speed, j.force / dt);
        }
      }
    } else if (j.kind === ROD) {
      if (j.len !== c.distance) E.px_length(j.k, (j.len = c.distance));
      const f = c.distanceEquation.maxForce;
      if (j.force !== f) E.px_soft(j.k, (j.force = f) / dt);
    }
  }
  if (joints.size) for (const [c, j] of joints) if (j.mark !== mark) part(c, j);
}

/* Зіткнення */

// Те саме, що гра читає з контакту cannon.
class Hit {
  constructor() {
    this.bi = this.bj = this.si = this.sj = null;
    this.ni = new Vec3();
    this.ri = new Vec3();
    this.rj = new Vec3();
    this.v = this.many = 0;
    this.enabled = true;
    this.restitution = 0;
  }
  getImpactVelocityAlongNormal() {
    return this.v;
  }
}

const pool = [],
  fresh = [],
  ev = { type: 'collide', body: null, contact: null },
  after = [new Vec3(), new Vec3()];

// Гра слухає удари так, ніби їх ще не враховано: бачить швидкість до зіткнення. Якщо вона її змінить, лишаємо нову.
function rewind(b, keep) {
  if (!b.twin || b.twin.kind !== 1) return false;
  const o = b.twin.id * 3;
  keep.copy(b.velocity);
  b.velocity.set(V0[o], V0[o + 1], V0[o + 2]);
  return true;
}

function forward(b, keep) {
  if (!b.twin) return;
  const o = b.twin.id * 3,
    v = b.velocity;
  if (v.x === V0[o] && v.y === V0[o + 1] && v.z === V0[o + 2]) v.copy(keep);
}

let strong = null; // кому розповідати про сильні удари

export const onStrong = (f) => (strong = f);

function touch(n) {
  const list = world.contacts;
  list.length = fresh.length = 0;
  for (let i = 0; i < n; i++) {
    const o = i * HIT,
      a = byId[H[o]],
      b = byId[H[o + 1]];
    if (!a || !b) continue;
    const c = pool[list.length] || (pool[list.length] = new Hit()),
      p = a.b.position,
      q = b.b.position;
    c.bi = a.b;
    c.bj = b.b;
    c.si = a.b.shapes[H[o + 10]] || a.b.shapes[0];
    c.sj = b.b.shapes[H[o + 11]] || b.b.shapes[0];
    c.ni.set(H[o + 3], H[o + 4], H[o + 5]);
    c.ri.set(H[o + 6] - p.x, H[o + 7] - p.y, H[o + 8] - p.z);
    c.rj.set(H[o + 6] - q.x, H[o + 7] - q.y, H[o + 8] - q.z);
    c.v = H[o + 9];
    list.push(c);
    c.many = Math.min(H[o + 2], 4);
    if (c.many) fresh.push(c);
  }
  for (const c of fresh) {
    const { bi, bj } = c,
      i = rewind(bi, after[0]),
      j = rewind(bj, after[1]);
    ev.contact = c;
    // Гра звикла чути про кожну точку дотику: ящик, що впав плазом, б'є чотири рази.
    for (let k = 0; k < c.many; k++) {
      if (bi.world) {
        ev.body = bj;
        bi.dispatchEvent(ev);
      }
      if (bj.world) {
        ev.body = bi;
        bj.dispatchEvent(ev);
      }
    }
    if (i) forward(bi, after[0]);
    if (j) forward(bj, after[1]);
    if (strong && c.v > 7) strong(c);
  }
}

/* Крок */

const pre = { type: 'preStep' },
  post = { type: 'postStep' };

function ways() {
  const m = world.through;
  if (!m || (!m.size && !doors.size)) return;
  doors.clear();
  let n = 0;
  for (const [b, P] of m) {
    doors.add(b);
    for (const x of P.back)
      if (b.twin && x.twin && n < 1024) {
        X[n * 2] = b.twin.id;
        X[n * 2 + 1] = x.twin.id;
        n++;
      }
  }
  E.px_gaps(n);
}

function step(dt) {
  const w = world,
    list = w.bodies,
    g = w.gravity;
  w.dt = dt;
  for (const s of w.subsystems) s.update();
  w.dispatchEvent(pre);
  look();
  ways();
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let t = b.twin;
    if (t) {
      const k = kindOf(b);
      // Нерухоме від народження тіло не вміє рухатися: робимо йому нового двійника.
      if (k !== t.kind && t.firm) {
        drop(t);
        t = null;
      } else {
        if (t.old || t.n !== b.shapes.length) {
          E.px_bare(t.id);
          shapes(b, t);
        }
        if (k !== t.kind || t.mass !== b.mass || t.ix !== b.inertia.x || t.still !== b.fixedRotation) weigh(b, t);
        if (t.group !== b.collisionFilterGroup || t.mask !== b.collisionFilterMask || t.m !== b.material || t.flags !== flagsOf(b)) sieve(b, t);
      }
    }
    if (!t && !(t = make(b))) continue;
    const o = t.id * ONE,
      p = b.position,
      q = b.quaternion;
    if (t.firm) {
      if (p.x !== t.x || p.y !== t.y || p.z !== t.z || q.x + q.y * 3 + q.z * 7 + q.w * 11 !== t.q) {
        write(b, o);
        E.px_move(t.id);
        place(b, t);
        b.previousPosition.copy(p);
        b.previousQuaternion.copy(q);
      }
      continue;
    }
    write(b, o);
    V0[t.id * 3] = b.velocity.x;
    V0[t.id * 3 + 1] = b.velocity.y;
    V0[t.id * 3 + 2] = b.velocity.z;
    const f = b.force,
      r = b.torque;
    S[o + 13] = f.x;
    S[o + 14] = f.y;
    S[o + 15] = f.z;
    S[o + 16] = r.x;
    S[o + 17] = r.y;
    S[o + 18] = r.z;
    S[o + 19] = b.linearDamping;
    S[o + 20] = b.angularDamping;
    S[o + 21] = b.ride ? rideY(b) : 0;
    S[o + 22] = b.sleepState === 2 ? 2 : 0;
  }
  table();
  tie(dt);
  const n = E.px_step(dt, g.x, g.y, g.z);
  look();
  for (let i = 0; i < list.length; i++) {
    const b = list[i],
      t = b.twin;
    if (!t || t.firm) continue;
    const o = t.id * ONE;
    b.previousPosition.copy(b.position);
    b.previousQuaternion.copy(b.quaternion);
    b.force.set(0, 0, 0);
    b.torque.set(0, 0, 0);
    if (t.kind === 0) continue;
    b.position.set(S[o], S[o + 1], S[o + 2]);
    b.quaternion.set(S[o + 3], S[o + 4], S[o + 5], S[o + 6]);
    b.aabbNeedsUpdate = true;
    if (t.kind === 2) continue;
    b.velocity.set(S[o + 7], S[o + 8], S[o + 9]);
    b.angularVelocity.set(S[o + 10], S[o + 11], S[o + 12]);
    b.sleepState = S[o + 22];
  }
  touch(n);
  w.broadphase.dirty = true;
  w.stepnumber++;
  w.dispatchEvent(post);
  w.hasActiveBodies = true;
}

/* Уламки */

// p — місце, v — швидкість, h — половини розмірів; живе life секунд.
export function addBit(kind, p, v, h, life, dense) {
  if (!on) return;
  const a = Math.random() * 6.28,
    b = Math.random() * 6.28,
    c = Math.random() * 6.28,
    r = () => (Math.random() - 0.5) * 24,
    [qx, qy, qz] = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)].map((x) => x * Math.sin(c / 2));
  X.set([p.x, p.y, p.z, qx, qy, qz, Math.cos(c / 2), v.x, v.y, v.z, r(), r(), r(), h[0], h[1], h[2], life, dense]);
  E.px_bit(kind);
  look();
}

export const mostBits = (n) => E && E.px_bits_most(n);

// Вибух підкидає й ті уламки, що вже лежать.
export const blowBits = (p, r, v) => on && E.px_blast(p.x, p.y, p.z, r, v);

// Матриці всіх уламків: спершу першого роду, тоді другого… counts — скільки кожного, ids — їхні номери.
export function readBits(kinds) {
  if (!on) return null;
  const n = E.px_bits(kinds);
  return { n, m: B, counts: X.subarray(0, kinds), ids: X.subarray(kinds, kinds + n) };
}

/* Вибір рушія */

export const physxOn = () => on;

// Умикає PhysX або повертає звичайний рушій. Предмети лишаються там, де були.
export async function usePhysx(yes) {
  if (!yes) {
    if (!on) return;
    on = false;
    world.internalStep = World.prototype.internalStep;
    for (const t of [...byId]) if (t) drop(t);
    doors.clear();
    mostBits(0);
    world.contacts.length = 0;
    return;
  }
  await loadPhysx();
  if (on) return;
  on = true;
  world.contacts.length = 0;
  world.internalStep = step;
}

// Для перевірок: скільки тіл і з'єднань тримає PhysX і чи скаржився він на щось.
export const physxInfo = () => ({ on, bodies: byId.filter(Boolean).length, joints: joints.size, errors: E ? E.px_errors() : 0 });

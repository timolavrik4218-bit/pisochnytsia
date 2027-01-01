// Портали: два з'єднані отвори в стінах, підлозі чи стелі. Швидкість зберігається, напрям повертається разом із порталом.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { portalSnd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { rc } from '../core/raycast.js';
import { S } from '../core/state.js';
import { ents, pick } from '../entities/core.js';
import { walk } from './walk.js';
import { MP, mpEmit } from '../multiplayer/room.js';
import { cluster } from '../multiplayer/sync.js';
import { links, removeLink } from '../physics/links.js';
import { world } from '../physics/world.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { dropPortal, newPortal } from '../render/portal-view.js';
import { mow } from '../world/grass.js';
import { groundMesh, statics } from '../world/map.js';
import { ground } from '../world/terrain.js';

export const PA = 0.7, // піврозміри отвору
  PB = 1;

export const PCOL = [0x2f9bff, 0xff8a1a]; // мої: синій і помаранчевий

const FRIEND = [0x9b6bff, 0xffe14a], // друзів у кімнаті
  STEP = 1 / 60,
  FAST = 45, // швидше з порталу не вилітають
  DEEP = 1.4; // наскільки глибокий отвір за площиною

export const portals = new Map(); // «чий:номер» → портал

const flip = new THREE.Matrix4().makeRotationY(Math.PI),
  V = (p) => new THREE.Vector3(p.x, p.y, p.z),
  UPV = new THREE.Vector3(0, 1, 0);

const key = (own, c) => own + ':' + c;

export const other = (P) => portals.get(key(P.own, 1 - P.c)) || null;

const mine = (c) => portals.get(key('me', c)) || null;

// Рух і поворот від порталу P до його пари.
export const through = (P, Q) => new THREE.Matrix4().multiplyMatrices(Q.M, flip).multiply(P.inv);

/* Місце для порталу */

const still = (p) => p.mass <= 0 || p.frozen;

// Лише те, що стоїть нерухомо й недалеко: на решті портал не втримається.
function surfaces(at) {
  const out = statics.slice();
  for (const o of pick) {
    const e = o.userData.ent,
      p = e && e.parts[o.userData.part | 0];
    if (p && still(p) && p.body.collisionFilterGroup !== 0 && V(p.body.position).distanceTo(at) < p.body.boundingRadius + 4) out.push(o);
  }
  return out;
}

function basis(n) {
  const u = new THREE.Vector3();
  // На стіні портал стоїть прямо, на підлозі й стелі — повернутий до гравця.
  if (Math.abs(n.y) < 0.8) u.copy(UPV);
  else u.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw));
  u.addScaledVector(n, -u.dot(n)).normalize();
  return { n, u, r: u.clone().cross(n) };
}

const RIM = [[0, 0], ...Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * 6.2832) * 0.97, Math.sin((i / 10) * 6.2832) * 0.97])];

function lies(at, B, list) {
  for (const [x, y] of RIM) {
    const p = at.clone().addScaledVector(B.r, x * PA).addScaledVector(B.u, y * PB);
    if (p.y < ground(p.x, p.z) - 0.12) return false;
    rc.set(p.addScaledVector(B.n, 0.3), B.n.clone().negate());
    rc.far = 0.5;
    const h = rc.intersectObjects(list, true)[0];
    rc.far = Infinity;
    if (!h || !h.face || Math.abs(h.distance - 0.3) > 0.13) return false;
    if (h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(B.n) < 0.92) return false;
  }
  return true;
}

function overlaps(at, n, own, c) {
  for (const Q of portals.values()) {
    if ((Q.own === own && Q.c === c) || Q.n.dot(n) < 0.8) continue;
    const d = at.clone().sub(Q.pos);
    if (Math.abs(d.dot(Q.n)) < 0.5 && Math.hypot(d.dot(Q.r) / (PA * 2), d.dot(Q.u) / (PB * 2)) < 1) return true;
  }
  return false;
}

// Куди зсунути портал, щоб він уліз: спершу найближчі місця.
const NUDGE = [];
for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) NUDGE.push([x * 0.25, y * 0.25]);
NUDGE.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/* Постріл */

let next = 0,
  pickC = -1; // -1 — кольори по черзі

export const portalPick = () => pickC;

export const setPortalPick = (c) => (pickC = c);

// h — куди влучили; c — який портал (0 синій, 1 помаранчевий), не вказано — за вибором у смужці.
export function shootPortal(h, c) {
  if (c == null) c = pickC >= 0 ? pickC : next;
  const col = PCOL[c],
    right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion),
    from = cam.position.clone().addScaledVector(right, 0.25).addScaledVector(h.dir, 0.7),
    to = h.point || h.origin.clone().addScaledVector(h.dir, 40),
    len = Math.min(40, from.distanceTo(to));
  from.y -= 0.2;
  for (let i = 0; i < 14; i++) {
    const p = from.clone().lerp(to, (i / 14) * (len / Math.max(len, from.distanceTo(to))));
    puff(p.x, p.y, p.z, col, 0.07, 0.12 + i * 0.012, 0);
  }
  const no = (t) => {
    portalSnd(2);
    if (h.point)
      for (let i = 0; i < 8; i++) puff(h.point.x, h.point.y, h.point.z, col, 0.09, 0.4, Math.random() * 3, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    if (t) toast(t);
    return false;
  };
  if (!h.point) return no('Там немає поверхні для порталу');
  if (h.wild != null) return no('На рослині портал не втримається');
  const part = h.ent && h.ent.parts[h.part];
  if (part && !still(part)) return no('Портал тримається лише на нерухомому: стіні, землі або предметі, закріпленому «Заморозкою»');
  const n = h.normal.clone().normalize();
  if (h.dir.dot(n) > 0) n.negate();
  const B = basis(n),
    list = surfaces(h.point);
  let tries = 0;
  for (const [x, y] of NUDGE) {
    if (++tries > 81) break;
    const at = h.point.clone().addScaledVector(B.r, x).addScaledVector(B.u, y);
    if (h.obj === groundMesh) at.y = ground(at.x, at.z);
    if (overlaps(at, n, 'me', c) || !lies(at, B, list)) continue;
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(B.r, B.u, B.n));
    open('me', c, at, q, { ent: h.ent || null, part, obj: h.obj, at: part && V(part.body.position) });
    next = 1 - c;
    if (MP.on) mpEmit('ev', pack(mine(c)));
    portalSnd(c, at);
    S.portalUI && S.portalUI();
    if (!other(mine(c)) && !shootPortal.told) {
      shootPortal.told = true;
      toast('Є один портал. Тепер постав другий, і вони з’єднаються');
    }
    return true;
  }
  return no('Портал тут не вміщується: треба рівне місце 1,4 × 2 м');
}

function open(own, c, pos, q, hold) {
  const k = key(own, c);
  if (portals.has(k)) shut(portals.get(k), true);
  const M = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)),
    P = { own, c, k, pos: pos.clone(), q, M, inv: M.clone().invert(), hold, t: 0, col: (own === 'me' ? PCOL : FRIEND)[c] };
  P.r = new THREE.Vector3();
  P.u = new THREE.Vector3();
  P.n = new THREE.Vector3();
  M.extractBasis(P.r, P.u, P.n);
  P.back = behind(P);
  newPortal(P);
  portals.set(k, P);
  // Те, що спало на цьому місці, має провалитися.
  for (const e of ents) for (const p of e.parts) if (!p.frozen && p.mass > 0 && V(p.body.position).distanceTo(P.pos) < 4) p.body.wakeUp();
}

function shut(P, quiet) {
  portals.delete(P.k);
  dropPortal(P);
  for (const [b, Q] of inside) if (Q === P) inside.delete(b);
  if (!quiet)
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28,
        p = P.pos.clone().addScaledVector(P.r, Math.cos(a) * PA).addScaledVector(P.u, Math.sin(a) * PB);
      puff(p.x, p.y, p.z, P.col, 0.09, 0.45, P.n.y * 2, P.n.x * 2, P.n.z * 2);
    }
}

// Закриває свої портали.
export function closePortals(say) {
  let n = 0;
  for (const c of [0, 1])
    if (mine(c)) {
      shut(mine(c));
      n++;
    }
  if (n && MP.on) mpEmit('ev', { i: 5, x: 1 });
  if (n) portalSnd(4);
  if (say) toast(n ? 'Портали закрито' : 'Порталів немає');
  next = 0;
  S.portalUI && S.portalUI();
}

/* Кімната */

const r3 = (v) => Math.round(v * 1000) / 1000;

const pack = (P) => ({ i: 5, c: P.c, p: P.pos.toArray().map(r3), q: P.q.toArray().map((v) => Math.round(v * 1e5) / 1e5) });

export function portalsHello() {
  for (const c of [0, 1]) if (mine(c)) mpEmit('ev', pack(mine(c)));
}

export function portalsOn(d, peer) {
  if (d.x) return portalsLeft(peer);
  const ok = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  if ((d.c !== 0 && d.c !== 1) || !ok(d.p, 3) || !ok(d.q, 4)) return;
  const q = new THREE.Quaternion().fromArray(d.q);
  if (q.length() < 0.5 || d.p.some((v) => Math.abs(v) > 1e5)) return;
  open('p' + peer, d.c, new THREE.Vector3().fromArray(d.p), q.normalize(), null);
}

// Друг пішов або закрив портали; без peer — зникають усі чужі.
export function portalsLeft(peer) {
  for (const P of [...portals.values()]) if (P.own !== 'me' && (peer == null || P.own === 'p' + peer)) shut(P);
}

/* Фізика */

const inside = new Map(); // тіло → портал, у якому воно зараз: стіна його не тримає

world.through = inside; // те саме для PhysX

const isPlane = (b) => b.shapes[0] && b.shapes[0].type === CANNON.Shape.types.PLANE;

// Нерухомі тіла, в яких прорізано отвір.
function behind(P) {
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity),
    hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity),
    out = new Set();
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-0.06, -DEEP]) {
        const p = P.pos.clone().addScaledVector(P.r, x * PA * 0.8).addScaledVector(P.u, y * PB * 0.8).addScaledVector(P.n, z);
        lo.min(p);
        hi.max(p);
      }
  for (const b of world.bodies) {
    if (isPlane(b)) {
      if (P.n.y > 0.5 && P.pos.y - ground(P.pos.x, P.pos.z) < 1.2) out.add(b);
      continue;
    }
    if (b.type !== CANNON.Body.STATIC) continue;
    if (b.aabbNeedsUpdate) b.updateAABB();
    const { lowerBound: l, upperBound: u } = b.aabb;
    if (l.x < hi.x && u.x > lo.x && l.y < hi.y && u.y > lo.y && l.z < hi.z && u.z > lo.z) out.add(b);
  }
  return out;
}

{
  const np = world.narrowphase,
    get = np.getContacts;
  np.getContacts = function (p1, p2, ...rest) {
    if (inside.size) {
      let n = 0;
      for (let i = 0; i < p1.length; i++) {
        const a = p1[i],
          b = p2[i],
          A = inside.get(a),
          B = inside.get(b);
        if ((A && A.back.has(b)) || (B && B.back.has(a))) continue;
        p1[n] = a;
        p2[n++] = b;
      }
      p1.length = p2.length = n;
    }
    return get.call(this, p1, p2, ...rest);
  };
}

const ax = new CANNON.Vec3(),
  qs = new CANNON.Quaternion();

// Півширина тіла вздовж напрямку.
function reach(b, d) {
  let m = 0;
  b.shapes.forEach((s, i) => {
    b.quaternion.vmult(b.shapeOffsets[i], ax);
    const o = Math.abs(ax.x * d.x + ax.y * d.y + ax.z * d.z);
    let r = s.boundingSphereRadius;
    if (s.halfExtents) {
      b.quaternion.mult(b.shapeOrientations[i], qs);
      r = 0;
      for (const [x, y, z, h] of [[1, 0, 0, s.halfExtents.x], [0, 1, 0, s.halfExtents.y], [0, 0, 1, s.halfExtents.z]]) {
        qs.vmult(ax.set(x, y, z), ax);
        r += Math.abs(ax.x * d.x + ax.y * d.y + ax.z * d.z) * h;
      }
    } else if (s.vertices) {
      b.quaternion.mult(b.shapeOrientations[i], qs);
      r = 0;
      for (const v of s.vertices) {
        qs.vmult(v, ax);
        r = Math.max(r, Math.abs(ax.x * d.x + ax.y * d.y + ax.z * d.z));
      }
    }
    m = Math.max(m, o + r);
  });
  return m;
}

const fits = (b, P) => reach(b, P.r) <= PA + 0.15 && reach(b, P.u) <= PB + 0.15;

const loc = (P, p) => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(P.inv);

const oval = (l, k = 1) => (l.x / PA) ** 2 + (l.y / PB) ** 2 < k;

// Портал, перед отвором якого зараз точка. up — для гравця: рахуємо від середини зросту.
function mouth(p, v, ext) {
  for (const P of portals.values()) {
    if (!other(P)) continue;
    const l = loc(P, p),
      run = Math.max(0, -(v.x * P.n.x + v.y * P.n.y + v.z * P.n.z)) * 0.06;
    if (l.z < ext + 0.25 + run && l.z > -DEEP && oval(l, 1.02)) return P;
  }
  return null;
}

// Чи перетнула точка отвір за цей крок.
function crossed(a, b) {
  for (const P of portals.values()) {
    if (!other(P)) continue;
    const p = loc(P, a),
      q = loc(P, b);
    if (p.z < -0.001 || q.z >= 0) continue;
    if (oval(p.lerp(q, p.z / (p.z - q.z)), 1.1)) return P;
  }
  return null;
}

const turnV = (v, q, Q, least) => {
  const w = V(v).applyQuaternion(q),
    out = w.dot(Q.n);
  if (out < least) w.addScaledVector(Q.n, least - out);
  return w.length() > FAST ? w.setLength(FAST) : w;
};

function flash(P, Q) {
  portalSnd(3, Q.pos);
  for (const X of [P, Q])
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28,
        p = X.pos.clone().addScaledVector(X.r, Math.cos(a) * PA * 0.9).addScaledVector(X.u, Math.sin(a) * PB * 0.9);
      puff(p.x, p.y, p.z, X.col, 0.08, 0.35, X.n.y * 3, X.n.x * 3, X.n.z * 3);
    }
}

const least = (Q) => (Q.n.y > 0.5 ? 5 : 1.5);

const e3 = new THREE.Euler(0, 0, 0, 'YXZ');

// Повертає погляд так, як повертається портал. Нахил голови потім вирівнюється сам.
function turnEyes(q) {
  e3.setFromQuaternion(new THREE.Quaternion().setFromEuler(e3.set(S.pitch, S.yaw, S.roll || 0, 'YXZ')).premultiply(q), 'YXZ');
  S.pitch = Math.max(-1.5, Math.min(1.5, e3.x));
  S.yaw = e3.y;
  S.roll = e3.z;
}

// Предмет у хапачі тримається крізь портал: via переводить місце перед очима гравця туди, де предмет.
export function via(T, back) {
  if (!S.grab) return;
  const m = S.grab.via || new THREE.Matrix4();
  if (back) m.multiply(T.clone().invert());
  else m.premultiply(T);
  const I = new THREE.Matrix4().elements;
  S.grab.via = m.elements.every((v, i) => Math.abs(v - I[i]) < 0.02) ? null : m;
}

function walkThrough(P) {
  const Q = other(P),
    T = through(P, Q),
    q = new THREE.Quaternion().setFromRotationMatrix(T),
    b = walk.b,
    eye = new THREE.Vector3(b.position.x, b.position.y + 1.25, b.position.z).applyMatrix4(T),
    c = new THREE.Vector3(b.position.x, b.position.y + 0.45, b.position.z).applyMatrix4(T),
    l = loc(Q, c);
  // Тіло не повертається, тож підсуваємо його, щоб уміщалося в отвір.
  const tall = Math.abs(Q.u.y) * 0.85 + 0.4 * (1 - Math.abs(Q.u.y));
  l.x = Math.max(-PA + 0.42, Math.min(PA - 0.42, l.x));
  l.y = Math.max(-PB + tall, Math.min(PB - tall, l.y));
  l.z = Math.max(0.02, l.z);
  c.copy(l).applyMatrix4(Q.M);
  const v = turnV(b.velocity, q, Q, least(Q));
  b.velocity.set(v.x, v.y, v.z);
  b.position.set(c.x, c.y - 0.45, c.z);
  b.previousPosition.copy(b.position);
  b.aabbNeedsUpdate = true;
  turnEyes(q);
  // Очі спершу там, де їх поставив портал, і плавно сходяться з тілом.
  S.eye = eye.sub(new THREE.Vector3(b.position.x, b.position.y + 1.25, b.position.z));
  if (S.eye.length() > 3) S.eye.setLength(3);
  walk.gT = 0;
  walk.jcd = Math.max(walk.jcd, 0.12);
  via(T, true);
  inside.set(b, Q);
  flash(P, Q);
}

function sendGroup(set, P) {
  const Q = other(P),
    T = through(P, Q),
    q = new THREE.Quaternion().setFromRotationMatrix(T),
    yaw = Math.atan2(-Q.n.x, -Q.n.z) - Math.atan2(P.n.x, P.n.z);
  for (const l of links.slice()) {
    const a = set.has(l.A.ent),
      b = l.B && set.has(l.B.ent);
    if (a !== !!b && (a || b)) removeLink(l); // мотузка крізь портал не тягнеться
  }
  for (const e of set) {
    for (const p of e.parts) {
      const b = p.body,
        c = V(b.position).applyMatrix4(T),
        v = turnV(b.velocity, q, Q, least(Q)),
        w = V(b.angularVelocity).applyQuaternion(q),
        r = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).premultiply(q);
      b.position.set(c.x, c.y, c.z);
      b.previousPosition.copy(b.position);
      b.velocity.set(v.x, v.y, v.z);
      b.angularVelocity.set(w.x, w.y, w.z);
      b.quaternion.set(r.x, r.y, r.z, r.w);
      b.aabbNeedsUpdate = true;
      b.wakeUp();
      inside.set(b, Q);
    }
    if (typeof e.yaw === 'number') e.yaw += yaw;
    if (S.grab && S.grab.ent === e) via(T, false);
    if (S.ctl === e) cam.position.applyMatrix4(T);
  }
  flash(P, Q);
}

const mid = (p) => ({ x: p.x, y: p.y + 0.45, z: p.z });

// Хто зараз в отворі. Для решти стіни знову тверді.
function sort() {
  inside.clear();
  if (portals.size < 2) return;
  if (walk) {
    const P = mouth(mid(walk.b.position), walk.b.velocity, 0.85);
    if (P) inside.set(walk.b, P);
  }
  const done = new Set();
  for (const e of ents) {
    if (e.dead || e.remote || done.has(e) || !e.parts.length) continue;
    const b = e.parts[0].body;
    if (e.parts[0].frozen || b.type !== CANNON.Body.DYNAMIC || b.collisionFilterGroup === 0) continue;
    const near = mouth(b.position, b.velocity, b.boundingRadius);
    if (!near) continue;
    const set = cluster(e);
    for (const x of set) done.add(x);
    if ([...set].some((x) => x.dead || x.remote || x.parts.some((p) => p.frozen || p.mass <= 0 || !fits(p.body, near) || p.body.position.distanceTo(b.position) > 2))) continue;
    for (const x of set) for (const p of x.parts) inside.set(p.body, near);
  }
}

world.addEventListener('postStep', () => {
  if (portals.size < 2) return;
  if (walk && inside.has(walk.b)) {
    const P = crossed(mid(walk.b.previousPosition), mid(walk.b.position));
    if (P) walkThrough(P);
  }
  for (const [b, near] of [...inside]) {
    const e = b.ent;
    if (!e || e.dead || e.parts[0].body !== b || inside.get(b) !== near) continue;
    const P = crossed(b.previousPosition, b.position);
    if (P) sendGroup(cluster(e), P);
  }
  sort();
});

// Вільна камера теж пролітає крізь портал.
export function flyThrough(from) {
  for (const P of portals.values()) {
    const Q = other(P);
    if (!Q) continue;
    const lift = P.n.y > 0.5 ? 0.45 : 0, // нижче над землею камера не опускається
      a = loc(P, from),
      b = loc(P, cam.position);
    a.z -= lift;
    b.z -= lift;
    if (a.z < 0 || b.z >= 0 || !oval(a.lerp(b, a.z / (a.z - b.z)), 1.1)) continue;
    const T = through(P, Q);
    cam.position.applyMatrix4(T);
    const l = loc(Q, cam.position);
    l.z = Math.max(l.z, Q.n.y > 0.5 ? 0.6 : 0.05);
    cam.position.copy(l.applyMatrix4(Q.M));
    turnEyes(new THREE.Quaternion().setFromRotationMatrix(T));
    via(T, true);
    flash(P, Q);
    return;
  }
}

// Тіла в отворі: їхню другу половину показуємо з іншого боку.
export const halfway = () => inside;

let mowT = 0;

export function portalsTick(dt) {
  S.roll = Math.abs(S.roll || 0) > 0.001 ? S.roll * Math.exp(-6 * dt) : 0;
  if (S.eye) {
    S.eye.multiplyScalar(Math.exp(-11 * dt));
    if (S.eye.length() < 0.004) S.eye = null;
  }
  if (!portals.size) return;
  for (const P of [...portals.values()]) {
    P.t += dt;
    const h = P.hold;
    if (!h) continue;
    // Поверхня зникла, зрушила чи відмерзла.
    const gone = h.part ? h.ent.dead || !still(h.part) || V(h.part.body.position).distanceTo(h.at) > 0.03 : h.obj && !h.obj.visible;
    if (!gone) continue;
    shut(P);
    portalSnd(4, P.pos);
    toast('Портал закрився: його поверхня зрушила або зникла');
    if (MP.on) {
      mpEmit('ev', { i: 5, x: 1 });
      portalsHello();
    }
    S.portalUI && S.portalUI();
  }
  mowT -= dt;
  if (mowT <= 0) {
    mowT = 0.4;
    for (const P of portals.values()) if (P.n.y > 0.5 && P.pos.y - ground(P.pos.x, P.pos.z) < 0.4) mow(P.pos.x, P.pos.z, PB + 0.35);
  }
  sort();
}

export const portalOpen = (c) => !!mine(c);

export const crossUI = () => {
  const el = $('#cross');
  el.classList.toggle('blue', portalOpen(0));
  el.classList.toggle('orange', portalOpen(1));
};

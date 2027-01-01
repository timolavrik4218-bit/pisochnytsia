// Рельєф: одна формула висоти для фізики, променів і шейдерів, тож усі бачать ті самі пагорби без обміну даними.
// Полігон, смуга навколо нього й злітна смуга рівні: там висота точно 0.
import '../render/legacy-look.js'; // спершу кольори, тоді все, що їх має
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';

const FLAT = { x: 4, z: 0, r: 46, R: 112 }, // рівне коло; до R пагорби виростають на повну
  RUN = { x: 30, z: -150, r: 13, R: 56 }; // злітна смуга від z = 0 до z

// Хвилі: напрям і частота по x та z, фаза, висота в метрах.
const WAVES = [
  [0.022, 0.031, 1.1, 4.2],
  [-0.041, 0.019, 4.0, 3.2],
  [0.051, 0.047, 2.3, 1.6],
  [-0.083, 0.071, 0.4, 0.8],
  [0.13, 0.16, 5.1, 0.3],
  [-0.27, 0.19, 3.3, 0.1],
];

const W = new Float64Array(WAVES.flat()); // плоский масив швидший: висоту питають десятки тисяч разів

const BASE =WAVES.reduce((s, w) => s + w[3], 0);

export const TOP = BASE * 2; // вище земля не буває

const SLOPE = 0.75; // крутіше теж (із запасом)

// Нахил у точці останнього виклику ground().
export const slope = { x: 0, z: 0 };

export function ground(x, z) {
  slope.x = slope.z = 0;
  const ax = x - FLAT.x,
    az = z - FLAT.z,
    a = Math.hypot(ax, az);
  if (a <= FLAT.r) return 0;
  const bx = x - RUN.x,
    bz = z > 0 ? z : z < RUN.z ? z - RUN.z : 0,
    b = Math.hypot(bx, bz);
  if (b <= RUN.r) return 0;
  const s = Math.min(1, (a - FLAT.r) / (FLAT.R - FLAT.r)),
    t = Math.min(1, (b - RUN.r) / (RUN.R - RUN.r)),
    m = s * s * (3 - 2 * s),
    n = t * t * (3 - 2 * t),
    dm = (6 * s * (1 - s)) / (FLAT.R - FLAT.r) / a,
    dn = (6 * t * (1 - t)) / (RUN.R - RUN.r) / b;
  let h = BASE,
    hx = 0,
    hz = 0;
  for (let i = 0; i < W.length; i += 4) {
    const kx = W[i],
      kz = W[i + 1],
      am = W[i + 3],
      q = kx * x + kz * z + W[i + 2],
      c = Math.cos(q) * am;
    h += Math.sin(q) * am;
    hx += c * kx;
    hz += c * kz;
  }
  slope.x = hx * m * n + h * (dm * ax * n + dn * bx * m);
  slope.z = hz * m * n + h * (dm * az * n + dn * bz * m);
  return h * m * n;
}

const f = (v) => v.toFixed(5);

// Та сама формула для відеокарти: land(xz) = (висота, нахил по x, нахил по z).
export const LAND = `
vec3 land(vec2 p) {
  vec2 a = p - vec2(${f(FLAT.x)}, ${f(FLAT.z)});
  vec2 b = vec2(p.x - ${f(RUN.x)}, p.y - clamp(p.y, ${f(RUN.z)}, 0.0));
  float la = max(length(a), 1e-3), lb = max(length(b), 1e-3);
  float s = clamp((la - ${f(FLAT.r)}) / ${f(FLAT.R - FLAT.r)}, 0.0, 1.0);
  float t = clamp((lb - ${f(RUN.r)}) / ${f(RUN.R - RUN.r)}, 0.0, 1.0);
  float m = s * s * (3.0 - 2.0 * s), n = t * t * (3.0 - 2.0 * t);
  if (m * n <= 0.0) return vec3(0.0);
  vec3 h = vec3(${f(BASE)}, 0.0, 0.0);
  float q;
${WAVES.map(([x, z, p, a]) => `  q = dot(p, vec2(${f(x)}, ${f(z)})) + ${f(p)}; h += ${f(a)} * vec3(sin(q), cos(q) * vec2(${f(x)}, ${f(z)}));`).join('\n')}
  vec2 g = 6.0 * s * (1.0 - s) / ${f(FLAT.R - FLAT.r)} * a / la * n + 6.0 * t * (1.0 - t) / ${f(RUN.R - RUN.r)} * b / lb * m;
  return vec3(h.x * m * n, h.yz * m * n + h.x * g);
}
`;

// Чи рівно всюди в радіусі r (наближено, з запасом).
export const isFlat = (x, z, r = 0) => Math.hypot(x - FLAT.x, z - FLAT.z) + r <= FLAT.r;

/* Фізика */

let ride = () => 0;

// На якій висоті сніг тримає тіло з b.ride: 1 — стоїть на поверхні, 0 — лежить на землі.
export const setRide = (f) => (ride = f);

export const rideY = (b) => (b.ride ? ride(b) : 0);

// Земля: її формулу PhysX рахує сам, тож йому досить знати, котре це тіло й які числа у формулі.
export const soil = { body: null, form: [FLAT.x, FLAT.z, FLAT.r, FLAT.R, RUN.x, RUN.z, RUN.r, RUN.R, BASE, ...W] };

// Земля лишається площиною cannon, але для кожної форми ця площина дотична до схилу під нею.
export function hillPhysics(world, body) {
  soil.body = body;
  const np = world.narrowphase,
    { spherePlane, planeConvex, planeParticle } = np,
    n = new CANNON.Vec3(),
    at = new CANNON.Vec3(),
    v = new CANNON.Vec3(),
    q = new CANNON.Quaternion(),
    Z = new CANNON.Vec3(0, 0, 1);
  const tangent = (x, z, up) => {
    at.set(x, ground(x, z) + up, z);
    n.set(-slope.x, 1, -slope.z);
    n.normalize();
  };
  np.spherePlane = function (si, sj, xi, xj, qi, qj, bi, bj, ...rest) {
    const up = bj === body ? rideY(bi) : 0;
    if (bj !== body || (!up && isFlat(xi.x, xi.z))) return spherePlane.call(this, si, sj, xi, xj, qi, qj, bi, bj, ...rest);
    if (xi.y - si.radius > TOP + up) return;
    tangent(xi.x, xi.z, up);
    q.setFromVectors(Z, n);
    return spherePlane.call(this, si, sj, xi, at, qi, q, bi, bj, ...rest);
  };
  np.planeParticle = function (sj, si, xj, xi, qj, qi, bj, bi, ...rest) {
    if (bj !== body || isFlat(xi.x, xi.z)) return planeParticle.call(this, sj, si, xj, xi, qj, qi, bj, bi, ...rest);
    const g = ground(xi.x, xi.z);
    if (xi.y > g) return;
    return planeParticle.call(this, sj, si, xj, new CANNON.Vec3(xi.x, xi.y - g, xi.z), qj, qi, bj, bi, ...rest);
  };
  // Кожну вершину перевіряємо окремо, тож довгі предмети лягають на вигин схилу.
  np.planeConvex = function (ps, cs, pp, cp, pq, cq, pb, cb, si, sj, justTest) {
    const r = cs.boundingSphereRadius,
      up = pb === body ? rideY(cb) : 0;
    if (pb !== body || (!up && isFlat(cp.x, cp.z, r))) return planeConvex.call(this, ps, cs, pp, cp, pq, cq, pb, cb, si, sj, justTest);
    if (cp.y - r > TOP + up || cp.y - r > ground(cp.x, cp.z) + up + r * SLOPE) return;
    for (const p of cs.vertices) {
      cq.vmult(p, v);
      cp.vadd(v, v);
      if (v.y > TOP + up) continue;
      tangent(v.x, v.z, up);
      const d = (v.y - at.y) * n.y;
      if (d > 0) continue;
      if (justTest) return true;
      const c = this.createContactEquation(pb, cb, ps, cs, si, sj);
      c.ni.copy(n);
      v.vsub(cb.position, c.rj);
      n.scale(-d, c.ri);
      c.ri.vadd(v, c.ri);
      c.ri.vsub(pb.position, c.ri);
      this.result.push(c);
      this.createFrictionEquationsFromContact(c, this.frictionResult);
    }
  };
}

// Гасить скочування: техніка без газу й ті, хто стоїть на ногах, лишаються на схилі.
export function holdSlope(b, G, dt) {
  const g = ground(b.position.x, b.position.z),
    s = slope.x * slope.x + slope.z * slope.z;
  if (!s || b.position.y - g > 2.2) return;
  const k = (G * dt) / (1 + s);
  b.velocity.x += slope.x * k;
  b.velocity.y += s * k;
  b.velocity.z += slope.z * k;
}

const Y = new CANNON.Vec3(0, 1, 0);

// Поворот, що кладе предмет на схил, або null на рівному.
export function tilt(x, z) {
  ground(x, z);
  if (Math.hypot(slope.x, slope.z) < 0.02) return null;
  const n = new CANNON.Vec3(-slope.x, 1, -slope.z);
  n.normalize();
  return new CANNON.Quaternion().setFromVectors(Y, n);
}

/* Вигляд */

// Сітка довкола камери: зблизька клітинки 2,5 м, далі більші. Висоту рахує шейдер.
// Зсувається кроком, кратним найбільшій клітинці, щоб далекі пагорби не ворушилися.
export function groundGeo(far) {
  const half = [0];
  for (const [to, step] of far
    ? [[120, 2.5], [200, 5], [300, 10], [460, 20], [1020, 40], [2380, 80], [6380, 1000]]
    : [[80, 2.5], [160, 5], [260, 10], [400, 20], [2000, 400]])
    for (let v = half[half.length - 1] + step; v <= to + 0.01; v += step) half.push(v);
  const line = [...half.slice(1).reverse().map((v) => -v), ...half],
    n = line.length,
    pos = new Float32Array(n * n * 3),
    idx = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      pos[(j * n + i) * 3] = line[i];
      pos[(j * n + i) * 3 + 2] = line[j];
      if (i && j) {
        const a = j * n + i;
        idx.push(a - n - 1, a - 1, a, a - n - 1, a, a - n);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2));
  g.setIndex(idx);
  g.userData.snap = far ? 80 : 20;
  return g;
}

export function followGround(m, c) {
  const SNAP = m.geometry.userData.snap;
  m.position.set(Math.round(c.x / SNAP) * SNAP, 0, Math.round(c.z / SNAP) * SNAP);
}

// Промінь із землею рахуємо за формулою: сітку на процесорі не видно.
export function raycastGround(rc, out) {
  const { origin: o, direction: d } = rc.ray,
    fall = Math.max(0.01, -d.y + Math.hypot(d.x, d.z) * SLOPE);
  let t = 0;
  for (let i = 0; i < 160; i++) {
    const x = o.x + d.x * t,
      y = o.y + d.y * t,
      z = o.z + d.z * t,
      h = y - ground(x, z);
    if (h < 0.002) {
      if (t < rc.near || t > rc.far || h < -0.5) return;
      out.push({
        distance: t,
        point: new THREE.Vector3(x, y, z),
        object: this,
        face: { a: 0, b: 0, c: 0, normal: new THREE.Vector3(-slope.x, 1, -slope.z).normalize(), materialIndex: 0 },
      });
      return;
    }
    if (d.y >= 0 && y > TOP) return;
    t += h / fall;
    if (t > 1500) return;
  }
}

// Пласка фігура (коло, повернуте на −90° навколо X) лягає на схил.
export function drape(m, lift) {
  const { x, z } = m.position,
    s = m.scale.x,
    geo = m.geometry;
  geo.computeBoundingSphere();
  const g0 = ground(x, z);
  m.position.y = g0 + lift;
  if (isFlat(x, z, geo.boundingSphere.radius * s)) return;
  const g = geo.clone(),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, (ground(x + p.getX(i) * s, z - p.getY(i) * s) - g0) / s);
  g.userData.own = true;
  m.geometry = g;
  m.position.y += 0.06;
}

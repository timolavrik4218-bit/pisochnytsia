// Фізична трава. Навколо камери лежить сітка пружин: ноги, предмети й колеса пригинають клітинки,
// потім вони з хитанням випростовуються. Відеокарта малює стебла й бере нахил із цієї сітки.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { pc } from '../core/device.js';
import { SET, saveSet } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { walk } from '../game/walk.js';
import { MP } from '../multiplayer/room.js';
import { pace } from '../render/pace.js';
import { hiQ } from '../render/quality.js';
import { cam, scene } from '../render/renderer.js';
import { mapSolids } from './map.js';
import { blastSnow, bodySnow, flyTick, pullSnow } from './snow-fly.js';
import { DRIFT, cellSnow, drift, melt, press, snowAmount, snowBlock, snowCell, snowDrift, snowTick, snowTop, snowWindow, trample, uSA, uSD } from './snow.js';
import { LAND, ground, isFlat } from './terrain.js';
import { CHUNK, fogFar, grassChunks } from './view.js';

const N = 256, // клітинок на сторону
  C = 0.2, // розмір клітинки, м
  L = N * C,
  M = N - 1;

let sink = 0, // сани трохи вминають сніг, щоб він не ліз крізь дно
  H = 0.6, // висота трави, м (з меню)
  HH = 0.6; // докуди є що прим'яти: трава або сніг

const bx = new Float32Array(N * N), // нахил
  bz = new Float32Array(N * N),
  vx = new Float32Array(N * N), // швидкість нахилу
  vz = new Float32Array(N * N),
  rx = new Float32Array(N * N), // прим'ятість: положення, до якого тягне пружина
  rz = new Float32Array(N * N),
  ht = new Float32Array(N * N).fill(1), // висота стебел
  full = new Float32Array(N * N).fill(1), // до якої висоти відростає (0 під бетоном)
  burn = new Float32Array(N * N),
  gy = new Float32Array(N * N), // висота землі
  on = new Uint8Array(N * N),
  list = new Int32Array(N * N);

let count = 0,
  dirty = true,
  ox = null, // лівий нижній кут вікна в клітинках
  oz = 0,
  time = 0;

const data = new Uint8Array(N * N * 4);

const tex = new THREE.DataTexture(data, N, N);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.magFilter = tex.minFilter = THREE.LinearFilter;

const U = {
  uField: { value: tex },
  uMid: { value: new THREE.Vector2() },
  uTime: { value: 0 },
  uWind: { value: 0 },
  uSnow: { value: 0 },
  uHigh: { value: H },
  uVar: { value: 0 }, // наскільки стебла різні: 0 — однакові
  uWide: { value: 1 },
  uCarpet: { value: new THREE.Vector2() }, // докуди земля забарвлена під траву й наскільки
  uSA, // середня глибина снігу
  uSD, // сліди й утрамбованість снігу в клітинках
};

function touch(i) {
  if (on[i]) return;
  on[i] = 1;
  list[count++] = i;
}

const pack = (i) => {
  const k = i * 4;
  data[k] = Math.max(0, Math.min(255, bx[i] * 100 + 128));
  data[k + 1] = Math.max(0, Math.min(255, bz[i] * 100 + 128));
  data[k + 2] = ht[i] * 255;
  data[k + 3] = burn[i] * 255;
};

const cell = (ix, iz) => (iz & M) * N + (ix & M);

/* Форми, що тиснуть на траву */

const q0 = new CANNON.Quaternion(),
  p0 = new CANNON.Vec3(),
  lo = new CANNON.Vec3(),
  hi = new CANNON.Vec3();

const box = { x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, m: new Float32Array(9) };

function setBox(p, q, h, pad) {
  box.x = p.x;
  box.y = p.y;
  box.z = p.z;
  box.hx = h.x + pad;
  box.hy = h.y;
  box.hz = h.z + pad;
  const { x, y, z, w } = q,
    m = box.m;
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y + w * z);
  m[2] = 2 * (x * z - w * y);
  m[3] = 2 * (x * y - w * z);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z + w * x);
  m[6] = 2 * (x * z + w * y);
  m[7] = 2 * (y * z - w * x);
  m[8] = 1 - 2 * (x * x + y * y);
}

let outY = 0;

// На якій висоті вертикаль у точці входить у коробку (outY — де виходить).
function boxAt(x, z) {
  const m = box.m,
    dx = x - box.x,
    dy = -box.y,
    dz = z - box.z;
  let a = -1e9,
    b = 1e9;
  for (let k = 0; k < 3; k++) {
    const o = m[k * 3] * dx + m[k * 3 + 1] * dy + m[k * 3 + 2] * dz,
      d = m[k * 3 + 1],
      h = k === 0 ? box.hx : k === 1 ? box.hy : box.hz;
    if (Math.abs(d) < 1e-5) {
      if (Math.abs(o) > h) return 1e9;
      continue;
    }
    let t0 = (-h - o) / d,
      t1 = (h - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > a) a = t0;
    if (t1 < b) b = t1;
  }
  if (a > b) return 1e9;
  outY = b;
  return a;
}

// Обходить клітинки вікна в прямокутнику.
function cells(x0, z0, x1, z1, fn) {
  const a = Math.max(ox, Math.floor(x0 / C)),
    b = Math.min(ox + M, Math.floor(x1 / C)),
    c = Math.max(oz, Math.floor(z0 / C)),
    d = Math.min(oz + M, Math.floor(z1 / C));
  for (let j = c; j <= d; j++)
    for (let i = a; i <= b; i++) fn(cell(i, j), (i + 0.5) * C, (j + 0.5) * C);
}

// Пригнути клітинку: p — сила 0…1, (dx, dz) — куди, k — як швидко трава прим'ється.
function bend(i, p, dx, dz, k) {
  if (p <= 0.02) return;
  const l = Math.hypot(dx, dz) || 1;
  dx = (dx / l) * p;
  dz = (dz / l) * p;
  if (bx[i] * bx[i] + bz[i] * bz[i] < p * p) {
    vx[i] = (dx - bx[i]) * 4;
    vz[i] = (dz - bz[i]) * 4;
    bx[i] = dx;
    bz[i] = dz;
  }
  if (rx[i] * rx[i] + rz[i] * rz[i] < p * p) {
    rx[i] += (dx - rx[i]) * k;
    rz[i] += (dz - rz[i]) * k;
  }
  touch(i);
}

function disc(x, z, r, y, v, k) {
  const low = 1 - Math.max(0, y) / H;
  if (y > HH) return;
  const R = r + 0.2;
  cells(x - R, z - R, x + R, z + R, (i, cx, cz) => {
    const dx = cx - x,
      dz = cz - z,
      d = Math.hypot(dx, dz);
    if (d < R) bend(i, low * Math.min(1, (R - d) / 0.2), dx / r + v.x * 0.3, dz / r + v.z * 0.3, k);
    if (d < r) press(i, y, dx, dz);
  });
}

const half = new CANNON.Vec3();

function pressBox(p, q, h, v, k) {
  setBox(p, q, h, sink ? 0.15 : 0.07);
  const m = box.m,
    ex = Math.abs(m[0]) * box.hx + Math.abs(m[3]) * box.hy + Math.abs(m[6]) * box.hz,
    ez = Math.abs(m[2]) * box.hx + Math.abs(m[5]) * box.hy + Math.abs(m[8]) * box.hz;
  cells(p.x - ex, p.z - ez, p.x + ex, p.z + ez, (i, x, z) => {
    const y = boxAt(x, z) - gy[i];
    if (y < H && outY > gy[i]) bend(i, 1 - Math.max(0, y) / H, x - p.x + v.x * 0.4, z - p.z + v.z * 0.4, k);
    if (y < HH && outY > gy[i]) press(i, y, x - p.x, z - p.z, sink);
  });
}

function pressBody(e, b, dt) {
  sink = b.ride ? 0.07 : 0;
  const v = b.velocity,
    flat = isFlat(b.position.x, b.position.z, b.boundingRadius),
    k = Math.min(1, dt * Math.min(25, 0.5 + (b.mass || 10) * 0.15));
  if (e.kind === 'Танк') {
    // Під танком трава стоїть, тиснуть лише гусениці.
    half.set(0.21, 0.45, 1.9);
    for (const s of [-1.27, 1.27]) pressBox(b.pointToWorldFrame(p0.set(s, 0, 0)), b.quaternion, half, v, k);
    return;
  }
  b.shapes.forEach((s, n) => {
    b.quaternion.vmult(b.shapeOffsets[n], p0);
    p0.vadd(b.position, p0);
    if (s.type === CANNON.Shape.types.SPHERE) {
      const r = s.radius;
      if (p0.y - r - (flat ? 0 : ground(p0.x, p0.z) + r * 0.7) > HH) return;
      const R = flat ? Math.sqrt(Math.max(0.01, r * r - Math.max(0, p0.y - HH) ** 2)) : r;
      cells(p0.x - R - 0.1, p0.z - R - 0.1, p0.x + R + 0.1, p0.z + R + 0.1, (i, x, z) => {
        const dx = x - p0.x,
          dz = z - p0.z,
          d = Math.max(0, Math.hypot(dx, dz) - 0.1);
        if (d >= r) return;
        const y = p0.y - Math.sqrt(r * r - d * d) - gy[i];
        press(i, y, dx, dz);
        bend(i, 1 - Math.max(0, y) / H, dx / r + v.x * 0.3, dz / r + v.z * 0.3, k);
      });
      return;
    }
    b.quaternion.mult(b.shapeOrientations[n], q0);
    if (s.halfExtents) pressBox(p0, q0, s.halfExtents, v, k);
    else if (s.calculateWorldAABB) {
      s.calculateWorldAABB(p0, q0, lo, hi);
      const g0 = flat ? 0 : ground(p0.x, p0.z);
      if (lo.y - g0 > HH || hi.y < g0) return;
      const cx = (lo.x + hi.x) / 2,
        cz = (lo.z + hi.z) / 2,
        ax = (hi.x - lo.x) / 2 + 0.05,
        az = (hi.z - lo.z) / 2 + 0.05,
        p = 1 - Math.max(0, lo.y - g0) / H;
      cells(lo.x, lo.z, hi.x, hi.z, (i, x, z) => {
        const dx = (x - cx) / ax,
          dz = (z - cz) / az;
        if (dx * dx + dz * dz >= 1) return;
        bend(i, p, dx + v.x * 0.3, dz + v.z * 0.3, k);
        press(i, lo.y - g0, dx, dz);
      });
    }
  });
}

/* Ноги гравців */

const steps = new Map();

const none = { x: 0, z: 0 };

function feet(id, x, y, z, yaw, dt) {
  y -= ground(x, z);
  if (y > HH) return;
  let s = steps.get(id);
  if (!s) steps.set(id, (s = { x, z, d: 0 }));
  const dx = x - s.x,
    dz = z - s.z,
    m = Math.hypot(dx, dz);
  s.x = x;
  s.z = z;
  s.d += m;
  const go = m / (dt || 1) > 0.4,
    side = Math.floor(s.d / 0.7) % 2 ? 1 : -1,
    v = go ? { x: (dx / m) * 2, z: (dz / m) * 2 } : none;
  if (go && side !== s.side && y < 0.4 && snowTop())
    blow(x + Math.cos(yaw) * 0.14 * side, z - Math.sin(yaw) * 0.14 * side, 0.4, trample);
  s.side = side;
  for (const f of go ? [side] : [-1, 1])
    disc(x + Math.cos(yaw) * 0.14 * f, z - Math.sin(yaw) * 0.14 * f, 0.12 + H * 0.14, y, v, Math.min(1, dt * 28));
}

/* Повітря: гвинти, вентилятор, торнадо, вибухи */

function blow(x, z, R, f) {
  cells(x - R, z - R, x + R, z + R, (i, cx, cz) => {
    const dx = cx - x,
      dz = cz - z,
      d = Math.hypot(dx, dz);
    if (d < R) f(i, dx / (d || 1), dz / (d || 1), 1 - d / R);
  });
}

const push = (i, x, z) => {
  vx[i] += x;
  vz[i] += z;
  touch(i);
};

function air(e, dt) {
  const p = e.parts[0].body.position,
    y = p.y - ground(p.x, p.z),
    f = () => dt * (0.6 + Math.random() * 0.8);
  if ((e.kind === 'Гелікоптер' || e.kind === 'Дрон') && e.on) {
    const big = e.kind === 'Гелікоптер',
      far = big ? 9 : 4;
    if (y < far) {
      const a = (big ? 110 : 80) * (1 - y / far);
      blow(p.x, p.z, big ? 7 : 1.8, (i, x, z, k) => push(i, x * a * k * f(), z * a * k * f()));
    }
  } else if (e.kind === 'Вентилятор' && e.on && y < 2.5) {
    const d = e.parts[0].body.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1));
    blow(p.x + d.x * 5, p.z + d.z * 5, 5.5, (i, x, z, k) => push(i, d.x * 90 * k * f(), d.z * 90 * k * f()));
  } else if (e.kind === 'Торнадо' && e.on)
    blow(p.x, p.z, 8, (i, x, z, k) => push(i, (-z - x * 0.4) * 150 * k * f(), (x - z * 0.4) * 150 * k * f()));
  else if (e.kind === 'Чорна діра' && e.on)
    blow(p.x, p.z, 11, (i, x, z, k) => push(i, -x * 70 * k * f(), -z * 70 * k * f()));
  if (e.fire > 0 && y < 1.4)
    blow(p.x, p.z, 0.9, (i, x, z, k) => {
      ht[i] = Math.max(Math.min(ht[i], 0.15), ht[i] - dt * k);
      burn[i] = Math.min(1, burn[i] + dt * k * 2);
      melt(i, dt * k * 0.5);
      touch(i);
    });
  if (snowTop() && y < 1.5 && ((e.kind === 'Лава' && !e.cooled) || e.fire > 0))
    blow(p.x, p.z, e.kind === 'Лава' ? 3 : 1.5, (i, x, z, k) => melt(i, dt * k * 0.4));
}

// Прибирає траву й сніг на місці: наприклад, під порталом у землі.
export function mow(x, z, r) {
  if (ox === null) return;
  blow(x, z, r, (i) => {
    ht[i] = 0;
    melt(i, 1);
    touch(i);
  });
}

const waves = [];

// Вибух: випалює середину й жене траву хвилею.
export function grassBlast(p, power) {
  const y = p.y - ground(p.x, p.z);
  if (ox === null || y > 5 * power) return;
  const r = 6 * power;
  blastSnow(p, power);
  waves.push({ x: p.x, z: p.z, r: 0, R: r * 2, a: 16 * Math.min(2, power) });
  if (y > 2.5) return;
  blow(p.x, p.z, r * 0.6, (i, x, z, k) => {
    // Товстий сніг, що лишився, вберіг траву під собою.
    if (cellSnow(i) > 0.08) return;
    const s = Math.min(1, k * (1.4 + Math.random() * 0.8));
    ht[i] = Math.min(ht[i], full[i] * Math.max(0.08, 1 - s * 1.1));
    burn[i] = Math.max(burn[i], s);
    touch(i);
  });
}

function waveTick(dt) {
  for (let n = waves.length - 1; n >= 0; n--) {
    const w = waves[n],
      a = w.r;
    w.r += dt * 38;
    blow(w.x, w.z, Math.min(w.r, w.R), (i, x, z, k) => {
      const d = (1 - k) * Math.min(w.r, w.R);
      if (d >= a) push(i, x * w.a * (1 - d / w.R), z * w.a * (1 - d / w.R));
    });
    if (w.r >= w.R) waves.splice(n, 1);
  }
}

/* Вікно сітки їде за камерою */

// Мапа змінилася: виростити все заново.
export function regrow() {
  ox = null;
}

// Висота землі в клітинках: формулу беремо раз на 0,8 м, між вузлами лінійно (похибка — міліметри).
function heights(x0, z0, x1, z1) {
  const K = 4;
  for (let n = Math.floor(z0 / K); n * K <= z1; n++)
    for (let m = Math.floor(x0 / K); m * K <= x1; m++) {
      const X = (i) => (i * K + 0.5) * C,
        at = (i, j) => ground(X(i), X(j)),
        sw = (i, j) => drift(X(i), X(j)),
        e = sw(m, n),
        f = sw(m, n + 1),
        g = sw(m + 1, n),
        h = sw(m + 1, n + 1),
        a = m === Math.floor(x0 / K) ? at(m, n) : right[0],
        b = m === Math.floor(x0 / K) ? at(m, n + 1) : right[1],
        c = (right[0] = at(m + 1, n)),
        d = (right[1] = at(m + 1, n + 1));
      for (let j = Math.max(z0, n * K); j <= Math.min(z1, n * K + K - 1); j++)
        for (let i = Math.max(x0, m * K); i <= Math.min(x1, m * K + K - 1); i++) {
          const u = i / K - m,
            v = j / K - n;
          gy[cell(i, j)] = (a + (c - a) * u) * (1 - v) + (b + (d - b) * u) * v;
          snowDrift(cell(i, j), (e + (g - e) * u) * (1 - v) + (f + (h - f) * u) * v);
        }
    }
}

const right = [0, 0];

function fresh(x0, z0, x1, z1) {
  for (let j = z0; j <= z1; j++)
    for (let i = x0; i <= x1; i++) {
      const c = cell(i, j);
      bx[c] = bz[c] = vx[c] = vz[c] = rx[c] = rz[c] = burn[c] = 0;
      ht[c] = full[c] = 1;
      snowCell(c, i, j);
      pack(c);
    }
  heights(x0, z0, x1, z1);
  for (const { b, h } of mapSolids()) {
    setBox(b.position, b.quaternion, h, 0.06);
    const R = Math.hypot(h.x, h.z) + 0.2;
    cells(
      Math.max(b.position.x - R, x0 * C),
      Math.max(b.position.z - R, z0 * C),
      Math.min(b.position.x + R, (x1 + 0.5) * C),
      Math.min(b.position.z + R, (z1 + 0.5) * C),
      (c, x, z) => {
        if (boxAt(x, z) < 0.2 && outY > 0) {
          ht[c] = full[c] = 0;
          snowBlock(c);
          pack(c);
        }
      },
    );
  }
  dirty = true;
}

function scroll() {
  const nx = Math.floor(cam.position.x / C) - N / 2,
    nz = Math.floor(cam.position.z / C) - N / 2;
  if (ox === null || Math.abs(nx - ox) >= N || Math.abs(nz - oz) >= N) {
    ox = nx;
    oz = nz;
    fresh(ox, oz, ox + M, oz + M);
  } else {
    const dx = nx - ox,
      dz = nz - oz;
    ox = nx;
    oz = nz;
    if (dx > 0) fresh(ox + N - dx, oz, ox + M, oz + M);
    if (dx < 0) fresh(ox, oz, ox - dx - 1, oz + M);
    if (dz > 0) fresh(ox, oz + N - dz, ox + M, oz + M);
    if (dz < 0) fresh(ox, oz, ox + M, oz - dz - 1);
  }
  snowWindow(ox, oz);
  U.uMid.value.set((ox + N / 2) * C, (oz + N / 2) * C);
}

function springs(dt) {
  const keep = Math.exp(-dt / 25),
    damp = Math.exp(-dt * 4.5),
    rise = dt / 140;
  let n = 0;
  for (let k = 0; k < count; k++) {
    const i = list[k];
    rx[i] *= keep;
    rz[i] *= keep;
    vx[i] = (vx[i] - (bx[i] - rx[i]) * 95 * dt) * damp;
    vz[i] = (vz[i] - (bz[i] - rz[i]) * 95 * dt) * damp;
    bx[i] += vx[i] * dt;
    bz[i] += vz[i] * dt;
    const m = bx[i] * bx[i] + bz[i] * bz[i];
    if (m > 1.2) {
      const s = 1.095 / Math.sqrt(m);
      bx[i] *= s;
      bz[i] *= s;
    }
    if (ht[i] < full[i]) ht[i] = Math.min(full[i], ht[i] + rise);
    if (burn[i] > 0) burn[i] = Math.max(0, burn[i] - rise * 1.3);
    if (m < 2e-4 && Math.abs(vx[i]) + Math.abs(vz[i]) < 0.02 && ht[i] === full[i] && burn[i] === 0) {
      bx[i] = bz[i] = vx[i] = vz[i] = rx[i] = rz[i] = 0;
      on[i] = 0;
    } else list[n++] = i;
    pack(i);
  }
  if (count) dirty = true;
  count = n;
}

/* Стебла */

function tuft(blades, seg, w) {
  const pos = [],
    side = [],
    lean = [],
    idx = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * 6.28 + b * 1.7,
      r = 0.03 + 0.09 * ((b * 0.618) % 1),
      cx = Math.cos(a) * r,
      cz = Math.sin(a) * r,
      wx = -Math.sin(a + 0.6) * w,
      wz = Math.cos(a + 0.6) * w,
      tall = 0.62 + 0.38 * ((b * 0.37 + 0.4) % 1),
      s = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg,
        k = (1 - t * t) * 0.5;
      for (const s of j === seg ? [0] : [-1, 1]) {
        pos.push(cx, t, cz);
        side.push(wx * k * s, 0, wz * k * s);
        lean.push(Math.cos(a) * 0.32, Math.sin(a) * 0.32, tall);
      }
      if (j < seg - 1) idx.push(s + j * 2, s + j * 2 + 1, s + j * 2 + 2, s + j * 2 + 1, s + j * 2 + 3, s + j * 2 + 2);
      else if (j === seg - 1) idx.push(s + j * 2, s + j * 2 + 1, s + j * 2 + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(side, 3));
  g.setAttribute('aLean', new THREE.Float32BufferAttribute(lean, 3));
  g.setIndex(idx);
  return g;
}

const MORE = 1.6; // найбільша густота з меню

const FIELD = `
uniform sampler2D uField;
uniform vec2 uMid;
vec4 field(vec2 p) {
  vec4 f = texture2D(uField, p / ${L.toFixed(1)});
  vec2 d = abs(p - uMid);
  float k = 1.0 - smoothstep(${(L / 2 - 1.5).toFixed(1)}, ${(L / 2 - 0.5).toFixed(1)}, max(d.x, d.y));
  return mix(vec4(0.0, 0.0, 1.0, 0.0), vec4((f.xy * 255.0 - 128.0) / 100.0, f.zw), k);
}
`;

// Де далекій траві не рости: споруди мапи й великі предмети біля полігона. Поруч із гравцем це робить сітка.
const MN = 256,
  MC = 0.5,
  MX = -56, // лівий нижній кут
  MZ = -64;

const maskData = new Uint8Array(MN * MN);

const maskTex = new THREE.DataTexture(maskData, MN, MN, THREE.RedFormat);
maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter;
maskTex.needsUpdate = true;

let maskT = 0,
  maskWas = '';

function maskTick(dt) {
  maskT -= dt;
  if (maskT > 0) return;
  maskT = 1;
  const boxes = [];
  const add = (b) => {
    if (b.aabbNeedsUpdate) b.updateAABB();
    const { lowerBound: l, upperBound: u } = b.aabb;
    if (u.x - l.x < 1.2 && u.z - l.z < 1.2) return;
    if (l.y - ground(b.position.x, b.position.z) > 0.8) return;
    boxes.push([l.x - MX, l.z - MZ, u.x - MX, u.z - MZ].map((v) => Math.max(0, Math.min(MN, Math.round(v / MC)))));
  };
  for (const { b } of mapSolids()) add(b);
  for (const e of ents) if (!e.dead && !e.plant) for (const p of e.parts) if (p.body.collisionFilterGroup !== 0) add(p.body);
  const key = boxes.join();
  if (key === maskWas) return;
  maskWas = key;
  maskData.fill(0);
  for (const [x0, z0, x1, z1] of boxes) for (let z = z0; z < z1; z++) maskData.fill(255, z * MN + x0, z * MN + x1);
  maskTex.needsUpdate = true;
}

function layer(R, blades, seg, width, density) {
  const geo = tuft(blades, seg, width),
    max = density[0] * MORE,
    off = new Float32Array(max * 4);
  for (let i = 0; i < max; i++) {
    off[i * 4] = Math.random();
    off[i * 4 + 1] = Math.random();
    off[i * 4 + 2] = Math.random() * 6.28;
    off[i * 4 + 3] = Math.random();
  }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  const at = { value: new THREE.Vector2() },
    size = { value: R },
    own = {
      uIn: { value: new THREE.Vector3() }, // середина й розмір попереднього шару
      uBig: { value: 1 }, // у скільки разів стебла більші за звичайні
      uEye: { value: new THREE.Vector3(0, 0, 1e6) }, // камера й дальність трави
      uMask: { value: maskTex },
    };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uAt: at, uR: size }, own);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aOff;
attribute vec3 aLean;
uniform vec2 uAt;
uniform float uR;
uniform vec3 uIn;
uniform float uBig;
uniform vec3 uEye;
uniform sampler2D uMask;
uniform float uHigh;
uniform float uVar;
uniform float uWide;
uniform float uTime;
uniform float uWind;
varying vec4 vG;
varying float vFar;
uniform highp sampler2D uSD;
${FIELD}${LAND}${DRIFT}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float R = uR;
vec2 root = uAt + mod(aOff.xy * 2.0 * R - uAt + R, 2.0 * R) - R;
vec3 lay = land(root);
vec3 objectNormal = normalize(vec3(-lay.y, 1.0, -lay.z));`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec2 e = abs(root - uAt);
float fade = 1.0 - smoothstep(R * 0.72, R, max(e.x, e.y));
vec4 f = field(root);
float eye = distance(root, uEye.xy);
if (uBig > 1.0) {
  if (uIn.z > 0.0) {
    vec2 i = abs(root - uIn.xy);
    fade *= smoothstep(uIn.z * 0.72, uIn.z, max(i.x, i.y));
  }
  fade *= 1.0 - smoothstep(uEye.z * 0.85, uEye.z, eye);
  vec2 mp = (root - vec2(${MX.toFixed(1)}, ${MZ.toFixed(1)})) / ${(MN * MC).toFixed(1)};
  if (min(mp.x, mp.y) > 0.0 && max(mp.x, mp.y) < 1.0) fade *= step(textureLod(uMask, mp, 0.0).r, 0.3);
}
float t = position.y, cr = cos(aOff.z), sr = sin(aOff.z);
mat2 rot = mat2(cr, sr, -sr, cr);
float patches = 0.5 + 0.25 * sin(root.x * 0.9 + sin(root.y * 0.7) * 1.6) + 0.25 * sin(root.y * 1.1 + sin(root.x * 0.6) * 1.9);
float tall = 0.3 + (0.35 + 1.05 * aOff.w * aOff.w) * (0.45 + 1.1 * patches);
float h = uHigh * mix(1.0, tall, uVar) * aLean.z * f.z * fade;
// Удалині трава нижча за піксель і мерехтіла б, тож трохи підростає.
if (uBig > 4.0) h = max(h, min(4.5, eye * 0.0042) * aLean.z * fade);
// Сніг: стебло лягає під його вагою, а щойно шар стає товщим — зникає під ним. Утоптане не встає.
vec4 sc = vec4(0.0);
vec2 md = abs(root - uMid);
if (max(md.x, md.y) < 25.0) sc = textureLod(uSD, root / ${L.toFixed(1)}, 0.0);
float deep = uSA > 0.0 || sc.r > 0.0 ? max(0.0, snowBase(root) + sc.r) : 0.0;
float cov = max(smoothstep(0.004, 0.05 + 0.06 * aOff.w, deep), step(0.004, deep) * max(smoothstep(0.04, 0.22, sc.g), smoothstep(0.12, 0.3, uSA)));
h *= 1.0 - step(0.99, cov);
float gust = sin(root.x * 0.45 - uTime * 1.7 + sin(root.y * 0.3)) * 0.5 + sin(root.x * 1.9 + root.y * 1.3 - uTime * 3.7) * 0.25;
vec2 sway = vec2(0.05 + gust * 0.06, gust * 0.03) + uWind * vec2(0.045 + gust * 0.03, gust * 0.012);
float down = min(1.0, length(f.xy));
vec2 b = rot * aLean.xy * (1.0 - down * 0.5) + sway * (1.0 - down * 0.8) * (1.0 - cov) + f.xy;
float a = mix(min(length(b), 1.12), 1.12, cov);
b /= max(length(b), 1e-4);
float ang = a * 1.38 * (0.35 + 0.65 * mix(t, 1.0, cov));
vec2 foot = rot * (position.xz * (1.0 + uHigh) + normal.xz * uWide) * uBig * step(0.01, h);
vec2 q = root + foot + b * (h * t * sin(ang));
float rise = h * t * cos(ang);
rise = mix(rise, min(rise, deep + 0.05 * (1.0 - cov)), cov);
vec3 transformed = vec3(q.x, lay.x + dot(lay.yz, q - root) * mix(0.0, 1.0, cov) + dot(lay.yz, foot) * (1.0 - cov) + rise + 0.004, q.y);
vG = vec4(t, fract(aOff.w * 37.3), f.w, down);
vFar = uBig > 1.0 ? smoothstep(25.0, 90.0, eye) : 0.0;`,
      )
      .replace(
        '#include <project_vertex>',
        // Далека земля намальована великими клітинками й подекуди вища за формулу: підсуваємо траву до камери.
        '#include <project_vertex>\nif (uBig > 4.0) { vec4 near = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.04, uBig * 0.0012)), 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vG;\nvarying float vFar;\nuniform float uSnow;')
      .replace(
        '#include <color_fragment>',
        `vec3 g0 = mix(vec3(0.035, 0.085, 0.014), vec3(0.055, 0.1, 0.018), vG.y);
vec3 g1 = mix(vec3(0.13, 0.27, 0.045), vec3(0.24, 0.31, 0.07), vG.y * vG.y);
g0 = mix(g0, g1, vFar * 0.5); // далекі кущики без темних корінців, інакше земля здається рябою
vec3 gc = mix(g0, g1, vG.x) * (1.0 - vG.w * 0.3);
gc = mix(gc, vec3(0.42, 0.45, 0.5), uSnow * smoothstep(0.35, 0.9, vG.x + vG.w * 0.2) * 0.8);
diffuseColor.rgb = mix(gc, vec3(0.018, 0.014, 0.01), vG.z);`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;',
      );
  };
  mat.customProgramCacheKey = () => 'grass';
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.receiveShadow = true;
  scene.add(m);
  return { m, R, at: at.value, density, size, own };
}

// Ближче густі тонкі стебла, далі рідші й ширші.
const layers = [layer(8.5, 5, 3, 0.021, [8000, 3400]), layer(25, 4, 2, 0.05, [11000, 5200])];

// Кільця далекої трави: кожне у 2,5 раза більше за попереднє, а стебел стільки ж.
const RINGS = [60, 150, 370, 940, 2400],
  rings = [];

function ringTick(g, few, height) {
  const reach = Math.min(grassChunks() * CHUNK, fogFar());
  let inner = layers[1],
    reached = false;
  for (let i = 0; i < RINGS.length; i++) {
    const want = g < 2 && grassChunks() > 1 && !reached;
    let l = rings[i];
    if (!want) {
      if (l) l.m.visible = false;
      continue;
    }
    if (!l) l = rings[i] = layer(RINGS[i], 5, 1, 0.06, [20000, 8000]);
    l.R = l.size.value = Math.min(RINGS[i], reach * 1.15);
    l.at.set(cam.position.x + fwd.x * l.R * 0.55, cam.position.z + fwd.z * l.R * 0.55);
    l.m.visible = height < l.R * 1.2;
    l.m.geometry.instanceCount = Math.round(l.density[g] * few);
    l.own.uBig.value = l.R / 25;
    l.own.uIn.value.set(inner.at.x, inner.at.y, inner.m.visible ? inner.R : 0);
    l.own.uEye.value.set(cam.position.x, cam.position.z, reach);
    inner = l;
    if (l.R < RINGS[i]) reached = true;
  }
  // Між далекими стеблами просвічує земля, тож вона теж стає трав'яною.
  U.uCarpet.value.set(reach, g < 2 && grassChunks() > 1 ? Math.min(1, 0.45 + 0.4 * (grassVal('gd') / 100)) : 0);
}

// Землю під травою теж змінює сітка: сліди темніші, згарище чорне.
export function groundShader(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGP;\nvarying vec3 vLay;\nvarying float vFar;\nuniform vec2 uMid;\n${LAND}${DRIFT}`)
      .replace(
        '#include <beginnormal_vertex>',
        `vGP = position.xz + modelMatrix[3].xz;
vLay = land(vGP);
vec3 objectNormal = normalize(vec3(-vLay.y, 1.0, -vLay.z));
vMapUv = vec2(vGP.x, -vGP.y) / 8.0;
vec2 gm = abs(vGP - uMid);
vFar = max(gm.x, gm.y);`,
      )
      .replace('#include <begin_vertex>', // Далі від камери немає сітки снігу, тож піднімається сама земля.
        'vec3 transformed = vec3(position.x, vLay.x + snowBase(vGP) * smoothstep(21.0, 24.5, vFar), position.z);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGP;\nvarying vec3 vLay;\nvarying float vFar;\nuniform highp sampler2D uSD;\nuniform vec2 uCarpet;\n${FIELD}${DRIFT}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec4 gf = field(vGP);
if (uCarpet.y > 0.0) {
  float ce = distance(vGP, cameraPosition.xz);
  float ck = uCarpet.y * smoothstep(16.0, 48.0, ce) * (1.0 - smoothstep(uCarpet.x * 0.8, uCarpet.x, ce));
  float cn = texture2D(map, vGP / 2.7).g + texture2D(map, vGP.yx / 19.0).g + texture2D(map, vGP / 87.0).g;
  float cm = texture2D(map, vGP / 8.0, 12.0).g * 3.0; // середня яскравість: лишається самий візерунок
  float cv = clamp(0.5 + (cn / max(cm, 0.01) - 1.0) * 1.6, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.12, 0.02), vec3(0.115, 0.2, 0.038), cv), ck);
}
float big = sin(vGP.x * 0.21 + sin(vGP.y * 0.13) * 2.0) * sin(vGP.y * 0.17 + sin(vGP.x * 0.11) * 2.0);
diffuseColor.rgb *= 1.0 + big * 0.13;
// Вершини світліші й сухіші, круті схили темніші.
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.16, 1.08, 0.86), smoothstep(6.0, 17.0, vLay.x));
diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.2, 0.5, length(vLay.yz));
diffuseColor.rgb *= 1.0 - 0.48 * smoothstep(0.12, 0.85, length(gf.xy));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.016, 0.012), gf.w * 0.85);
float sw = drift(vGP);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.37, 0.425) * (0.93 + sw * 0.12), smoothstep(0.0, 0.05, snowBase(vGP)) * smoothstep(21.5, 24.0, vFar));
// Під сіткою снігу земля теж біла, щоб на краях не просвічувала зелень.
if (vFar < 24.5 && uSA > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.31, 0.34, 0.395), smoothstep(0.004, 0.04, snowBase(vGP) + texture2D(uSD, vGP / ${L.toFixed(1)}).r));`,
      );
  };
  mat.customProgramCacheKey = () => 'ground';
}

/* Налаштування й кадр */

// 0 — густа, 1 — рідка, 2 — без стебел.
export const grassMode = () => SET.grass ?? (pc() ? 0 : 1);

export function setGrass(i) {
  SET.grass = i;
  saveSet();
}

// Повзунки меню: висота в см, решта у відсотках.
export const GRASS = {
  gh: { min: 10, max: 200, step: 5, def: 80 },
  gv: { min: 0, max: 100, step: 5, def: 80 },
  gd: { min: 20, max: 160, step: 10, def: 100 },
  gw: { min: 50, max: 250, step: 10, def: 100 },
};

export const grassVal = (k) => {
  const { min, max, def } = GRASS[k],
    v = SET[k];
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def;
};

function applyGrass() {
  H = U.uHigh.value = grassVal('gh') / 100;
  U.uVar.value = grassVal('gv') / 100;
  U.uWide.value = (grassVal('gw') / 100) * Math.sqrt(0.5 + H);
}

applyGrass();

export function setGrassVal(k, v) {
  SET[k] = v;
  saveSet();
  applyGrass();
}

const fwd = new THREE.Vector3();

let turn = 0;

export function grassTick(dt) {
  scroll();
  time += dt;
  U.uTime.value = time;
  U.uWind.value = SET.wind || 0;
  U.uSnow.value += (Math.min(1, snowAmount() * 8) - U.uSnow.value) * Math.min(1, dt * 2);
  HH = Math.max(H, snowTop());
  const near = (p, r) => Math.abs(p.x - U.uMid.value.x) < L / 2 + r && Math.abs(p.z - U.uMid.value.y) < L / 2 + r;
  const snowy = snowTop() > 0;
  turn++;
  for (const e of ents) {
    if (e.dead) continue;
    if (e.plant && e.parts[0].frozen) continue; // дерево чи кущ росте, траву не мне
    for (const p of e.parts) {
      const b = p.body;
      // Те, що лежить нерухомо, тисне рідше: слід уже є.
      const still = b.sleepState === 2 || p.frozen || b.mass <= 0;
      if (still && (turn + b.id) % 8) continue;
      if (b.collisionFilterGroup === 0 || !near(b.position, 4)) continue;
      const y = b.position.y - ground(b.position.x, b.position.z);
      if (y > 6) continue;
      if (snowy && !still) bodySnow(e, b, dt);
      pressBody(e, b, still ? dt * 8 : dt);
      // М'ячі й кулі в траві котяться важче.
      const s = b.shapes[0];
      if (!e.remote && !e.vehicle && p.mass > 0 && !p.frozen && s.radius && !s.height && y < s.radius + 0.15) {
        const c = Math.max(0, 1 - Math.min(1.4, 0.25 + H * 0.5) * dt);
        b.velocity.x *= c;
        b.velocity.z *= c;
        b.angularVelocity.scale(c, b.angularVelocity);
      }
    }
    if (near(e.parts[0].body.position, 8)) air(e, dt);
  }
  if (walk) feet('me', walk.b.position.x, walk.b.position.y - 0.42, walk.b.position.z, cam.rotation.y, dt);
  for (const [id, a] of MP.av)
    if (a.g.visible) feet(id, a.g.position.x, a.g.position.y, a.g.position.z, a.g.rotation.y, dt);
  waveTick(dt);
  springs(dt);
  pullSnow(ents, dt);
  flyTick(dt);
  snowTick(dt);
  if (dirty) {
    tex.needsUpdate = true;
    dirty = false;
  }
  const g = Math.max(grassMode(), hiQ ? 0 : 1),
    hid = snowAmount() > 0.3 ? 0.6 : 1; // під глибоким снігом стебла видно лише у вирвах
  cam.getWorldDirection(fwd);
  const height = cam.position.y - ground(cam.position.x, cam.position.z),
    // Висока трава сама густіше закриває землю, тож стебел треба менше.
    few = (grassVal('gd') / 100) * hid * pace.grass * Math.min(1, Math.sqrt(0.6 / H));
  for (const l of layers) {
    l.m.visible = g < 2 && height < 45;
    l.m.geometry.instanceCount = Math.round((l.density[g] || 0) * few);
    // Зсуваємо латку вперед, щоб не малювати траву за спиною.
    l.at.set(cam.position.x + fwd.x * l.R * 0.55, cam.position.z + fwd.z * l.R * 0.55);
  }
  if (grassChunks() > 1) maskTick(dt);
  ringTick(g, few, height);
}

// Для перевірок: стан трави в точці.
export function grassAt(x, z) {
  const i = cell(Math.floor(x / C), Math.floor(z / C));
  return { bend: Math.hypot(bx[i], bz[i]), dir: [bx[i], bz[i]], rest: Math.hypot(rx[i], rz[i]), h: ht[i], y: gy[i], burn: burn[i], active: count };
}

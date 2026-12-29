// Сніг у повітрі: грудки, які відірвало вибухом, пострілом, чорною дірою чи торнадо.
// Скільки снігу зникло з кучугури, стільки й летить, а впавши, він знову лягає купкою.
import * as THREE from 'three';
import { pc } from '../core/device.js';
import { SET } from '../core/settings.js';
import { attractors } from '../entities/nature.js';
import { world } from '../physics/world.js';
import { puff } from '../render/particles.js';
import { scene } from '../render/renderer.js';
import { settle, snowAhead, snowAt, snowTop, tear } from './snow.js';
import { ground } from './terrain.js';

const MAX = pc() ? 900 : 420,
  few = pc() ? 1 : 0.5,
  F = 9; // чисел на грудку: x y z, vx vy vz, розмір, об'єм, вік

const a = new Float32Array(MAX * F);
let n = 0;

// Рваний шматок і крихти довкола нього.
function chunk() {
  const pos = [],
    round = [],
    v = new THREE.Vector3();
  for (const [s, x, y, z] of [[0.8, 0, 0, 0], [0.42, 0.75, 0.35, 0.2], [0.3, -0.8, -0.3, 0.5], [0.22, 0.3, -0.9, -0.7], [0.16, -0.6, 1.0, -0.5], [0.13, 1.5, -0.5, -0.4], [0.11, -1.3, 0.5, 0.9]]) {
    const p = new THREE.IcosahedronGeometry(s, 0).attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Спільні вершини граней зсуваються однаково, тож шматок лишається цілим.
      const k = 1 + 0.32 * Math.sin(v.x * 9 / s + v.y * 5 / s + s * 40) * Math.cos(v.z * 7 / s);
      pos.push(v.x * k + x, v.y * k * 0.85 + y, v.z * k + z);
      round.push(v.x / s, v.y / s, v.z / s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // М’яке світло: грані ледь помітні, інакше сніг схожий на каміння.
  g.computeVertexNormals();
  const nr = g.attributes.normal;
  for (let i = 0; i < nr.count; i++) {
    v.fromBufferAttribute(nr, i).multiplyScalar(0.3);
    v.x += round[i * 3];
    v.y += round[i * 3 + 1];
    v.z += round[i * 3 + 2];
    v.normalize();
    nr.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const mesh = new THREE.InstancedMesh(
  chunk(),
  new THREE.MeshStandardMaterial({ color: 0x747c88, roughness: 1 }),
  MAX,
);
mesh.frustumCulled = false;
mesh.visible = false;
mesh.raycast = () => {};
scene.add(mesh);

const rnd = (k = 1) => (Math.random() - 0.5) * 2 * k;

function emit(x, y, z, vx, vy, vz, vol) {
  if (n >= MAX) return;
  const s = Math.max(0.025, Math.min(0.15, Math.cbrt(vol * 0.24) * (0.3 + Math.random() * 0.5)));
  a.set([x, y, z, vx, vy, vz, s, vol, 0], n++ * F);
}

// Зриває сніг у радіусі R. take(k, глибина) — скільки метрів зняти, want — скільки грудок, go(...) — куди летять.
function strip(x, z, R, take, want, go) {
  const p = Math.min(1, (Math.min(want * few, MAX - n) * C2) / (Math.PI * R * R));
  let bag = 0,
    all = 0;
  tear(x, z, R, take, (cx, cz, deep, k, vol) => {
    bag += vol;
    all += vol;
    if (Math.random() > p) return;
    const l = Math.hypot(cx - x, cz - z) || 1,
      v = go((cx - x) / l, (cz - z) / l, k);
    emit(cx + rnd(0.1), ground(cx, cz) + deep * (0.4 + Math.random() * 0.6) + 0.05, cz + rnd(0.1), v[0], v[1], v[2], bag);
    bag = 0;
  });
  return all;
}

const C2 = 0.04; // площа клітинки, м²

/* Причини */

// Вибух: тонкий сніг змітає до землі, у глибокому лишається вирва.
export function blastSnow(p, power) {
  if (!snowTop()) return;
  const deep = snowAt(p.x, p.z),
    R = 3.7 * power * (1.25 - 0.35 * Math.min(1, deep / 0.6)),
    f = 1 - Math.max(0, p.y - ground(p.x, p.z) - deep * 0.5) / R;
  if (f <= 0) return;
  const s = Math.sqrt(power),
    vol = strip(
      p.x,
      p.z,
      R,
      (k) => 1.25 * power * f * k ** 1.3,
      110 + 130 * power,
      (dx, dz, k) => {
        const o = s * (2 + 7 * k) * (0.4 + Math.random());
        return [dx * o + rnd(1.5), s * (3 + 8 * k) * (0.4 + Math.random() * 0.8), dz * o + rnd(1.5)];
      },
    );
  const m = Math.min(16, 3 + vol * 4) * few;
  for (let i = 0; i < m; i++) {
    const t = Math.random() * 6.28,
      r = Math.random() * R * 0.5;
    puff(p.x + Math.cos(t) * r, p.y + 0.3 + Math.random(), p.z + Math.sin(t) * r, 0xeef3fa, 0.35 + Math.random() * 0.6 * s, 0.9 + Math.random(), 1.5 + Math.random() * 2.5, Math.cos(t) * 3 * s, Math.sin(t) * 3 * s);
  }
}

// Удар у сніг: чим важче й швидше тіло, тим більший сплеск. (vx, vy, vz) — швидкість тіла.
export function splash(x, z, r, mass, vx, vy, vz) {
  const sp = Math.hypot(vx, vy, vz),
    e = Math.min(3, Math.sqrt(mass) * sp * 0.035 + sp * 0.012),
    R = Math.min(2.2, r + 0.25 + e * 0.4),
    up = Math.min(7, 1.5 + sp * 0.16);
  strip(x, z, R, (k) => (0.06 + e * 0.2) * k, 10 + e * 45, (dx, dz) => {
    const o = (0.8 + e) * (0.5 + Math.random());
    return [dx * o + vx * 0.12, up * (0.4 + Math.random() * 0.8), dz * o + vz * 0.12];
  });
  if (e > 0.25) puff(x, ground(x, z) + snowAt(x, z) + 0.15, z, 0xeef3fa, 0.12 + e * 0.12, 0.7, 1.2);
}

// Поштовх, гравіпушка, струмінь води: сніг летить уперед.
export function shove(p, dir, R, depth, speed, want) {
  strip(p.x, p.z, R, (k) => depth * k, want, () => {
    const s = speed * (0.4 + Math.random() * 0.8);
    return [dir.x * s + rnd(1.2), Math.abs(dir.y) * s * 0.35 + 1.5 + Math.random() * speed * 0.35, dir.z * s + rnd(1.2)];
  });
}

/* Сили, що зривають сніг щомиті */

let owe = 0;

const spots = []; // торнадо й антигравітація цього кадру

// Випадкові латки в колі радіуса R; ближче до середини частіше.
function gnaw(c, R, dt, rate, depth, go) {
  owe += dt * rate * few;
  for (; owe >= 1; owe--) {
    const t = Math.random() * 6.28,
      d = Math.random() * R,
      x = c.x + Math.cos(t) * d,
      z = c.z + Math.sin(t) * d;
    strip(x, z, 0.55, (k) => depth(d) * k * 1.6, 3 / few, () => go(x, z, d));
  }
}

export function pullSnow(ents, dt) {
  spots.length = 0;
  if (!snowTop() && !n) return;
  for (const h of attractors) {
    const y = h.y - ground(h.x, h.z),
      far = h.k / 2.6 - 6 - y * y; // далі тяжіння вже не відірве сніг
    if (far <= 0) continue;
    gnaw(h, Math.min(h.r, Math.sqrt(far)), dt, 170, (d) => (0.16 * h.k) / (d * d + y * y + 6) / 9 + 0.02, (x, z, d) => [
      ((h.x - x) / (d || 1)) * 1.5,
      2 + Math.random() * 2,
      ((h.z - z) / (d || 1)) * 1.5,
    ]);
  }
  for (const e of ents) {
    if (e.dead || !e.on) continue;
    const storm = e.kind === 'Торнадо',
      zone = e.kind === 'Антигравітаційна зона',
      heli = e.kind === 'Гелікоптер';
    if (!storm && !zone && !heli && e.kind !== 'Вентилятор') continue;
    const c = e.parts[0].body.position,
      y = c.y - ground(c.x, c.z);
    if (storm) {
      spots.push({ x: c.x, y: c.y, z: c.z, storm });
      gnaw(c, 4.5, dt, 140, () => 0.12, (x, z, d) => [(-(z - c.z) / (d || 1)) * 5, 4 + Math.random() * 3, ((x - c.x) / (d || 1)) * 5]);
    } else if (zone) {
      spots.push({ x: c.x, y: c.y, z: c.z });
      gnaw(c, 2.9, dt, 25, () => 0.06, () => [rnd(0.3), 0.6 + Math.random(), rnd(0.3)]);
    } else if (heli && y < 7) {
      const k = 1 - y / 7;
      gnaw(c, 5, dt, 70 * k, () => 0.05 * k, (x, z, d) => [((x - c.x) / (d || 1)) * 9 * k, 1 + Math.random() * 2, ((z - c.z) / (d || 1)) * 9 * k]);
    } else if (!heli && y < 2.5) {
      const q = e.parts[0].body.quaternion,
        fx = -2 * (q.x * q.z + q.w * q.y),
        fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
      gnaw({ x: c.x + fx * 3, z: c.z + fz * 3 }, 2.2, dt, 35, () => 0.04, () => [fx * (6 + Math.random() * 4), 1 + Math.random() * 2, fz * (6 + Math.random() * 4)]);
    }
  }
}

// Предмет і сніг: сплеск при ударі, фонтан за швидким тілом, гальмування в товщі.
export function bodySnow(e, b, dt) {
  const p = b.position,
    v = b.velocity,
    sp = Math.hypot(v.x, v.y, v.z);
  if (sp < 1.5) {
    b.inSnow = true;
    return;
  }
  const g = ground(p.x, p.z),
    deep = snowAt(p.x, p.z),
    r = Math.min(b.boundingRadius || 0.3, 0.8),
    low = p.y - g - r,
    ahead = snowAhead(b, r + 0.3),
    top = Math.max(deep, ahead),
    inside = top > 0.03 && low + Math.min(0, v.y) * dt * 1.5 < top; // швидке встигає пролетіти шар за кадр
  if (inside && !b.inSnow && sp > 4) {
    splash(p.x, p.z, r, b.mass || 5, v.x, v.y, v.z);
    // Чим товщий шар, тим м'якша посадка.
    if (!e.remote && !e.vehicle && !b.ride && b.type === 1 && v.y < 0) {
      const soft = 1 - (0.75 * Math.min(1, top / 0.9)) / (1 + Math.sqrt(b.mass) * 0.08);
      v.x *= soft;
      v.y *= soft;
      v.z *= soft;
    }
  }
  else if (inside && sp > 5 && ahead > 0.06 && !b.ride && Math.random() < dt * Math.min(30, sp * 2)) {
    const l = Math.hypot(v.x, v.z) || 1;
    shove({ x: p.x + (v.x / l) * r, z: p.z + (v.z / l) * r }, { x: v.x / sp, y: 0, z: v.z / sp }, r + 0.2, 0.05, sp * 0.45, 3);
  }
  b.inSnow = inside;
  // Товстий шар гальмує й пом'якшує падіння; важке пробиває його легше.
  if (inside && !e.remote && !e.vehicle && !b.ride && b.type === 1) {
    const sub = Math.min(1, (top - low) / Math.max(0.2, 2 * r)),
      k = Math.exp(-dt * sub * Math.min(1, top / 0.4) * (14 / (1 + Math.sqrt(b.mass) * 0.35)));
    v.x *= k;
    v.z *= k;
    if (v.y < 0) v.y *= k;
  }
}

/* Політ */

export function flyTick(dt) {
  if (!n) {
    mesh.visible = false;
    return;
  }
  const G = world.gravity.y,
    wind = (SET.wind || 0) * 0.35,
    m = mesh.instanceMatrix.array;
  for (let i = 0; i < n; i++) {
    const o = i * F;
    let x = a[o],
      y = a[o + 1],
      z = a[o + 2],
      vx = a[o + 3],
      vy = a[o + 4] + G * dt,
      vz = a[o + 5],
      gone = (a[o + 8] += dt) > 9;
    const s = a[o + 6],
      drag = Math.min(1, dt * (0.15 + 0.03 / s));
    vx += (wind - vx) * drag;
    vy -= vy * drag;
    vz -= vz * drag;
    for (const h of attractors) {
      const dx = h.x - x,
        dy = h.y - y,
        dz = h.z - z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > h.r * h.r) continue;
      if (d2 < 0.8) gone = true;
      const d = Math.sqrt(d2) || 1,
        k = ((h.k / (d2 + 6) + 6 * (1 - d / h.r)) * 1.6 * dt) / d;
      vx += (dx - dz * 0.6) * k;
      vy += dy * k;
      vz += (dz + dx * 0.6) * k;
    }
    for (const c of spots) {
      const dx = x - c.x,
        dz = z - c.z,
        h = y - c.y,
        d = Math.hypot(dx, dz) || 0.1;
      if (!c.storm) {
        if (d < 3 && h < 8 && h > -0.5) vy -= G * 1.25 * dt;
      } else if (d < 6 + h * 0.35 && h < 18) {
        const pull = d > 1 + h * 0.35 ? 26 : -6;
        vx += ((-dz / d) * 34 - (dx / d) * pull) * dt;
        vz += ((dx / d) * 34 - (dz / d) * pull) * dt;
        if (h < 13) vy += (12 - G) * dt;
      }
    }
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    if (!gone && vy < 0 && y < 24) {
      const g = ground(x, z);
      if (y < g + 2 && y < g + snowAt(x, z)) {
        settle(x, z, a[o + 7] * 0.75);
        gone = true;
      }
    }
    if (gone) {
      // На місце зниклої стає остання.
      a.copyWithin(o, (n - 1) * F, n * F);
      n--;
      i--;
      continue;
    }
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
    a[o + 3] = vx;
    a[o + 4] = vy;
    a[o + 5] = vz;
    const q = i * 16;
    // Перекидається в польоті; початковий поворот у кожної свій.
    const w = s * 977 + a[o + 8] * (2 + 0.12 / s),
      u = s * 531 + a[o + 8] * 1.7,
      cw = Math.cos(w) * s,
      sw = Math.sin(w) * s,
      cu = Math.cos(u),
      su = Math.sin(u);
    m[q] = cu * s;
    m[q + 1] = 0;
    m[q + 2] = -su * s;
    m[q + 4] = su * sw;
    m[q + 5] = cw;
    m[q + 6] = cu * sw;
    m[q + 8] = su * cw;
    m[q + 9] = -sw;
    m[q + 10] = cu * cw;
    m[q + 3] = m[q + 7] = m[q + 11] = 0;
    m[q + 12] = x;
    m[q + 13] = y;
    m[q + 14] = z;
    m[q + 15] = 1;
  }
  mesh.count = n;
  mesh.visible = n > 0;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, n * 16);
  mesh.instanceMatrix.needsUpdate = true;
}

// Для перевірок: скільки грудок летить і який у них об'єм.
export function flying() {
  let v = 0;
  for (let i = 0; i < n; i++) v += a[i * F + 7];
  return { n, v };
}

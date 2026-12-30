// Чанки: світ поділено на квадрати 32×32 м. Поруч із гравцем вони завантажуються, позаду зникають.
// Що росте в чанку, залежить лише від його координат, тож у всіх гравців світ однаковий без обміну даними.
import { SIZES, newSway, rng } from '../entities/plants.js';
import { ground, slope } from './terrain.js';
import { CHUNK, nearChunks } from './view.js';

/* Що де росте */

const HALF = 4096, // номер рослини вміщує координати чанка від −4096 до 4095
  FIRST = 1e6, // менші номери — рослини біля полігона
  MAX = 64;

const idOf = (cx, cz, n) => FIRST + ((cx + HALF) * HALF * 2 + cz + HALF) * MAX + n;

const LAST = idOf(HALF - 1, HALF - 1, MAX - 1);

// У якому чанку росте рослина з таким номером.
export const chunkOf = (i) => {
  const n = Math.floor((i - FIRST) / MAX);
  return [Math.floor(n / (HALF * 2)) - HALF, (n % (HALF * 2)) - HALF];
};

export const wildId = (i) => Number.isInteger(i) && i >= FIRST && i <= LAST;

const hash = (x, z, s) => (Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 1274126177)) | 0;

// Плавний шум 0…1: великі плями лісу, гаїв і галявин.
function noise(x, z, s) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v),
    at = (p, q) => rng(hash(p, q, s))();
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

const sizes = Object.keys(SIZES);

// Полігон зі своїм лісом і злітна смуга лишаються як були.
const taken = (x, z) => Math.hypot(x - 4, z) < 106 || (Math.abs(x - 30) < 13 && z < 0 && z > -210);

export function plantsOf(cx, cz) {
  const out = [];
  if (Math.abs(cx) >= HALF || Math.abs(cz) >= HALF) return out;
  const r = rng(hash(cx, cz, 1)),
    mx = (cx + 0.5) * CHUNK,
    mz = (cz + 0.5) * CHUNK,
    dense = noise(mx / 120, mz / 120, 2),
    kind = noise(mx / 170, mz / 170, 3),
    // Галявини майже порожні, у гущавині до 16 рослин на чанк.
    want = Math.round(Math.max(0.06, (dense - 0.22) * 1.6) * 13 * (0.7 + r() * 0.6));
  for (let t = 0; t < 60 && out.length < Math.min(16, want); t++) {
    const x = (cx + 0.06 + r() * 0.88) * CHUNK,
      z = (cz + 0.06 + r() * 0.88) * CHUNK,
      a = r(),
      b = r(),
      size = sizes[(r() * 3) | 0],
      yaw = r() * 6.28,
      few = r() < 0.4,
      k = a < 0.36 ? 'bush' : kind > 0.56 + (b - 0.5) * 0.3 ? 'pine' : kind < 0.4 + (b - 0.5) * 0.3 ? 'birch' : 'oak';
    if (taken(x, z) || out.some((p) => Math.hypot(p.x - x, p.z - z) < (k === 'bush' || p.k === 'bush' ? 2.6 : 5))) continue;
    out.push(newPlant(idOf(cx, cz, out.length), k, x, z, false, few, size, yaw));
  }
  return out;
}

export function newPlant(i, k, x, z, yard, few, size, yaw) {
  const s = SIZES[size],
    v = rng(i),
    l = 0.82 + v() * 0.36,
    g = ground(x, z);
  return {
    i, k, x, z, yard, few, size, s, yaw,
    y: g - Math.hypot(slope.x, slope.z) * 0.35 * s, // на схилі трохи глибше, щоб корінь не висів
    tint: [l * (0.92 + v() * 0.25), l, l * (0.85 + v() * 0.2)],
    gone: 0,
    shown: false, // росте (не зламана й не прихована налаштуванням)
    n: -1, // місце серед намальованих або −1
    ...newSway(),
  };
}

/* Завантаження */

export const chunks = new Map(); // ключ → { cx, cz, plants, d }

const key = (cx, cz) => cx * 65536 + cz;

// Відстань від точки до найближчого краю чанка (або квадрата зі стороною side).
export const gap = (cx, cz, x, z, side = CHUNK) =>
  Math.hypot(Math.max(0, cx * side - x, x - (cx + 1) * side), Math.max(0, cz * side - z, z - (cz + 1) * side));

let queue = [],
  lastX = null,
  lastZ = null,
  lastR = 0;

// Кличе enter і leave для чанків, що з'явилися чи зникли. all — усе одразу, інакше потроху щокадру.
export function streamChunks(x, z, enter, leave, all) {
  const R = nearChunks() * CHUNK;
  let changed = false;
  if (lastX === null || R !== lastR || Math.hypot(x - lastX, z - lastZ) > 6) {
    lastX = x;
    lastZ = z;
    lastR = R;
    for (const [k, c] of chunks) {
      c.d = gap(c.cx, c.cz, x, z);
      if (c.d <= R + CHUNK * 0.75) continue;
      chunks.delete(k);
      leave(c);
      changed = true;
    }
    queue = [];
    const n = nearChunks() + 1,
      ox = Math.floor(x / CHUNK),
      oz = Math.floor(z / CHUNK);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const d = gap(ox + i, oz + j, x, z);
        if (d <= R + 8 && !chunks.has(key(ox + i, oz + j))) queue.push({ cx: ox + i, cz: oz + j, d });
      }
    queue.sort((a, b) => b.d - a.d); // найближчі — з кінця
  }
  const t0 = performance.now();
  for (let n = 0; queue.length && (all || n < 12) && (all || n < 2 || performance.now() - t0 < 1.5); n++) {
    const c = queue.pop();
    c.plants = plantsOf(c.cx, c.cz);
    chunks.set(key(c.cx, c.cz), c);
    enter(c);
    changed = true;
  }
  return changed;
}

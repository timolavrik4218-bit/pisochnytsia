// Уламки PhysX: вибух розкидає землю й каміння, з розбитого скла сиплються скалки, від сильних ударів летять тріски.
// Їх рахує PhysX, тож вони падають, котяться схилом і лягають на предмети. Більше ні на що вони не впливають.
import * as THREE from 'three';
import { hitOf } from '../audio/audio.js';
import { pc } from '../core/device.js';
import { SET, saveSet } from '../core/settings.js';
import { onEngine, px } from '../physics/engine.js';
import { ground } from '../world/terrain.js';
import { snowAt } from '../world/snow.js';
import { cam, scene } from './renderer.js';

export const BITS = ['Без уламків', 'Трохи', 'Багато'];

const MOST = [0, 300, 1024];

export const bitsMode = () => (SET.bits >= 0 && SET.bits <= 2 ? SET.bits : pc() ? 2 : 1);

export function setBits(i) {
  SET.bits = i;
  saveSet();
  limit();
}

const limit = () => px() && px().mostBits(MOST[bitsMode()]);

/* Вигляд */

let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Грудка: куля з кількох граней, пом'ята випадково.
function lump() {
  const g = new THREE.IcosahedronGeometry(1.15, 0),
    p = g.attributes.position,
    at = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(2)).join();
    if (!at.has(key)) at.set(key, 0.7 + rnd() * 0.5);
    const k = at.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

// Скалка: пластинка з нерівними краями.
function flake() {
  const s = new THREE.Shape(),
    n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + rnd() * 0.7,
      r = 0.75 + rnd() * 0.45;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }).translate(0, 0, -1);
}

const mat = (o) => new THREE.MeshStandardMaterial({ flatShading: true, ...o });

// Рід: форма, матеріал, кольори, густина, найменший і найбільший розмір.
const KINDS = [
  { g: lump, m: { roughness: 1 }, c: [0x3a2c1d, 0x463523, 0x2e2317, 0x4f3c29], d: 900, s: [0.04, 0.24] }, // земля
  { g: lump, m: { roughness: 0.9 }, c: [0x6c6b67, 0x5b5954, 0x7b7871, 0x4c4a46], d: 1800, s: [0.035, 0.19] }, // камінь
  { g: () => new THREE.BoxGeometry(2, 2, 2), m: { roughness: 0.85 }, c: [0xb98a52, 0xa87a44, 0xcaa06a, 0x8f6738], d: 500, s: [0.07, 0.34], long: 1 }, // дерево
  { g: flake, m: { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 }, c: [0xd8f0ff, 0xbfe4f5, 0xe8f8ff, 0xa9d8ee], d: 1600, s: [0.03, 0.12], flat: 1 }, // скло
  { g: flake, m: { roughness: 0.38, metalness: 0.85 }, c: [0x9aa0a6, 0x7d8389, 0xb4b9be, 0x6b7076], d: 2500, s: [0.035, 0.16], flat: 1 }, // метал
  { g: lump, m: { roughness: 0.8 }, c: [0xffffff, 0xf0f6ff, 0xe6eefa, 0xf8fbff], d: 300, s: [0.05, 0.24] }, // сніг
];

const SOIL = 0,
  ROCK = 1,
  WOOD = 2,
  GLASS = 3,
  METAL = 4,
  SNOWY = 5;

let meshes = null;

function build() {
  const t = new THREE.Color();
  meshes = KINDS.map((k) => {
    const m = new THREE.InstancedMesh(k.g(), mat(k.m), MOST[2]);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST[2] * 3), 3);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = k.d > 400 && k.d < 2000 && !k.m.transparent;
    m.raycast = () => {};
    k.rgb = k.c.map((c) => t.setHex(c).toArray());
    scene.add(m);
    return m;
  });
}

// Щокадру: забираємо в PhysX, де тепер кожен уламок.
export function debrisTick() {
  const x = px(),
    r = x && x.readBits(KINDS.length);
  if (!r || (!r.n && !meshes)) return;
  if (!meshes) build();
  let from = 0;
  for (let k = 0; k < KINDS.length; k++) {
    const m = meshes[k],
      n = r.counts[k];
    m.visible = n > 0;
    if (n) {
      m.count = n;
      m.instanceMatrix.array.set(r.m.subarray(from * 16, (from + n) * 16));
      const c = m.instanceColor.array,
        rgb = KINDS[k].rgb;
      for (let i = 0; i < n; i++) {
        const q = rgb[r.ids[from + i] & 3];
        c[i * 3] = q[0];
        c[i * 3 + 1] = q[1];
        c[i * 3 + 2] = q[2];
      }
      for (const [b, size] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, n * size);
        b.needsUpdate = true;
      }
    }
    from += n;
  }
}

/* Звідки летять */

const at = { x: 0, y: 0, z: 0 },
  sp = { x: 0, y: 0, z: 0 };

const size = (k) => {
  const { s, long, flat } = KINDS[k],
    r = s[0] + (s[1] - s[0]) * Math.random() ** 2;
  return long ? [r, r * (0.12 + Math.random() * 0.2), r * (0.1 + Math.random() * 0.15)] : flat ? [r, r * (0.6 + Math.random() * 0.4), 0.006] : [r, r * (0.7 + Math.random() * 0.3), r * (0.7 + Math.random() * 0.3)];
};

const far = (p) => cam.position.distanceToSquared(p) > 120 * 120;

const life = () => 7 + Math.random() * 9;

// Жменя уламків роду k із точки p: n штук, розліт spread, швидкість v у бік (dx, dy, dz) із розкидом wide.
function spray(k, p, n, spread, v, dx, dy, dz, wide) {
  const x = px();
  for (let i = 0; i < n; i++) {
    at.x = p.x + (Math.random() - 0.5) * spread;
    at.y = p.y + (Math.random() - 0.3) * spread * 0.5;
    at.z = p.z + (Math.random() - 0.5) * spread;
    const s = v * (0.35 + Math.random() * 0.9);
    sp.x = (dx + (Math.random() - 0.5) * wide) * s;
    sp.y = (dy + (Math.random() - 0.5) * wide) * s;
    sp.z = (dz + (Math.random() - 0.5) * wide) * s;
    x.addBit(k, at, sp, size(k), life(), KINDS[k].d);
  }
}

const ready = () => px() && bitsMode() > 0;

// Вибух сили power у точці p.
export function blastBits(p, power) {
  if (!ready() || far(p)) return;
  const few = bitsMode() === 1 ? 0.4 : 1,
    n = Math.min(420, 90 * power ** 1.2) * few,
    g = ground(p.x, p.z),
    low = p.y - g < 2.2 * Math.max(1, power),
    v = 9 * Math.min(2.6, 0.6 + power * 0.45);
  px().blowBits(p, 5 * power, 9 * Math.min(2, power));
  if (low) {
    const q = { x: p.x, y: g + 0.25, z: p.z },
      snow = snowAt(p.x, p.z) > 0.12;
    spray(snow ? SNOWY : SOIL, q, n * 0.55, 1.3 * power, v, 0, 1.05, 0, 1.5);
    spray(ROCK, q, n * 0.3, power, v, 0, 1, 0, 1.6);
    spray(METAL, q, n * 0.15, 0.6, v * 1.2, 0, 0.8, 0, 2);
  } else spray(METAL, p, n * 0.5, 0.6, v, 0, 0.15, 0, 2.2);
}

// Розбите скло: розмір W × H, поворот q — як у пластини.
export function glassBits(p, q, W, H, v) {
  if (!ready() || far(p)) return;
  const n = Math.min(110, 26 + W * H * 9) * (bitsMode() === 1 ? 0.4 : 1),
    w = new THREE.Vector3(),
    Q = new THREE.Quaternion(q.x, q.y, q.z, q.w);
  for (let i = 0; i < n; i++) {
    w.set((Math.random() - 0.5) * W, (Math.random() - 0.5) * H, 0).applyQuaternion(Q);
    at.x = p.x + w.x;
    at.y = p.y + w.y;
    at.z = p.z + w.z;
    sp.x = v.x * 0.5 + (Math.random() - 0.5) * 3.4;
    sp.y = v.y * 0.5 + Math.random() * 2;
    sp.z = v.z * 0.5 + (Math.random() - 0.5) * 3.4;
    px().addBit(GLASS, at, sp, size(GLASS), life(), KINDS[GLASS].d);
  }
}

// Тріски з дерева, яке зламалося.
export function woodBits(p, n, v = 5) {
  if (ready() && !far(p)) spray(WOOD, p, n * (bitsMode() === 1 ? 0.4 : 1), 0.7, v, 0, 0.7, 0, 1.8);
}

const CHIP = { hitPlank: WOOD, hitMetal: METAL, hitStone: ROCK, hitGlass: -1, hitSoft: -1 };

// Сильний удар вибиває кілька крихт.
function chip(c) {
  if (bitsMode() === 0) return;
  for (const b of [c.bi, c.bj]) {
    const e = b.ent,
      other = b === c.bi ? c.bj : c.bi,
      k = e ? CHIP[hitOf(e)] : other.ent && other.ent.life ? SOIL : -1; // куля в землю
    if (!(k >= 0) || (e && e.life)) continue;
    const s = b === c.bi ? -1 : 1, // від предмета назовні
      p = { x: b.position.x + (b === c.bi ? c.ri.x : c.rj.x), y: b.position.y + (b === c.bi ? c.ri.y : c.rj.y), z: b.position.z + (b === c.bi ? c.ri.z : c.rj.z) };
    if (far(p)) continue;
    spray(k, p, Math.min(9, 2 + c.v * 0.25) * (bitsMode() === 1 ? 0.5 : 1), 0.1, Math.min(7, c.v * 0.32), c.ni.x * s * -0.6, 0.5 + c.ni.y * s * -0.5, c.ni.z * s * -0.6, 1.3);
  }
}

onEngine((x) => {
  x.onStrong(chip);
  limit();
});

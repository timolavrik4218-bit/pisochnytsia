// Частинки диму та іскор, сліди вибухів, тряска камери.
import * as THREE from 'three';
import { scene } from './renderer.js';

export const scorches = [];

// Коло згарища, що плавно зникає до краю.
export const scG = new THREE.RingGeometry(0.001, 1, 28, 4);
{
  const p = scG.attributes.position,
    c = [];
  for (let i = 0; i < p.count; i++) c.push(1, 1, 1, Math.min(1, 1.5 * (1 - Math.hypot(p.getX(i), p.getY(i)))));
  scG.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
}

export const fx = [];

export const puffs = [];

const MOST = 420;

// Усі хмарки малюються одним викликом: у кожної свій колір і прозорість.
const cloud = new THREE.InstancedMesh(
  new THREE.SphereGeometry(1, 12, 8),
  new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
  MOST,
);
cloud.frustumCulled = false;
cloud.visible = false;
cloud.raycast = () => {};
cloud.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
const clear = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
cloud.geometry.setAttribute('aClear', clear);
cloud.material.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aClear;\nvarying float vClear;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClear = aClear;');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vClear;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vClear;');
};
cloud.material.customProgramCacheKey = () => 'puff';
scene.add(cloud);

const tint = new THREE.Color();

// Рух хмарок; (a.x, a.y, a.z) з attractors тягнуть їх до себе.
export function puffTick(dt, attractors) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const q = puffs[i];
    q.t += dt;
    if (q.t >= q.life) {
      puffs.splice(i, 1);
      continue;
    }
    for (const a of attractors) {
      const dx = a.x - q.x,
        dy = a.y - q.y,
        dz = a.z - q.z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < a.r * a.r) {
        const k = (a.k / (d2 + 6)) * dt * 0.5;
        q.vx += dx * k - dz * k * 0.5;
        q.vy += dy * k;
        q.vz += dz * k + dx * k * 0.5;
      }
    }
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.z += q.vz * dt;
  }
  const n = puffs.length,
    m = cloud.instanceMatrix.array;
  cloud.count = n;
  cloud.visible = n > 0;
  if (!n) return;
  for (let i = 0; i < n; i++) {
    const q = puffs[i],
      k = q.t / q.life,
      o = i * 16;
    m.fill(0, o, o + 16);
    m[o] = m[o + 5] = m[o + 10] = q.s * (1 + k * 1.6);
    m[o + 12] = q.x;
    m[o + 13] = q.y;
    m[o + 14] = q.z;
    m[o + 15] = 1;
    tint.setHex(q.col).toArray(cloud.instanceColor.array, i * 3);
    clear.array[i] = 0.75 * (1 - k);
  }
  for (const [b, size] of [[cloud.instanceMatrix, 16], [cloud.instanceColor, 3], [clear, 1]]) {
    b.clearUpdateRanges();
    b.addUpdateRange(0, n * size);
    b.needsUpdate = true;
  }
}

export function puff(x, y, z, col, s, life, vy, vx, vz) {
  if (puffs.length >= MOST) return;
  puffs.push({ x, y, z, col, t: 0, life, vy: vy || 0, s, vx: vx || 0, vz: vz || 0 });
}

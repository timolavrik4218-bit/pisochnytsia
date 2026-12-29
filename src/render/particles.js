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

const puffG = new THREE.SphereGeometry(1, 14, 10);

export function puff(x, y, z, col, s, life, vy, vx, vz) {
  if (puffs.length > 420) return;
  const m = new THREE.Mesh(
    puffG,
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  m.position.set(x, y, z);
  m.scale.setScalar(s);
  scene.add(m);
  puffs.push({ m, t: 0, life, vy, s, vx: vx || 0, vz: vz || 0 });
}

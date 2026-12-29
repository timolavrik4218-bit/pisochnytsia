// Частинки диму та іскор, сліди вибухів, тряска камери.
import * as THREE from 'three';
import { scene } from './renderer.js';

export const scorches = [];

export const scG = new THREE.CircleGeometry(1, 24);

export const fx = [];

export const puffs = [];

const puffG = new THREE.SphereGeometry(1, 7, 5);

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

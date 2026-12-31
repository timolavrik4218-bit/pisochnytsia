// Блискавка: ламана стрічка, що спалахує на мить. Нею б'ють Тесла-вежа, гроза й інструмент «Блискавка».
import * as THREE from 'three';
import { hooks } from '../entities/core.js';
import { Glow } from './lights.js';
import { cam, scene } from './renderer.js';

const live = [];
let hooked = false;

const V3 = (p) => new THREE.Vector3(p.x, p.y, p.z);

// Точки ламаної від a до b: що довший відрізок, то сильніше його відхиляє.
function path(a, b, wild) {
  let pts = [a, b];
  for (let k = 0; k < 5; k++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i],
        d = p.distanceTo(q) * wild;
      next.push(p.clone().lerp(q, 0.5).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(d)), q);
    }
    pts = next;
  }
  return pts;
}

function ribbon(pts, w, pos) {
  const side = new THREE.Vector3(),
    eye = new THREE.Vector3();
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1],
      q = pts[i];
    side.subVectors(q, p).cross(eye.subVectors(cam.position, p)).normalize().multiplyScalar(w);
    const a = [p.x - side.x, p.y - side.y, p.z - side.z],
      b = [p.x + side.x, p.y + side.y, p.z + side.z],
      c = [q.x - side.x, q.y - side.y, q.z - side.z],
      d = [q.x + side.x, q.y + side.y, q.z + side.z];
    pos.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
}

// col — колір сяйва, w — товщина, life — скільки секунд видно.
export function bolt(from, to, { col = 0x8fc4ff, w = 0.05, life = 0.16, glow = 3, wild = 0.35 } = {}) {
  if (!hooked) {
    hooked = true;
    hooks.push(fade);
  }
  if (live.length > 14) return;
  const a = V3(from),
    b = V3(to),
    pts = path(a, b, wild),
    layers = [];
  for (const [k, c, o] of [[1, 0xffffff, 1], [3.4, col, 0.4]]) {
    const pos = [];
    ribbon(pts, w * k, pos);
    if (k === 1 && a.distanceTo(b) > 12)
      for (let i = 0; i < 3; i++) {
        const s = pts[4 + ((Math.random() * (pts.length - 8)) | 0)],
          e = s.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, -4 - Math.random() * 8, (Math.random() - 0.5) * 14));
        ribbon(path(s, e, wild), w * 0.5, pos);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    m.frustumCulled = false;
    scene.add(m);
    layers.push({ m, o });
  }
  let L = null;
  if (glow) {
    L = new Glow(col, glow, 12 + glow * 6, 1);
    L.position.copy(b);
    L.position.y += 0.5;
    scene.add(L);
  }
  live.push({ layers, L, glow, t: 0, life });
}

function fade(dt) {
  for (let i = live.length - 1; i >= 0; i--) {
    const q = live[i];
    q.t += dt;
    const k = 1 - q.t / q.life;
    if (k > 0) {
      const f = k * (0.6 + Math.random() * 0.4);
      for (const l of q.layers) l.m.material.opacity = l.o * f;
      if (q.L) q.L.intensity = q.glow * f;
      continue;
    }
    for (const { m } of q.layers) {
      scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    if (q.L) scene.remove(q.L);
    live.splice(i, 1);
  }
}

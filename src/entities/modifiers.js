// Зміни предметів: двигуни, фарба, заморозка, вогонь.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { mesh } from './core.js';
import { FROST, MT } from '../render/materials.js';

/* thrusters & paint */
export function addThr(e, pi, lp, ld) {
  const part = e.parts[pi];
  if (!part) return;
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.28, 14), MT.orange));
  const n = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.1, 14), MT.iron);
  n.position.y = -0.18;
  g.add(n);
  g.position.set(lp.x - ld.x * 0.14, lp.y - ld.y * 0.14, lp.z - ld.z * 0.14);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ld.x, ld.y, ld.z));
  g.traverse((o) => {
    o.userData.ent = e;
    o.userData.part = pi;
    if (o.isMesh) o.castShadow = true;
  });
  part.mesh.add(g);
  (part.thr || (part.thr = [])).push({
    lp: new CANNON.Vec3(lp.x, lp.y, lp.z),
    ld: new CANNON.Vec3(ld.x, ld.y, ld.z),
  });
  e.hasThr = true;
}

export const PAL = [null, 0xe8483b, 0x2f7fd8, 0x2ecc71, 0xf4c430, 0xb05be0, 0xff7a1a, 0x3a3a3a];

// Будь-який інший колір: OWN + 0xRRGGBB.
export const OWN = 0x1000000;

export const okPaint = (n) => Number.isInteger(n) && ((n >= 0 && n < PAL.length) || (n >= OWN && n < OWN * 2));

export function applyPaint(e) {
  const c = e.paint >= OWN ? e.paint - OWN : PAL[e.paint || 0];
  for (const p of e.parts)
    p.mesh.traverse((o) => {
      if (!o.isMesh || o.userData.noPaint || o.material.type === 'MeshBasicMaterial') return;
      if (!o.userData.own) {
        o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
        o.userData.own = true;
      }
      for (const m of [].concat(o.material)) {
        if (m.userData.c0 == null) m.userData.c0 = m.color.getHex();
        m.color.setHex(c == null ? m.userData.c0 : c);
      }
    });
}

export function setFire(t) {
  if (!t || t.dead || t.remote) return;
  if (t.balloon) {
    t.pop = true;
    return;
  }
  if (t.explosive) {
    if (!t.boomT) t.boomT = 0.4;
    return;
  }
  if (t.dyn || t.kind === 'Бомба' || t.nuke || t.grenade || t.cluster) {
    if (t.fuse == null) t.fuse = t.nuke ? 6 : 1.2;
    return;
  }
  if (t.parts[0].mass <= 0 && !t.parts[0].frozen) return;
  t.fire = 10 + Math.random() * 4;
}

export function setFrozen(part, f, noTint) {
  if (part.mass <= 0) return;
  const b = part.body;
  part.frozen = f;
  if (f) {
    b.mass = 0;
    b.type = CANNON.Body.STATIC;
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
  } else {
    b.mass = part.mass;
    b.type = CANNON.Body.DYNAMIC;
    b.wakeUp();
  }
  b.updateMassProperties();
  if (b.ent && b.ent.plant) return; // рослина в землі не замерзла, а росте
  part.mesh.traverse((o) => {
    if (!o.isMesh || (f && noTint)) return;
    if (!o.userData.own) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      o.userData.own = true;
    }
    for (const m of [].concat(o.material)) if (m.emissive) m.emissive.setHex(f ? FROST : 0);
  });
}

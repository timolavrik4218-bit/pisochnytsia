// Лялька.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { addPart, boxBody, mesh, mkEnt } from './core.js';
import { world } from '../physics/world.js';
import { MT } from '../render/materials.js';

const RD = [
  ['t', [0.6, 0.8, 0.3], [0, 1.6, 0], 8],
  ['h', [0.36, 0.36, 0.36], [0, 2.25, 0], 3],
  ['la', [0.2, 0.7, 0.2], [-0.45, 1.6, 0], 2],
  ['ra', [0.2, 0.7, 0.2], [0.45, 1.6, 0], 2],
  ['ll', [0.24, 0.8, 0.24], [-0.17, 0.75, 0], 4],
  ['rl', [0.24, 0.8, 0.24], [0.17, 0.75, 0], 4],
];

function rdMesh(n, s) {
  const geo = new THREE.BoxGeometry(...s);
  if (n === 'h') return mesh(geo, [MT.skin, MT.skin, MT.hair, MT.skin, MT.face, MT.hair]);
  if (n === 't') return mesh(geo, MT.shirt);
  if (n[1] === 'l') return mesh(geo, MT.jeans);
  const g = new THREE.Group();
  const top = mesh(new THREE.BoxGeometry(s[0] + 0.02, s[1] * 0.45, s[2] + 0.02), MT.shirt);
  top.position.y = s[1] * 0.28;
  g.add(top, mesh(geo, MT.skin));
  return g;
}

export function ragdollVis() {
  const g = new THREE.Group();
  for (const [n, s, o] of RD) {
    const m = rdMesh(n, s);
    m.position.set(...o);
    g.add(m);
  }
  return g;
}

export function ragdoll(p) {
  const e = mkEnt('Лялька');
  const oy = p.y - 0.3,
    B = {};
  for (const [n, s, o, m] of RD) {
    const b = boxBody(s, m);
    b.linearDamping = 0.05;
    b.angularDamping = 0.4;
    b.position.set(p.x + o[0], oy + o[1], p.z + o[2]);
    addPart(e, rdMesh(n, s), b);
    B[n] = b;
  }
  const J = (a, b, pa, pb) => {
    const c = new CANNON.PointToPointConstraint(B[a], new CANNON.Vec3(...pa), B[b], new CANNON.Vec3(...pb));
    world.addConstraint(c);
    e.cons.push(c);
  };
  J('t', 'h', [0, 0.42, 0], [0, -0.2, 0]);
  J('t', 'la', [-0.35, 0.35, 0], [0.1, 0.35, 0]);
  J('t', 'ra', [0.35, 0.35, 0], [-0.1, 0.35, 0]);
  J('t', 'll', [-0.17, -0.42, 0], [0, 0.4, 0]);
  J('t', 'rl', [0.17, -0.42, 0], [0, 0.4, 0]);
  return e;
}

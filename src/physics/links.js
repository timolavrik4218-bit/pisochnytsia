// З’єднання: зварювання, мотузки, пружини, осі, нитки кульок.
import * as THREE from 'three';
import { CANNON } from './cannon.js';
import { toast } from '../core/dom.js';
import { world } from './world.js';
import { scene } from '../render/renderer.js';

export const links = [];

const lineMat = new THREE.LineBasicMaterial({ color: 0xefe6cf });

const springMat = new THREE.LineBasicMaterial({ color: 0xf4c430 });

world.addEventListener('preStep', () => {
  for (const l of links) if (l.type === 'spring') l.c.applyForce();
});

export function mkSpring(ba, bb, len) {
  const m = Math.min(ba.mass || 1e9, bb.mass || 1e9),
    mm = m >= 1e9 ? 10 : m,
    k = Math.max(20, 30 * mm);
  return new CANNON.Spring(ba, bb, { restLength: len, stiffness: k, damping: 2 * Math.sqrt(k * mm) * 0.15 });
}

const V3 = (a) => new CANNON.Vec3(a.x ?? a[0], a.y ?? a[1], a.z ?? a[2]);

export function mkHinge(ba, bb, h) {
  const c = new CANNON.HingeConstraint(ba, bb, {
    pivotA: V3(h.pa),
    axisA: V3(h.aa),
    pivotB: V3(h.pb),
    axisB: V3(h.ab),
  });
  c.collideConnected = false;
  return c;
}

export function mkAnchor(w) {
  const a = new CANNON.Body({ mass: 0 });
  a.addShape(new CANNON.Sphere(0.05));
  a.collisionFilterGroup = 0;
  a.collisionFilterMask = 0;
  a.position.set(w[0], w[1], w[2]);
  world.addBody(a);
  return a;
}

export function addLink(type, A, B, c, anchor) {
  let line = null;
  if (type !== 'weld' && type !== 'axle') {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    line = new THREE.Line(geo, type === 'spring' ? springMat : lineMat);
    line.frustumCulled = false;
    scene.add(line);
  }
  if (type !== 'spring') world.addConstraint(c);
  const l = { type, A, B, c, line, anchor };
  links.push(l);
  return l;
}

export function removeLink(l) {
  if (l.type !== 'spring') world.removeConstraint(l.c);
  if (l.line) {
    scene.remove(l.line);
    l.line.geometry.dispose();
  }
  if (l.anchor) world.removeBody(l.anchor);
  const i = links.indexOf(l);
  if (i >= 0) links.splice(i, 1);
}

export function makeJoin(type, XA, pA, XB, pB) {
  if (!XA) {
    [XA, pA, XB, pB] = [XB, pB, XA, pA];
  }
  const ba = XA.ent.parts[XA.part].body;
  let bb,
    anchor = null;
  if (XB) bb = XB.ent.parts[XB.part].body;
  else {
    anchor = mkAnchor([pB.x, pB.y, pB.z]);
    bb = anchor;
  }
  const c =
    type === 'weld'
      ? new CANNON.LockConstraint(ba, bb)
      : type === 'spring'
        ? mkSpring(ba, bb, ba.position.distanceTo(bb.position))
        : new CANNON.DistanceConstraint(ba, bb, ba.position.distanceTo(bb.position));
  ba.wakeUp();
  bb.wakeUp();
  addLink(type, XA, XB, c, anchor);
  toast(type === 'weld' ? 'Зварено' : type === 'spring' ? 'З’єднано пружиною' : 'Зв’язано мотузкою');
}

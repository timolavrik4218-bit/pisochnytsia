// З’єднання: зварювання, мотузки, пружини, осі, нитки кульок.
import { snd } from '../audio/audio.js';
import * as THREE from 'three';
import { CANNON } from './cannon.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { world } from './world.js';
import { scene } from '../render/renderer.js';

export const links = [];

const lineMat = new THREE.LineBasicMaterial({ color: 0xefe6cf });

const springMat = new THREE.LineBasicMaterial({ color: 0xf4c430 });

world.addEventListener('preStep', () => {
  for (const l of links) {
    if (l.type === 'spring') l.c.applyForce();
    // Нерухомий кінець «засинає» й тримає, мов якір: будимо його, коли другий рушає.
    if (!l.B) continue;
    const a = l.c.bodyA,
      b = l.c.bodyB,
      sa = a.sleepState === 2;
    if (sa === (b.sleepState === 2)) continue;
    const up = sa ? b : a;
    if ((up.ent && up.ent === S.ctl) || up.velocity.lengthSquared() > 0.04) (sa ? a : b).wakeUp();
  }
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

// Наскільки тіло виступає від центра в напрямку (x, y, z).
export function extent(b, x, y, z) {
  b.updateAABB();
  const { lowerBound: l, upperBound: u } = b.aabb;
  return (Math.abs(x) * (u.x - l.x) + Math.abs(y) * (u.y - l.y) + Math.abs(z) * (u.z - l.z)) / 2;
}

// Кріплення тримає жорстко, а скріплені предмети одне в одного не впираються.
export function mkClamp(ba, bb) {
  const c = new CANNON.LockConstraint(ba, bb);
  c.collideConnected = false;
  return c;
}

const LED = [0xff7a1a, 0x2f8fff, 0x35c759].map((color) => new THREE.MeshBasicMaterial({ color })),
  ledOff = new THREE.MeshBasicMaterial({ color: 0x59606b }),
  steel = new THREE.MeshStandardMaterial({ color: 0x3a424d, metalness: 0.4, roughness: 0.5 }),
  boxG = new THREE.BoxGeometry(0.3, 0.12, 0.3),
  ledG = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14);

// Коробочка на стику; колір — кнопка пульта.
function clampBox(l) {
  const a = l.A.ent.parts[l.A.part].body,
    b = l.B.ent.parts[l.B.part].body,
    d = a.position.vsub(b.position),
    n = d.length() || 1,
    p = b.position.vadd(d.scale(Math.min(1, extent(b, d.x / n, d.y / n, d.z / n) / n)));
  const g = new THREE.Group();
  g.add(new THREE.Mesh(boxG, steel), new THREE.Mesh(ledG, ledOff));
  for (const m of g.children) m.raycast = () => {};
  l.at = a.pointToLocalFrame(p);
  scene.add(g);
  return g;
}

// Щокадру: нитки й коробочки йдуть за предметами.
export function linkVis() {
  for (const l of links) {
    if (l.box) {
      const a = l.A.ent.parts[l.A.part].body;
      l.box.position.copy(a.pointToWorldFrame(l.at));
      l.box.quaternion.copy(a.quaternion);
      l.box.children[1].material = LED[l.ch] || ledOff;
    }
    if (!l.line) continue;
    const a = l.A.ent.parts[l.A.part].body.position,
      bp = l.B ? l.B.ent.parts[l.B.part].body.position : l.anchor.position,
      ar = l.line.geometry.attributes.position.array;
    ar[0] = a.x;
    ar[1] = a.y - (l.type === 'balloon' ? 0.58 : 0);
    ar[2] = a.z;
    ar[3] = bp.x;
    ar[4] = bp.y;
    ar[5] = bp.z;
    l.line.geometry.attributes.position.needsUpdate = true;
  }
}

export function addLink(type, A, B, c, anchor) {
  let line = null;
  if (type !== 'weld' && type !== 'axle' && type !== 'clamp') {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    line = new THREE.Line(geo, type === 'spring' ? springMat : lineMat);
    line.frustumCulled = false;
    scene.add(line);
  }
  if (type !== 'spring') world.addConstraint(c);
  const l = { type, A, B, c, line, anchor };
  if (type === 'clamp') l.box = clampBox(l);
  links.push(l);
  return l;
}

export function removeLink(l) {
  if (l.type !== 'spring') world.removeConstraint(l.c);
  if (l.line) {
    scene.remove(l.line);
    l.line.geometry.dispose();
  }
  if (l.box) scene.remove(l.box);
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
  snd(type, { at: ba.position, vol: 0.8 });
  toast(type === 'weld' ? 'Зварено' : type === 'spring' ? 'З’єднано пружиною' : 'Зв’язано мотузкою');
}

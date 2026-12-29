// Прості предмети: бочки, батут, цеглини, скло, колесо, кульки.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { boomSnd, glassSnd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, boxEnt, cylBody, hist, mesh, mkEnt, removeEnt } from './core.js';
import { UP } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';

export const barrelVis = (x) =>
  mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 20), [x ? MT.xbarrel : MT.barrel, MT.cap, MT.cap]);

export function barrel(p, explosive) {
  const e = mkEnt(explosive ? 'Вибухова бочка' : 'Бочка', { explosive, power: 1.3 });
  const b = cylBody(0.45, 1.1, 15);
  b.position.set(p.x, p.y + 0.57, p.z);
  addPart(e, barrelVis(explosive), b);
  if (explosive) {
    e.use = () => {
      e.boomT = 0.05;
    };
    b.addEventListener('collide', (ev) => {
      const v =
        ev.contact && ev.contact.getImpactVelocityAlongNormal
          ? Math.abs(ev.contact.getImpactVelocityAlongNormal())
          : 0;
      if (v > 11 && !e.boomT) e.boomT = 0.05;
    });
  }
  return e;
}

export function trampVis() {
  const g = new THREE.Group();
  const fr = mesh(new THREE.BoxGeometry(3, 0.18, 3), MT.metal);
  g.add(fr);
  const nt = mesh(new THREE.BoxGeometry(2.7, 0.04, 2.7), MT.net);
  nt.position.y = 0.11;
  g.add(nt);
  for (const [x, z] of [
    [1.3, 1.3],
    [-1.3, 1.3],
    [1.3, -1.3],
    [-1.3, -1.3],
  ]) {
    const l = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), MT.metal);
    l.position.set(x, -0.25, z);
    g.add(l);
  }
  return g;
}

export function trampoline(p) {
  const e = mkEnt('Батут');
  const b = new CANNON.Body({ mass: 40 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(1.5, 0.12, 1.5)));
  for (const [x, z] of [
    [1.3, 1.3],
    [-1.3, 1.3],
    [1.3, -1.3],
    [-1.3, -1.3],
  ])
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.06, 0.2, 0.06)), new CANNON.Vec3(x, -0.25, z));
  b.position.set(p.x, p.y + 0.46, p.z);
  b.tramp = true;
  addPart(e, trampVis(), b);
  return e;
}

export function wallVis() {
  const g = new THREE.Group();
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const m = mesh(new THREE.BoxGeometry(1, 0.5, 0.5), MT.brick1);
      m.position.set((c - 1) * 1.02 + (r % 2 ? 0.5 : 0), r * 0.51, 0);
      g.add(m);
    }
  return g;
}

export function brick(p) {
  return boxEnt('Цеглина', [1, 0.5, 0.5], { x: p.x, y: p.y, z: p.z }, MT.brick1, 4);
}

export function brickWall(p) {
  S.curGrp = ++S.grpN;
  const rx = Math.cos(S.yaw),
    rz = -Math.sin(S.yaw),
    q = new CANNON.Quaternion();
  q.setFromAxisAngle(UP, S.yaw);
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++) {
      const o = (c - 2) * 1.02 + (r % 2 ? 0.5 : 0);
      const e = brick(new CANNON.Vec3(p.x + rx * o, p.y + 0.26 + r * 0.51, p.z + rz * o));
      e.sid = 'brick';
      e.parts[0].body.quaternion.copy(q);
      e.parts[0].body.sleep();
    }
  S.curGrp = 0;
  toast('Цегляна стіна');
  return {};
}

export function glassVis() {
  return mesh(new THREE.BoxGeometry(2, 1.6, 0.08), MT.glass2);
}

export function glassPane(p) {
  const e = mkEnt('Скло', { glass: true });
  const b = new CANNON.Body({ mass: 6 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(1, 0.8, 0.04)));
  b.position.set(p.x, p.y + 0.82, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  const m = glassVis();
  addPart(e, m, b);
  m.castShadow = false;
  b.addEventListener('collide', (ev) => {
    if (ev.contact && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 5) e.shatter = true;
  });
  return e;
}

export function shatterEnt(e) {
  const b = e.parts[0].body,
    pos = b.position.clone(),
    q = b.quaternion.clone(),
    v = b.velocity.clone();
  removeEnt(e);
  glassSnd(0.35);
  for (let i = 0; i < 12; i++) {
    const w = 0.2 + Math.random() * 0.3,
      h = 0.2 + Math.random() * 0.3,
      lp = new CANNON.Vec3((Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 1.4, 0),
      wp = pos.vadd(q.vmult(lp));
    const s = mkEnt('Уламок скла', { life: 8 });
    hist.pop();
    const sb = new CANNON.Body({ mass: 0.4 });
    sb.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, 0.04)));
    sb.position.copy(wp);
    sb.quaternion.copy(q);
    sb.velocity.set(
      v.x + (Math.random() - 0.5) * 4,
      v.y + Math.random() * 3,
      v.z + (Math.random() - 0.5) * 4,
    );
    sb.angularVelocity.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    const m = mesh(new THREE.BoxGeometry(w, h, 0.08), MT.glass2);
    addPart(s, m, sb);
    m.castShadow = false;
    s.tick = (dt) => {
      s.life -= dt;
      if (s.life <= 0) s.gone = true;
    };
  }
}

export function wheelVis() {
  const g = new THREE.Group();
  const t = mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.3, 24), [MT.tire, MT.metal, MT.metal]);
  t.rotation.z = Math.PI / 2;
  g.add(t);
  return g;
}

export function wheel(p) {
  const e = mkEnt('Колесо');
  const b = new CANNON.Body({ mass: 10 });
  const q = new CANNON.Quaternion();
  q.setFromAxisAngle(UP, Math.PI / 2);
  b.addShape(new CANNON.Cylinder(0.6, 0.6, 0.3, 16), new CANNON.Vec3(), q);
  b.position.set(p.x, p.y + 0.62, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, wheelVis(), b);
  return e;
}

const BCOL = [0xe8483b, 0x2f7fd8, 0xf4c430, 0x2ecc71, 0xb05be0];

export function balloon(p, col) {
  const c = col ?? BCOL[(Math.random() * BCOL.length) | 0];
  const e = mkEnt('Повітряна кулька', { balloon: true, col: c });
  const g = new THREE.Group();
  const sp = mesh(new THREE.SphereGeometry(0.5, 20, 16), std({ color: c, roughness: 0.25, metalness: 0.1 }));
  sp.scale.y = 1.15;
  g.add(sp);
  const k = mesh(new THREE.ConeGeometry(0.08, 0.12, 8), std({ color: c }));
  k.position.y = -0.6;
  k.rotation.x = Math.PI;
  g.add(k);
  const b = new CANNON.Body({ mass: 0.4, linearDamping: 0.4, angularDamping: 0.6 });
  b.addShape(new CANNON.Sphere(0.5));
  b.position.set(p.x, p.y, p.z);
  addPart(e, g, b);
  e.use = () => {
    e.pop = true;
  };
  e.tick = (dt) => {
    b.velocity.y = Math.min(5, b.velocity.y + (170 / b.mass) * dt);
    b.wakeUp();
    if (b.position.y > 120) e.pop = true;
  };
  return e;
}

export function popEnt(e) {
  const b = e.parts[0].body,
    p = b.position.clone();
  removeEnt(e);
  for (let i = 0; i < 6; i++)
    puff(
      p.x + (Math.random() - 0.5) * 0.6,
      p.y + (Math.random() - 0.5) * 0.6,
      p.z + (Math.random() - 0.5) * 0.6,
      e.col || 0xffffff,
      0.12,
      0.35,
      0,
    );
  boomSnd(0.12);
}

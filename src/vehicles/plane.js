// Літак.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { addPart, mesh, mkEnt } from '../entities/core.js';
import { ground as landY, holdSlope } from '../world/terrain.js';
import { MC, UP, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { joy, keys } from '../ui/input.js';
import { control, exitCtl } from './control.js';

export function planeVis() {
  const g = new THREE.Group();
  const fus = mesh(new THREE.CylinderGeometry(0.25, 0.38, 4.2, 16), MT.paint2);
  fus.rotation.x = Math.PI / 2;
  g.add(fus);
  const nose = mesh(new THREE.ConeGeometry(0.38, 0.6, 16), MT.red);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.4;
  g.add(nose);
  const wing = mesh(new THREE.BoxGeometry(6.4, 0.08, 1.1), MT.paint2);
  wing.position.set(0, 0, -0.3);
  g.add(wing);
  for (const x of [-3.1, 3.1]) {
    const tp = mesh(new THREE.BoxGeometry(0.2, 0.1, 1.1), MT.red);
    tp.position.set(x, 0, -0.3);
    g.add(tp);
  }
  const tail = mesh(new THREE.BoxGeometry(2.2, 0.06, 0.6), MT.paint2);
  tail.position.set(0, 0.1, 1.85);
  g.add(tail);
  const fin = mesh(new THREE.BoxGeometry(0.06, 0.8, 0.7), MT.red);
  fin.position.set(0, 0.45, 1.9);
  g.add(fin);
  const cab = mesh(new THREE.SphereGeometry(0.32, 12, 8), MT.glass);
  cab.scale.set(1, 0.8, 1.6);
  cab.position.set(0, 0.35, -0.6);
  g.add(cab);
  const prop = new THREE.Group();
  prop.position.z = -2.72;
  for (let i = 0; i < 2; i++) {
    const bl = mesh(new THREE.BoxGeometry(0.12, 1.5, 0.04), MT.carbon);
    bl.rotation.z = (i * Math.PI) / 2;
    prop.add(bl);
  }
  g.add(prop);
  g.userData.prop = prop;
  for (const x of [-0.7, 0.7]) {
    const w = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12), MT.tire);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, -0.62, -0.6);
    g.add(w);
    const st = mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), MT.metal);
    st.position.set(x, -0.38, -0.6);
    g.add(st);
  }
  const tw = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10), MT.tire);
  tw.rotation.z = Math.PI / 2;
  tw.position.set(0, -0.42, 1.8);
  g.add(tw);
  return g;
}

export function plane(p) {
  const e = mkEnt('Літак', { vehicle: true, look: 0, gT: 0, th: 0, spd: 0, vs: 0, camDist: 11, camH: 3.2 });
  const g = planeVis(),
    prop = g.userData.prop;
  const b = new CANNON.Body({ mass: 250, material: MC, angularDamping: 0.5, linearDamping: 0.01 });
  b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.4, 0.4, 2.1)));
  b.addShape(new CANNON.Box(new CANNON.Vec3(3.2, 0.05, 0.55)), new CANNON.Vec3(0, 0, -0.3));
  for (const x of [-0.7, 0.7]) b.addShape(new CANNON.Sphere(0.2), new CANNON.Vec3(x, -0.62, -0.6));
  b.addShape(new CANNON.Sphere(0.12), new CANNON.Vec3(0, -0.42, 1.8));
  b.position.set(p.x, p.y + 0.84, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  b.isCar = e;
  const q = new THREE.Quaternion(),
    X = new THREE.Vector3(1, 0, 0),
    Y = new THREE.Vector3(0, 1, 0),
    Z = new THREE.Vector3(0, 0, 1),
    dq = new THREE.Quaternion(),
    fw = new THREE.Vector3(),
    rv = new THREE.Vector3();
  e.getYaw = () => {
    fw.set(0, 0, -1).applyQuaternion(
      new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w),
    );
    return Math.atan2(-fw.x, -fw.z);
  };
  e.use = () => {
    q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    e.spd = Math.hypot(b.velocity.x, b.velocity.z);
    e.vs = 0;
    e.th = 0;
    control(e);
  };
  e.ctlHint =
    'Літак: ▲ — більше газу, ▼ — менше. Джойстик униз — ніс угору, вгору — донизу, вбік — поворот. Розженися до 72 км/год, і він злетить.';
  e.engF = () => [55 + e.spd * 2.2 + e.th * 50, 0.06];
  e.modeText = () =>
    'Літак · ' +
    Math.round(e.spd * 3.6) +
    ' км/год · газ ' +
    Math.round(e.th * 100) +
    '% · висота ' +
    Math.max(0, b.position.y - landY(b.position.x, b.position.z) - 0.8).toFixed(0) +
    ' м';
  e.buttons = [['Вийти', () => exitCtl()]];
  b.addEventListener('collide', (ev) => {
    const c = ev.contact;
    if (c && Math.abs(c.getImpactVelocityAlongNormal()) > 14) {
      e.boom = true;
      e.power = 1.3;
    }
  });
  e.tick = (dt) => {
    prop.rotation.z += dt * (S.ctl === e ? 8 + e.th * 70 : 0);
    if (e.gT > 0) e.gT -= dt;
    if (S.ctl !== e) {
      if (e.gT > 0) holdSlope(b, -world.gravity.y, dt);
      return;
    }
    rv.set(1, 0, 0).applyQuaternion(q);
    const ground = e.gT > 0,
      lift = Math.min(1, e.spd / 20);
    const pr = -joy.y * 1.2 * (ground ? Math.min(1, e.spd / 14) : 1),
      rr = ground ? 0 : -joy.x * 1.9 + (Math.abs(joy.x) < 0.1 ? -rv.y * 1.2 : 0),
      yr = ground ? -joy.x * 0.9 * Math.min(1, e.spd / 4 + 0.3) : rv.y * 1.2;
    q.multiply(dq.setFromAxisAngle(X, pr * dt));
    q.multiply(dq.setFromAxisAngle(Z, rr * dt));
    q.premultiply(dq.setFromAxisAngle(Y, yr * dt));
    q.normalize();
    if (keys.up) e.th = Math.min(1, e.th + dt * 0.5);
    if (keys.dn) e.th = Math.max(0, e.th - dt * 0.5);
    fw.set(0, 0, -1).applyQuaternion(q);
    e.spd +=
      (e.th * 16 - e.spd * e.spd * 0.004 - fw.y * 9.8 - (ground ? e.spd * 0.08 + (e.th < 0.05 ? 2 : 0) : 0)) *
      dt;
    e.spd = Math.max(0, e.spd);
    const v = b.velocity;
    if (ground && lift < 1) {
      v.set(fw.x * e.spd, Math.min(v.y, 0), fw.z * e.spd);
      e.vs = 0;
    } else {
      e.vs = lift < 1 ? e.vs - 9.82 * (1 - lift) * dt : e.vs * 0.92;
      v.set(fw.x * e.spd, fw.y * e.spd + e.vs, fw.z * e.spd);
      v.y -= world.gravity.y * dt;
    }
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
  };
  return e;
}

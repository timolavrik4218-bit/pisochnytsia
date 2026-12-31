// Саморобні машини з коліс і осей.
import { snd } from '../audio/audio.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { toast } from '../core/dom.js';
import { addLink, links, mkHinge } from '../physics/links.js';
import { joy } from '../ui/input.js';
import { control, exitCtl } from './control.js';

export function makeAxle(A, XB) {
  let XA = A.X,
    lpA = A.lp,
    nA = A.n;
  if (XA.ent === XB.ent) {
    toast('Потрібні два різні предмети');
    return;
  }
  if (XA.ent.kind !== 'Колесо' && XB.ent.kind === 'Колесо') {
    const t = XA;
    XA = XB;
    XB = t;
    lpA = null;
    nA = null;
  }
  const ba = XA.ent.parts[XA.part].body,
    bb = XB.ent.parts[XB.part].body;
  let axW, pivW;
  if (XA.ent.kind === 'Колесо' || !lpA) {
    axW = ba.vectorToWorldFrame(new CANNON.Vec3(1, 0, 0));
    pivW = ba.position.clone();
  } else {
    axW = new CANNON.Vec3(nA.x, nA.y, nA.z);
    pivW = ba.pointToWorldFrame(lpA);
  }
  axW.normalize();
  const h = {
    pa: ba.pointToLocalFrame(pivW),
    aa: ba.vectorToLocalFrame(axW),
    pb: bb.pointToLocalFrame(pivW),
    ab: bb.vectorToLocalFrame(axW),
  };
  const l = addLink('axle', XA, XB, mkHinge(ba, bb, h), null);
  l.h = h;
  ba.wakeUp();
  bb.wakeUp();
  snd('axle', { vol: 0.8 });
  toast('Вісь готова. «Дія» на корпусі — сісти й керувати');
}

export function tryRig(e) {
  const la = links.find((l) => l.type === 'axle' && (l.A.ent === e || (l.B && l.B.ent === e)));
  if (!la) return false;
  return driveRig(la.B.ent === e ? e : la.B.ent);
}

function driveRig(ch) {
  const ls = links.filter((l) => l.type === 'axle' && l.B && l.B.ent === ch);
  if (!ls.length) {
    toast('До цього предмета не прикріплено коліс');
    return true;
  }
  const cb = ch.parts[0].body,
    w0 = ls[0].A.ent.parts[ls[0].A.part].body,
    a0 = w0.vectorToWorldFrame(ls[0].c.axisA);
  const r = new CANNON.Vec3(a0.x, 0, a0.z);
  if (r.length() < 0.1) r.set(1, 0, 0);
  r.normalize();
  ch.rigF = cb.vectorToLocalFrame(new CANNON.Vec3(0, 1, 0).cross(r));
  ch.rig = ls;
  ch.getYaw = () => {
    const w = cb.vectorToWorldFrame(ch.rigF);
    return Math.atan2(-w.x, -w.z);
  };
  ch.camDist = 8;
  ch.camH = 2.8;
  ch.ctlHint = 'Своя машина: джойстик — газ і кермо. Колеса з різних боків крутяться з різною швидкістю.';
  ch.engF = () => [40 + Math.hypot(cb.velocity.x, cb.velocity.z) * 5, 0.04];
  ch.modeText = () =>
    ch.kind + ' · ' + Math.round(Math.hypot(cb.velocity.x, cb.velocity.z) * 3.6) + ' км/год';
  ch.buttons = [
    ['Перевернути', () => flipRig(ch)],
    ['Вийти', () => exitCtl()],
  ];
  control(ch);
  return true;
}

function rigBodies(ch) {
  const st = new Set([ch.parts[0].body]);
  for (const l of ch.rig || []) if (links.includes(l)) st.add(l.A.ent.parts[l.A.part].body);
  return [...st];
}

function flipRig(ch) {
  const cb = ch.parts[0].body,
    up = cb.vectorToWorldFrame(new CANNON.Vec3(0, 1, 0)),
    q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(up.x, up.y, up.z).normalize(),
      new THREE.Vector3(0, 1, 0),
    ),
    c = cb.position.clone();
  for (const b of rigBodies(ch)) {
    const rr = new THREE.Vector3(b.position.x - c.x, b.position.y - c.y, b.position.z - c.z).applyQuaternion(
      q,
    );
    b.position.set(c.x + rr.x, c.y + rr.y + 1.5, c.z + rr.z);
    const bq = new THREE.Quaternion(
      b.quaternion.x,
      b.quaternion.y,
      b.quaternion.z,
      b.quaternion.w,
    ).premultiply(q);
    b.quaternion.set(bq.x, bq.y, bq.z, bq.w);
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    b.wakeUp();
  }
}

export function rigDrive(ch) {
  const cb = ch.parts[0].body,
    f = cb.vectorToWorldFrame(ch.rigF),
    up = new CANNON.Vec3(0, 1, 0),
    rt = f.cross(up),
    uf = up.cross(f),
    act = Math.abs(joy.y) + Math.abs(joy.x) > 0.05;
  let rm = ch.parts[0].mass || 40;
  for (const l of ch.rig) rm += l.A.ent.parts[l.A.part].mass || 0;
  const mf = Math.max(20, Math.min(200, (rm * 3) / Math.max(1, ch.rig.length))) / 60;
  for (const l of ch.rig) {
    if (!links.includes(l)) continue;
    const wb = l.A.ent.parts[l.A.part].body,
      ax = wb.vectorToWorldFrame(l.c.axisA),
      side = Math.sign(wb.position.vsub(cb.position).dot(rt)) || 1,
      sp = joy.y * 14 - joy.x * 10 * side,
      Rw = l.A.ent.kind === 'Колесо' ? 0.6 : 0.5;
    l.c.enableMotor();
    l.c.setMotorSpeed((sp / Rw) * uf.dot(ax));
    l.c.setMotorMaxForce(act ? mf : mf * 0.6);
    wb.wakeUp();
  }
  cb.wakeUp();
}

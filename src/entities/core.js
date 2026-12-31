// Реєстр предметів: створення, видалення, базові форми.
import { SET } from '../core/settings.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { hitSnd } from '../audio/audio.js';
import { walk } from '../game/walk.js';
import { MP, mpEmit } from '../multiplayer/room.js';
import { links, removeLink } from '../physics/links.js';
import { M0, MB, world } from '../physics/world.js';
import { scene } from '../render/renderer.js';
import { dropGrab } from '../tools/grab.js';
import { exitCtl } from '../vehicles/control.js';
import { rideY } from '../world/terrain.js';

export const ents = [];

export const pick = [];

export const hist = [];

export const hooks = [];

// Скільки предметів може стояти одночасно.
export const LIMITS = [160, 300, 500, 800];

export const maxEnts = () => (LIMITS.includes(SET.maxe) ? SET.maxe : 160);

export const mesh = (geo, m) => new THREE.Mesh(geo, m);

export function mkEnt(kind, o) {
  const e = Object.assign({ kind, parts: [], cons: [] }, o || {});
  if (S.curGrp) e.grp = S.curGrp;
  ents.push(e);
  hist.push(e);
  return e;
}

export function addPart(e, obj, body) {
  if (!body.material) body.material = M0;
  const idx = e.parts.length;
  body.position.y += rideY(body);
  obj.traverse((o) => {
    o.userData.ent = e;
    o.userData.part = idx;
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  obj.position.copy(body.position);
  obj.quaternion.copy(body.quaternion);
  scene.add(obj);
  body.ent = e;
  world.addBody(body);
  body.addEventListener('collide', hitSnd);
  e.parts.push({ mesh: obj, body, mass: body.mass, frozen: false });
  pick.push(obj);
  return body;
}

export function removeEnt(e) {
  if (!e || e.dead) return;
  e.dead = true;
  if (e.onGone) e.onGone();
  if (e.mid) {
    MP.byMid.delete(e.mid);
    if (MP.on && !MP.applying) mpEmit('del', { id: e.mid, w: e.shatter ? 1 : e.pop ? 2 : 0 });
  }
  for (const c of e.cons) world.removeConstraint(c);
  for (const p of e.parts) {
    scene.remove(p.mesh);
    world.removeBody(p.body);
    const i = pick.indexOf(p.mesh);
    if (i >= 0) pick.splice(i, 1);
  }
  const i = ents.indexOf(e);
  if (i >= 0) ents.splice(i, 1);
  for (const l of links.slice()) if (l.A.ent === e || (l.B && l.B.ent === e)) removeLink(l);
  if (S.grab && S.grab.ent === e) dropGrab();
  if (S.ctl === e) exitCtl();
}

export const V = (p) => new CANNON.Vec3(p.x, p.y, p.z);

export const boxBody = (s, mass) => {
  const b = new CANNON.Body({ mass });
  b.addShape(new CANNON.Box(new CANNON.Vec3(s[0] / 2, s[1] / 2, s[2] / 2)));
  return b;
};

export function boxEnt(kind, s, pos, m, mass) {
  const e = mkEnt(kind);
  const b = boxBody(s, mass);
  b.position.set(pos.x, pos.y, pos.z);
  addPart(e, mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), m), b);
  return e;
}

export function ballEnt(kind, r, pos, m, mass, bouncy) {
  const e = mkEnt(kind);
  const b = new CANNON.Body({ mass, material: bouncy ? MB : M0, linearDamping: 0.05, angularDamping: 0.1 });
  b.addShape(new CANNON.Sphere(r));
  b.position.set(pos.x, pos.y, pos.z);
  addPart(e, mesh(new THREE.SphereGeometry(r, 24, 16), m), b);
  return e;
}

export function cylBody(r, h, mass) {
  const b = new CANNON.Body({ mass });
  const q = new CANNON.Quaternion();
  q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
  b.addShape(new CANNON.Cylinder(r, r, h, 12), new CANNON.Vec3(), q);
  return b;
}

export function bodiesFor(fn) {
  for (const t of ents.slice()) {
    // Чужі предмети рухає їхній власник.
    if (t.dead || t.remote) continue;
    for (const pt of t.parts) {
      if (pt.frozen || pt.mass <= 0) continue;
      fn(pt.body, pt.mass, t);
    }
  }
  if (walk) fn(walk.b, 10, null);
}

// Гелікоптер із гаком.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { addPart, ents, mesh, mkEnt } from '../entities/core.js';
import { mpClaim } from '../multiplayer/room.js';
import { addLink, links, removeLink } from '../physics/links.js';
import { UP, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { joy, keys } from '../ui/input.js';
import { ground } from '../world/terrain.js';
import { control, exitCtl } from './control.js';

export function heliVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.SphereGeometry(1, 20, 14), MT.heli);
  bd.scale.set(0.95, 0.85, 1.5);
  g.add(bd);
  const gl = mesh(new THREE.SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), MT.glass);
  gl.rotation.x = -Math.PI / 2.4;
  gl.position.set(0, 0.05, -0.85);
  g.add(gl);
  const boom = mesh(new THREE.BoxGeometry(0.25, 0.25, 3), MT.heli);
  boom.position.set(0, 0.2, 2.6);
  g.add(boom);
  const fin = mesh(new THREE.BoxGeometry(0.06, 0.7, 0.5), MT.heli);
  fin.position.set(0, 0.55, 3.9);
  g.add(fin);
  const tr = new THREE.Group();
  tr.position.set(0.15, 0.4, 3.95);
  for (let i = 0; i < 2; i++) {
    const b = mesh(new THREE.BoxGeometry(0.03, 0.9, 0.1), MT.carbon);
    b.rotation.x = (i * Math.PI) / 2;
    tr.add(b);
  }
  g.add(tr);
  const mast = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.4, 8), MT.metal);
  mast.position.y = 0.95;
  g.add(mast);
  const rot = new THREE.Group();
  rot.position.y = 1.15;
  for (let i = 0; i < 2; i++) {
    const b = mesh(new THREE.BoxGeometry(7, 0.04, 0.25), MT.carbon);
    b.rotation.y = (i * Math.PI) / 2;
    rot.add(b);
  }
  g.add(rot);
  for (const x of [-0.7, 0.7]) {
    const sk = mesh(new THREE.BoxGeometry(0.08, 0.08, 2.4), MT.metal);
    sk.position.set(x, -1.05, 0);
    g.add(sk);
    for (const z of [-0.6, 0.6]) {
      const st = mesh(new THREE.BoxGeometry(0.05, 0.35, 0.05), MT.metal);
      st.position.set(x * 0.85, -0.88, z);
      g.add(st);
    }
  }
  g.userData.rot = rot;
  g.userData.tr = tr;
  return g;
}

export function heli(p) {
  const e = mkEnt('Гелікоптер', { on: false, yaw: S.yaw, camDist: 12, camH: 4 });
  const g = heliVis(),
    rot = g.userData.rot,
    tr = g.userData.tr;
  const b = new CANNON.Body({ mass: 300, angularDamping: 0.6 });
  b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.9, 0.75, 1.4)));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.15, 0.15, 1.5)), new CANNON.Vec3(0, 0.2, 2.6));
  for (const x of [-0.7, 0.7])
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.05, 0.05, 1.2)), new CANNON.Vec3(x, -1.05, 0));
  b.position.set(p.x, p.y + 1.12, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  let spin = 0;
  e.use = () => {
    e.on = true;
    const f = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1));
    e.yaw = Math.atan2(-f.x, -f.z);
    control(e);
  };
  e.ctlHint = 'Гелікоптер: джойстик — політ, свайп — поворот, ▲▼ — висота. «Гак» чіпляє предмет під тобою.';
  e.engF = () => [60 + spin * 1.5, 0.05];
  e.modeText = () =>
    'Гелікоптер · висота ' +
    Math.max(0, b.position.y - ground(b.position.x, b.position.z) - 1.1).toFixed(0) +
    ' м' +
    (e.hook && links.includes(e.hook) ? ' · з вантажем' : '') +
    (spin < 20 ? ' · розкручує гвинт' : '');
  e.buttons = [
    ['Гак', () => heliHook(e), true],
    [
      'Заглушити',
      () => {
        exitCtl();
        e.on = false;
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    spin += ((e.on ? 40 : 0) - spin) * Math.min(1, dt * 1.2);
    rot.rotation.y += spin * dt;
    tr.rotation.x += spin * dt * 1.5;
    if (!e.on || spin < 20 || e.remote) return;
    let jx = 0,
      jy = 0,
      v = 0;
    if (S.ctl === e) {
      jx = joy.x;
      jy = joy.y;
      v = (keys.up ? 1 : 0) - (keys.dn ? 1 : 0);
    }
    const s = Math.sin(e.yaw),
      c = Math.cos(e.yaw),
      tx = (-s * jy + c * jx) * 18,
      tz = (-c * jy - s * jx) * 18,
      ty = v * 8,
      bv = b.velocity;
    bv.x += (tx - bv.x) * 0.05;
    bv.z += (tz - bv.z) * 0.05;
    bv.y += (ty - bv.y) * 0.1 - world.gravity.y * dt;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-jy * 0.25, e.yaw, -jx * 0.25, 'YXZ'));
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
    const gy = ground(b.position.x, b.position.z);
    if (b.position.y - gy < 4 && Math.random() < 0.3)
      puff(
        b.position.x + (Math.random() - 0.5) * 5,
        gy + 0.2,
        b.position.z + (Math.random() - 0.5) * 5,
        0xcfc8b8,
        0.4,
        1,
        0.3,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6,
      );
  };
  return e;
}

function heliHook(e) {
  if (e.hook && links.includes(e.hook)) {
    removeLink(e.hook);
    e.hook = null;
    toast('Вантаж відчеплено');
    return;
  }
  const b = e.parts[0].body;
  let best = null,
    bd = 22;
  for (const t of ents) {
    if (t === e) continue;
    t.parts.forEach((pt, i) => {
      if (pt.mass <= 0 || pt.frozen) return;
      const q = pt.body.position,
        dy = b.position.y - q.y,
        dh = Math.hypot(q.x - b.position.x, q.z - b.position.z),
        d = Math.hypot(dh, dy);
      if (dy > 0.5 && dh < 5 && d < bd) {
        bd = d;
        best = { ent: t, part: i };
      }
    });
  }
  if (!best) {
    toast('Під гелікоптером немає що чіпляти (до 20 м)');
    return;
  }
  mpClaim(best.ent, true);
  const tb = best.ent.parts[best.part].body;
  e.hook = addLink(
    'rope',
    { ent: e, part: 0 },
    best,
    new CANNON.DistanceConstraint(b, tb, Math.max(3, bd)),
    null,
  );
  tb.wakeUp();
  toast('Зачеплено: ' + best.ent.kind);
}

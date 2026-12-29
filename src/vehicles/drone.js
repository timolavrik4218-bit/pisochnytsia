// Дрон.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { addPart, mesh, mkEnt } from '../entities/core.js';
import { bomb, rocket } from '../entities/explosives.js';
import { world } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { joy, keys } from '../ui/input.js';
import { control, exitCtl } from './control.js';

export function droneVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), MT.carbon));
  const top = mesh(new THREE.BoxGeometry(0.36, 0.08, 0.4), MT.orange);
  top.position.y = 0.13;
  g.add(top);
  const cm = mesh(
    new THREE.SphereGeometry(0.08, 12, 8),
    std({ color: 0x111111, roughness: 0.2, metalness: 0.6 }),
  );
  cm.position.set(0, -0.08, -0.28);
  g.add(cm);
  const led = mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  led.position.set(0, 0.02, -0.31);
  g.add(led);
  g.userData.led = led;
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const arm = mesh(new THREE.BoxGeometry(1.35, 0.06, 0.08), MT.carbon);
    arm.rotation.y = a;
    g.add(arm);
  }
  g.userData.rot = [];
  for (const [x, z] of [
    [0.46, 0.46],
    [-0.46, 0.46],
    [0.46, -0.46],
    [-0.46, -0.46],
  ]) {
    const mo = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12), MT.orange);
    mo.position.set(x, 0.06, z);
    g.add(mo);
    const r = mesh(new THREE.BoxGeometry(0.6, 0.015, 0.07), MT.prop);
    r.position.set(x, 0.13, z);
    g.add(r);
    g.userData.rot.push(r);
  }
  return g;
}

export function drone(p) {
  const e = mkEnt('Дрон', { on: true, yaw: S.yaw, cd: 0, power: 0.8 });
  const g = droneVis(),
    led = g.userData.led,
    rot = g.userData.rot;
  const b = new CANNON.Body({ mass: 3, angularDamping: 0.5 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.7, 0.12, 0.7)));
  b.position.set(p.x, p.y + 1.2, p.z);
  addPart(e, g, b);
  e.use = () => control(e);
  e.ctlHint = 'Джойстик — політ, свайп — поворот, ▲▼ — висота.';
  e.engF = () => [150 + Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z) * 8, 0.025];
  e.buttons = [
    ['Бомба', () => dBomb(e), true],
    ['Ракета', () => dRock(e), true],
    [
      'Посадити',
      () => {
        exitCtl();
        e.on = false;
        toast('Дрон вимкнено');
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    if (e.cd > 0) e.cd -= dt;
    if (!e.on) {
      led.material.color.setHex(0x330000);
      return;
    }
    led.material.color.setHex(0xff3b30);
    for (const r of rot) r.rotation.y += dt * 45;
    if (e.remote) return;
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
      tx = (-s * jy + c * jx) * 12,
      tz = (-c * jy - s * jx) * 12,
      ty = v * 7,
      bv = b.velocity;
    bv.x += (tx - bv.x) * 0.08;
    bv.z += (tz - bv.z) * 0.08;
    bv.y += (ty - bv.y) * 0.12 - world.gravity.y * dt;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-jy * 0.3, e.yaw, -jx * 0.3, 'YXZ'));
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
    b.wakeUp();
  };
  return e;
}

function dBomb(e) {
  if (e.cd > 0) return;
  e.cd = 0.35;
  const b = e.parts[0].body,
    m = bomb(new CANNON.Vec3(b.position.x, b.position.y - 0.45, b.position.z), true);
  m.parts[0].body.velocity.copy(b.velocity);
}

function dRock(e) {
  if (e.cd > 0) return;
  e.cd = 0.45;
  const b = e.parts[0].body,
    s = Math.sin(e.yaw),
    c = Math.cos(e.yaw);
  const d = new THREE.Vector3(-s, Math.sin(S.dpitch + 0.15), -c).normalize();
  rocket(
    new THREE.Vector3(b.position.x + d.x * 1.8, b.position.y + d.y * 1.8, b.position.z + d.z * 1.8),
    d,
    true,
  );
}

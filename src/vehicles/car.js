// Машина.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { addPart, mesh, mkEnt } from '../entities/core.js';
import { MC, UP, world } from '../physics/world.js';
import { curEnv } from '../render/environment.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { joy } from '../ui/input.js';
import { control, exitCtl } from './control.js';
import { iceAt, snowAhead } from '../world/snow.js';
import { holdSlope } from '../world/terrain.js';

export function carVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.BoxGeometry(1.8, 0.55, 3.3), MT.paint);
  bd.position.y = 0.15;
  g.add(bd);
  const cab = mesh(new THREE.BoxGeometry(1.55, 0.5, 1.7), MT.glass);
  cab.position.set(0, 0.65, 0.15);
  g.add(cab);
  const roof = mesh(new THREE.BoxGeometry(1.6, 0.08, 1.5), MT.paint);
  roof.position.set(0, 0.94, 0.15);
  g.add(roof);
  for (const x of [-0.6, 0.6]) {
    const l = mesh(new THREE.BoxGeometry(0.35, 0.15, 0.05), MT.lamp);
    l.position.set(x, 0.22, -1.66);
    g.add(l);
    const t = mesh(new THREE.BoxGeometry(0.3, 0.12, 0.05), MT.tail);
    t.position.set(x, 0.25, 1.66);
    g.add(t);
  }
  for (const z of [-1.68, 1.68]) {
    const bp = mesh(new THREE.BoxGeometry(1.85, 0.18, 0.12), MT.metal);
    bp.position.set(0, -0.06, z);
    g.add(bp);
  }
  g.userData.wheels = [];
  for (const [x, z] of [
    [-0.88, -1.1],
    [0.88, -1.1],
    [-0.88, 1.1],
    [0.88, 1.1],
  ]) {
    const pv = new THREE.Group();
    pv.rotation.order = 'YXZ';
    pv.position.set(x, -0.15, z);
    const t = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 18), [MT.tire, MT.metal, MT.metal]);
    t.rotation.z = Math.PI / 2;
    pv.add(t);
    g.add(pv);
    g.userData.wheels.push(pv);
  }
  return g;
}

export function car(p) {
  const e = mkEnt('Машина', { vehicle: true, steer: 0, look: 0, gT: 0, cd: 0, camDist: 6.5, camH: 2.2 });
  const g = carVis(),
    W = g.userData.wheels;
  const b = new CANNON.Body({ mass: 150, material: MC, angularDamping: 0.4, linearDamping: 0.02 });
  b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.9, 0.28, 1.65)), new CANNON.Vec3(0, 0.15, 0));
  for (const pv of W)
    b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(pv.position.x, pv.position.y, pv.position.z));
  b.position.set(p.x, p.y + 0.6, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  b.isCar = e;
  {
    const sl = new Glow(0xfff2cc, curEnv.car, 32, 1, 0.55, 0.5);
    sl.position.set(0, 0.25, -1.6);
    sl.target.position.set(0, -0.6, -9);
    g.add(sl, sl.target);
    e.lamp = sl;
  }
  const F = () => b.quaternion.vmult(new CANNON.Vec3(0, 0, -1));
  e.getYaw = () => {
    const f = F();
    return Math.atan2(-f.x, -f.z);
  };
  e.use = () => control(e);
  e.engF = () => [45 + Math.hypot(b.velocity.x, b.velocity.z) * 4, 0.05];
  e.ctlHint = 'Джойстик: вгору — газ, вниз — гальмо й задній хід, вбік — кермо. Свайп — огляд.';
  e.buttons = [
    [
      'Нітро',
      () => {
        if (e.cd > 0) return;
        e.cd = 2;
        snd('nitro', { vol: 0.8 });
        const f = F();
        b.velocity.x += f.x * 12;
        b.velocity.z += f.z * 12;
        b.wakeUp();
        for (let i = 0; i < 10; i++)
          puff(
            b.position.x - f.x * 1.9 + (Math.random() - 0.5) * 0.6,
            b.position.y,
            b.position.z - f.z * 1.9 + (Math.random() - 0.5) * 0.6,
            0x66aaff,
            0.3,
            0.5,
            0.4,
          );
      },
      true,
    ],
    ['Сигнал', () => snd('horn', { vol: 0.8, gap: 250 })],
    [
      'Перевернути',
      () => {
        const y = e.getYaw();
        b.quaternion.setFromAxisAngle(UP, y);
        b.position.y += 1.2;
        b.angularVelocity.set(0, 0, 0);
        b.velocity.set(0, 0, 0);
        b.wakeUp();
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    if (e.cd > 0) e.cd -= dt;
    if (e.gT > 0) e.gT -= dt;
    const f = F(),
      rt = b.quaternion.vmult(new CANNON.Vec3(1, 0, 0)),
      v = b.velocity,
      fs = v.x * f.x + v.y * f.y + v.z * f.z;
    let th = 0,
      st = 0;
    if (S.ctl === e) {
      th = joy.y;
      st = joy.x;
    }
    e.steer += (st - e.steer) * Math.min(1, dt * 8);
    if (e.gT > 0) {
      const rev = th * fs < 0,
        a = th * (rev ? 26 : 13) * dt;
      if (Math.abs(fs) < 22 || rev) {
        v.x += f.x * a;
        v.z += f.z * a;
      }
      // На снігу й льоду заносить, у заметі вгрузає.
      const deep = snowAhead(b, 2),
        glaze = iceAt(b.position.x + rt.x * 0.75, b.position.z + rt.z * 0.75),
        grip = e.iceT > 0 ? 0.015 : glaze > 0 || deep > 0.02 ? 0.07 - 0.052 * glaze : 0.18,
        ss = v.x * rt.x + v.z * rt.z,
        bog = 1 - Math.min(0.8, deep * 1.1) * dt;
      if (e.iceT > 0) e.iceT -= dt;
      v.x = (v.x - rt.x * ss * grip) * bog;
      v.z = (v.z - rt.z * ss * grip) * bog;
      if (!th) {
        holdSlope(b, -world.gravity.y, dt);
        v.x *= 0.985;
        v.z *= 0.985;
      }
      const turn = -e.steer * 2.3 * (fs < -0.5 ? -1 : 1) * Math.min(1, Math.abs(fs) / 3);
      b.angularVelocity.y += (turn - b.angularVelocity.y) * 0.3;
      if (th || Math.abs(fs) > 0.2) b.wakeUp();
    }
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      w.rotation.x -= (fs * dt) / 0.4;
      if (i < 2) w.rotation.y = -e.steer * 0.45;
    }
  };
  return e;
}

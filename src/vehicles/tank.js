// Танк.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { addPart, hist, mesh, mkEnt } from '../entities/core.js';
import { bomb } from '../entities/explosives.js';
import { holdSlope } from '../world/terrain.js';
import { MC, UP, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { joy } from '../ui/input.js';
import { control, exitCtl } from './control.js';

export function tankVis() {
  const g = new THREE.Group();
  const hull = mesh(new THREE.BoxGeometry(2.3, 0.7, 3.5), MT.camo);
  hull.position.y = 0.1;
  g.add(hull);
  const fr = mesh(new THREE.BoxGeometry(2.3, 0.4, 0.6), MT.camo);
  fr.position.set(0, 0.05, -1.95);
  fr.rotation.x = -0.5;
  g.add(fr);
  for (const x of [-1.27, 1.27]) {
    const tr = mesh(new THREE.BoxGeometry(0.42, 0.78, 3.8), MT.tread);
    tr.position.set(x, -0.06, 0);
    g.add(tr);
  }
  const tur = new THREE.Group();
  tur.rotation.order = 'YXZ';
  tur.position.y = 0.72;
  tur.add(mesh(new THREE.BoxGeometry(1.5, 0.55, 1.8), MT.camo));
  const hatch = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 14), MT.camo);
  hatch.position.set(0.3, 0.33, 0.3);
  tur.add(hatch);
  const brl = new THREE.Group();
  brl.position.set(0, 0.05, -0.85);
  const tube = mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.3, 12), MT.iron);
  tube.rotation.x = -Math.PI / 2;
  tube.position.z = -1.15;
  brl.add(tube);
  const mz = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 12), MT.iron);
  mz.rotation.x = -Math.PI / 2;
  mz.position.z = -2.3;
  brl.add(mz);
  tur.add(brl);
  g.add(tur);
  g.userData.tur = tur;
  g.userData.brl = brl;
  return g;
}

export function tank(p) {
  const e = mkEnt('Танк', { vehicle: true, look: 0, gT: 0, cd: 0, camDist: 9, camH: 3.2, keepLook: true });
  const g = tankVis(),
    tur = g.userData.tur,
    brl = g.userData.brl;
  const b = new CANNON.Body({ mass: 400, material: MC, angularDamping: 0.6, linearDamping: 0.02 });
  b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(1.45, 0.45, 1.9)));
  b.position.set(p.x, p.y + 0.47, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  b.isCar = e;
  const F = () => b.quaternion.vmult(new CANNON.Vec3(0, 0, -1));
  e.getYaw = () => {
    const f = F();
    return Math.atan2(-f.x, -f.z);
  };
  e.use = () => control(e);
  e.ctlHint = 'Танк: джойстик — їзда й розворот на місці, свайп — башта й приціл, «Постріл» — снаряд.';
  e.engF = () => [32 + Math.hypot(b.velocity.x, b.velocity.z) * 5, 0.06];
  e.modeText = () =>
    'Танк · ' +
    Math.round(Math.hypot(b.velocity.x, b.velocity.z) * 3.6) +
    ' км/год' +
    (e.cd > 0 ? ' · заряджання' : ' · готовий');
  const fire = () => {
    if (e.cd > 0) return;
    e.cd = 1.2;
    brl.updateMatrixWorld(true);
    const m = brl.localToWorld(new THREE.Vector3(0, 0, -2.5)),
      o = brl.localToWorld(new THREE.Vector3(0, 0, 0)),
      d = m.clone().sub(o).normalize();
    const sh = bomb(new CANNON.Vec3(m.x, m.y, m.z), true);
    hist.pop();
    sh.kind = 'Снаряд';
    sh.armed = 0.05;
    sh.power = 1.1;
    sh.parts[0].body.velocity.set(d.x * 48, d.y * 48, d.z * 48);
    b.velocity.x -= d.x * 1.2;
    b.velocity.z -= d.z * 1.2;
    for (let i = 0; i < 12; i++)
      puff(
        m.x,
        m.y,
        m.z,
        i < 4 ? 0xffa040 : 0x8a8a8a,
        0.35,
        1,
        0.5,
        d.x * 5 + (Math.random() - 0.5) * 2,
        d.z * 5 + (Math.random() - 0.5) * 2,
      );
    snd('cannon', { at: m, vol: 1.2, far: 160, rate: 0.8, dull: true });
    S.shake = Math.max(S.shake, 0.3);
  };
  e.buttons = [
    ['Постріл', fire, true],
    [
      'Перевернути',
      () => {
        const y = e.getYaw();
        b.quaternion.setFromAxisAngle(UP, y);
        b.position.y += 1.5;
        b.angularVelocity.set(0, 0, 0);
        b.velocity.set(0, 0, 0);
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  // Поворот башти для інших гравців.
  e.aux = () => [Math.round(tur.rotation.y * 100) / 100, Math.round(brl.rotation.x * 100) / 100];
  e.setAux = (a) => {
    tur.rotation.y = a[0];
    brl.rotation.x = a[1] || 0;
  };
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
    if (e.gT > 0) {
      if (Math.abs(fs) < 11 || th * fs < 0) {
        v.x += f.x * th * 9 * dt;
        v.z += f.z * th * 9 * dt;
      }
      const ss = v.x * rt.x + v.z * rt.z;
      v.x -= rt.x * ss * 0.3;
      v.z -= rt.z * ss * 0.3;
      if (!th) {
        holdSlope(b, -world.gravity.y, dt);
        v.x *= 0.95;
        v.z *= 0.95;
      }
      b.angularVelocity.y += (-st * 1.3 - b.angularVelocity.y) * 0.3;
    }
    if (S.ctl === e) {
      tur.rotation.y = e.look || 0;
      brl.rotation.x = Math.max(-0.08, Math.min(0.45, 0.12 - S.dpitch * 0.6));
    }
  };
  return e;
}

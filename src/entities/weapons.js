// Турель, гармата, ракетна установка.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, ballEnt, ents, hist, mesh, mkEnt } from './core.js';
import { rocket } from './explosives.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';

export function turretVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.5, 16), MT.metal));
  const head = new THREE.Group();
  head.rotation.order = 'YXZ';
  head.position.y = 0.45;
  head.add(mesh(new THREE.BoxGeometry(0.5, 0.35, 0.55), MT.carbon));
  const gun = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 10), MT.iron);
  gun.rotation.x = Math.PI / 2;
  gun.position.z = -0.55;
  head.add(gun);
  const eye = mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
  eye.position.set(0, 0.1, -0.28);
  head.add(eye);
  g.add(head);
  g.userData.head = head;
  g.userData.eye = eye;
  return g;
}

export function bullet(pos, dir) {
  const e = mkEnt('Куля', { life: 3, nsid: 'bullet' });
  hist.pop();
  const b = new CANNON.Body({ mass: 1, linearDamping: 0.01 });
  b.addShape(new CANNON.Sphere(0.09));
  b.position.set(pos.x, pos.y, pos.z);
  b.velocity.set(dir.x * 42, dir.y * 42, dir.z * 42);
  addPart(e, mesh(new THREE.SphereGeometry(0.09, 8, 6), MT.iron), b);
  e.tick = (dt) => {
    e.life -= dt;
    if (e.life <= 0) e.gone = true;
  };
  return e;
}

export function turret(p) {
  const e = mkEnt('Турель', { on: true, cd: 0 });
  const g = turretVis(),
    head = g.userData.head,
    eye = g.userData.eye;
  const b = new CANNON.Body({ mass: 40 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.45, 0.25, 0.45)));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.25, 0.18, 0.28)), new CANNON.Vec3(0, 0.45, 0));
  b.position.set(p.x, p.y + 0.27, p.z);
  addPart(e, g, b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Турель увімкнено' : 'Турель вимкнено');
  };
  const hp = new THREE.Vector3(),
    tip = new THREE.Vector3();
  e.tick = (dt) => {
    eye.material.color.setHex(e.on ? 0x33ff66 : 0x552222);
    if (!e.on) return;
    if (e.cd > 0) e.cd -= dt;
    head.getWorldPosition(hp);
    let best = null,
      bd = 26;
    for (const t of ents) {
      if (t === e || t.dead || !(t.kind === 'Лялька' || t.slime || (t.kind === 'Дрон' && t.on))) continue;
      const q = t.parts[0].body.position,
        d = hp.distanceTo(q);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (!best) {
      head.rotation.y += dt * 0.6;
      head.rotation.x *= 0.95;
      return;
    }
    const dl = new THREE.Vector3(best.x - hp.x, best.y - hp.y, best.z - hp.z)
      .normalize()
      .applyQuaternion(g.quaternion.clone().invert());
    const ty = Math.atan2(-dl.x, -dl.z),
      df = ((((ty - head.rotation.y) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    head.rotation.y += df * Math.min(1, dt * 7);
    head.rotation.x = Math.asin(Math.max(-0.8, Math.min(0.8, dl.y)));
    if (e.cd <= 0 && Math.abs(df) < 0.12 && !e.remote) {
      e.cd = 0.45;
      head.updateMatrixWorld(true);
      head.localToWorld(tip.set(0, 0, -1.05));
      const d = tip.clone().sub(hp).normalize();
      bullet(tip, d);
      puff(tip.x, tip.y, tip.z, 0xffd060, 0.12, 0.12, 0);
      snd('gun', { at: tip, vol: 0.6, far: 70 });
    }
  };
  return e;
}

export function cannonVis() {
  const g = new THREE.Group();
  const base = mesh(new THREE.BoxGeometry(1, 0.3, 1.4), MT.plank);
  base.position.y = -0.35;
  g.add(base);
  for (const x of [-0.55, 0.55])
    for (const z of [-0.45, 0.45]) {
      const w = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 16), MT.plank);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, -0.4, z);
      g.add(w);
    }
  const br = new THREE.Group();
  br.position.set(0, 0, 0.1);
  br.rotation.x = 0.45;
  const tube = mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.6, 16), MT.iron);
  tube.rotation.x = -Math.PI / 2;
  tube.position.z = -0.5;
  br.add(tube);
  g.add(br);
  g.userData.br = br;
  return g;
}

export function cannon(p) {
  const e = mkEnt('Гармата', { cd: 0 });
  const g = cannonVis(),
    br = g.userData.br;
  const b = new CANNON.Body({ mass: 60 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 0.4, 0.7)));
  b.position.set(p.x, p.y + 0.66, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  e.use = () => {
    if (e.cd > 0) return;
    e.cd = 0.8;
    br.updateMatrixWorld(true);
    const m = br.localToWorld(new THREE.Vector3(0, 0, -1.4)),
      o = br.localToWorld(new THREE.Vector3(0, 0, 0)),
      d = m.clone().sub(o).normalize();
    const k = ballEnt('Ядро', 0.22, m, MT.iron, 15, false);
    hist.pop();
    k.life = 12;
    k.nsid = 'shot';
    k.tick = (dt) => {
      k.life -= dt;
      if (k.life <= 0) k.gone = true;
    };
    k.parts[0].body.velocity.set(d.x * 30, d.y * 30, d.z * 30);
    b.velocity.x -= d.x * 2;
    b.velocity.z -= d.z * 2;
    b.wakeUp();
    for (let i = 0; i < 10; i++)
      puff(
        m.x,
        m.y,
        m.z,
        i < 3 ? 0xffa040 : 0x999999,
        0.3,
        0.9,
        0.6,
        d.x * 4 + (Math.random() - 0.5),
        d.z * 4 + (Math.random() - 0.5),
      );
    snd('cannon', { at: m, vol: 1, far: 140, dull: true });
    S.shake = Math.max(S.shake, 0.15);
  };
  e.tick = (dt) => {
    if (e.cd > 0) e.cd -= dt;
  };
  return e;
}

export function salvoVis() {
  const g = new THREE.Group();
  const base = mesh(new THREE.BoxGeometry(1.4, 0.4, 1.4), MT.camo);
  base.position.y = -0.3;
  g.add(base);
  const rack = new THREE.Group();
  rack.rotation.x = 0.45;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) {
      const t = mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.6, 10), MT.iron);
      t.rotation.x = -Math.PI / 2;
      t.position.set((i - 1) * 0.3, 0.15 + j * 0.28, -0.2);
      rack.add(t);
    }
  g.add(rack);
  g.userData.rack = rack;
  return g;
}

export function salvo(p) {
  const e = mkEnt('Ракетна установка', { n: 0, t: 0 });
  const g = salvoVis(),
    rack = g.userData.rack;
  const b = new CANNON.Body({ mass: 80 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.7, 0.45, 0.8)));
  b.position.set(p.x, p.y + 0.52, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  e.use = () => {
    if (e.n > 0) return;
    e.n = 6;
    e.t = 0;
    toast('Залп!');
  };
  e.tick = (dt) => {
    if (e.n <= 0) return;
    e.t -= dt;
    if (e.t > 0) return;
    e.t = 0.22;
    const k = 6 - e.n;
    e.n--;
    rack.updateMatrixWorld(true);
    const i = k % 3,
      j = (k / 3) | 0,
      m = rack.localToWorld(new THREE.Vector3((i - 1) * 0.3, 0.15 + j * 0.28, -1.1)),
      o = rack.localToWorld(new THREE.Vector3((i - 1) * 0.3, 0.15 + j * 0.28, 0)),
      d = m.clone().sub(o).normalize();
    d.x += (Math.random() - 0.5) * 0.06;
    d.z += (Math.random() - 0.5) * 0.06;
    d.normalize();
    rocket(m.clone().addScaledVector(d, 0.9), d, true);
    puff(m.x, m.y, m.z, 0x999999, 0.4, 1, 0.5);
    snd('rocket', { at: m, vol: 0.8, far: 90, gap: 90 });
  };
  return e;
}

// Кеглі, мішень, футбольні ворота, очки.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { addPart, ballEnt, cylBody, ents, mesh, mkEnt } from './core.js';
import { FWC } from './explosives.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';

const pinVis = () => {
  const g = new THREE.Group();
  const pts = [
    [0, 0],
    [0.09, 0],
    [0.12, 0.13],
    [0.09, 0.34],
    [0.05, 0.44],
    [0.07, 0.54],
    [0.05, 0.62],
    [0, 0.64],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const m = mesh(new THREE.LatheGeometry(pts, 16), MT.pin);
  m.position.y = -0.32;
  g.add(m);
  return g;
};

export function pin(p) {
  const e = mkEnt('Кегля');
  const b = cylBody(0.1, 0.64, 1.5);
  b.position.set(p.x, p.y, p.z);
  addPart(e, pinVis(), b);
  return e;
}

export function bball(p) {
  return ballEnt('Куля для боулінгу', 0.3, { x: p.x, y: p.y, z: p.z }, MT.bball, 7, false);
}

export function bowlVis() {
  const g = new THREE.Group();
  for (const [x, z] of [
    [0, 0],
    [-0.17, -0.3],
    [0.17, -0.3],
    [-0.34, -0.6],
    [0, -0.6],
    [0.34, -0.6],
  ]) {
    const m = pinVis();
    m.position.set(x, 0.32, z);
    g.add(m);
  }
  const b = mesh(new THREE.SphereGeometry(0.3, 20, 14), MT.bball);
  b.position.set(0.5, 0.3, 0.6);
  g.add(b);
  return g;
}

export function bowling(p) {
  S.curGrp = ++S.grpN;
  const fx = -Math.sin(S.yaw),
    fz = -Math.cos(S.yaw),
    rx = Math.cos(S.yaw),
    rz = -Math.sin(S.yaw);
  for (let row = 0; row < 4; row++)
    for (let i = 0; i <= row; i++) {
      const o = (i - row / 2) * 0.32,
        d = 3 + row * 0.32;
      const e = pin(new CANNON.Vec3(p.x + fx * d + rx * o, p.y + 0.33, p.z + fz * d + rz * o));
      e.sid = 'pin';
      e.parts[0].body.sleep();
    }
  const b = bball(new CANNON.Vec3(p.x - fx * 1.5, p.y + 0.32, p.z - fz * 1.5));
  b.sid = 'bball';
  S.curGrp = 0;
  toast('Кеглі: схопи кулю Хапачем і кинь');
  return {};
}

export function targetVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 32), [MT.plank, MT.target, MT.target]);
  bd.rotation.x = Math.PI / 2;
  bd.position.y = 0.4;
  g.add(bd);
  for (const x of [-0.5, 0.5]) {
    const l = mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), MT.plank);
    l.position.set(x, -0.5, 0.12);
    l.rotation.x = -0.15;
    g.add(l);
  }
  return g;
}

export function addScore(n) {
  S.score += n;
  if (n > 0) snd('score', { vol: 0.35, gap: 160 });
  const el = $('#score');
  el.style.display = 'block';
  el.textContent = 'Очки: ' + S.score;
}

export function target(p) {
  const e = mkEnt('Мішень');
  const b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.9, 0.9, 0.06)), new CANNON.Vec3(0, 0.4, 0));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.6, 0.7, 0.1)), new CANNON.Vec3(0, -0.5, 0.12));
  b.position.set(p.x, p.y + 1.2, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  const g = targetVis();
  addPart(e, g, b);
  b.addEventListener('collide', (ev) => {
    const c = ev.contact;
    if (!c) return;
    const v = Math.abs(c.getImpactVelocityAlongNormal());
    if (v < 3) return;
    const r = c.bi === b ? c.ri : c.rj,
      lc = b.vectorToLocalFrame(r),
      rad = Math.hypot(lc.x, lc.y - 0.4);
    if (rad > 0.95) return;
    const pts = rad < 0.2 ? 50 : rad < 0.42 ? 25 : rad < 0.65 ? 10 : 5;
    addScore(pts);
    toast(pts === 50 ? 'В яблучко! +50' : '+' + pts);
    snd('full', { at: b.position, vol: 0.8 });
  });
  return e;
}

export function goalVis() {
  const g = new THREE.Group();
  for (const x of [-2.5, 2.5]) {
    const p = mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 10), MT.post);
    p.position.set(x, 1.15, 0);
    g.add(p);
  }
  const bar = mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.1, 10), MT.post);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 2.3;
  g.add(bar);
  const back = mesh(new THREE.PlaneGeometry(5, 2.3), MT.net);
  back.position.set(0, 1.15, -1.5);
  g.add(back);
  const top = mesh(new THREE.PlaneGeometry(5, 1.5), MT.net);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, 2.3, -0.75);
  g.add(top);
  for (const x of [-2.5, 2.5]) {
    const sd = mesh(new THREE.PlaneGeometry(1.5, 2.3), MT.net);
    sd.rotation.y = Math.PI / 2;
    sd.position.set(x, 1.15, -0.75);
    g.add(sd);
  }
  return g;
}

export function goal(p) {
  const e = mkEnt('Футбольні ворота', { cool: 0 });
  const g = goalVis();
  const b = new CANNON.Body({ mass: 0 });
  for (const x of [-2.5, 2.5]) {
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.08, 1.15, 0.08)), new CANNON.Vec3(x, 1.15, 0));
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.02, 1.15, 0.75)), new CANNON.Vec3(x, 1.15, -0.75));
  }
  b.addShape(new CANNON.Box(new CANNON.Vec3(2.55, 0.08, 0.08)), new CANNON.Vec3(0, 2.3, 0));
  b.addShape(new CANNON.Box(new CANNON.Vec3(2.5, 1.15, 0.02)), new CANNON.Vec3(0, 1.15, -1.5));
  b.addShape(new CANNON.Box(new CANNON.Vec3(2.5, 0.02, 0.75)), new CANNON.Vec3(0, 2.3, -0.75));
  b.position.set(p.x, p.y, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  g.traverse((o) => {
    if (o.isMesh && o.material === MT.net) o.castShadow = false;
  });
  e.tick = (dt) => {
    if (e.cool > 0) {
      e.cool -= dt;
      return;
    }
    for (const t of ents) {
      if (t.sid !== 'ball' && t.sid !== 'bigball') continue;
      const bb = t.parts[0].body,
        lp = b.pointToLocalFrame(bb.position);
      if (Math.abs(lp.x) < 2.4 && lp.y > 0 && lp.y < 2.2 && lp.z < -0.2 && lp.z > -1.45) {
        e.cool = 3;
        addScore(100);
        toast('ГОЛ! +100');
        snd('cheer', { vol: 0.9 });
        const c = b.pointToWorldFrame(new CANNON.Vec3(0, 2.6, -0.7));
        for (let i = 0; i < 40; i++) {
          const th = Math.random() * 6.28,
            ph = Math.random() * 3.14,
            sp = 5 + Math.random() * 3;
          puff(
            c.x,
            c.y,
            c.z,
            FWC[i % FWC.length],
            0.12,
            1.2,
            Math.cos(ph) * sp,
            Math.sin(ph) * Math.cos(th) * sp,
            Math.sin(ph) * Math.sin(th) * sp,
          );
        }
        const back = b.pointToWorldFrame(new CANNON.Vec3(0, 1.5, 9));
        setTimeout(() => {
          if (!t.dead) {
            bb.position.copy(back);
            bb.velocity.set(0, 0, 0);
            bb.angularVelocity.set(0, 0, 0);
            bb.wakeUp();
          }
        }, 1500);
        break;
      }
    }
  };
  return e;
}

// Курча, робот, собака, слайми.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, ents, hist, mesh, mkEnt, removeEnt } from './core.js';
import { addScore } from './sport.js';
import { walk } from '../game/walk.js';
import { holdSlope } from '../world/terrain.js';
import { MC, UP, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';

export function chickVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.SphereGeometry(0.22, 16, 12), MT.white);
  bd.scale.set(1, 0.9, 1.25);
  g.add(bd);
  const hd = mesh(new THREE.SphereGeometry(0.12, 12, 10), MT.white);
  hd.position.set(0, 0.22, -0.2);
  g.add(hd);
  const cb = mesh(new THREE.BoxGeometry(0.04, 0.08, 0.1), MT.red);
  cb.position.set(0, 0.35, -0.2);
  g.add(cb);
  const bk = mesh(new THREE.ConeGeometry(0.04, 0.1, 8), MT.orange2);
  bk.rotation.x = -Math.PI / 2;
  bk.position.set(0, 0.21, -0.34);
  g.add(bk);
  for (const x of [-0.08, 0.08]) {
    const l = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), MT.orange2);
    l.position.set(x, -0.25, 0);
    g.add(l);
  }
  return g;
}

export function chicken(p) {
  const e = mkEnt('Курча');
  const b = new CANNON.Body({ mass: 0.8, linearDamping: 0.3 });
  b.addShape(new CANNON.Sphere(0.25));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.position.set(p.x, p.y + 0.36, p.z);
  addPart(e, chickVis(), b);
  let hop = Math.random();
  e.tick = (dt) => {
    hop -= dt;
    if (hop > 0 || Math.abs(b.velocity.y) > 0.6) return;
    hop = 0.7 + Math.random() * 1.6;
    let a = Math.random() * 6.28;
    const me = walk ? walk.b.position : cam.position,
      dx = b.position.x - me.x,
      dz = b.position.z - me.z;
    if (Math.hypot(dx, dz) < 4) a = Math.atan2(dz, dx) + (Math.random() - 0.5);
    const us = world.gravity.y <= 0 ? 1 : -1;
    b.velocity.set(Math.cos(a) * 2.2, 3.2 * us, Math.sin(a) * 2.2);
    b.quaternion.setFromAxisAngle(UP, Math.atan2(-Math.cos(a), -Math.sin(a)));
    b.wakeUp();
    if (Math.random() < 0.3) snd('chick', { at: b.position, vol: 0.4, far: 20 });
  };
  return e;
}

export function robotVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.BoxGeometry(0.6, 0.7, 0.4), MT.metal);
  bd.position.y = 0.1;
  g.add(bd);
  const hd = mesh(new THREE.BoxGeometry(0.46, 0.36, 0.4), MT.carbon);
  hd.position.y = 0.66;
  g.add(hd);
  for (const x of [-0.1, 0.1]) {
    const ey = mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), MT.cyan);
    ey.position.set(x, 0.68, -0.21);
    g.add(ey);
  }
  const an = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 6), MT.metal);
  an.position.y = 0.96;
  g.add(an);
  const lt = mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x34c759 }));
  lt.position.y = 1.1;
  g.add(lt);
  g.userData.lt = lt;
  for (const x of [-0.15, 0.15]) {
    const l = mesh(new THREE.BoxGeometry(0.16, 0.5, 0.2), MT.carbon);
    l.position.set(x, -0.5, 0);
    g.add(l);
  }
  return g;
}

export function robot(p) {
  const e = mkEnt('Робот', { follow: true });
  const g = robotVis(),
    lt = g.userData.lt;
  const b = new CANNON.Body({ mass: 30, material: MC, linearDamping: 0.05 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.75, 0.2)), new CANNON.Vec3(0, 0.0, 0));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.position.set(p.x, p.y + 0.77, p.z);
  addPart(e, g, b);
  e.use = () => {
    e.follow = !e.follow;
    toast(e.follow ? 'Робот іде за тобою' : 'Робот чекає тут');
  };
  e.tick = (dt) => {
    lt.material.color.setHex(e.follow ? 0x34c759 : 0xff9f0a);
    const me = walk ? walk.b.position : cam.position,
      dx = me.x - b.position.x,
      dz = me.z - b.position.z,
      d = Math.hypot(dx, dz),
      v = b.velocity;
    let tx = 0,
      tz = 0;
    if (e.follow && d > 3) {
      const s = Math.min(5, (d - 3) * 1.5);
      tx = (dx / d) * s;
      tz = (dz / d) * s;
    }
    v.x += (tx - v.x) * 0.15;
    v.z += (tz - v.z) * 0.15;
    holdSlope(b, -world.gravity.y, dt);
    if (d > 0.5) b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
  };
  return e;
}

const SL = [0, 0.45, 0.8, 1.3];

export function slimeVis(s) {
  s = s || 0.8;
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(s, s, s), MT.slime));
  g.add(mesh(new THREE.BoxGeometry(s * 0.5, s * 0.5, s * 0.5), MT.slimeCore));
  for (const x of [-0.2, 0.2]) {
    const ey = mesh(new THREE.BoxGeometry(s * 0.14, s * 0.14, 0.02), MT.black);
    ey.position.set(x * s, s * 0.12, -s / 2 - 0.011);
    g.add(ey);
  }
  const mo = mesh(new THREE.BoxGeometry(s * 0.3, s * 0.06, 0.02), MT.black);
  mo.position.set(0, -s * 0.12, -s / 2 - 0.011);
  g.add(mo);
  return g;
}

export function slime(p, lvl) {
  lvl = lvl || 3;
  const s = SL[lvl];
  const e = mkEnt('Слайм', { slime: true, lvl, hp: lvl * 2 });
  const g = slimeVis(s);
  const b = new CANNON.Body({ mass: lvl * lvl * 2, linearDamping: 0.1 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(s / 2, s / 2, s / 2)));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.position.set(p.x, p.y + s / 2 + 0.02, p.z);
  addPart(e, g, b);
  let hop = Math.random() * 1.5;
  b.addEventListener('collide', (ev) => {
    const c = ev.contact;
    if (!c) return;
    const v = Math.abs(c.getImpactVelocityAlongNormal()),
      o = ev.body;
    if (v > 7 && !(o.ent && o.ent.slime)) {
      e.hp -= v / 7;
      if (e.hp <= 0) e.split = true;
    }
  });
  e.tick = (dt) => {
    hop -= dt;
    g.scale.y += (1 - g.scale.y) * Math.min(1, dt * 8);
    if (hop > 0 || Math.abs(b.velocity.y) > 0.5) return;
    hop = 0.9 + (Math.random() * 1.2) / lvl;
    const tg = walk ? walk.b.position : cam.position;
    let dx = tg.x - b.position.x,
      dz = tg.z - b.position.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 45) {
      dx = Math.random() - 0.5;
      dz = Math.random() - 0.5;
    }
    const dd = Math.hypot(dx, dz) || 1,
      sp = 2.5 + (4 - lvl) * 0.8,
      us = world.gravity.y <= 0 ? 1 : -1;
    b.velocity.set((dx / dd) * sp, (4 + lvl * 0.5) * us, (dz / dd) * sp);
    b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
    g.scale.y = 0.65;
    b.wakeUp();
  };
  return e;
}

export function splitSlime(e) {
  const p = e.parts[0].body.position.clone(),
    l = e.lvl;
  removeEnt(e);
  for (let i = 0; i < 10; i++)
    puff(
      p.x,
      p.y,
      p.z,
      0x6be35a,
      0.12 + l * 0.05,
      0.6,
      1,
      (Math.random() - 0.5) * 4,
      (Math.random() - 0.5) * 4,
    );
  snd('slime', { at: p, vol: 0.9 });
  addScore(l * 5);
  if (l > 1)
    for (let k = 0; k < 2; k++) {
      const n = slime(new CANNON.Vec3(p.x + (k ? 0.6 : -0.6), p.y - SL[l - 1] / 2, p.z), l - 1);
      hist.pop();
      n.ms = e.ms;
      n.nsid = 'slime' + (l - 1);
      n.parts[0].body.velocity.set(k ? 3 : -3, 4, 0);
    }
}

export function dogVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.BoxGeometry(0.34, 0.32, 0.75), MT.fur);
  g.add(bd);
  const hd = mesh(new THREE.BoxGeometry(0.3, 0.28, 0.3), MT.fur);
  hd.position.set(0, 0.22, -0.45);
  g.add(hd);
  const sn = mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), MT.furD);
  sn.position.set(0, 0.16, -0.66);
  g.add(sn);
  const ns = mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), MT.black);
  ns.position.set(0, 0.21, -0.745);
  g.add(ns);
  for (const x of [-0.1, 0.1]) {
    const ey = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), MT.black);
    ey.position.set(x, 0.28, -0.61);
    g.add(ey);
    const ear = mesh(new THREE.BoxGeometry(0.08, 0.14, 0.05), MT.furD);
    ear.position.set(x * 1.3, 0.38, -0.42);
    g.add(ear);
  }
  const legs = [];
  for (const [x, z] of [
    [-0.12, -0.28],
    [0.12, -0.28],
    [-0.12, 0.28],
    [0.12, 0.28],
  ]) {
    const l = mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), MT.furD);
    l.position.set(x, -0.28, z);
    g.add(l);
    legs.push(l);
  }
  const tl = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), MT.furD);
  tl.position.set(0, 0.12, 0.48);
  tl.rotation.x = -0.6;
  g.add(tl);
  g.userData.legs = legs;
  g.userData.tail = tl;
  return g;
}

export function dog(p) {
  const e = mkEnt('Собака', { chase: null });
  const g = dogVis(),
    legs = g.userData.legs,
    tl = g.userData.tail;
  const b = new CANNON.Body({ mass: 12, material: MC, linearDamping: 0.05 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.17, 0.3, 0.4)), new CANNON.Vec3(0, -0.12, 0));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.position.set(p.x, p.y + 0.44, p.z);
  addPart(e, g, b);
  let t = 0,
    bk = 0;
  e.use = () => {
    snd('dog', { at: b.position, vol: 0.8, gap: 250 });
    toast('Гав!');
  };
  e.tick = (dt) => {
    t += dt;
    bk -= dt;
    let tg = null,
      run = false;
    for (const o of ents) {
      if ((o.sid === 'ball' || o.sid === 'bigball') && !o.dead) {
        const ob = o.parts[0].body;
        if (ob.velocity.length() > 1.2 && ob.position.distanceTo(b.position) < 30) {
          tg = ob.position;
          run = true;
          if (e.chase !== o) {
            e.chase = o;
            if (bk <= 0) {
              snd('dog', { at: b.position, vol: 0.8, gap: 250 });
              bk = 2;
            }
          }
          break;
        }
      }
    }
    if (!tg) {
      e.chase = null;
      tg = walk ? walk.b.position : cam.position;
    }
    const dx = tg.x - b.position.x,
      dz = tg.z - b.position.z,
      d = Math.hypot(dx, dz) || 1,
      want = run ? 0.6 : 3,
      v = b.velocity;
    let tx = 0,
      tz = 0;
    if (d > want) {
      const sp = Math.min(run ? 8 : 5, (d - want) * 2);
      tx = (dx / d) * sp;
      tz = (dz / d) * sp;
    }
    v.x += (tx - v.x) * 0.15;
    v.z += (tz - v.z) * 0.15;
    holdSlope(b, -world.gravity.y, dt);
    const mv = Math.hypot(v.x, v.z);
    if (d > 0.3) b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
    legs.forEach(
      (l, i) =>
        (l.rotation.x =
          Math.sin(t * 14 + (i % 2 ? Math.PI : 0) * (i < 2 ? 1 : -1)) * Math.min(0.7, mv * 0.15)),
    );
    tl.rotation.y = Math.sin(t * 12) * 0.6;
  };
  return e;
}

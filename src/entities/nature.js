// Чорна діра, торнадо, басейн, лава.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, bodiesFor, mesh, mkEnt, removeEnt } from './core.js';
import { walk } from '../game/walk.js';
import { world } from '../physics/world.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { TX } from '../render/textures.js';
import { ground } from '../world/terrain.js';

export const attractors = [];

export function holePull(c, R, K, self, dt, eat) {
  attractors.push({ x: c.x, y: c.y, z: c.z, r: R, k: K });
  bodiesFor((bd, ms, t) => {
    if (t === self || (t && t.kind === 'Чорна діра')) return;
    if (t && t.dead) return;
    const q = bd.position,
      dx = c.x - q.x,
      dy = c.y - q.y,
      dz = c.z - q.z,
      d = Math.hypot(dx, dy, dz);
    if (d > R) return;
    if (eat && d < 1.0) {
      if (t) {
        removeEnt(t);
        for (let i = 0; i < 6; i++)
          puff(c.x, c.y, c.z, 0xb05be0, 0.2, 0.5, 0, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
      } else {
        walk.b.position.set(0, 2, 12);
        walk.b.velocity.set(0, 0, 0);
        toast('Тебе затягнула чорна діра!');
      }
      return;
    }
    const a = ((K / (d * d + 6) + K * 0.02 * (1 - d / R)) * dt) / d;
    bd.velocity.x += (dx - dz * 0.45) * a;
    bd.velocity.y += dy * a;
    bd.velocity.z += (dz + dx * 0.45) * a;
    bd.wakeUp();
  });
}

export function holeVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.6, 24, 16), MT.black));
  const r1 = mesh(new THREE.TorusGeometry(1.0, 0.12, 8, 40), MT.hole);
  r1.rotation.x = Math.PI / 2.3;
  g.add(r1);
  const r2 = mesh(new THREE.TorusGeometry(1.4, 0.05, 6, 40), MT.hole);
  r2.rotation.x = Math.PI / 2.1;
  g.add(r2);
  g.userData.rings = [r1, r2];
  return g;
}

export function blackHole(p) {
  const e = mkEnt('Чорна діра', { on: true });
  const g = holeVis(),
    rg = g.userData.rings;
  const b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Sphere(0.6));
  b.collisionFilterGroup = 0;
  b.collisionFilterMask = 0;
  b.position.set(p.x, p.y + 2.5, p.z);
  addPart(e, g, b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Чорна діра активна' : 'Чорна діра спить');
  };
  e.tick = (dt) => {
    rg[0].rotation.z += dt * 2;
    rg[1].rotation.z -= dt * 1.3;
    if (!e.on) return;
    holePull(b.position, 20, 220, e, dt, true);
    if (Math.random() < 0.5) {
      const a = Math.random() * 6.28,
        r = 3 + Math.random() * 4;
      puff(
        b.position.x + Math.cos(a) * r,
        b.position.y + (Math.random() - 0.5) * 2,
        b.position.z + Math.sin(a) * r,
        0x6a2a90,
        0.12,
        1.2,
        0,
      );
    }
  };
  return e;
}

export function tornadoVis() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x9aa3ad,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rs = [];
  for (let i = 0; i < 7; i++) {
    const r = 0.6 + i * 0.55;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.5, r, 2.2, 20, 1, true), mat);
    m.position.y = 1.1 + i * 2.1;
    g.add(m);
    rs.push(m);
  }
  g.userData.rs = rs;
  return g;
}

export function tornado(p) {
  const e = mkEnt('Торнадо', { on: true });
  const g = tornadoVis(),
    rs = g.userData.rs;
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.addShape(new CANNON.Sphere(0.5));
  b.collisionFilterGroup = 0;
  b.collisionFilterMask = 0;
  b.position.set(p.x, p.y, p.z);
  addPart(e, g, b);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  rs.forEach((m, i) => {
    if (i > 1) m.raycast = () => {};
  });
  let dir = Math.random() * 6.28;
  const home = { x: p.x, z: p.z },
    y0 = p.y - ground(p.x, p.z);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Торнадо закрутилося' : 'Торнадо стихло');
  };
  e.tick = (dt) => {
    rs.forEach((m, i) => (m.rotation.y += dt * (3 + i * 0.5)));
    if (!e.on) {
      b.velocity.set(0, 0, 0);
      return;
    }
    dir += (Math.random() - 0.5) * dt * 2;
    const hx = home.x - b.position.x,
      hz = home.z - b.position.z;
    if (Math.hypot(hx, hz) > 22) dir = Math.atan2(hz, hx);
    b.velocity.set(Math.cos(dir) * 3, 0, Math.sin(dir) * 3);
    b.position.y = y0 + ground(b.position.x, b.position.z);
    const c = b.position,
      lift = -world.gravity.y + 11;
    bodiesFor((bd, ms, t) => {
      if (t === e) return;
      const dx = bd.position.x - c.x,
        dz = bd.position.z - c.z,
        h = bd.position.y - c.y,
        d = Math.hypot(dx, dz) || 0.01,
        R = 3 + Math.max(0, h) * 0.35;
      if (d > R + 4 || h < -1 || h > 22) return;
      const k = Math.max(0, 1 - d / (R + 4)),
        f = Math.min(1, 25 / Math.max(ms, 5)) * k * dt;
      bd.velocity.x += ((-dz / d) * 26 - (h < 15 ? (dx / d) * 8 : (-dx / d) * 12)) * f;
      bd.velocity.z += ((dx / d) * 26 - (h < 15 ? (dz / d) * 8 : (-dz / d) * 12)) * f;
      if (h < 15) bd.velocity.y += lift * f;
      bd.wakeUp();
    });
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * 6.28,
        hh = Math.random() * 14,
        r = 0.8 + hh * 0.35;
      puff(
        c.x + Math.cos(a) * r,
        c.y + hh,
        c.z + Math.sin(a) * r,
        0x8a8f96,
        0.25,
        0.9,
        3,
        -Math.sin(a) * 6,
        Math.cos(a) * 6,
      );
    }
  };
  return e;
}

export function poolVis() {
  const g = new THREE.Group(),
    W = 8,
    H = 1.8,
    T = 0.3;
  for (const [w, d, x, z] of [
    [W, T, 0, (W - T) / 2],
    [W, T, 0, -(W - T) / 2],
    [T, W - 2 * T, (W - T) / 2, 0],
    [T, W - 2 * T, -(W - T) / 2, 0],
  ]) {
    const m = mesh(new THREE.BoxGeometry(w, H, d), MT.concrete);
    m.position.set(x, 0, z);
    g.add(m);
  }
  const wt = mesh(new THREE.BoxGeometry(W - 2 * T, H * 0.88, W - 2 * T), MT.water);
  wt.position.y = -H * 0.06;
  wt.raycast = () => {};
  g.add(wt);
  g.userData.wt = wt;
  return g;
}

export function pool(p) {
  const e = mkEnt('Басейн');
  const g = poolVis();
  const b = new CANNON.Body({ mass: 0 }),
    W = 8,
    H = 1.8,
    T = 0.3;
  for (const [w, d, x, z] of [
    [W, T, 0, (W - T) / 2],
    [W, T, 0, -(W - T) / 2],
    [T, W - 2 * T, (W - T) / 2, 0],
    [T, W - 2 * T, -(W - T) / 2, 0],
  ])
    b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, H / 2, d / 2)), new CANNON.Vec3(x, 0, z));
  // На схилі басейн стоїть рівно на найвищому місці, а під ним бетонна основа.
  const under = (fn, from) => {
    let y = from;
    for (let i = -4; i <= 4; i += 2) for (let j = -4; j <= 4; j += 2) y = fn(y, ground(b.position.x + i, b.position.z + j));
    return y;
  };
  b.position.set(p.x, 0, p.z);
  b.position.y = (p.y - ground(p.x, p.z) < 1 ? under(Math.max, p.y) : p.y) + 0.9;
  addPart(e, g, b);
  let base = null,
    at = '';
  const footing = () => {
    const key = b.position.toString();
    if (key === at) return;
    at = key;
    if (base) {
      g.remove(base.m);
      base.m.geometry.dispose();
      b.removeShape(base.s);
      base = null;
    }
    const top = b.position.y - 0.9,
      deep = top - under(Math.min, 1e9);
    if (deep < 0.05 || top - under(Math.max, 0) > 1) return;
    const m = mesh(new THREE.BoxGeometry(W, deep, W), MT.concrete),
      s = new CANNON.Box(new CANNON.Vec3(W / 2, deep / 2, W / 2));
    m.position.y = -0.9 - deep / 2;
    m.userData.ent = e;
    m.userData.part = 0;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    b.addShape(s, new CANNON.Vec3(0, -0.9 - deep / 2, 0));
    base = { m, s };
  };
  g.userData.wt.castShadow = false;
  e.tick = (dt) => {
    footing();
    const c = b.position,
      top = c.y + 0.684,
      now = performance.now();
    bodiesFor((bd, ms, t) => {
      if (t === e) return;
      const q = bd.position;
      if (Math.abs(q.x - c.x) > 3.7 || Math.abs(q.z - c.z) > 3.7) return;
      const depth = top - q.y;
      if (depth < -0.3 || q.y < c.y - 1) return;
      const sub = Math.min(1, (depth + 0.3) / 0.8),
        dens = t ? (t.balloon ? 0.1 : ms < 3 ? 0.4 : ms < 25 ? 0.8 : 1.6) : 0.95;
      bd.velocity.y += ((-world.gravity.y * sub) / dens) * dt;
      const dr = Math.max(0, 1 - 2.2 * sub * dt);
      bd.velocity.x *= dr;
      bd.velocity.y *= dr;
      bd.velocity.z *= dr;
      bd.angularVelocity.scale(Math.max(0, 1 - 2 * sub * dt), bd.angularVelocity);
      bd.wakeUp();
      if (t && t.fire > 0) t.fire = 0;
      if (!t) walk.wet = now;
      if (now - (bd.wetAt || 0) > 500 && Math.abs(bd.velocity.y) > 2.5) {
        for (let i = 0; i < 8; i++)
          puff(q.x, top, q.z, 0xddeeff, 0.15, 0.6, 2.5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
        snd('splash', { at: q, vol: Math.min(1, Math.abs(bd.velocity.y) / 9), gap: 90 });
      }
      bd.wetAt = now;
    });
  };
  return e;
}

export function lavaVis() {
  const m = mesh(new THREE.CylinderGeometry(2, 2, 0.08, 32), MT.lava);
  return m;
}

export function lava(p) {
  const e = mkEnt('Лава');
  const m = lavaVis();
  const b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(1.7, 0.04, 1.7)));
  b.position.set(p.x, p.y + 0.05, p.z);
  b.lava = true;
  addPart(e, m, b);
  m.castShadow = false;
  const L = new Glow(0xff6a1a, 1.3, 9, 1.5);
  L.position.y = 0.8;
  m.add(L);
  e.m = m;
  e.L = L;
  e.tick = (dt) => {
    if (e.cooled) return;
    TX.lava.offset.x += dt * 0.02;
    TX.lava.offset.y += dt * 0.013;
    L.intensity = 1.1 + Math.random() * 0.4;
    if (Math.random() < 0.15) {
      const a = Math.random() * 6.28,
        r = Math.random() * 1.8;
      puff(
        b.position.x + Math.cos(a) * r,
        b.position.y + 0.1,
        b.position.z + Math.sin(a) * r,
        0x555555,
        0.2,
        1.4,
        1,
      );
    }
  };
  return e;
}

export function coolLava(e) {
  e.cooled = true;
  e.kind = 'Застигла лава';
  const b = e.parts[0].body;
  b.lava = false;
  e.m.material = MT.basalt;
  e.L.intensity = 0;
  for (let i = 0; i < 12; i++)
    puff(
      b.position.x + (Math.random() - 0.5) * 3,
      b.position.y + 0.2,
      b.position.z + (Math.random() - 0.5) * 3,
      0xeeeeee,
      0.3,
      1.5,
      2,
    );
  snd('fizz', { at: b.position, vol: 1 });
  toast('Лава застигла в камінь');
}

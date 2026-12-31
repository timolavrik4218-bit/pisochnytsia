// Пальне для джетпака: каністра й заправка.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addFuel, jetFuel, jetMode } from '../game/jetpack.js';
import { addPart, boxBody, ents, mesh, mkEnt } from './core.js';
import { UP } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { scene } from '../render/renderer.js';

const RED = std({ color: 0xc8321f, roughness: 0.45, metalness: 0.25 }),
  WHITE = std({ color: 0xe9ecef, roughness: 0.5, metalness: 0.2 }),
  BLACK = std({ color: 0x20242a, roughness: 0.7 }),
  FUEL = new THREE.MeshBasicMaterial({ color: 0xffb52e }),
  LIGHT = new THREE.MeshBasicMaterial({ color: 0x6dff8a });

const at = (o, x, y, z) => {
  o.position.set(x, y, z);
  return o;
};

const box = (w, h, d, m, x, y, z) => at(mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z);

export function canisterVis() {
  const g = new THREE.Group();
  g.add(box(0.46, 0.56, 0.2, RED, 0, -0.04, 0));
  for (const s of [-1, 1])
    for (const k of [-1, 1]) {
      const r = box(0.05, 0.5, 0.03, RED, k * 0.09, -0.04, s * 0.105);
      r.rotation.z = k * 0.55;
      g.add(r);
    }
  for (const x of [-0.12, -0.02, 0.08]) g.add(box(0.03, 0.07, 0.03, RED, x, 0.27, 0));
  g.add(box(0.26, 0.035, 0.12, RED, -0.02, 0.315, 0));
  const cap = at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 12), BLACK), 0.17, 0.28, 0);
  cap.rotation.z = -0.5;
  g.add(cap);
  // Віконце показує, скільки пального лишилося.
  g.add(box(0.012, 0.42, 0.07, BLACK, 0.231, -0.05, 0));
  const lvl = box(0.014, 0.4, 0.045, FUEL, 0.234, -0.05, 0);
  lvl.userData.noPaint = true;
  g.add(lvl);
  g.userData.lvl = lvl;
  return g;
}

// Каністра вміщує повний бак.
export function canister(p) {
  const e = mkEnt('Каністра', { explosive: true, power: 0.8, fuel: 100 }),
    g = canisterVis(),
    b = boxBody([0.46, 0.66, 0.2], 12);
  b.position.set(p.x, p.y + 0.34, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  e.show = () => {
    const k = Math.max(0.001, e.fuel / 100);
    g.userData.lvl.scale.y = k;
    g.userData.lvl.position.y = -0.05 - 0.2 * (1 - k);
    e.explosive = e.fuel > 1; // порожня не вибухає
  };
  e.use = () => {
    if (jetMode() === 2) return toast('Паливо джетпака й так безкінечне. Змінити можна в меню «Фізика»');
    if (e.fuel < 0.5) return toast('Каністра порожня. Постав її біля «Заправки»');
    if (jetFuel() > 99.5) return toast('Бак джетпака повний. У каністрі ' + Math.round(e.fuel) + '%');
    e.fuel -= addFuel(e.fuel);
    e.show();
    snd('pour', { vol: 0.7 });
    toast('У баку ' + Math.round(jetFuel()) + '%, у каністрі лишилося ' + Math.round(e.fuel) + '%');
  };
  e.keep = true;
  e.aux = () => [Math.round(e.fuel)];
  e.setAux = (a) => {
    if (!Array.isArray(a) || !Number.isFinite(a[0])) return;
    e.fuel = Math.max(0, Math.min(100, a[0]));
    e.show();
  };
  return e;
}

export function pumpVis() {
  const g = new THREE.Group();
  g.add(box(1.1, 0.16, 0.8, BLACK, 0, -1, 0), box(0.86, 1.5, 0.55, RED, 0, -0.17, 0), box(0.88, 0.5, 0.57, WHITE, 0, 0.35, 0));
  g.add(box(1, 0.26, 0.66, WHITE, 0, 0.93, 0), box(0.12, 0.3, 0.4, WHITE, -0.34, 0.7, 0), box(0.12, 0.3, 0.4, WHITE, 0.34, 0.7, 0));
  for (const s of [-1, 1]) g.add(box(0.56, 0.24, 0.02, BLACK, 0, 0.38, s * 0.29), box(0.4, 0.07, 0.02, FUEL, 0, 0.38, s * 0.297));
  const lamp = box(0.7, 0.08, 0.68, LIGHT.clone(), 0, 0.93, 0);
  lamp.userData.noPaint = true;
  g.add(lamp);
  g.userData.lamp = lamp;
  g.add(box(0.1, 0.34, 0.14, BLACK, 0.49, 0.05, 0), box(0.08, 0.08, 0.3, MT.metal, 0.5, 0.2, 0.12));
  return g;
}

const HOSE = 14;

export function pump(p) {
  const e = mkEnt('Заправка', { pump: true, on: true, explosive: true, power: 2 }),
    g = pumpVis(),
    b = boxBody([1.1, 2.12, 0.8], 260);
  b.position.set(p.x, p.y + 1.08, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  b.linearDamping = 0.2;
  addPart(e, g, b);
  // Шланг тягнеться до того, кого заправляють.
  const hose = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), BLACK, HOSE),
    m = new THREE.Matrix4();
  hose.visible = false;
  hose.frustumCulled = false;
  hose.raycast = () => {};
  scene.add(hose);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Заправка працює: стань поруч' : 'Заправку вимкнено');
  };
  e.tick = (dt) => {
    g.userData.lamp.material.color.setHex(e.on ? 0x6dff8a : 0xff4a3a);
    // Порожні каністри поруч теж наповнюються.
    if (e.on && !e.remote)
      for (const c of ents) {
        if (c.kind !== 'Каністра' || c.dead || c.remote || c.fuel >= 100) continue;
        const q = c.parts[0].body.position;
        if (q.distanceTo(b.position) > 2.6) continue;
        c.fuel = Math.min(100, c.fuel + 20 * dt);
        c.show();
        if (!(e.hoseT > 0)) {
          e.hoseT = 0.2;
          e.hoseTo = q;
        }
        if (c.fuel >= 100) toast('Каністра повна');
        break;
      }
    e.hoseT = Math.max(0, (e.hoseT || 0) - dt);
    hose.visible = e.hoseT > 0;
    if (!hose.visible) return;
    const a = b.pointToWorldFrame(new CANNON.Vec3(0.5, 0.15, 0)),
      z = e.hoseTo,
      sag = 0.25 + a.distanceTo(z) * 0.1;
    for (let i = 0; i < HOSE; i++) {
      const k = i / (HOSE - 1);
      hose.setMatrixAt(i, m.makeTranslation(a.x + (z.x - a.x) * k, a.y + (z.y - a.y) * k - Math.sin(k * Math.PI) * sag, a.z + (z.z - a.z) * k));
    }
    hose.instanceMatrix.needsUpdate = true;
  };
  e.onGone = () => {
    scene.remove(hose);
    hose.dispose();
  };
  return e;
}

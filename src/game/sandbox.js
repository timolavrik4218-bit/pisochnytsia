// Правила світу: опір повітря, бічне тяжіння, стрибка підлога, сліди, прибирання дрібних уламків, розмір предметів.
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { SET } from '../core/settings.js';
import { bodiesFor, ents, removeEnt } from '../entities/core.js';
import { FWC } from '../entities/explosives.js';
import { world } from '../physics/world.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { walk } from './walk.js';

const JUNK = /тріска|штахета|осколок|уламок|шкірка|^куля$|ядро|метеорит|тост|цукерка|спис|клубок|скибка|цеглина|сніжка|рибка/i;

const age = new WeakMap();

let t = 0,
  c = 0;

export function rulesTick(dt) {
  const k = (SET.drag || 0) / 100;
  if (k)
    bodiesFor((b, m, e) => {
      if (!e) return;
      b.velocity.scale(Math.max(0, 1 - k * 4 * dt), b.velocity);
      b.angularVelocity.scale(Math.max(0, 1 - k * 3 * dt), b.angularVelocity);
    });
  if (SET.trail) {
    t -= dt;
    if (t <= 0) {
      t = 0.05;
      let n = 0;
      bodiesFor((b, m, e) => {
        if (!e || n > 24 || b.velocity.length() < 4 || b.position.distanceTo(cam.position) > 60) return;
        n++;
        puff(b.position.x, b.position.y, b.position.z, FWC[(e.hue = e.hue ?? (Math.random() * FWC.length) | 0)], 0.16, 1.1);
      });
    }
  }
  if (!SET.clean) return;
  c += dt;
  if (c < 1) return;
  for (const e of ents.slice()) {
    if (e.remote || e.vehicle || e.ms || !(e.burnt || JUNK.test(e.kind))) continue;
    const a = (age.get(e) || 0) + c;
    age.set(e, a);
    if (a > 25) removeEnt(e);
  }
  c = 0;
}

// Після кроку фізики: підлога-батут підкидає все, що її торкнулося.
export function floorTick() {
  if (!SET.bfloor) return;
  const us = world.gravity.y <= 0 ? 1 : -1;
  for (const q of world.contacts) {
    const o = !q.bi.ent && q.bi.mass === 0 ? q.bj : !q.bj.ent && q.bj.mass === 0 ? q.bi : null;
    if (!o || o.type !== 1 || (o.ent && (o.ent.vehicle || o.ent.remote)) || o.velocity.y * us > 3) continue;
    o.velocity.y = (walk && o === walk.b ? 11 : 8.5) * us;
    if (walk && o === walk.b) walk.gT = 0;
    snd('spring', { at: o.position, vol: 0.4, gap: 120, far: 25 });
  }
}

/* Розмір */

export const canSize = (e) => e.parts.length === 1 && !e.cons.length && !e.vehicle && !e.block && !e.plant && !e.glass && e.parts[0].mass > 0 && !e.remote;

export const okSize = (k) => Number.isFinite(k) && k >= 0.2 && k <= 6;

// Збільшує чи зменшує предмет разом із тілом; вага росте з об’ємом.
export function setSize(e, k) {
  if (!okSize(k) || e.parts.length !== 1) return false;
  const p = e.parts[0],
    b = p.body,
    q = k / (e.scl || 1);
  if (Math.abs(q - 1) < 1e-4) return false;
  e.scl = k;
  p.mesh.scale.multiplyScalar(q);
  b.shapes.forEach((s, i) => {
    if (s instanceof CANNON.Sphere) s.radius *= q;
    else if (s instanceof CANNON.Box) {
      s.halfExtents.scale(q, s.halfExtents);
      s.updateConvexPolyhedronRepresentation();
    } else if (s.vertices) {
      for (const v of s.vertices) v.scale(q, v);
      s.worldVerticesNeedsUpdate = true;
      s.computeNormals();
    }
    if (s.uniqueEdges && s.computeEdges) s.computeEdges();
    s.updateBoundingSphereRadius();
    b.shapeOffsets[i].scale(q, b.shapeOffsets[i]);
  });
  p.mass = Math.max(0.05, p.mass * q * q * q);
  if (b.type === CANNON.Body.DYNAMIC) {
    b.mass = p.mass;
    b.updateMassProperties();
  }
  b.updateBoundingRadius();
  b.aabbNeedsUpdate = true;
  b.wakeUp();
  return true;
}

// Вибухи, крижаний вибух, ядерний спалах.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { boomSnd, snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { ents, removeEnt } from '../entities/core.js';
import { grenade } from '../entities/explosives.js';
import { setFire, setFrozen } from '../entities/modifiers.js';
import { glassHit } from '../entities/glass.js';
import { SET } from '../core/settings.js';
import { bump } from './progress.js';
import { walk } from './walk.js';
import { MP, mpEmit, r2 } from '../multiplayer/room.js';
import { blastBits } from '../render/debris.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { fx, puff, scG, scorches } from '../render/particles.js';
import { cam, scene } from '../render/renderer.js';
import { exitCtl } from '../vehicles/control.js';
import { forestBlast } from '../world/forest.js';
import { grassBlast } from '../world/grass.js';
import { drape, ground } from '../world/terrain.js';

export function explode(p, power) {
  power = power || 1;
  // Сила з меню. Цар-бомбу (понад 4) не міняємо, а чужий вибух уже помножив його власник.
  if (!MP.applying && power <= 4 && SET.boom > 0) power = Math.min(4, power * SET.boom);
  bump('boom');
  if (MP.on && !MP.applying) mpEmit('boom', { p: [r2(p.x), r2(p.y), r2(p.z)], w: power });
  const r = 6 * power;
  grassBlast(p, power);
  for (const e of ents.slice()) {
    if (e.dead) continue;
    let near = 1e9;
    for (const pt of e.parts) {
      const b = pt.body,
        d = b.position.distanceTo(p);
      near = Math.min(near, d);
      if (pt.frozen || pt.mass <= 0 || d >= r) continue;
      const k = 1 - d / r,
        dir = b.position.vsub(p);
      dir.y += 0.6;
      dir.normalize();
      const s = k * 22 * power;
      b.velocity.x += dir.x * s;
      b.velocity.y += dir.y * s;
      b.velocity.z += dir.z * s;
      b.angularVelocity.x += (Math.random() - 0.5) * 12 * k;
      b.angularVelocity.y += (Math.random() - 0.5) * 12 * k;
      b.angularVelocity.z += (Math.random() - 0.5) * 12 * k;
      b.wakeUp();
    }
    if (e.balloon && near < r) e.pop = true;
    if (e.explosive && !e.boomT && near < r * 0.8) e.boomT = 0.1 + Math.random() * 0.2;
    if (e.glass && near < r) glassHit(e, power * (1 - near / r) * 60);
    if (e.hurt && near < r * 0.9) e.hurt(power * (1 - near / r) * 10);
    if (e.slime && near < r * 0.7) e.split = true;
    if (!e.fire && !e.burnt && near < r * 0.45 && e.parts[0].mass > 0 && Math.random() < 0.3) setFire(e);
    if (e.fuse == null && (e.kind === 'Бомба' || e.dyn || e.nuke || e.grenade || e.cluster) && near < r * 0.6)
      e.fuse = 0.1 + Math.random() * 0.2;
    if (e.kind === 'Дрон' && e.on && near < r * 0.7) {
      e.on = false;
      if (S.ctl === e) exitCtl();
    }
  }
  forestBlast(p, power);
  blastBits(p, power);
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 1, depthWrite: false }),
  );
  m.position.set(p.x, p.y, p.z);
  scene.add(m);
  if (p.y - ground(p.x, p.z) < 2.5) {
    const sm = new THREE.Mesh(
      scG,
      new THREE.MeshBasicMaterial({
        color: 0x141414,
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    sm.rotation.x = -Math.PI / 2;
    sm.position.set(p.x, 0, p.z);
    sm.scale.setScalar(r * 0.32 * (0.8 + Math.random() * 0.4));
    drape(sm, 0.02);
    scene.add(sm);
    scorches.push({ m: sm, t: 0 });
    if (scorches.length > 25) {
      const o = scorches.shift();
      scene.remove(o.m);
      o.m.material.dispose();
      if (o.m.geometry.userData.own) o.m.geometry.dispose();
    }
  }
  const L = new Glow(0xffa040, 4, r * 5, 1);
  L.position.copy(m.position);
  scene.add(L);
  fx.push({ m, L, t: 0, r });
  for (let i = 0; i < 16; i++)
    puff(
      p.x + (Math.random() - 0.5) * r * 0.4,
      p.y + Math.random() * r * 0.25,
      p.z + (Math.random() - 0.5) * r * 0.4,
      i < 5 ? 0xff7a1a : 0x777777,
      0.5 + Math.random() * 0.8,
      1 + Math.random() * 1.4,
      1 + Math.random() * 2,
    );
  if (walk) {
    const d = walk.b.position.distanceTo(p);
    if (d < r) {
      const dir = walk.b.position.vsub(p);
      dir.y += 0.6;
      dir.normalize();
      const k = (1 - d / r) * 16 * power;
      walk.b.velocity.x += dir.x * k;
      walk.b.velocity.y += dir.y * k;
      walk.b.velocity.z += dir.z * k;
    }
  }
  const cd = cam.position.distanceTo(m.position);
  try {
    if (navigator.vibrate && cd < 45)
      navigator.vibrate(Math.round(Math.min(400, power * 120 * (1 - cd / 45))));
  } catch (e) {}
  S.shake = Math.max(S.shake, power * Math.max(0, 1 - cd / 45) * 0.6);
  boomSnd(p, power);
}

export function boomEnt(e) {
  const b = e.parts[0].body,
    p = b.position.clone();
  removeEnt(e);
  if (e.ice) {
    iceBlast(p);
    return;
  }
  explode(p, e.power || 1);
  if (e.nuke) nukeFX(p);
  if (e.cluster)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2,
        d = new THREE.Vector3(Math.cos(a) * 0.6, 0.9 + Math.random() * 0.4, Math.sin(a) * 0.6).normalize();
      const g = grenade(new THREE.Vector3(p.x + d.x * 0.5, p.y + 0.5, p.z + d.z * 0.5), d);
      g.fuse = 0.7 + Math.random() * 0.8;
      g.power = 0.8;
      g.kind = 'Касетний заряд';
      g.parts[0].mesh.children[0].material = MT.bomblet;
    }
}

export const iced = [];

function iceBlast(p) {
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * 6.28,
      r = Math.random() * 5;
    puff(
      p.x + Math.cos(a) * r,
      p.y + Math.random() * 2,
      p.z + Math.sin(a) * r,
      i % 2 ? 0xdff4ff : 0x9fdcff,
      0.3,
      1.2,
      0.4,
    );
  }
  snd('freeze', { at: p, vol: 1 });
  snd('glassBreak', { at: p, vol: 0.4 });
  let n = 0;
  for (const e of ents) {
    if (!e.parts.some((pt) => pt.body.position.distanceTo(p) < 6)) continue;
    if (e.fire > 0) e.fire = 0;
    for (const pt of e.parts)
      if (!pt.frozen && pt.mass > 0) {
        setFrozen(pt, true);
        iced.push({ pt, e, t: 6 });
        n++;
      }
  }
  if (walk && walk.b.position.distanceTo(p) < 6) {
    walk.frozenT = 3;
    toast('Тебе заморозило!');
    return;
  }
  toast(n ? 'Заморожено частин: ' + n : 'Нічого не заморозило');
}

export function nukeFX(p) {
  const f = $('#flash');
  f.style.transition = 'none';
  f.style.opacity = 0.9;
  requestAnimationFrame(() => {
    f.style.transition = 'opacity 1.6s';
    f.style.opacity = 0;
  });
  for (let i = 0; i < 22; i++)
    puff(
      p.x + (Math.random() - 0.5) * 1.5,
      p.y + i * 0.6,
      p.z + (Math.random() - 0.5) * 1.5,
      i % 3 ? 0x8a7a6a : 0xff8a3a,
      1.1,
      3 + Math.random(),
      2.6,
    );
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    puff(
      p.x + Math.cos(a) * 4,
      p.y + 13,
      p.z + Math.sin(a) * 4,
      i % 4 ? 0x9a8878 : 0xff9a4a,
      2.2,
      4,
      0.9,
      Math.cos(a) * 2,
      Math.sin(a) * 2,
    );
  }
  S.shake = Math.max(S.shake, 2.2);
  snd('nuke', { at: p, vol: 1.4, far: 900, late: 0.15, dull: true });
}

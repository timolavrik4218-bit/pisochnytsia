// Лазер і водомет.
import { hold } from '../audio/audio.js';
import { glassLaser } from '../entities/glass.js';
import * as THREE from 'three';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { hitAt } from '../core/raycast.js';
import { setFire } from '../entities/modifiers.js';
import { coolLava } from '../entities/nature.js';
import { rgtV } from '../game/loop.js';
import { puff } from '../render/particles.js';
import { cam, scene } from '../render/renderer.js';
import { awaken, nudge } from '../world/forest.js';
import { shove } from '../world/snow-fly.js';
import { pile, snowRay } from '../world/snow.js';

export const lz = new THREE.Group();

{
  const c1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd0d0 }),
  );
  const c2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 1, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff2020,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  c1.position.y = c2.position.y = 0.5;
  lz.add(c1, c2);
}

lz.visible = false;

lz.frustumCulled = false;

lz.traverse((o) => {
  o.frustumCulled = false;
});

scene.add(lz);

export function holdTick(p, dt) {
  const h = hitAt(p.x, p.y),
    water = S.hold.tool !== 'laser',
    t = snowRay(h.origin, h.dir, Math.min(water ? 14 : 40, h.distance || 99));
  hold('tool', water ? 'water' : 'laser', { vol: water ? 0.7 : 0.3, rate: water ? 1.2 : 1.7 });
  if (t > 0) {
    const q = h.origin.clone().addScaledVector(h.dir, t);
    if (water) shove(q, h.dir, 0.6, 1.6 * dt, 7, 2);
    else {
      pile(q.x, q.z, 0.35, -1.8 * dt);
      if (Math.random() < 0.4) puff(q.x, q.y + 0.1, q.z, 0xf2f6fb, 0.08, 0.8, 1.4);
    }
  }
  rgtV.set(1, 0, 0).applyQuaternion(cam.quaternion);
  const st = cam.position
      .clone()
      .addScaledVector(rgtV, 0.25)
      .add(new THREE.Vector3(0, -0.22, 0))
      .addScaledVector(h.dir, 0.6),
    end = h.point ? h.point : h.origin.clone().addScaledVector(h.dir, 90);
  if (S.hold.tool === 'laser') {
    const dv = end.clone().sub(st),
      len = dv.length();
    lz.position.copy(st);
    lz.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize());
    lz.scale.set(1, len, 1);
    lz.visible = true;
    if (h.point && Math.random() < 0.7)
      puff(
        end.x,
        end.y,
        end.z,
        Math.random() < 0.5 ? 0xff5a2a : 0xffd060,
        0.06,
        0.25,
        1.2,
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2,
      );
    if (h.wild != null) {
      h.ent = awaken(h.wild);
      h.part = 0;
    }
    if (h.ent) {
      const e = h.ent,
        pt = e.parts[h.part];
      e.heat = (e.heat || 0) + dt;
      if (pt.mass > 0 && !pt.frozen) {
        pt.body.velocity.x += h.dir.x * 2 * dt;
        pt.body.velocity.y += h.dir.y * 2 * dt;
        pt.body.velocity.z += h.dir.z * 2 * dt;
        pt.body.wakeUp();
      }
      if (e.balloon) e.pop = true;
      else if (e.glass) glassLaser(e, dt, h.point);
      else if (e.slime) {
        e.hp -= dt * 4;
        if (e.hp <= 0) e.split = true;
      } else if (e.heat > 0.5 && !(e.fire > 0) && !e.burnt) setFire(e);
    }
  } else {
    lz.visible = false;
    for (let i = 0; i < 2; i++) {
      const sp = 16 + Math.random() * 4;
      puff(
        st.x,
        st.y,
        st.z,
        0x9fd3ff,
        0.05 + Math.random() * 0.04,
        0.55,
        h.dir.y * sp + Math.random() * 0.6,
        h.dir.x * sp + (Math.random() - 0.5) * 0.8,
        h.dir.z * sp + (Math.random() - 0.5) * 0.8,
      );
    }
    if (h.point && h.distance < 14) nudge(h, 6 * dt);
    if (h.ent && h.distance < 14) {
      const e = h.ent,
        pt = e.parts[h.part];
      if (e.fire > 0) {
        e.fire = 0;
        for (let i = 0; i < 4; i++) puff(end.x, end.y, end.z, 0xdddddd, 0.2, 1, 1.5);
        toast('Вогонь загашено');
      }
      if (pt.mass > 0 && !pt.frozen) {
        const a = 22 * Math.min(1, 4 / Math.sqrt(Math.max(pt.mass, 1))) * dt;
        pt.body.velocity.x += h.dir.x * a;
        pt.body.velocity.y += h.dir.y * a;
        pt.body.velocity.z += h.dir.z * a;
        pt.body.wakeUp();
      }
      if (e.kind === 'Лава' && !e.cooled) {
        e.cool = (e.cool || 0) + dt;
        if (Math.random() < 0.4) puff(end.x, end.y, end.z, 0xeeeeee, 0.25, 1.2, 2);
        if (e.cool > 1.5) coolLava(e);
      }
    }
  }
}

// Хапач: промінь і відпускання.
import { snd } from '../audio/audio.js';
import * as THREE from 'three';
import { S } from '../core/state.js';
import { links } from '../physics/links.js';
import { scene } from '../render/renderer.js';

export const beamG = new THREE.BufferGeometry();

beamG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));

export const beam = new THREE.Line(beamG, new THREE.LineBasicMaterial({ color: 0x5ad1ff }));

beam.visible = false;

beam.frustumCulled = false;

scene.add(beam);

// Предмет і все, що до нього прив'язано: мотузками, осями, зварюванням.
function tied(e) {
  const all = new Set([e]);
  for (const x of all)
    for (const l of links) {
      if (l.A.ent === x && l.B) all.add(l.B.ent);
      if (l.B && l.B.ent === x) all.add(l.A.ent);
    }
  return all;
}

// У польоті розгін джетпака отримує весь вантаж, інакше ляльку чи зв'язані речі промінь не втримає.
export function carry(dv) {
  if (dv.lengthSq() < 1e-8) return;
  for (const e of tied(S.grab.ent)) {
    if (e.dead || e.remote) continue;
    for (const p of e.parts) {
      if (p.frozen || p.mass <= 0) continue;
      const v = p.body.velocity;
      v.set(v.x + dv.x, v.y + dv.y, v.z + dv.z);
      p.body.wakeUp();
    }
  }
}

export function dropGrab() {
  if (S.grab) snd('drop', { vol: 0.5 });
  S.grab = null;
  beam.visible = false;
}

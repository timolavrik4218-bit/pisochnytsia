// Блоки для будівництва.
import { boxEnt } from './core.js';
import { setFrozen } from './modifiers.js';
import { MT } from '../render/materials.js';

export const BM = [
  { n: 'Дерево', m: 'woodb', mass: 6, c: '#b98a52' },
  { n: 'Цегла', m: 'brick', mass: 15, c: '#a3492e' },
  { n: 'Бетон', m: 'concrete', mass: 25, c: '#8c8f92' },
  { n: 'Скло', m: 'glass2', mass: 5, c: '#aee3ff' },
  { n: 'Метал', m: 'metal', mass: 30, c: '#9aa1a8' },
];

export function makeBlock(i, p) {
  const B = BM[i] || BM[0];
  const e = boxEnt('Блок: ' + B.n.toLowerCase(), [1, 1, 1], { x: p.x, y: p.y, z: p.z }, MT[B.m], B.mass);
  e.block = true;
  e.sid = 'blk' + i;
  if (B.m === 'glass2') {
    e.glass = true;
    e.parts[0].mesh.castShadow = false;
    e.parts[0].body.addEventListener('collide', (ev) => {
      if (ev.contact && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 6) e.shatter = true;
    });
  }
  setFrozen(e.parts[0], true, true);
  return e;
}

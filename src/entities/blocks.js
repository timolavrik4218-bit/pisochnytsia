// Блоки для будівництва.
import { boxEnt } from './core.js';
import { makeGlass } from './glass.js';
import { setFrozen } from './modifiers.js';
import { MT } from '../render/materials.js';

export const BM = [
  { n: 'Дерево', m: 'woodb', mass: 6, c: '#b98a52' },
  { n: 'Цегла', m: 'brick', mass: 15, c: '#a3492e' },
  { n: 'Бетон', m: 'concrete', mass: 25, c: '#8c8f92' },
  { n: 'Скло', m: 'glass2', mass: 5, c: '#aee3ff' },
  { n: 'Метал', m: 'metal', mass: 30, c: '#9aa1a8' },
  { n: 'Червоне скло', m: 'glassRed', mass: 5, c: '#ff4a3c' },
  { n: 'Жовте скло', m: 'glassYellow', mass: 5, c: '#ffd23c' },
  { n: 'Зелене скло', m: 'glassGreen', mass: 5, c: '#3ccf6a' },
  { n: 'Синє скло', m: 'glassBlue', mass: 5, c: '#3c7dff' },
  { n: 'Матове скло', m: 'glassFrost', mass: 5, c: '#e8f2f5' },
  { n: 'Броньоване скло', m: 'glassArmor', mass: 40, c: '#7fae9f', th: 12, hp: 140 },
];

export function makeBlock(i, p) {
  const B = BM[i] || BM[0];
  const e = boxEnt('Блок: ' + B.n.toLowerCase(), [1, 1, 1], { x: p.x, y: p.y, z: p.z }, MT[B.m], B.mass);
  e.block = true;
  e.sid = 'blk' + i;
  if (B.m.startsWith('glass')) {
    e.parts[0].mesh.castShadow = false;
    makeGlass(e, { size: [1, 1, 1], th: 6, ...B });
  }
  setFrozen(e.parts[0], true, true);
  return e;
}

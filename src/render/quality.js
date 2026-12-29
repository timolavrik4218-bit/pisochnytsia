// Рівень якості графіки.
import { MT } from './materials.js';
import { warm } from './lights.js';
import { setSharp } from './pace.js';
import { R, scene, sun } from './renderer.js';
import { renderQ } from '../ui/menu.js';

export let hiQ = true;

// Рельєф вимикається на низькій якості й повертається на високій.
const reliefs = new WeakMap();

function setRelief(m, h) {
  if (m.normalMap) reliefs.set(m, m.normalMap);
  if (reliefs.has(m)) m.normalMap = h ? reliefs.get(m) : null;
}

export function setQ(h) {
  hiQ = h;
  try {
    localStorage.setItem('pis_q', h ? 'hi' : 'lo');
  } catch (e) {}
  setSharp(h ? Math.min(devicePixelRatio || 1, 2) : 1);
  R.shadowMap.enabled = h;
  sun.castShadow = h;
  scene.traverse((o) => {
    if (o.material)
      for (const m of [].concat(o.material)) {
        setRelief(m, h);
        m.needsUpdate = true;
      }
  });
  for (const m of Object.values(MT)) setRelief(m, h);
  renderQ();
  warm();
}

export function init() {
  try {
    hiQ = localStorage.getItem('pis_q') !== 'lo';
  } catch (e) {}
}

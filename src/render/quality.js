// Рівень якості графіки.
import { R, resize, scene, sun } from './renderer.js';
import { renderQ } from '../ui/menu.js';

export let hiQ = true;

export function setQ(h) {
  hiQ = h;
  try {
    localStorage.setItem('pis_q', h ? 'hi' : 'lo');
  } catch (e) {}
  R.setPixelRatio(h ? Math.min(devicePixelRatio || 1, 2) : 1);
  R.shadowMap.enabled = h;
  sun.castShadow = h;
  scene.traverse((o) => {
    if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true;
  });
  resize();
  renderQ();
}

export function init() {
  try {
    hiQ = localStorage.getItem('pis_q') !== 'lo';
  } catch (e) {}
}

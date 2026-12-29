// Дощ і сніг.
import * as THREE from 'three';
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { scene } from './renderer.js';
import { renderWX } from '../ui/menu.js';

export const WXN = ['Ясно', 'Дощ', 'Сніг'];

export const WX = (() => {
  const n = 1600,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = (Math.random() - 0.5) * 40;
    a[i * 3 + 1] = (Math.random() - 0.5) * 24;
    a[i * 3 + 2] = (Math.random() - 0.5) * 40;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const pt = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: 0xaac8ff,
      size: 0.07,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  pt.frustumCulled = false;
  pt.visible = false;
  scene.add(pt);
  return pt;
})();

export function setWeather(i) {
  SET.weather = i;
  saveSet();
  WX.visible = i > 0;
  WX.material.color.setHex(i === 1 ? 0xaac8ff : 0xffffff);
  WX.material.size = i === 1 ? 0.06 : 0.14;
  scene.fog.far = i ? 110 : 190;
  if ($('#menuSheet').classList.contains('on')) renderWX();
}

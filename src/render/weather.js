// Дощ і сніг.
import * as THREE from 'three';
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { scene } from './renderer.js';
import { renderWX } from '../ui/menu.js';
import { fogFar, fogNear } from '../world/view.js';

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
  // Кругла м'яка пляма замість квадратної точки.
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const q = cv.getContext('2d'),
    gr = q.createRadialGradient(16, 16, 2, 16, 16, 15);
  gr.addColorStop(0, '#fff');
  gr.addColorStop(0.55, '#ffffffd0');
  gr.addColorStop(1, '#ffffff00');
  q.fillStyle = gr;
  q.fillRect(0, 0, 32, 32);
  const pt = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: 0xaac8ff,
      map: new THREE.CanvasTexture(cv),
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

// Туман ховає край завантажених чанків.
export function setFog() {
  scene.fog.near = fogNear();
  scene.fog.far = fogFar();
}

export function setWeather(i) {
  SET.weather = i;
  saveSet();
  WX.visible = i > 0;
  WX.material.color.setHex(i === 1 ? 0xaac8ff : 0xffffff);
  WX.material.size = i === 1 ? 0.06 : 0.14;
  setFog();
  if ($('#menuSheet').classList.contains('on')) renderWX();
}

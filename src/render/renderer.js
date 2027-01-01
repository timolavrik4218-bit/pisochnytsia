// Рендерер, сцена, камера, сонце й розсіяне світло.
import './legacy-look.js'; // спершу кольори, тоді все, що їх має
import * as THREE from 'three';
import { pc } from '../core/device.js';
import { $ } from '../core/dom.js';

export const cv = $('#c');

export const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true });

R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));

R.outputColorSpace = THREE.SRGBColorSpace;

R.shadowMap.enabled = true;

R.shadowMap.type = THREE.PCFShadowMap;

export const ANI = Math.min(8, R.capabilities.getMaxAnisotropy ? R.capabilities.getMaxAnisotropy() : 4);

export const scene = new THREE.Scene();

export const cam = new THREE.PerspectiveCamera(65, 1, 0.05, 400);

cam.rotation.order = 'YXZ';

export function resize() {
  R.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}

addEventListener('resize', resize);

// З FSR сцену малюємо меншою за екран: k — у скільки разів.
export const shrink = { k: 1 };

// Розмір сцени в точках.
export const innerSize = (v) => R.getDrawingBufferSize(v).multiplyScalar(shrink.k).round();

// Розмір точок (дощ, сніг, зорі) three.js рахує від екрана, а не від зменшеної сцени.
THREE.Points.prototype.onBeforeRender = function (r, s, c, g, m) {
  if (m.size) m.size *= shrink.k;
};

THREE.Points.prototype.onAfterRender = function (r, s, c, g, m) {
  if (m.size) m.size /= shrink.k;
};

resize();

export const hemi = new THREE.HemisphereLight(0xdcecff, 0x6b5a48, 0.95);

scene.add(hemi);

export const sun = new THREE.DirectionalLight(0xfff3e0, 1.35);

sun.castShadow = true;

sun.shadow.mapSize.setScalar(pc() ? 2048 : 1024);

sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04; // без смужок на похилих поверхнях

{
  const s = sun.shadow.camera;
  s.left = s.bottom = -35;
  s.right = s.top = 35;
  s.far = 160;
}

scene.add(sun, sun.target);

// Хуртовина затягує небо кольором туману: 0 — чисто, 1 — нічого не видно.
export const uHaze = { value: 0 };

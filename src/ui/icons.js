// Іконки предметів для інвентаря.
import * as THREE from 'three';
import { ic } from '../core/svg.js';
import { SP } from '../entities/catalog.js';
import { TOOLS } from '../tools/catalog.js';

const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0');

export function makeIcons(list) {
  let r2;
  try {
    r2 = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch (e) {
    return;
  }
  r2.setSize(112, 112);
  r2.outputColorSpace = THREE.SRGBColorSpace;
  const s2 = new THREE.Scene();
  s2.add(new THREE.HemisphereLight(0xffffff, 0x6b5a48, 1.1));
  const dl = new THREE.DirectionalLight(0xffffff, 1.3);
  dl.position.set(3, 5, 4);
  s2.add(dl);
  const c2 = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
  for (const d of list) {
    if (!d.vis || d.icon) continue;
    try {
      const o = d.vis();
      s2.add(o);
      const box = new THREE.Box3().setFromObject(o),
        sz = box.getSize(new THREE.Vector3()),
        ct = box.getCenter(new THREE.Vector3()),
        r = Math.max(sz.x, sz.y, sz.z);
      c2.position.copy(ct).add(new THREE.Vector3(1, 0.75, 1.4).normalize().multiplyScalar(r * 2.2));
      c2.lookAt(ct);
      r2.render(s2, c2);
      d.icon = r2.domElement.toDataURL();
      s2.remove(o);
    } catch (e) {}
  }
  r2.dispose();
  if (r2.forceContextLoss) r2.forceContextLoss();
}

export function iconHTML(o, isTool) {
  if (isTool) return o.svg || ic('<rect x="5" y="5" width="14" height="14" rx="3"/>');
  if (o.icon) return `<img alt="" src="${o.icon}">`;
  return `<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4" fill="${hex(o.col ?? 0x8e44ad)}"/></svg>`;
}

export const findE = (s) =>
  s ? (s.t === 'tool' ? TOOLS.find((t) => t.id === s.id) : SP.find((d) => d.id === s.id)) : null;

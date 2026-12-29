// Хапач: промінь і відпускання.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { scene } from '../render/renderer.js';

export const beamG = new THREE.BufferGeometry();

beamG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));

export const beam = new THREE.Line(beamG, new THREE.LineBasicMaterial({ color: 0x5ad1ff }));

beam.visible = false;

beam.frustumCulled = false;

scene.add(beam);

export function dropGrab() {
  S.grab = null;
  beam.visible = false;
}

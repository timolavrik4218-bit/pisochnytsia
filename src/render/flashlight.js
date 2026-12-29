// Ліхтарик на камері.
import * as THREE from 'three';
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { cam, scene } from './renderer.js';
import { renderFl } from '../ui/menu.js';

const flash = new THREE.SpotLight(0xfff4dd, 0, 45, 0.42, 0.5, 1.2);

scene.add(cam);

cam.add(flash);

flash.position.set(0.2, -0.2, 0);

flash.target.position.set(0, 0, -6);

cam.add(flash.target);

export function setFlash(on) {
  SET.flash = on ? 1 : 0;
  saveSet();
  flash.intensity = on ? 2.4 : 0;
  if ($('#menuSheet').classList.contains('on')) renderFl();
}

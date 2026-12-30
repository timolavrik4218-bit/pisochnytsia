// Мапа «Полігон»: земля, стіни, рампи, ліхтарі.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { $ } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { M0, world } from '../physics/world.js';
import { Glow } from '../render/lights.js';
import { MT, std } from '../render/materials.js';
import { cam, scene } from '../render/renderer.js';
import { NM, RM, TX } from '../render/textures.js';
import { renderMap } from '../ui/menu.js';
import { refreshForest } from './forest.js';
import { groundShader, regrow } from './grass.js';
import { snowCap } from './snow.js';
import { groundGeo, hillPhysics, raycastGround } from './terrain.js';
import { CHUNK, viewChunks } from './view.js';

export const statics = [];

const SCN = [];

export let groundMesh = null;

{
  const grass = std({ map: TX.ground, roughness: 1 });
  groundShader(grass);
  groundMesh = new THREE.Mesh(groundGeo(), grass);
  groundMesh.receiveShadow = true;
  groundMesh.frustumCulled = false;
  groundMesh.raycast = raycastGround;
  scene.add(groundMesh);
  statics.push(groundMesh);
  const b = new CANNON.Body({ mass: 0, material: M0 });
  b.addShape(new CANNON.Plane());
  b.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
  world.addBody(b);
  hillPhysics(world, b);
}

// Далека прогрузка потребує більшої сітки землі й дальшого краю видимості.
export function fitView() {
  const far = viewChunks() > 10,
    see = Math.max(400, viewChunks() * CHUNK + 250);
  if (cam.far !== see) {
    cam.far = see;
    cam.updateProjectionMatrix();
  }
  if (far === (groundMesh.geometry.userData.snap === 80)) return;
  groundMesh.geometry.dispose();
  groundMesh.geometry = groundGeo(far);
}

function sbox(w, h, d, x, y, z, tx, rep, rz = 0) {
  const tile = (src) => {
    if (!src) return null;
    const t = src.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.max(w, d) / rep), Math.max(1, h / rep));
    return t;
  };
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    snowCap(std({
      map: tile(TX[tx]),
      normalMap: tile(NM[tx]),
      roughnessMap: tile(RM[tx]),
      roughness: RM[tx] ? 1 : tx === 'metal' ? 0.5 : 0.95,
      metalness: tx === 'metal' ? 0.5 : 0,
    }), 'wall'),
  );
  m.position.set(x, y, z);
  m.rotation.z = rz;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  statics.push(m);
  const b = new CANNON.Body({ mass: 0, material: M0 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
  b.position.set(x, y, z);
  b.quaternion.setFromEuler(0, 0, rz);
  world.addBody(b);
  SCN.push({ m, b, h: b.shapes[0].halfExtents });
}

sbox(44, 8, 1, 0, 4, -26, 'brick', 2);

sbox(1, 8, 20, -22, 4, -16, 'brick', 2);

sbox(10, 0.5, 6, 13, 1.4, -4, 'metal', 2, 0.28);

sbox(8, 3, 8, -15, 1.5, -8, 'concrete', 4);

sbox(3, 0.4, 3, 6, 0.2, -12, 'metal', 3);

sbox(16, 0.5, 8, 32, 2.6, 12, 'metal', 2, 0.33);

for (let i = 0; i < 6; i++) sbox(4, 0.4 * (i + 1), 1.2, -6, 0.2 * (i + 1), 14 + i * 1.2, 'concrete', 4);

sbox(4, 2.4, 4, -6, 1.2, 23.2, 'concrete', 4);

sbox(1, 6, 1, -18, 3, 6, 'brick', 2);

sbox(1, 6, 1, -18, 3, 14, 'brick', 2);

export const lampLights = [];

function lamp(x, z) {
  sbox(0.2, 4.2, 0.2, x, 2.1, z, 'metal', 1);
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.15, 0.35), MT.metal);
  hd.position.set(x, 4.25, z);
  scene.add(hd);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.05, 0.25),
    new THREE.MeshBasicMaterial({ color: 0x777766 }),
  );
  bulb.position.set(x, 4.16, z);
  scene.add(bulb);
  const L = new Glow(0xffd9a0, 0, 24, 1.5);
  L.position.set(x, 3.9, z);
  scene.add(L);
  lampLights.push({ L, bulb });
  SCN.push({ m: hd }, { m: bulb }, { L });
}

lamp(-8, -15);

lamp(8, -15);

lamp(-10, 8);

// Споруди, під якими трава не росте.
export const mapSolids = () => (SET.map ? [] : SCN.filter((o) => o.b));

export function setMap(clean) {
  SET.map = clean ? 1 : 0;
  saveSet();
  for (const o of SCN) {
    if (o.m) {
      o.m.visible = !clean;
      const i = statics.indexOf(o.m);
      if (clean && i >= 0) statics.splice(i, 1);
      if (!clean && i < 0 && o.b) statics.push(o.m);
    }
    if (o.b) {
      if (clean) world.removeBody(o.b);
      else if (world.bodies.indexOf(o.b) < 0) world.addBody(o.b);
    }
    if (o.L) o.L.visible = !clean;
  }
  regrow();
  refreshForest();
  if ($('#menuSheet').classList.contains('on')) renderMap();
}

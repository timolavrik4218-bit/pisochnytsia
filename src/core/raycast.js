// Промінь з екрана у світ: що лежить під пальцем або прицілом.
import * as THREE from 'three';
import { pick } from '../entities/core.js';
import { cam } from '../render/renderer.js';
import { wildMeshes } from '../world/forest.js';
import { statics } from '../world/map.js';

export const rc = new THREE.Raycaster();

const v2 = new THREE.Vector2();

export function setRay(x, y) {
  v2.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  rc.setFromCamera(v2, cam);
}

export function hitAt(x, y) {
  setRay(x, y);
  const dir = rc.ray.direction.clone(),
    origin = rc.ray.origin.clone();
  const hs = rc.intersectObjects(pick.concat(statics, wildMeshes), true);
  if (!hs.length) return { dir, origin };
  const h = hs[0];
  const n = h.face
    ? h.face.normal.clone().transformDirection(h.object.matrixWorld)
    : new THREE.Vector3(0, 1, 0);
  return {
    obj: h.object,
    ent: h.object.userData.ent || null,
    wild: h.object.userData.wild ? h.object.userData.wild[h.instanceId].i : null, // рослина лісу
    part: h.object.userData.part | 0,
    point: h.point.clone(),
    distance: h.distance,
    normal: n,
    dir,
    origin,
  };
}

// Вигляд порталів: обідок і те, що видно крізь отвір.
// Сцену малюємо ще раз камерою, яка стоїть за парним порталом, і копіюємо готовий кадр у текстуру.
// Малюємо просто на екран, а не в окремий буфер: інакше рушій наново збирав би всі шейдери.
import * as THREE from 'three';
import { pc } from '../core/device.js';
import { SET } from '../core/settings.js';
import { PA, PB, halfway, other, portals, through } from '../game/portals.js';
import { sights } from '../world/view.js';
import { skyDome, stars } from './environment.js';
import { R, cam, innerSize, scene } from './renderer.js';

export const PVIEWS = ['Вимкнено', 'Звичайний', 'Портал у порталі'];

export const portalView = () => (PVIEWS[SET.pview] ? SET.pview : pc() ? 2 : 1);

const size = new THREE.Vector2(),
  uTime = { value: 0 },
  uRes = { value: size };

const geo = new THREE.PlaneGeometry(2.5, 2.5);

export function newPortal(P) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: { value: null }, uOn: { value: 0 }, uCol: { value: new THREE.Color(P.col).convertLinearToSRGB() }, uTime, uRes, uOpen: { value: 0 }, uWide: { value: 0 } },
    transparent: true,
    vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
uniform sampler2D uT; uniform float uOn, uTime, uOpen, uWide; uniform vec3 uCol; uniform vec2 uRes; varying vec2 v;
void main(){
  float r = length(v), a = atan(v.y, v.x);
  float w = 0.02 * sin(a * 5.0 + uTime * 4.0) + 0.015 * sin(a * 9.0 - uTime * 6.0);
  if (uWide > 0.5) { gl_FragColor = vec4(texture2D(uT, gl_FragCoord.xy / uRes).rgb, 1.0); return; }
  float k = r / max(uOpen, 0.02);
  float hole = 1.0 - smoothstep(0.93, 0.97, k + w);
  float glow = smoothstep(1.25, 1.0, k + w);
  if (glow <= 0.01) discard;
  float s = sin(a * 3.0 + r * 9.0 - uTime * 3.0) * 0.5 + 0.5;
  vec3 swirl = uCol * (0.16 + 0.3 * s * r) + uCol * 0.25 * smoothstep(0.5, 1.0, r);
  vec3 view = mix(swirl, texture2D(uT, gl_FragCoord.xy / uRes).rgb, uOn);
  vec3 rim = mix(uCol, vec3(1.0), 0.4 * smoothstep(0.05, 0.0, abs(k + w - 0.98)));
  gl_FragColor = vec4(mix(rim, view, hole), max(hole, glow * glow));
}`,
  });
  P.mesh = new THREE.Mesh(geo, m);
  P.mesh.raycast = () => {};
  P.mesh.renderOrder = -1;
  P.mesh.quaternion.copy(P.q);
  P.u_ = m.uniforms;
  P.ghosts = new Map();
  scene.add(P.mesh);
}

export function dropPortal(P) {
  scene.remove(P.mesh);
  P.mesh.material.dispose();
  if (P.tex) P.tex.dispose();
}

/* Друга половина предмета з іншого боку */

const ghosts = new Map(); // мережа предмета → двійник

function ghostTick() {
  const keep = new Set();
  for (const [b, P] of halfway()) {
    const Q = other(P),
      e = b.ent;
    if (!Q || !e) continue;
    const part = e.parts.find((p) => p.body === b);
    if (!part) continue;
    const T = through(P, Q);
    part.mesh.updateMatrixWorld(true);
    part.mesh.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      let g = ghosts.get(o);
      if (!g) {
        g = new THREE.Mesh(o.geometry, o.material);
        g.matrixAutoUpdate = false;
        g.raycast = () => {};
        ghosts.set(o, g);
        scene.add(g);
      }
      g.geometry = o.geometry;
      g.material = o.material;
      g.matrix.multiplyMatrices(T, o.matrixWorld);
      g.matrixWorldNeedsUpdate = true;
      keep.add(o);
    });
  }
  for (const [o, g] of ghosts)
    if (!keep.has(o)) {
      scene.remove(g);
      ghosts.delete(o);
    }
}

/* Камери за порталами */

const VC = new THREE.PerspectiveCamera(),
  pv = new THREE.Matrix4(),
  plane = new THREE.Plane(),
  near = new THREE.Vector4(),
  corner = new THREE.Vector4();

VC.matrixAutoUpdate = false;

let list = []; // портали, крізь які зараз дивимось

// Частина екрана, де видно портал: [x0, y0, x1, y1] від 0 до 1 або null.
function onScreen(P, matrix, proj) {
  pv.multiplyMatrices(proj, new THREE.Matrix4().copy(matrix).invert());
  let x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0,
    back = 0;
  for (const x of [-1.05, 1.05])
    for (const y of [-1.05, 1.05]) {
      const p = P.pos.clone().addScaledVector(P.r, x * PA).addScaledVector(P.u, y * PB);
      corner.set(p.x, p.y, p.z, 1).applyMatrix4(pv);
      if (corner.w < 0.05) {
        back++;
        continue;
      }
      const u = (corner.x / corner.w) * 0.5 + 0.5,
        v = (corner.y / corner.w) * 0.5 + 0.5;
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
  if (back === 4) return null;
  if (back) return [0, 0, 1, 1];
  const r = [Math.max(0, x0), Math.max(0, y0), Math.min(1, x1), Math.min(1, y1)];
  return r[2] - r[0] < 0.002 || r[3] - r[1] < 0.002 ? null : r;
}

// Відсікає все між камерою й парним порталом: ближня площина збігається з отвором.
function clip(c, Q) {
  plane.setFromNormalAndCoplanarPoint(Q.n, Q.pos).applyMatrix4(c.matrixWorldInverse);
  near.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant + 0.01);
  const e = c.projectionMatrix.elements,
    q = new THREE.Vector4((Math.sign(near.x) + e[8]) / e[0], (Math.sign(near.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  near.multiplyScalar(2 / near.dot(q));
  e[2] = near.x;
  e[6] = near.y;
  e[10] = near.z + 1;
  e[14] = near.w;
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
}

const eyeIn = (P) => cam.position.clone().applyMatrix4(P.inv);

// До лісу й трави: хто видимий і куди дивляться додаткові камери.
export function portalSights() {
  sights.length = 0;
  list = [];
  if (!portals.size) return;
  const mode = portalView();
  cam.updateMatrixWorld();
  uTime.value = (performance.now() / 1000) % 1000;
  for (const P of portals.values()) {
    const Q = other(P),
      l = eyeIn(P),
      k = Math.min(1, P.t / 0.22),
      close = Q && l.z > -0.05 && l.z < 0.34 && (l.x / PA) ** 2 + (l.y / PB) ** 2 < 1;
    P.u_.uOpen.value = 1 - (1 - k) ** 3;
    P.u_.uOn.value = 0;
    P.u_.uWide.value = 0;
    P.mesh.visible = l.z > 0 || close;
    P.mesh.material.depthTest = !close;
    P.mesh.scale.set(PA, PB, 1);
    // Очі біля самого отвору: відсуваємо зображення за стіну, щоб камера не зазирнула всередину неї.
    P.mesh.position.copy(P.pos).addScaledVector(P.n, close ? -0.3 : 0.02);
    P.close = close;
    if (!Q || !mode || (!P.mesh.visible && !close)) continue;
    const d = P.pos.distanceTo(cam.position),
      rect = close ? [0, 0, 1, 1] : onScreen(P, cam.matrixWorld, cam.projectionMatrix);
    if (!rect || d > 70) continue;
    list.push({ P, Q, d, rect });
  }
  list.sort((a, b) => a.d - b.d);
  list.length = Math.min(list.length, pc() ? 2 : 1);
  for (const o of list) {
    o.T = through(o.P, o.Q);
    // Кожна наступна камера бачить той самий портал крізь себе.
    o.eyes = [];
    let M = cam.matrixWorld,
      rect = o.rect;
    for (let i = 0; i < (mode === 2 ? 4 : 1); i++) {
      M = new THREE.Matrix4().multiplyMatrices(o.T, M);
      o.eyes.push({ M, rect });
      const e = new THREE.Vector3().setFromMatrixPosition(M).applyMatrix4(o.P.inv);
      const r = e.z > 0 && onScreen(o.P, M, cam.projectionMatrix);
      if (!r) break;
      rect = [Math.max(r[0], rect[0]), Math.max(r[1], rect[1]), Math.min(r[2], rect[2]), Math.min(r[3], rect[3])];
      if (rect[2] - rect[0] < 0.01 || rect[3] - rect[1] < 0.01) break;
    }
    const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, o.eyes[0].M.clone().invert());
    sights.push({ f: new THREE.Frustum().setFromProjectionMatrix(m), x: o.Q.pos.x, z: o.Q.pos.z });
  }
}

// Перед головним кадром.
export function portalDraw() {
  if (!portals.size && !ghosts.size) return;
  ghostTick();
  if (!list.length) return;
  innerSize(size);
  const sm = R.shadowMap.autoUpdate,
    up = scene.matrixWorldAutoUpdate,
    W = size.x / R.getPixelRatio(),
    H = size.y / R.getPixelRatio();
  scene.updateMatrixWorld();
  scene.matrixWorldAutoUpdate = false;
  R.shadowMap.autoUpdate = false;
  R.setViewport(0, 0, W, H);
  R.setScissorTest(true);
  for (const { P, Q, eyes } of list) {
    if (!P.tex || P.tex.image.width !== size.x || P.tex.image.height !== size.y) {
      if (P.tex) P.tex.dispose();
      P.tex = new THREE.FramebufferTexture(size.x, size.y);
      P.u_.uT.value = P.tex;
    }
    const far = P.close,
      shown = Q.mesh.visible;
    // Зблизька диск порталу відсунуто для справжніх очей, а камерам за порталом він потрібен на місці.
    P.mesh.position.copy(P.pos).addScaledVector(P.n, 0.02);
    P.mesh.material.depthTest = true;
    P.mesh.visible = true;
    P.mesh.updateMatrixWorld();
    P.u_.uOn.value = 0;
    for (let i = eyes.length - 1; i >= 0; i--) {
      const { M, rect } = eyes[i];
      VC.near = cam.near;
      VC.far = cam.far;
      VC.matrix.copy(M);
      VC.matrixWorld.copy(M);
      VC.matrixWorldInverse.copy(M).invert();
      VC.projectionMatrix.copy(cam.projectionMatrix);
      clip(VC, Q);
      const eye = new THREE.Vector3().setFromMatrixPosition(M);
      skyDome.position.copy(eye);
      stars.position.copy(eye);
      skyDome.updateMatrixWorld();
      stars.updateMatrixWorld();
      R.setScissor(Math.floor(rect[0] * W) - 1, Math.floor(rect[1] * H) - 1, Math.ceil((rect[2] - rect[0]) * W) + 3, Math.ceil((rect[3] - rect[1]) * H) + 3);
      R.render(scene, VC);
      R.copyFramebufferToTexture(P.tex);
      P.u_.uOn.value = 1;
    }
    Q.mesh.visible = shown;
    if (far) {
      P.mesh.position.copy(P.pos).addScaledVector(P.n, -0.3);
      P.mesh.material.depthTest = false;
      P.u_.uWide.value = 1;
      P.mesh.scale.set(PA * 1.1, PB * 1.1, 1);
      P.mesh.updateMatrixWorld();
    }
    // Для інших порталів цей поки лише сяє: його картинка годиться тільки для головної камери.
    P.ready = true;
    P.u_.uOn.value = 0;
  }
  for (const { P } of list) P.u_.uOn.value = 1;
  R.setScissorTest(false);
  R.setViewport(0, 0, innerWidth, innerHeight);
  R.shadowMap.autoUpdate = sm;
  scene.matrixWorldAutoUpdate = up;
  skyDome.position.copy(cam.position);
  stars.position.copy(cam.position);
}

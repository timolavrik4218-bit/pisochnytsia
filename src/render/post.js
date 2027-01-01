// Спільне для проходів по екрану: великий трикутник, що накриває весь кадр, і буфери для картинки.
import * as THREE from 'three';
import { R } from './renderer.js';

const post = new THREE.Scene(),
  flat = new THREE.Camera(),
  page = new THREE.Mesh(new THREE.BufferGeometry());

page.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

page.frustumCulled = false;

post.add(page);

export function pass(code, uniforms, o) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: 'in vec3 position; out vec2 v; void main(){ v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: code,
    depthTest: false,
    depthWrite: false,
    ...o,
  });
}

// Малює прохід у буфер або на екран (null).
export function draw(material, target) {
  const auto = R.autoClear;
  page.material = material;
  R.autoClear = false;
  R.setRenderTarget(target);
  R.render(post, flat);
  R.autoClear = auto;
}

// Збирає шейдери у фоні, щоб гра не завмирала.
export function prepare(materials) {
  const all = new THREE.Scene();
  for (const m of materials) all.add(new THREE.Mesh(page.geometry, m));
  return R.compileAsync(all, flat);
}

// Буфер зі звичайними кольорами; з { type: THREE.HalfFloatType } тримає і яскравість понад білий.
export function buffer(o) {
  const t = new THREE.WebGLRenderTarget(4, 4, {
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    ...o,
  });
  return t;
}

// Звільняє всі буфери з об'єкта, зокрема зі списків.
export function drop(all) {
  for (const t of Object.values(all).flat())
    if (t && t.isRenderTarget) {
      if (t.depthTexture) t.depthTexture.dispose();
      t.dispose();
    }
}

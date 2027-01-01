// Живі хмари, вода й лава. Вимикаються в меню без перезбирання шейдерів.
import * as THREE from 'three';
import { SET, saveSet } from '../core/settings.js';
import { MT } from './materials.js';
import { scene, sun, uHaze } from './renderer.js';

export const livingOn = () => SET.living !== 0;

export function setLiving(on) {
  SET.living = on ? 1 : 0;
  saveSet();
}

const time = { value: 0 },
  live = { value: 1 };

/* Шум */

// Випадкові числа беремо з текстури, а не рахуємо у шейдері: телефони округлюють такі обчислення
// по-різному, і на межах клітинок з'являлися квадрати. В одному пікселі лежать усі чотири кути клітинки.
const noiseTex = (() => {
  const n = 256,
    v = new Uint8Array(n * n),
    a = new Uint8Array(n * n * 4);
  let s = 7;
  for (let i = 0; i < v.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    v[i] = s >>> 24;
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const at = (dx, dy) => v[((y + dy) % n) * n + ((x + dx) % n)];
      a.set([at(0, 0), at(1, 0), at(0, 1), at(1, 1)], (y * n + x) * 4);
    }
  const tx = new THREE.DataTexture(a, n, n);
  tx.needsUpdate = true;
  return tx;
})();

const noise = { value: noiseTex };

const N2 = `
uniform highp sampler2D uNoise;
float n2(vec2 p){
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 c = texelFetch(uNoise, ivec2(i) & 255, 0);
  return mix(mix(c.r, c.g, f.x), mix(c.b, c.a, f.x), f.y);
}
`;

/* Хмари */

export const cloudU = {
  uTime: time,
  uNoise: noise,
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uCol: { value: new THREE.Color() },
  uFog: { value: new THREE.Color() },
  uHaze,
  uLit: { value: 1 },
};

// Хмари в напрямі r: колір і густина. Цим самим кодом їх бачать відбиття (rays/code.js).
export const CLOUD = `${N2}
// Кожен шар повернутий, тож клітинки шуму не складаються в ґратку.
const mat2 M = mat2(1.62, 1.22, -1.22, 1.62);
float puffs(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * n2(p); p = M * p + 5.3; a *= 0.5; }
  return s / 0.875;
}
float full(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { s += a * n2(p); p = M * p + 5.3; a *= 0.52; }
  return s / 1.02;
}
vec4 cloud(vec3 r){
  vec2 p = r.xz / (r.y + 0.16) * 1.25 + uTime * vec2(0.010, 0.004);
  // Легке закручування робить краї клубчастими.
  vec2 w = vec2(n2(p * 1.7 + uTime * 0.01), n2(p * 1.7 + 31.0 - uTime * 0.01)) - 0.5;
  vec2 q = p + w * 0.24;
  float a = full(q);
  float k = smoothstep(0.47, 0.68, a);
  // Світло: наскільки густо в бік сонця.
  vec2 l = uSun.xz / (abs(uSun.y) + 0.6) * 0.22;
  float shade = clamp(0.5 + (puffs(q) - puffs(q + l)) * 2.0, 0.0, 1.0);
  float thick = smoothstep(0.55, 0.85, a);
  vec3 lit = mix(uFog, uCol, 0.65) * 1.1, dark = uFog * mix(0.86, 0.66, thick);
  vec3 c = mix(dark, lit, clamp(shade + (1.0 - thick) * 0.35, 0.0, 1.0)) * uLit;
  float s = max(dot(r, uSun), 0.0);
  c += uCol * (pow(s, 24.0) * 0.3 + pow(s, 6.0) * 0.08) * (1.0 - k * 0.5) * uLit;
  // Тонкі високі пасма.
  float thin = smoothstep(0.5, 0.9, puffs(mat2(0.9, 0.44, -0.44, 0.9) * p * vec2(0.5, 2.2) + 60.0 + uTime * 0.006)) * 0.28;
  float al = max(k * 0.94, thin);
  return vec4(mix(lit * uLit, c, k), al * smoothstep(0.02, 0.24, r.y) * (1.0 - uHaze));
}`;

const clouds = new THREE.Mesh(
  new THREE.SphereGeometry(280, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: cloudU,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position.z = gl_Position.w * 0.999999; }', // позаду всього,
    fragmentShader: `
uniform float uTime, uLit, uHaze; uniform vec3 uSun, uCol, uFog; varying vec3 d;
${CLOUD}
void main(){
  vec3 r = normalize(d);
  if (r.y < 0.02) discard;
  gl_FragColor = cloud(r);
}`,
  }),
);

clouds.renderOrder = -8;

clouds.frustumCulled = false;

clouds.raycast = () => {};

scene.add(clouds);

/* Вода й лава */

const NOISE = `
uniform float uLive;
uniform float uTime; varying vec3 vW;
${N2}
float web(vec2 p){ return pow(1.0 - abs(n2(p + uTime * 0.5) - n2(p * 1.1 - uTime * 0.45 + 9.0)), 9.0); }
`;

function patch(m, key, steps) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.uniforms.uLive = live;
    s.uniforms.uNoise = noise;
    s.vertexShader =
      'varying vec3 vW;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n vW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    s.fragmentShader = NOISE + s.fragmentShader;
    for (const [where, code] of steps) s.fragmentShader = s.fragmentShader.replace(where, where + '\n' + code);
  };
  m.customProgramCacheKey = () => key;
}

patch(MT.water, 'living-water', [
  ['#include <color_fragment>', `
    if (uLive > 0.5) {
    float wb = web(vW.xz * 1.6 + vW.y);
    diffuseColor.rgb = mix(vec3(0.04, 0.34, 0.5), vec3(0.12, 0.62, 0.75), n2(vW.xz * 0.7 + uTime * 0.2)) + wb * 0.5;
    diffuseColor.a = 0.62 + wb * 0.25;
    }`],
  ['#include <normal_fragment_maps>', `
    if (uLive > 0.5) {
    vec2 q = vW.xz * 3.0; float t = uTime * 0.9, e = 0.15;
    float a0 = n2(q + t) + n2(q * 1.7 - t);
    vec2 g = vec2(n2(q + vec2(e, 0) + t) + n2((q + vec2(e, 0)) * 1.7 - t), n2(q + vec2(0, e) + t) + n2((q + vec2(0, e)) * 1.7 - t)) - a0;
    normal = normalize(normal - (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz * 1.6);
    }`],
]);

patch(MT.lava, 'living-lava', [
  ['#include <color_fragment>', `
    if (uLive > 0.5) {
    vec2 q = vW.xz * 1.3;
    q += vec2(n2(q + uTime * 0.12), n2(q + 7.0 - uTime * 0.1)) * 1.6;
    float crust = n2(q * 1.4 + uTime * 0.05) * 0.65 + n2(q * 3.5) * 0.35;
    float hot = 1.0 - smoothstep(0.3, 0.62, crust);
    hot *= 0.85 + 0.15 * sin(uTime * 2.2 + vW.x * 2.0 + vW.z);
    diffuseColor.rgb = mix(vec3(0.13, 0.03, 0.02), vec3(1.0, 0.32, 0.03), hot) + vec3(0.9, 0.65, 0.2) * pow(hot, 4.0);
    }`],
]);

export function livingTick() {
  const on = livingOn();
  clouds.visible = on;
  live.value = on ? 1 : 0;
  time.value = performance.now() / 1000;
  cloudU.uSun.value.copy(sun.position).sub(sun.target.position).normalize();
  cloudU.uCol.value.copy(sun.color);
  cloudU.uFog.value.copy(scene.fog.color);
  cloudU.uLit.value = Math.min(1, 0.45 + sun.intensity * 0.55);
}

// Плагіни з тими самими шейдерами більше не потрібні: не накладаємо ефект двічі.
window.pisClouds = window.pisWater = true;

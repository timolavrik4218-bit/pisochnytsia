// Живі хмари, вода й лава. Вимикаються в меню без перезбирання шейдерів.
import * as THREE from 'three';
import { SET, saveSet } from '../core/settings.js';
import { MT } from './materials.js';
import { scene, sun } from './renderer.js';

export const livingOn = () => SET.living !== 0;

export function setLiving(on) {
  SET.living = on ? 1 : 0;
  saveSet();
}

const time = { value: 0 },
  live = { value: 1 };

/* Хмари */

const U = {
  uTime: time,
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uCol: { value: new THREE.Color() },
  uFog: { value: new THREE.Color() },
  uLit: { value: 1 },
};

const clouds = new THREE.Mesh(
  new THREE.SphereGeometry(280, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
    fragmentShader: `
uniform float uTime, uLit; uniform vec3 uSun, uCol, uFog; varying vec3 d;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
void main(){
  vec3 r = normalize(d);
  if (r.y < 0.02) discard;
  vec2 p = r.xz / (r.y + 0.12) * 1.5 + uTime * vec2(0.012, 0.005);
  float a = fbm(p + uTime * 0.004), b = fbm(p + uSun.xz * 0.16);
  float k = smoothstep(0.46, 0.74, a);
  float side = clamp(0.62 + (a - b) * 2.4, 0.25, 1.0);
  vec3 c = mix(uFog * 0.62, mix(uFog, uCol, 0.6) * 1.08, side) * uLit;
  c += uCol * pow(max(dot(r, uSun), 0.0), 24.0) * 0.35 * (1.0 - k * 0.6) * uLit;
  gl_FragColor = vec4(c, k * 0.92 * smoothstep(0.02, 0.2, r.y));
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
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
float web(vec2 p){ return pow(1.0 - abs(n2(p + uTime * 0.5) - n2(p * 1.1 - uTime * 0.45 + 9.0)), 9.0); }
`;

function patch(m, key, steps) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.uniforms.uLive = live;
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
  time.value = (performance.now() / 1000) % 1000;
  U.uSun.value.copy(sun.position).sub(sun.target.position).normalize();
  U.uCol.value.copy(sun.color);
  U.uFog.value.copy(scene.fog.color);
  U.uLit.value = Math.min(1, 0.45 + sun.intensity * 0.55);
}

// Плагіни з тими самими шейдерами більше не потрібні: не накладаємо ефект двічі.
window.pisClouds = window.pisWater = true;

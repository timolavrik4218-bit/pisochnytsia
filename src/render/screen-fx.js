// Шейдери екрана: стилі, що накладаються на готовий кадр.
import * as THREE from 'three';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { renderFx } from '../ui/menu.js';
import { cam, scene } from './renderer.js';

export const FX = ['Вимкнено', 'Кіно', 'Комікс', 'Пікселі', 'Нічне бачення', 'Стара плівка', 'Неон'];

// Рідкісний пристрій може не вміти копіювати кадр: тоді лишаємо звичайну картинку, а не чорний екран.
let broken = false,
  checked = false;

export const fxMode = () => (broken ? 0 : FX[SET.fx] ? SET.fx : 1);

export function setFx(i) {
  if (broken) {
    toast('Цей пристрій не підтримує шейдери екрана');
    return;
  }
  SET.fx = i;
  saveSet();
  if ($('#menuSheet').classList.contains('on')) renderFx();
  toast('Шейдер: ' + FX[i]);
}

export const nextFx = () => setFx((fxMode() + 1) % FX.length);

const U = {
  uT: { value: null },
  uR: { value: new THREE.Vector2(1, 1) },
  uTime: { value: 0 },
  uMode: { value: 0 },
};

const quad = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: U,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
uniform sampler2D uT; uniform vec2 uR; uniform float uTime; uniform int uMode; varying vec2 v;
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 at(vec2 p){ return textureLod(uT, p, 0.0).rgb; }
float edge(vec2 p, float w){
  vec2 e = w / uR;
  float a = lum(at(p + vec2(-e.x, -e.y))), b = lum(at(p + vec2(e.x, -e.y))),
        c = lum(at(p + vec2(-e.x, e.y))), d = lum(at(p + e));
  return length(vec2(b + d - a - c, c + d - a - b));
}
vec3 glow(vec2 p, float from){
  vec2 e = 6.0 / uR; vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * e;
    s += max(textureLod(uT, p + o, 3.0).rgb - from, 0.0) + max(textureLod(uT, p + o * 2.5, 4.5).rgb - from, 0.0);
  }
  return s / 8.0;
}
void main(){
  vec3 c = at(v); float vig = smoothstep(1.0, 0.35, length(v - 0.5) * 1.25);
  if (uMode == 1) {
    c += glow(v, 0.62) * 1.1;
    c = mix(vec3(lum(c)), c, 1.18);
    c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), 0.45);
    c *= mix(vec3(0.93, 1.0, 1.08), vec3(1.07, 1.0, 0.92), smoothstep(0.15, 0.75, lum(c)));
    c *= mix(0.62, 1.0, vig);
  } else if (uMode == 2) {
    float l = max(lum(c), 0.001), q = (floor(l * 5.0) + 0.6) / 5.0;
    c = mix(vec3(l), c, 1.45) * q / l;
    c *= 1.0 - smoothstep(0.16, 0.34, edge(v, 1.2)) * 0.9;
  } else if (uMode == 3) {
    float n = max(3.0, floor(uR.y / 180.0));
    vec2 g = floor(v * uR / n);
    c = at((g + 0.5) * n / uR);
    c = floor(c * 9.0 + 0.35 + 0.3 * mod(g.x + g.y, 2.0)) / 9.0;
  } else if (uMode == 4) {
    float l = pow(lum(c + glow(v, 0.25)), 0.6) * 1.25;
    l += (rnd(floor(v * uR / 2.0) + fract(uTime) * 91.0) - 0.5) * 0.16;
    l *= 0.9 + 0.1 * sin(v.y * uR.y * 1.6);
    c = vec3(0.12, 1.0, 0.28) * l * smoothstep(0.62, 0.5, length((v - 0.5) * vec2(min(uR.x / uR.y, 1.5) * 0.72, 1.0)));
  } else if (uMode == 5) {
    float t = floor(uTime * 14.0);
    c = lum(at(v + vec2(0.0, (rnd(vec2(t, 1.0)) - 0.5) * 0.004))) * vec3(1.12, 0.94, 0.7);
    c += (rnd(floor(v * uR / 1.5) + t) - 0.5) * 0.14;
    float x = rnd(vec2(floor(t / 5.0), 3.0));
    c += 0.22 * smoothstep(1.6 / uR.x, 0.0, abs(v.x - x)) * step(0.4, rnd(vec2(t, 7.0)));
    c *= mix(0.35, 1.0, vig) * (0.94 + 0.08 * rnd(vec2(t, 5.0)));
  } else if (uMode == 6) {
    float e = smoothstep(0.05, 0.4, edge(v, 1.3));
    vec3 h = 0.5 + 0.5 * cos(6.2832 * (v.x * 0.6 + v.y * 0.4 + uTime * 0.06) + vec3(0.0, 2.1, 4.2));
    c = c * c * 0.35 + h * e * 1.5 + glow(v, 0.5) * h;
  }
  gl_FragColor = vec4(c, 1.0);
}`,
  }),
);

quad.frustumCulled = false;

const post = new THREE.Scene(),
  flat = new THREE.Camera(),
  size = new THREE.Vector2();

post.add(quad);

let tex = null;

scene.onAfterRender = (R, sc, camera) => {
  const mode = fxMode();
  if (!mode || camera !== cam || R.getRenderTarget()) return;
  R.getDrawingBufferSize(size);
  if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) {
    if (tex) tex.dispose();
    tex = new THREE.FramebufferTexture(size.x, size.y);
    // Зменшені копії кадру дають м'яке сяйво без окремого розмиття.
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    U.uT.value = tex;
    U.uR.value.copy(size);
  }
  const gl = R.getContext();
  if (!checked) for (let i = 0; i < 20 && gl.getError(); i++);
  R.copyFramebufferToTexture(tex);
  if (!checked) {
    checked = true;
    if (gl.getError()) {
      broken = true;
      return;
    }
  }
  U.uMode.value = mode;
  U.uTime.value = (performance.now() / 1000) % 1000;
  const clear = R.autoClear;
  R.autoClear = false;
  R.render(post, flat);
  R.autoClear = clear;
};

// Плагін із тими самими шейдерами більше не потрібен: не накладаємо ефект двічі.
window.pisShader = true;

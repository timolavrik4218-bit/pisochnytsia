// Шейдери екрана: стилі, що накладаються на готовий кадр.
import * as THREE from 'three';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { renderFx } from '../ui/menu.js';
import { cam, scene } from './renderer.js';

export const FX = ['Вимкнено', 'Кіно', 'Комікс', 'Пікселі', 'Нічне бачення', 'Стара плівка', 'Неон', 'Акварель', 'Тепловізор', 'Чорно-біле', 'Матриця', 'Відеокасета', 'Риб’яче око', 'Олівець', 'Калейдоскоп'];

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
    float l = pow(lum(c), 0.6) * 1.25;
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
  } else if (uMode == 7) {
    vec3 best = c; float low = 9.0; vec2 e = 3.2 / uR;
    for (int k = 0; k < 4; k++) {
      vec2 d = vec2(k == 0 || k == 2 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0); vec3 m = vec3(0.0), q = vec3(0.0);
      for (int i = 0; i < 9; i++) { vec3 s = at(v + d * vec2(float(i % 3), float(i / 3)) * e); m += s; q += s * s; }
      m /= 9.0; q = abs(q / 9.0 - m * m); float s = q.r + q.g + q.b;
      if (s < low) { low = s; best = m; }
    }
    float paper = rnd(floor(v * uR / 2.0)) * 0.05 + 0.97;
    c = mix(vec3(lum(best)), best, 1.35) * 1.06 * paper;
    c = mix(c, vec3(0.97, 0.95, 0.9), 0.1 + 0.35 * (1.0 - vig));
  } else if (uMode == 8) {
    float l = clamp(lum(textureLod(uT, v, 1.5).rgb) * 1.15 + (c.r - c.b) * 0.35, 0.0, 1.0);
    c = l < 0.35 ? mix(vec3(0.02, 0.0, 0.2), vec3(0.6, 0.0, 0.6), l / 0.35) : l < 0.7 ? mix(vec3(0.6, 0.0, 0.6), vec3(1.0, 0.45, 0.0), (l - 0.35) / 0.35) : mix(vec3(1.0, 0.45, 0.0), vec3(1.0, 1.0, 0.8), (l - 0.7) / 0.3);
  } else if (uMode == 9) {
    float l = lum(c); l = mix(l, l * l * (3.0 - 2.0 * l), 0.75);
    c = vec3(l * 1.08) * mix(0.55, 1.0, vig) + (rnd(floor(v * uR / 1.5) + fract(uTime) * 53.0) - 0.5) * 0.05;
  } else if (uMode == 10) {
    float n = max(8.0, floor(uR.y / 90.0)); vec2 g = floor(v * uR / n), f = fract(v * uR / n);
    float l = pow(lum(textureLod(uT, (g + 0.5) * n / uR, 1.5).rgb), 1.1); l = smoothstep(0.08, 0.8, l);
    float t = floor(uTime * 6.0 + rnd(g) * 20.0), b = rnd(floor(f * vec2(5.0, 7.0)) + g * 7.0 + t * 0.37);
    float ink = step(1.0 - l * 0.85, b) * step(0.08, f.x) * step(f.x, 0.92) * step(0.06, f.y);
    float fall = fract(g.y / 26.0 + uTime * (0.25 + rnd(vec2(g.x, 2.0)) * 0.5) + rnd(vec2(g.x, 9.0)));
    c = vec3(0.1, 1.0, 0.35) * (ink * (0.12 + l * 1.2) + l * 0.34) + vec3(0.6, 1.0, 0.7) * ink * smoothstep(0.92, 1.0, fall);
  } else if (uMode == 11) {
    float t = floor(uTime * 20.0), w = (rnd(vec2(floor(v.y * uR.y / 2.0), t)) - 0.5) * 0.0022;
    float band = smoothstep(0.05, 0.0, abs(v.y - fract(uTime * 0.11))); w += band * (rnd(vec2(floor(v.y * 180.0), t)) - 0.5) * 0.03;
    vec2 p = v + vec2(w, 0.0); vec2 s = vec2(0.0028, 0.0);
    c = vec3(at(p + s).r, at(p).g, textureLod(uT, p - s, 1.5).b);
    c = mix(vec3(lum(c)), c, 1.25) * (0.93 + 0.07 * sin(v.y * uR.y * 1.57)) + band * 0.1 + 0.03;
    c += (rnd(floor(v * uR / 2.0) + t) - 0.5) * 0.09; c *= mix(0.6, 1.0, vig);
  } else if (uMode == 12) {
    vec2 q = (v - 0.5) * vec2(uR.x / uR.y, 1.0); float r = length(q) * 1.25;
    if (r > 0.98) c = vec3(0.0);
    else { float k = tan(r * 1.2) / tan(1.2) * 0.62; vec2 p = q / max(length(q), 0.0001) * k / vec2(uR.x / uR.y, 1.0) + 0.5; c = at(clamp(p, 0.0, 1.0)) * smoothstep(0.98, 0.86, r); }
  } else if (uMode == 13) {
    float l = lum(c), e = smoothstep(0.04, 0.22, edge(v, 1.1)); vec2 p = v * uR; float h = 1.0, w = max(5.0, uR.y / 170.0);
    if (l < 0.72) h -= 0.28 * smoothstep(0.34, 0.12, abs(fract((p.x + p.y) / w) - 0.5));
    if (l < 0.48) h -= 0.3 * smoothstep(0.34, 0.12, abs(fract((p.x - p.y) / w) - 0.5));
    if (l < 0.26) h -= 0.3 * smoothstep(0.34, 0.12, abs(fract(p.y / w * 1.3) - 0.5));
    c = vec3(0.96, 0.95, 0.91) * h * (1.0 - e * 0.85) * (0.96 + 0.06 * rnd(floor(p / 2.0)));
  } else if (uMode == 14) {
    vec2 q = (v - 0.5) * vec2(uR.x / uR.y, 1.0); float a = atan(q.y, q.x) + uTime * 0.05, r = length(q), s = 1.0472;
    a = abs(mod(a, s) - s * 0.5);
    vec2 p = vec2(cos(a), sin(a)) * r / vec2(uR.x / uR.y, 1.0) + 0.5; p = 1.0 - abs(1.0 - mod(p, 2.0));
    c = at(p); c = mix(vec3(lum(c)), c, 1.3);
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

const SOFT = new Set([6, 8, 10, 11]);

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
  // three.js більше не оновлює зменшені копії сам, а сяйво й розмиття беруть колір саме з них.
  if (SOFT.has(mode)) {
    R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(tex).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    R.state.unbindTexture();
  }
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

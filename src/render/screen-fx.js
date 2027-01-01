// Шейдери екрана: який вибрано і чим малювати кадр.
import * as THREE from 'three';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { renderFx } from '../ui/menu.js';
import { LOOKS, lightDraw, lightFree, lightReady } from './light-fx.js';
import { R, cam, scene } from './renderer.js';

// Номер лежить у налаштуваннях гравців, тож номери прибраних шейдерів (2–5, 7–14) новим не віддаємо.
const LIST = [
  [0, 'Вимкнено'],
  [1, 'Кіно'],
  [15, 'Реалістичний', 'real'],
  [16, 'Сонячні промені', 'rays'],
  [17, 'Соковитий', 'vivid'],
  [18, 'М’яке світло', 'soft'],
  [19, 'Золота година', 'gold'],
  [20, 'Ранкова імла', 'mist'],
  [21, 'Після дощу', 'wet'],
  [22, 'Розмитий фон', 'focus'],
  [23, 'HDR', 'hdr'],
  [6, 'Неон'],
];

export const FX = LIST.map((x) => x[1]);

// Рідкісний пристрій може не вміти копіювати кадр: тоді лишаємо звичайну картинку, а не чорний екран.
let broken = false,
  checked = false;

// Світлові шейдери потребують буферів із яскравістю понад білий.
let weak = null;

function noLight() {
  if (weak === null) weak = !R.extensions.has('EXT_color_buffer_float') && !R.extensions.has('EXT_color_buffer_half_float');
  return weak;
}

// Місце вибраного шейдера у списку.
export function fxMode() {
  if (broken) return 0;
  const i = LIST.findIndex((x) => x[0] === SET.fx);
  return i < 0 || (LIST[i][2] && noLight()) ? 1 : i;
}

export function setFx(i) {
  if (broken || (LIST[i][2] && noLight())) {
    toast('Цей пристрій не підтримує ' + (broken ? 'шейдери екрана' : 'шейдер «' + FX[i] + '»'));
    return;
  }
  SET.fx = LIST[i][0];
  saveSet();
  if ($('#menuSheet').classList.contains('on')) renderFx();
  toast('Шейдер: ' + FX[i]);
}

export function nextFx() {
  let i = fxMode();
  do i = (i + 1) % FX.length;
  while (LIST[i][2] && noLight());
  setFx(i);
}

/* Легкі шейдери: одна накладка на готовий кадр */

const U = {
  uT: { value: null },
  uR: { value: new THREE.Vector2(1, 1) },
  uTime: { value: 0 },
  uNeon: { value: false },
};

const quad = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: U,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
uniform sampler2D uT; uniform vec2 uR; uniform float uTime; uniform bool uNeon; varying vec2 v;
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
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
  vec3 c = at(v);
  if (uNeon) {
    float e = smoothstep(0.05, 0.4, edge(v, 1.3));
    vec3 h = 0.5 + 0.5 * cos(6.2832 * (v.x * 0.6 + v.y * 0.4 + uTime * 0.06) + vec3(0.0, 2.1, 4.2));
    c = c * c * 0.35 + h * e * 1.5 + glow(v, 0.5) * h;
  } else {
    c = mix(vec3(lum(c)), c, 1.18);
    c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), 0.45);
    c *= mix(vec3(0.93, 1.0, 1.08), vec3(1.07, 1.0, 0.92), smoothstep(0.15, 0.75, lum(c)));
    c *= mix(0.62, 1.0, smoothstep(1.0, 0.35, length(v - 0.5) * 1.25));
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

function overlay(neon) {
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
  // three.js більше не оновлює зменшені копії сам, а сяйво бере колір саме з них.
  if (neon) {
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
  U.uNeon.value = neon;
  U.uTime.value = (performance.now() / 1000) % 1000;
  const clear = R.autoClear;
  R.autoClear = false;
  R.render(post, flat);
  R.autoClear = clear;
}

/* Кадр */

let tried = false;

export function drawFrame() {
  const [id, , look] = LIST[fxMode()];
  if (look && lightReady()) {
    const gl = R.getContext();
    if (!tried) for (let i = 0; i < 20 && gl.getError(); i++);
    lightDraw(LOOKS[look]);
    if (tried) return;
    tried = true;
    if (!gl.getError()) return;
    weak = true;
  }
  if (!look) lightFree();
  R.render(scene, cam);
  if (id) overlay(id === 6);
}

// Плагін із тими самими шейдерами більше не потрібен: не накладаємо ефект двічі.
window.pisShader = true;

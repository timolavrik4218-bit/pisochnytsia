// Шейдери екрана: який вибрано і чим малювати кадр.
import * as THREE from 'three';
import { $, toast } from '../core/dom.js';
import { EXE } from '../core/exe.js';
import { SET, saveSet } from '../core/settings.js';
import { portals } from '../game/portals.js';
import { renderFx } from '../ui/menu.js';
import { fsrDraw, fsrFree } from './fsr.js';
import { LOOKS, lightDraw, lightFree, lightReady } from './light-fx.js';
import { buffer, draw, drop, pass } from './post.js';
import { pastDraw, pastOn, shake, still } from './past.js';
import { R, cam, innerSize, scene, shrink } from './renderer.js';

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
};

const HEAD = `
precision highp float;
uniform sampler2D uT; uniform vec2 uR; uniform float uTime; in vec2 v; out vec4 o;
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 at(vec2 p){ return min(textureLod(uT, p, 0.0).rgb, 1.0); }
`;

const PLAIN = pass(HEAD + 'void main(){ o = vec4(at(v), 1.0); }', U);

// Промені дають і яскравіше за білий: притишуємо плавно, щоб на білому було видно тіні й відбиття.
const CALM = pass(HEAD + 'void main(){ vec3 c = textureLod(uT, v, 0.0).rgb; o = vec4(mix(c, 1.0 - 0.2 * exp((0.8 - c) * 5.0), step(0.8, c)), 1.0); }', U);

const CINEMA = pass(
  HEAD +
    `void main(){
  vec3 c = at(v);
  c = mix(vec3(lum(c)), c, 1.18);
  c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), 0.45);
  c *= mix(vec3(0.93, 1.0, 1.08), vec3(1.07, 1.0, 0.92), smoothstep(0.15, 0.75, lum(c)));
  c *= mix(0.62, 1.0, smoothstep(1.0, 0.35, length(v - 0.5) * 1.25));
  o = vec4(c, 1.0);
}`,
  U,
);

const NEON = pass(
  HEAD +
    `float edge(vec2 p, float w){
  vec2 e = w / uR;
  float a = lum(at(p + vec2(-e.x, -e.y))), b = lum(at(p + vec2(e.x, -e.y))),
        c = lum(at(p + vec2(-e.x, e.y))), d = lum(at(p + e));
  return length(vec2(b + d - a - c, c + d - a - b));
}
vec3 glow(vec2 p, float from){
  vec2 e = 6.0 / uR; vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * e;
    s += max(textureLod(uT, p + q, 3.0).rgb - from, 0.0) + max(textureLod(uT, p + q * 2.5, 4.5).rgb - from, 0.0);
  }
  return s / 8.0;
}
void main(){
  vec3 c = at(v);
  float e = smoothstep(0.05, 0.4, edge(v, 1.3));
  vec3 h = 0.5 + 0.5 * cos(6.2832 * (v.x * 0.6 + v.y * 0.4 + uTime * 0.06) + vec3(0.0, 2.1, 4.2));
  o = vec4(c * c * 0.35 + h * e * 1.5 + glow(v, 0.5) * h, 1.0);
}`,
  U,
);

const size = new THREE.Vector2();

let tex = null;

// Копія того, що вже на екрані.
function snap(neon) {
  if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) {
    if (tex) tex.dispose();
    tex = new THREE.FramebufferTexture(size.x, size.y);
    // Зменшені копії кадру дають м'яке сяйво без окремого розмиття.
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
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
    broken = !!gl.getError();
  }
  return tex;
}

function lay(material, picture, out) {
  U.uT.value = picture;
  U.uR.value.copy(size);
  U.uTime.value = (performance.now() / 1000) % 1000;
  draw(material, out);
}

/* Ray tracing */

// Є лише в exe: у браузері й на телефоні цей код навіть не завантажується.
let rays = null,
  asked = false,
  waits = false; // гравець увімкнув промені й чекає на них

export const RAYS = ['Вимкнено', 'Швидкий', 'Якісний', 'Найкращий'];

export const raysFit = () => !!EXE && !noLight();

export function setRays(i) {
  SET.rays = i;
  saveSet();
  waits = !!i && !raysLive();
  toast(waits ? 'Готую ray tracing. Уперше це триває до пів хвилини, грати можна вже зараз' : i ? 'Ray tracing: ' + RAYS[i] : 'Ray tracing вимкнено');
}

function raysOn() {
  if (!SET.rays || !raysFit()) {
    if (rays) rays.raysFree();
    waits = false;
    return false;
  }
  if (!asked) {
    asked = true;
    import('./rays/rays.js').then((m) => (rays = m));
  }
  const on = raysLive();
  if (on && waits) {
    waits = false;
    toast('Ray tracing увімкнено');
  }
  return on;
}

// Чи промені вже рахуються: перші секунди відеокарта готує шейдери.
export const raysLive = () => !!rays && rays.raysReady();

/* Кадр */

const B = { main: null, out: null, mips: null }; // буфери: сцена, готова картинка для FSR, картинка зі зменшеними копіями

// Сцена в буфері. Яскравість понад білий і глибина потрібні лише світловим шейдерам і променям.
function sceneIn(hdr, traced, keep) {
  if (B.main && B.hdr !== hdr) {
    drop({ m: B.main });
    B.main = null;
  }
  if (!B.main) {
    B.hdr = hdr;
    B.main = buffer({
      samples: 4,
      depthBuffer: true,
      ...(hdr ? { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4) } : { internalFormat: 'RGBA8' }),
    });
    // З цією позначкою рушій бере ті самі шейдери предметів, що й для екрана, і не збирає їх наново.
    B.main.isXRRenderTarget = true;
    B.main.texture.colorSpace = R.outputColorSpace;
  }
  B.main.setSize(size.x, size.y);
  if (traced) rays.raysDraw(B.main, keep);
  else {
    R.setRenderTarget(B.main);
    R.render(scene, cam);
  }
  return B.main;
}

const room = (k, o) => {
  B[k] = B[k] || buffer(o);
  B[k].setSize(size.x, size.y);
  return B[k];
};

function free(...keys) {
  for (const k of keys)
    if (B[k]) {
      drop({ m: B[k] });
      B[k] = null;
    }
}

let tried = false;

export function drawFrame() {
  const [id, , look] = LIST[fxMode()],
    light = !!look && lightReady(),
    traced = raysOn(),
    small = shrink.k < 1;
  innerSize(size);
  const past = pastOn();
  if (!light) lightFree();
  if (!small || past) {
    fsrFree();
    if (!small) free('out');
  }
  if (id !== 6 || (!small && !traced)) free('mips');
  if (!light && !small && !traced) {
    free('main');
    R.setRenderTarget(null);
    R.render(scene, cam);
    if (!id) return;
    const t = snap(id === 6);
    if (!broken) lay(id === 6 ? NEON : CINEMA, t, null);
    return;
  }
  const gl = R.getContext();
  if (light && !tried) for (let i = 0; i < 20 && gl.getError(); i++);
  if (past) shake(size);
  const main = sceneIn(light || traced || past, traced, light || portals.size > 0),
    out = small ? room('out') : null;
  let ready = out;
  if (light) lightDraw(LOOKS[look], main, main.depthTexture, out, traced);
  else if (id === 6) {
    const m = room('mips', { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    lay(PLAIN, main.texture, m);
    lay(NEON, m.texture, out);
  } else if (id) lay(CINEMA, main.texture, out);
  else if (traced) lay(CALM, main.texture, out);
  else ready = main;
  if (past) still();
  if (past) pastDraw(ready.texture, main.depthTexture, traced ? rays.raysMoves() : null, size);
  else if (small) fsrDraw(ready.texture, size);
  R.setRenderTarget(null);
  if (light && !tried) {
    tried = true;
    if (gl.getError()) weak = true;
  }
}

// Плагін із тими самими шейдерами більше не потрібен: не накладаємо ефект двічі.
window.pisShader = true;

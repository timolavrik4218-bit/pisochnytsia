// DLSS від NVIDIA: лише в exe й лише на відеокартах RTX. Саму бібліотеку кличе модуль desktop/dlss/dlss.cc.
// Звідси він отримує менший кадр, глибину й рух точок, а знак подаємо малюванням із неможливою кількістю вершин.
import * as THREE from 'three';
import { toast } from '../core/dom.js';
import { EXE } from '../core/exe.js';
import { buffer, draw, drop, pass, prepare } from './post.js';
import { R, shrink } from './renderer.js';

// Чи запущено exe з DLSS. Вмикається налаштуванням і перезапуском гри.
export const dlssRun = () => !!(EXE && EXE.dlss && EXE.dlssState);

// Ті самі числа, що в dlss.cc.
const MARK = 1 << 26,
  JX = 0,
  JY = 1,
  HOW = 2,
  GO = 3;

const PREP = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uD, uMove; uniform vec2 uIn, uJit, uJitW, uTan; uniform vec3 uNF; uniform mat4 uCam, uWas; uniform bool uMoves;
layout(location = 0) out float oD; layout(location = 1) out vec2 oM;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); float d = texelFetch(uD, p, 0).r, z = min(uNF.x / (uNF.y - d * uNF.z), 5000.0);
  // Де ця точка без зсуву камери, і де вона була в попередньому кадрі.
  vec2 v = (vec2(p) + 0.5) / uIn - uJit * 0.5;
  vec4 h = uWas * vec4(uCam[3].xyz + mat3(uCam) * vec3((v * 2.0 - 1.0) * uTan, -1.0) * z, 1.0);
  vec2 m = h.w > 1e-3 ? h.xy / h.w * 0.5 + 0.5 - v : vec2(0.0);
  if (uMoves && z < 150.0) {
    vec2 s = vec2(textureSize(uMove, 0)); ivec2 i = clamp(ivec2((vec2(p) + 0.5) / uIn * s), ivec2(0), ivec2(s) - 1); vec4 g = texelFetch(uMove, i, 0);
    if (g.w > 0.5 && abs(g.z - h.w) < 1.0 + h.w * 0.1) m = (g.xy - uJitW * 0.5) - ((vec2(i) + 0.5) / s - uJit * 0.5);
  }
  oD = d; oM = clamp(m * uIn, -4000.0, 4000.0);
}`;

// Якщо DLSS не спрацює, виконається саме цей шейдер: просте збільшення. Усі три текстури мають бути прив'язані.
const SWAP = `
precision highp float; precision highp sampler2D;
uniform sampler2D uT, uZ, uV; in vec2 v; out vec4 o;
void main(){ o = vec4(textureLod(uT, v, 0.0).rgb + (texelFetch(uZ, ivec2(0), 0).r + texelFetch(uV, ivec2(0), 0).r) * 1e-9, 1.0); }`;

const SHOW = `
precision highp float;
uniform sampler2D uT; out vec4 o;
void main(){ o = vec4(texelFetch(uT, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;

const S = { uT: { value: null }, uZ: { value: null }, uV: { value: null } },
  W = { uT: { value: null } };

let M = null,
  T = null,
  G = null,
  ready = false,
  state = 0, // 0 — ще пробуємо, 1 — працює, −1 — не вийшло
  asked = 0,
  last = null;

export const dlssInfo = () => last;

export const dlssLive = () => state > 0;

// Сітка без вершин: скільки їх «намалювати», каже знак.
function sign(target, kind, value) {
  const n = 3 * (MARK + kind * 65536 + Math.round(value));
  if (!G) {
    G = { scene: new THREE.Scene(), cam: new THREE.Camera(), mesh: new THREE.Mesh(new THREE.BufferGeometry(), M.swap) };
    G.mesh.frustumCulled = false;
    G.scene.add(G.mesh);
  }
  G.mesh.geometry.setDrawRange(0, n);
  const auto = R.autoClear;
  R.autoClear = false;
  R.setRenderTarget(target);
  R.render(G.scene, G.cam);
  R.autoClear = auto;
}

const WHY = {
  driver: 'онови драйвер NVIDIA',
  available: 'ця відеокарта або драйвер його не підтримує',
  init: 'ця відеокарта або драйвер його не підтримує',
};

// Чому не працює, людською мовою й з кодом для того, хто лагодитиме.
export function dlssWhy() {
  if (!last || state > 0 || (!last.bad && !last.failed)) return '';
  return (WHY[last.step] || 'несподівана помилка') + ` (${last.step || '?'} ${(last.code >>> 0).toString(16)})`;
}

function ask(now) {
  if (now < asked) return;
  asked = now + (state > 0 ? 3000 : 500);
  EXE.dlssState().then((s) => {
    if (!s) return;
    last = s;
    // Поодинокі невдачі бувають, коли змінюється розмір вікна. Багато поспіль означає, що DLSS не працює.
    const was = state;
    if (s.live) state = 1;
    else if (s.bad > 20 || s.failed || (s.bad && ['init', 'params', 'driver', 'available'].includes(s.step))) state = -1;
    if (was !== state) toast(state > 0 ? 'DLSS увімкнено' : 'DLSS не запустився: ' + dlssWhy());
  });
}

// Чи віддавати цей кадр DLSS.
export function dlssOn() {
  if (!dlssRun() || state < 0) return false;
  if (!M) {
    M = {
      prep: null,
      swap: pass(SWAP, S, { vertexShader: 'out vec2 v; void main(){ v = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0); gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0); }' }),
      show: pass(SHOW, W),
    };
  }
  ask(performance.now());
  return true;
}

// Гачки на Direct3D мають стояти до першого знака, інакше відеокарта справді малюватиме мільйони вершин.
const hooked = () => !!last && last.hooks > 0;

export function dlssFree() {
  if (T) drop(T);
  T = null;
}

// U — спільні числа з past.js: камера, зсув, глибина, рух. Повертає false, якщо кадр треба збільшити інакше.
export function dlssDraw(U, size, had) {
  if (!M.prep) {
    M.prep = pass(PREP, U);
    prepare(Object.values(M)).then(() => (ready = true));
  }
  if (!ready || !hooked() || state < 0) return false;
  if (!T) {
    T = { in: buffer({ count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), out: buffer() };
    const [d, m] = T.in.textures;
    d.format = THREE.RedFormat;
    d.type = THREE.FloatType;
    m.format = THREE.RGFormat;
    m.type = THREE.HalfFloatType;
  }
  T.in.setSize(size.x, size.y);
  T.out.setSize(U.uOut.value.x, U.uOut.value.y);
  draw(M.prep, T.in);
  S.uT.value = U.uT.value;
  [S.uZ.value, S.uV.value] = T.in.textures;
  const k = shrink.k,
    quality = k > 0.95 ? 0 : k > 0.62 ? 1 : k > 0.545 ? 2 : k > 0.42 ? 3 : 4,
    part = (v, n) => Math.min(65535, Math.max(0, (v * 0.5 * n + 0.5) * 65535));
  sign(T.out, JX, part(U.uJit.value.x, size.x));
  sign(T.out, JY, part(U.uJit.value.y, size.y));
  sign(T.out, HOW, quality * 2 + (had ? 0 : 1));
  sign(T.out, GO, 0);
  W.uT.value = T.out.texture;
  draw(M.show, null);
  return true;
}

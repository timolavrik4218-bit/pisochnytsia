// Розумне збільшення: сцена малюється меншою, щокадру зсунута на частку точки, а повний кадр складається з кількох попередніх.
// Так дрібні деталі, яких у меншому кадрі немає, знаходяться за кілька кадрів. Працює з будь-якою відеокартою.
import * as THREE from 'three';
import { SET, saveSet } from '../core/settings.js';
import { pc } from '../core/device.js';
import { EXE } from '../core/exe.js';
import { dlssDraw, dlssFree, dlssOn } from './dlss.js';
import { fsrSharp } from './fsr.js';
import { mip } from './legacy-look.js';
import { buffer, draw, drop, pass, prepare } from './post.js';
import { R, cam, shrink } from './renderer.js';

export const PAST = ['FSR 1 від AMD', 'З попередніх кадрів'];

const NVIDIA = 2; // DLSS: у меню він має власний рядок

export const pastMode = () => (PAST[SET.past] || dlssWanted() ? SET.past : pc() ? 1 : 0);

export const dlssWanted = () => !!EXE && SET.past === NVIDIA;

export const setDlss = (on) => setPast(on ? NVIDIA : 1);

export function setPast(i) {
  SET.past = i;
  saveSet();
}

const CODE = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uT, uD, uOld, uMove; uniform vec2 uIn, uOut, uJit, uJitW, uTan; uniform vec3 uNF; uniform mat4 uCam, uWas; uniform bool uHad, uMoves;
in vec2 v; out vec4 o;
float far(float d){ return uNF.x / (uNF.y - d * uNF.z); }
vec3 ycc(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), (c.r - c.b) * 0.5, c.g * 0.5 - (c.r + c.b) * 0.25); }
vec3 rgb(vec3 c){ float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
// Старий кадр читаємо гладкою кривою, щоб він не розмивався щоразу, як камера рухається.
vec3 old(vec2 u){
  vec2 p = u * uOut, c = floor(p - 0.5) + 0.5, f = p - c,
       w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2,
       a = (c - 1.0) / uOut, b = (c + w2 / w12) / uOut, d = (c + 2.0) / uOut;
  vec4 s = vec4(textureLod(uOld, vec2(b.x, a.y), 0.0).rgb, 1.0) * w12.x * w0.y + vec4(textureLod(uOld, vec2(a.x, b.y), 0.0).rgb, 1.0) * w0.x * w12.y
         + vec4(textureLod(uOld, b, 0.0).rgb, 1.0) * w12.x * w12.y + vec4(textureLod(uOld, vec2(d.x, b.y), 0.0).rgb, 1.0) * w3.x * w12.y + vec4(textureLod(uOld, vec2(b.x, d.y), 0.0).rgb, 1.0) * w12.x * w3.y;
  return max(s.rgb / s.a, 0.0);
}
void main(){
  // Де ця точка в меншому, зсунутому кадрі.
  vec2 q = (v + uJit * 0.5) * uIn; ivec2 c = ivec2(floor(q)), top = ivec2(uIn) - 1;
  float big = dot(uOut, uOut) / dot(uIn, uIn), wn = 0.0; vec3 fine = vec3(0.0), sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(9.0), hi = vec3(-9.0); float w = 0.0, most = 0.0, near = 1e9; ivec2 at = c;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 i = clamp(c + ivec2(x, y), ivec2(0), top);
    vec2 d = vec2(c + ivec2(x, y)) + 0.5 - q; vec3 t = ycc(clamp(texelFetch(uT, i, 0).rgb, 0.0, 1.0)); float r2 = dot(d, d), k = exp(-r2 * 1.1), n = exp(-r2 * big) + 1e-6, z = far(texelFetch(uD, i, 0).r);
    sum += t * k; w += k; fine += t * n; wn += n; most = max(most, exp(-r2 * 2.5 * big)); m1 += t; m2 += t * t; lo = min(lo, t); hi = max(hi, t);
    if (z < near) { near = z; at = i; }
  }
  // now — м’яко, для щойно відкритих місць; fine — гостро, коли є з чого складати.
  vec3 now = sum / w; fine /= wn; m1 /= 9.0; m2 = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  // Звідки ця точка приїхала. Рух предметів знають промені, без них — лише рух камери.
  vec3 P = uCam[3].xyz + mat3(uCam) * vec3((v * 2.0 - 1.0) * uTan, -1.0) * min(near, 5000.0);
  vec4 h = uWas * vec4(P, 1.0); vec2 u = h.xy / max(h.w, 1e-3) * 0.5 + 0.5; float fast = 0.0;
  if (uMoves && near < 150.0) {
    vec2 s = vec2(textureSize(uMove, 0)); ivec2 i = clamp(ivec2((vec2(at) + 0.5) / uIn * s), ivec2(0), ivec2(s) - 1); vec4 g = texelFetch(uMove, i, 0);
    if (g.w > 0.5 && abs(g.z - h.w) < 1.0 + h.w * 0.1) u = v + (g.xy - uJitW * 0.5) - ((vec2(i) + 0.5) / s - uJit * 0.5);
  }
  fast = length((u - v) * uOut);
  vec3 c0 = now; float z0 = near;
  if (uHad && h.w > 0.0 && min(u.x, u.y) > 0.0 && max(u.x, u.y) < 1.0) {
    vec3 t = ycc(old(u)); float zw = textureLod(uOld, u, 0.0).a;
    // Чого в цьому кадрі поруч бути не може, те застаріло.
    float wide = mix(1.9, 1.0, smoothstep(0.2, 6.0, fast));
    vec3 a = max(m1 - m2 * wide, lo) - 0.004, b = min(m1 + m2 * wide, hi) + 0.004, mid = (a + b) * 0.5, half_ = (b - a) * 0.5, off = (t - mid) / half_; float k = max(abs(off.x), max(abs(off.y), abs(off.z)));
    vec3 held = k > 1.0 ? mid + (t - mid) / k : t;
    float moved = max(smoothstep(0.0, 3.0, fast), smoothstep(0.5, 1.0, k)); // трава на вітрі й усе, що рухається
    bool gone = zw < min(h.w, 5000.0) * 0.85 - 0.3 && near < 5000.0; // тут щойно було щось ближче
    float add = gone ? 0.6 : mix(0.2, 0.25, smoothstep(0.5, 8.0, fast)) * mix(0.1 + 0.9 * most, 0.8, moved) + 0.006 + 0.6 * smoothstep(1.0, 2.5, k) + 0.4 * smoothstep(3.0, 6.0, k);
    c0 = mix(held, gone ? now : mix(fine, now, moved), min(add, 1.0));
  }
  o = vec4(clamp(rgb(c0), 0.0, 1.0), min(z0, 5000.0));
}`;

const num = (v) => ({ value: v }),
  v2 = () => num(new THREE.Vector2());

const U = {
  uT: num(null), uD: num(null), uOld: num(null), uMove: num(null), uIn: v2(), uOut: v2(), uJit: v2(), uJitW: v2(), uTan: v2(), uNF: num(new THREE.Vector3()),
  uCam: num(new THREE.Matrix4()), uWas: num(new THREE.Matrix4()), uHad: num(false), uMoves: num(false),
};

export const jit = U.uJit.value; // зсув цього кадру, у частках екрана від −1 до 1

let M = null,
  T = null,
  ready = false,
  turn = 0,
  byNvidia = false, // попередній кадр збільшував DLSS
  had = false;

// Чи складаємо кадр із попередніх просто зараз. DLSS робить те саме, а доки він не готовий, складаємо самі.
export function pastOn() {
  if (!(shrink.k < 1) || !pastMode()) {
    pastFree();
    return false;
  }
  if (!M) {
    M = pass(CODE, U);
    prepare([M]).then(() => (ready = true));
  }
  return ready;
}

export function pastFree() {
  if (T) drop(T);
  dlssFree();
  T = null;
  had = false;
  jit.set(0, 0);
  mip[0] = 0;
}

const halton = (i, b) => {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
  return r;
};

// Зсуває камеру на частку точки. size — розмір меншого кадру.
export function shake(size) {
  const n = Math.ceil(8 / shrink.k ** 2),
    i = (turn++ % n) + 1,
    e = cam.projectionMatrix.elements;
  U.uJitW.value.copy(jit);
  jit.set(((halton(i, 2) - 0.5) * 2) / size.x, ((halton(i, 3) - 0.5) * 2) / size.y);
  // Ділення перспективи на −z: щоб картинка посунулася на jit, у матриці він зі знаком мінус.
  e[8] -= jit.x;
  e[9] -= jit.y;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  mip[0] = Math.log2(shrink.k) - 0.7;
}

export function still() {
  cam.updateProjectionMatrix();
}

// texture — менший кадр, depth — його глибина, moves — рух точок із променів або null. Показує готовий кадр на екрані.
export function pastDraw(texture, depth, moves, size) {
  R.getDrawingBufferSize(U.uOut.value);
  const { x, y } = U.uOut.value,
    nvidia = dlssWanted() && dlssOn();
  if (!T) T = { a: [0, 1].map(() => buffer({ type: THREE.HalfFloatType })) };
  if (T.a[0].width !== x || T.a[0].height !== y) {
    for (const t of T.a) t.setSize(x, y);
    had = false;
  }
  const t = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom,
    i = turn & 1;
  U.uT.value = texture;
  U.uD.value = depth;
  U.uOld.value = T.a[1 - i].texture;
  U.uMove.value = moves;
  U.uMoves.value = !!moves;
  U.uIn.value.copy(size);
  U.uTan.value.set(t * cam.aspect, t);
  U.uNF.value.set(cam.near * cam.far, cam.far, cam.far - cam.near);
  U.uCam.value.copy(cam.matrixWorld);
  const done = nvidia && dlssDraw(U, size, had && byNvidia);
  if (!done) {
    U.uHad.value = had && !byNvidia;
    draw(M, T.a[i]);
  }
  U.uWas.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  had = true;
  byNvidia = done;
  if (!done) fsrSharp(T.a[i].texture);
}

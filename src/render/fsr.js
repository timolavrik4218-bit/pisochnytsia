// FSR 1 від AMD: сцену малюємо меншою, а тоді збільшуємо до розміру екрана, відновлюючи краї (EASU) і чіткість (RCAS).
// Обидва фільтри перекладено з ffx_fsr1.h (FidelityFX Super Resolution 1.0).
// Copyright (c) 2021 Advanced Micro Devices, Inc. Ліцензія MIT, повний текст у public/licenses.txt.
import * as THREE from 'three';
import { EXE } from '../core/exe.js';
import { SET } from '../core/settings.js';
import { buffer, draw, drop, pass, prepare } from './post.js';
import { R } from './renderer.js';

export const FSR = ['Вимкнено', 'Найкраща якість', 'Якість', 'Баланс', 'Швидкість'];

// У скільки разів сцена менша за екран по ширині й висоті. Ці числа радить AMD.
const RATIO = [1, 1.3, 1.5, 1.7, 2];

// Хто ще не вибирав розмір, у того з ray tracing або DLSS сцена малюється в півтора раза меншою.
export const fsrMode = () => (RATIO[SET.fsr] ? SET.fsr : EXE && (SET.rays || SET.past === 2) ? 2 : 0);

export const fsrRatio = () => RATIO[fsrMode()];

const HEAD = `
precision highp float; precision highp int;
uniform sampler2D uT; uniform vec2 uIn, uOut; out vec4 o;
vec3 at(ivec2 p){ return texelFetch(uT, clamp(p, ivec2(0), ivec2(uIn) - 1), 0).rgb; }
float max3(vec3 c){ return max(c.r, max(c.g, c.b)); }
`;

const EASU = `
// Швидкі наближення 1/x та 1/√x, як у коді AMD.
float rcp(float a){ return uintBitsToFloat(0x7ef07ebbu - floatBitsToUint(a)); }
float rsq(float a){ return uintBitsToFloat(0x5f347d74u - (floatBitsToUint(a) >> 1u)); }
float luma(vec3 c){ return c.b * 0.5 + (c.r * 0.5 + c.g); }
vec3 sum = vec3(0.0); float weight = 0.0;
void tap(vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c){
  vec2 q = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len;
  float d2 = min(dot(q, q), clp), wB = 0.4 * d2 - 1.0, wA = lob * d2 - 1.0;
  wB *= wB; wA *= wA;
  wB = 1.5625 * wB - 0.5625;
  float w = wB * wA;
  sum += c * w; weight += w;
}
// Куди йде край і наскільки він виразний:   a
//                                         b c d
//                                           e
void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e){
  float x = d - b, y = e - a;
  float lx = clamp(abs(x) * rcp(max(abs(d - c), abs(c - b))), 0.0, 1.0), ly = clamp(abs(y) * rcp(max(abs(e - c), abs(c - a))), 0.0, 1.0);
  dir += vec2(x, y) * w;
  len += (lx * lx + ly * ly) * w;
}
void main(){
  vec2 k = uIn / uOut, pp = floor(gl_FragCoord.xy) * k + 0.5 * k - 0.5, fp = floor(pp);
  pp -= fp;
  ivec2 i = ivec2(fp);
  //    b c
  //  e f g h
  //  i j k l
  //    n o
  vec3 b = at(i + ivec2(0, -1)), c = at(i + ivec2(1, -1)), e = at(i + ivec2(-1, 0)), f = at(i), g = at(i + ivec2(1, 0)), h = at(i + ivec2(2, 0)),
       m = at(i + ivec2(-1, 1)), j = at(i + ivec2(0, 1)), q = at(i + ivec2(1, 1)), l = at(i + ivec2(2, 1)), n = at(i + ivec2(0, 2)), r = at(i + ivec2(1, 2));
  float bL = luma(b), cL = luma(c), eL = luma(e), fL = luma(f), gL = luma(g), hL = luma(h), iL = luma(m), jL = luma(j), kL = luma(q), lL = luma(l), nL = luma(n), oL = luma(r);
  vec2 dir = vec2(0.0); float len = 0.0;
  edge(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  edge(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
  edge(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  edge(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
  float d = dot(dir, dir);
  dir = d < 1.0 / 32768.0 ? vec2(1.0, 0.0) : dir * rsq(d);
  len *= 0.5; len *= len;
  float stretch = dot(dir, dir) * rcp(max(abs(dir.x), abs(dir.y)));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lob = 0.5 + (0.25 - 0.04 - 0.5) * len, clp = rcp(lob);
  tap(vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b);
  tap(vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
  tap(vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, m);
  tap(vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
  tap(-pp, dir, len2, lob, clp, f);
  tap(vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
  tap(vec2(1.0, 1.0) - pp, dir, len2, lob, clp, q);
  tap(vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
  tap(vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h);
  tap(vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
  tap(vec2(1.0, 2.0) - pp, dir, len2, lob, clp, r);
  tap(vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
  // Не виходимо за кольори чотирьох найближчих точок, щоб довкола країв не було облямівки.
  o = vec4(min(max(max(f, g), max(j, q)), max(min(min(f, g), min(j, q)), sum / weight)), 1.0);
}`;

const RCAS = `
uniform float uSharp;
float rcp(float a){ float b = uintBitsToFloat(0x7ef19fffu - floatBitsToUint(a)); return b * (-b * a + 2.0); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 b = at(p + ivec2(0, -1)), d = at(p + ivec2(-1, 0)), e = at(p), f = at(p + ivec2(1, 0)), h = at(p + ivec2(0, 1));
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
  // Найбільша чіткість, за якої жоден колір не вийде за чорне чи біле.
  vec3 lo = min(mn, e) / max(4.0 * mx, 1e-5), hi = (1.0 - max(mx, e)) / min(4.0 * mn - 4.0, -1e-5);
  float lobe = max(-(0.25 - 1.0 / 16.0), min(max3(max(-lo, hi)), 0.0)) * uSharp;
  vec3 c = (lobe * (b + d + h + f) + e) * rcp(4.0 * lobe + 1.0);
  o = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const U = {
  uT: { value: null },
  uIn: { value: new THREE.Vector2() },
  uOut: { value: new THREE.Vector2() },
  uSharp: { value: 2 ** -0.25 },
};

let M = null,
  T = null,
  ready = false;

// Чи готові шейдери. Якщо ні, збирає їх у фоні й тоді кличе done.
export function fsrReady(done) {
  if (!M) {
    M = { easu: pass(HEAD + EASU, U), rcas: pass(HEAD + RCAS, U) };
    prepare(Object.values(M)).then(() => {
      ready = true;
      done();
    });
  }
  return ready;
}

export function fsrFree() {
  if (T) drop(T);
  T = null;
}

// Збільшує картинку до розміру екрана й показує її.
export function fsrDraw(texture, size) {
  if (!T) T = { up: buffer() };
  R.getDrawingBufferSize(U.uOut.value);
  T.up.setSize(U.uOut.value.x, U.uOut.value.y);
  U.uT.value = texture;
  U.uIn.value.copy(size);
  draw(M.easu, T.up);
  fsrSharp(T.up.texture);
}

// Лише чіткість: картинка вже повного розміру.
export function fsrSharp(texture) {
  U.uT.value = texture;
  R.getDrawingBufferSize(U.uIn.value);
  draw(M.rcas, null);
}

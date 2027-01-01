// Світлові шейдери: промені сонця, затінення, сяйво, мокра земля, імла, розмитий фон і кольори.
// Сцену малюємо не на екран, а в буфер, де є глибина і яскравість понад білий: без них цього не порахувати.
import * as THREE from 'three';
import { pc } from '../core/device.js';
import { SET } from '../core/settings.js';
import { ground } from '../world/terrain.js';
import { curEnv } from './environment.js';
import { R, cam, hemi, scene, sun } from './renderer.js';

/* Вигляд кожного шейдера */

const BASE = {
  exp: 1, // яскравість
  eye: 0.35, // наскільки очі звикають до темряви
  con: 1.14, // контраст
  sat: 1.06, // насиченість
  film: 0.5, // крива тонів: 0 — природна, 1 — як на кіноплівці
  ao: 1.15, // затінення в кутках і під предметами
  sun: 0.65, // дрібні тіні від сонця
  rays: 0.35, // світло в повітрі між тінями
  beam: 0.5, // смуги світла з-за предметів
  bloom: 0.1, // сяйво
  knee: 0.9, // від якої яскравості сяє
  mist: 0, // імла над землею
  wet: 0, // мокра земля
  blur: 0, // розмитий фон
  hdr: 0, // деталі в тінях і на світлі
  sharp: 0.35, // чіткість
  low: [1, 1, 1], // відтінок тіней
  high: [1, 1, 1], // відтінок світла
  vig: 0.12, // темніші краї
};

export const LOOKS = {
  real: { ...BASE, low: [0.95, 1, 1.06], high: [1.04, 1.005, 0.96] },
  rays: { ...BASE, rays: 0.65, beam: 1.4, bloom: 0.16, knee: 0.8, con: 1.2, low: [0.94, 0.98, 1.06], high: [1.06, 1.01, 0.93], vig: 0.2 },
  vivid: { ...BASE, sat: 1.32, con: 1.2, exp: 1.14, film: 0.1, rays: 0.1, beam: 0.3, bloom: 0.07, sharp: 0.5, low: [0.96, 1.01, 1.05], high: [1, 1.01, 1], vig: 0 },
  soft: { ...BASE, con: 1.08, exp: 0.98, film: 0.3, bloom: 0.16, knee: 0.25, ao: 0.8, sun: 0.35, sharp: 0, low: [1.03, 1, 1.03], high: [1.03, 1, 0.98] },
  gold: { ...BASE, rays: 0.7, beam: 1.1, bloom: 0.16, knee: 0.7, con: 1.18, sat: 1.1, low: [0.98, 0.95, 1.02], high: [1.2, 1.02, 0.78], vig: 0.22 },
  mist: { ...BASE, mist: 1, rays: 0.7, beam: 0.9, con: 1.1, sat: 0.88, exp: 1.06, bloom: 0.14, knee: 0.7, low: [0.92, 1, 1.08], high: [0.98, 1.01, 1.03], vig: 0.15 },
  wet: { ...BASE, wet: 1, con: 1.2, sat: 0.98, exp: 0.96, bloom: 0.14, low: [0.91, 1, 1.08], high: [1.01, 1.01, 1], vig: 0.2 },
  focus: { ...BASE, blur: 1, con: 1.16, sat: 1.12, bloom: 0.14, sharp: 0.45, high: [1.03, 1, 0.97], vig: 0.2 },
  hdr: { ...BASE, hdr: 1, sharp: 0.9, con: 1.12, sat: 1.14, film: 0.2, ao: 1.3, rays: 0.1, beam: 0.3, bloom: 0, knee: 0, vig: 0 },
};

/* Код шейдерів */

const HEAD = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
in vec2 v; out vec4 o;
uniform sampler2D uC, uD, uI;
uniform vec2 uR, uTan;
uniform vec3 uNF;
uniform mat4 uCam;
float Z(vec2 p){ return uNF.x / (uNF.y - textureLod(uD, p, 0.0).r * uNF.z); }
vec3 ray(vec2 p){ return vec3((p * 2.0 - 1.0) * uTan, -1.0); }
// Глибина відома лише в центрі точки кадру, тому й промінь беремо звідти, інакше рівні стіни йдуть смугами.
vec2 spot(vec2 p){ return (floor(p * uR - 0.25) + 0.5) / uR; }
vec3 P(vec2 p){ p = (floor(p * uR) + 0.5) / uR; return ray(p) * Z(p); }
vec2 onScreen(vec3 p){ return p.xy / -p.z / uTan * 0.5 + 0.5; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lin(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 enc(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 at(vec2 p){ return lin(textureLod(uC, p, 0.0).rgb); }
// Куди повернута поверхня: беремо ті сусідні точки, що лежать на ній, а не за її краєм.
vec3 normalAt(vec2 u, vec3 p){
  vec2 e = 1.0 / uR;
  vec3 l = P(u - vec2(e.x, 0.0)), r = P(u + vec2(e.x, 0.0)), d = P(u - vec2(0.0, e.y)), t = P(u + vec2(0.0, e.y));
  return normalize(cross(abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, abs(d.z - p.z) < abs(t.z - p.z) ? p - d : t - p));
}
`;

// Затінення, промені й дрібні тіні. Результат: затінення, промені, тінь, відстань.
const LIGHT = `
uniform sampler2DShadow uSM; uniform mat4 uSMat; uniform vec3 uSunV, uSunP; uniform float uShadow, uTiny;
float lit(vec3 w, float bias){
  vec3 s = (uSMat * vec4(w, 1.0)).xyz;
  if (min(s.x, min(s.y, s.z)) < 0.0 || max(s.x, max(s.y, s.z)) > 1.0) return 1.0;
  return textureLod(uSM, vec3(s.xy, s.z - bias), 0.0);
}
void main(){
  vec2 c = spot(v);
  float z = Z(c), n = ign(gl_FragCoord.xy), ao = 1.0, shade = 1.0;
  vec3 r = ray(c), p = r * z;
  if (z < 90.0) {
    vec3 N = normalAt(c, p);
    float rad = 0.35 + 0.6 * smoothstep(1.0, 8.0, z), px = min(rad / z / uTan.y * 0.5, 0.2), s = 0.0;
    for (int i = 0; i < AO; i++) {
      float a = (float(i) + n) / float(AO), w = a * 17.0 + n * 6.2832;
      vec3 q = P(c + vec2(cos(w) * uR.y / uR.x, sin(w)) * px * a) - p;
      float d = dot(q, q);
      s += max(dot(q, N) - 0.004 - z * 0.0016, 0.0) / (d + 0.004) * max(1.0 - d / (rad * rad), 0.0);
    }
    ao = mix(max(1.0 - s * rad * 1.9 / float(AO), 0.0), 1.0, smoothstep(45.0, 90.0, z));
    if (uTiny > 0.0 && z < 45.0) {
      float len = 0.1 + z * 0.016, hit = 0.0;
      vec3 st = uSunV * len / float(TINY), q = p + N * 0.002 * z + st * (n - 0.5);
      for (int i = 0; i < TINY; i++) {
        q += st;
        float d = -q.z - Z(onScreen(q));
        if (d > 0.002 * z && d < 0.08 + z * 0.012) { hit = 1.0; break; }
      }
      vec3 w = (uCam * vec4(p + N * (0.03 + z * 0.002), 1.0)).xyz;
      shade = 1.0 - hit * smoothstep(0.02, 0.25, dot(N, uSunV)) * (uShadow > 0.5 ? lit(w, 0.0008) : 1.0) * smoothstep(45.0, 25.0, z);
    }
  }
  float far = min(z, 60.0), g = 0.0;
  if (uShadow > 0.5) {
    vec3 a = uCam[3].xyz, b = mat3(uCam) * r * far;
    for (int i = 0; i < RAYS; i++) g += lit(a + b * (float(i) + n) / float(RAYS), 0.0015);
    g *= far / 60.0 / float(RAYS);
  } else if (uSunP.z > 0.0) {
    // Без карти тіней: скільки неба видно дорогою до сонця.
    vec2 to = uSunP.xy - c;
    for (int i = 0; i < RAYS; i++) g += step(uNF.y * 0.9, Z(c + to * (float(i) + n) / float(RAYS)));
    g *= max(1.0 - length(to * vec2(uR.x / uR.y, 1.0)) * 0.6, 0.0) / float(RAYS);
  }
  o = vec4(ao, g, shade, z);
}`;

// Згладжує шум, не розмиваючи країв предметів.
const SMOOTH = `
uniform vec2 uStep;
void main(){
  vec4 c = textureLod(uI, v, 0.0); vec3 s = c.rgb; float w = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec4 q = textureLod(uI, v + uStep * float(i), 0.0);
    float k = exp(-float(i * i) * 0.09) * max(1.0 - abs(q.a - c.a) / (0.05 * c.a + 0.03), 0.0);
    s += q.rgb * k; w += k;
  }
  o = vec4(s / w, c.a);
}`;

// Небо довкола сонця, видиме поміж предметами. Розтягнуте від сонця, воно стає смугами світла.
const SUN = `
uniform vec3 uSunV;
void main(){
  vec2 e = 0.5 / uR; float s = 0.0;
  for (int i = 0; i < 4; i++) s += step(uNF.y * 0.9, Z(v + vec2(i < 2 ? -e.x : e.x, i == 0 || i == 2 ? -e.y : e.y) * 3.0));
  o = vec4(min(at(v), 3.0) * s * 0.25 * pow(max(dot(normalize(ray(v)), uSunV), 0.0), 36.0), 1.0);
}`;

const SPREAD = `
uniform vec3 uSunP; uniform vec2 uStep;
void main(){
  vec2 d = (uSunP.xy - v) * uStep.x; vec3 s = vec3(0.0);
  for (int i = 0; i < 8; i++) s += textureLod(uI, v + d * float(i), 0.0).rgb;
  o = vec4(s / 8.0, 1.0);
}`;

/* Сяйво: зменшуємо яскраві місця кілька разів, а тоді збираємо назад */

const BRIGHT = `
uniform float uKnee;
vec3 take(vec2 p){ vec3 c = min(at(p), 12.0); float m = max(c.r, max(c.g, c.b)); return c * max(m - uKnee, 0.0) / max(m, 0.0001); }
void main(){
  vec2 e = 1.0 / uR; vec3 s = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) {
    vec3 c = take(v + vec2(i < 2 ? -e.x : e.x, i == 0 || i == 2 ? -e.y : e.y));
    float k = 1.0 / (1.0 + lum(c)); // поодинокі яскраві точки не мають блимати
    s += c * k; w += k;
  }
  o = vec4(s / w, 1.0);
}`;

const DOWN = `
uniform vec2 uStep;
void main(){
  vec3 s = textureLod(uI, v, 0.0).rgb * 4.0;
  s += textureLod(uI, v + uStep, 0.0).rgb + textureLod(uI, v - uStep, 0.0).rgb;
  s += textureLod(uI, v + vec2(uStep.x, -uStep.y), 0.0).rgb + textureLod(uI, v - vec2(uStep.x, -uStep.y), 0.0).rgb;
  o = vec4(s / 8.0, 1.0);
}`;

const UP = `
uniform vec2 uStep;
void main(){
  vec2 e = uStep; vec3 s = vec3(0.0);
  s += textureLod(uI, v + vec2(-e.x * 2.0, 0.0), 0.0).rgb + textureLod(uI, v + vec2(e.x * 2.0, 0.0), 0.0).rgb;
  s += textureLod(uI, v + vec2(0.0, e.y * 2.0), 0.0).rgb + textureLod(uI, v + vec2(0.0, -e.y * 2.0), 0.0).rgb;
  s += (textureLod(uI, v + vec2(-e.x, e.y), 0.0).rgb + textureLod(uI, v + e, 0.0).rgb + textureLod(uI, v - e, 0.0).rgb + textureLod(uI, v + vec2(e.x, -e.y), 0.0).rgb) * 2.0;
  o = vec4(s / 12.0, 1.0);
}`;

// Вода, лід і мокра земля відбивають усе, що видно на екрані, а далі — небо.
const MIRROR = `
uniform vec3 uTop, uHor; uniform float uTime, uWet;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
void main(){
  vec2 s = spot(v); vec4 base = textureLod(uC, s, 0.0);
  // Прозорістю в кадрі позначено воду й лід (mirror у materials.js).
  float water = smoothstep(0.97, 0.8, base.a), z = Z(s); o = vec4(0.0);
  if (z > 120.0 || (uWet < 0.01 && water < 0.01)) return;
  vec3 p = ray(s) * z, N = normalAt(s, p), nw = mat3(uCam) * N;
  water *= smoothstep(0.5, 0.8, nw.y);
  // Трава й зелені пагорби не блищать.
  float flat_ = 0.0, even = uWet * smoothstep(0.86, 0.95, nw.y) * (1.0 - smoothstep(0.05, 0.3, (base.g - max(base.r, base.b)) / (base.g + 0.01)));
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * 2.0 / uR;
    flat_ += 1.0 - smoothstep(0.004, 0.02, abs(dot(P(s + d) - p, N)) / (0.2 + z * 0.2));
  }
  even *= smoothstep(1.4, 2.2, flat_);
  float on = max(water, even);
  if (on < 0.02) return;
  vec3 w = (uCam * vec4(p, 1.0)).xyz, V = normalize(w - uCam[3].xyz);
  float pool = max(water, smoothstep(0.42, 0.54, n2(w.xz * 0.55) * 0.7 + n2(w.xz * 1.9 + 7.0) * 0.3) * smoothstep(0.985, 0.998, nw.y));
  vec2 q = w.xz * 5.0;
  vec2 g = vec2(n2(q + uTime * 0.8) - n2(q + vec2(0.4, 0.0) + uTime * 0.8), n2(q - uTime * 0.7) - n2(q + vec2(0.0, 0.4) - uTime * 0.7));
  vec3 M = normalize(mix(nw, vec3(0.0, 1.0, 0.0), pool) + vec3(g.x, 0.0, g.y) * mix(mix(0.06, 0.02, pool), 0.05, water)), D = reflect(V, M);
  float slant = 1.0 - max(dot(-V, M), 0.0), fres = mix(mix(0.05 + 0.5 * pow(slant, 5.0), 0.16 + 0.84 * pow(slant, 4.0), pool), 0.05 + 0.95 * pow(slant, 4.0), water);
  vec3 dv = transpose(mat3(uCam)) * D;
  float up = max(D.y, 0.0);
  vec3 c = lin(mix(uHor, uTop, pow(min(1.0, up * 1.6), 0.6)));
  // Небо з хмарами, якщо потрібна його частина є на екрані.
  if (dv.z < -0.01) {
    vec2 u = onScreen(dv);
    vec2 b = smoothstep(vec2(0.0), vec2(0.12), u) * smoothstep(vec2(1.0), vec2(0.88), u);
    if (Z(u) > uNF.y * 0.9) c = mix(c, min(at(u), 3.0), b.x * b.y);
  }
  float t = 0.0, st = 0.04 + z * 0.02, n = ign(gl_FragCoord.xy);
  for (int i = 0; i < MARCH; i++) {
    t += st * (i == 0 ? 0.4 + n * 0.6 : 1.0);
    vec3 a = p + dv * t;
    if (a.z > -0.06) break;
    vec2 u = onScreen(a);
    if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break;
    float d = -a.z - Z(u);
    if (d > 0.0 && d < st * 1.6 + 0.15) {
      float lo = t - st, hi = t;
      for (int k = 0; k < 5; k++) {
        float m = (lo + hi) * 0.5; vec3 b = p + dv * m;
        if (-b.z > Z(onScreen(b))) hi = m; else lo = m;
      }
      u = onScreen(p + dv * hi);
      vec2 b = smoothstep(vec2(0.0), vec2(0.1), u) * smoothstep(vec2(1.0), vec2(0.9), u);
      c = mix(c, min(at(u), 4.0), b.x * b.y);
      break;
    }
    st *= 1.18;
  }
  o = vec4(c * fres, mix(0.6, 1.0, pool)) * on * smoothstep(120.0, 70.0, z);
}`;

// Розмитий фон: що далі від того, на що дивишся, то сильніше.
const LENS = `
uniform sampler2D uE;
float soft(float z){
  float f = 1.0 / textureLod(uE, vec2(0.5), 0.0).g;
  return clamp(z > f ? (1.0 - f / z) * mix(1.15, 0.3, smoothstep(3.0, 60.0, f)) - 0.12 : (1.0 / z - 1.0 / f) * 1.3 - 0.1, 0.0, 1.0);
}
void main(){
  float z0 = Z(v), k0 = soft(z0), w = 1.0, big = k0, n = ign(gl_FragCoord.xy) * 6.2832;
  vec3 s = at(v);
  float rad = 0.017;
  for (int i = 0; i < LENSES; i++) {
    float a = (float(i) + 0.5) / float(LENSES), r = sqrt(a), t = float(i) * 2.39996 + n;
    vec2 u = v + vec2(cos(t) * uR.y / uR.x, sin(t)) * r * rad;
    float z = Z(u), k = soft(z);
    // Чітке спереду не розтікається на фон.
    float m = smoothstep(r - 0.25, r + 0.05, z > z0 ? min(k, k0 + 0.02) : k);
    vec3 c = min(at(u), 6.0);
    m *= 1.0 + lum(c);
    s += c * m; w += m; big += k * step(0.01, m) * step(z, z0);
  }
  o = vec4(s / w, clamp(max(k0, big / float(LENSES) * 1.4), 0.0, 1.0));
}`;

// Одна точка: середня яскравість кадру й відстань до того, що під прицілом. Змінюються плавно.
const EYE = `
uniform sampler2D uE; uniform float uDt;
void main(){
  float s = 0.0, f = 1e5;
  for (int i = 0; i < 64; i++) s += log(lum(min(at((vec2(float(i % 8), float(i / 8)) + 0.5) / 8.0), 2.0)) + 0.003);
  for (int i = 0; i < 9; i++) f = min(f, Z(0.5 + (vec2(float(i % 3), float(i / 3)) - 1.0) * 0.012));
  vec4 was = textureLod(uE, vec2(0.5), 0.0), now = vec4(exp(s / 64.0), 1.0 / f, 0.0, 1.0);
  o = was.a < 0.5 ? now : vec4(mix(was.r, now.r, 1.0 - exp(-uDt * 1.6)), mix(was.g, now.g, 1.0 - exp(-uDt * 7.0)), 0.0, 1.0);
}`;

const FINAL = `
uniform sampler2D uL, uG, uW, uB, uE, uS;
uniform vec2 uH;
uniform vec3 uSun, uSunC, uFogC, uLow, uHigh;
uniform float uExp, uEye, uCon, uSat, uFilm, uAO, uTiny, uRays, uBeam, uBloom, uMist, uBlur, uHdr, uSharp, uVig, uBase, uDim;
// Половинний буфер накладаємо з оглядом на глибину, щоб довкола предметів не було ореолів.
vec4 wet = vec4(0.0);
vec3 light(float z){
  vec2 f = v * uH - 0.5, b = floor(f); f -= b;
  vec3 s = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(float(i & 1), float(i >> 1)); vec2 u = (b + d + 0.5) / uH; vec4 q = textureLod(uL, u, 0.0);
    float k = (d.x > 0.5 ? f.x : 1.0 - f.x) * (d.y > 0.5 ? f.y : 1.0 - f.y) / (0.01 + abs(q.a - z) / z) + 1e-5;
    s += q.rgb * k; wet += textureLod(uW, u, 0.0) * k; w += k;
  }
  wet /= w;
  return s / w;
}
vec3 natural(vec3 c){
  float x = min(c.r, min(c.g, c.b)); c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
  float q = 1.0 - 0.0576 / (p + 0.24 - 0.76); return mix(c * q / p, vec3(q), 1.0 - 1.0 / (0.15 * (p - q) + 1.0));
}
vec3 cinema(vec3 x){ return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 e = 1.0 / uR; vec4 src = textureLod(uC, v, 0.0); vec3 c = src.rgb;
  float z = Z(v); bool sky = z > uNF.y * 0.9;
  if (uSharp > 0.0 && !sky) {
    vec3 a = textureLod(uC, v + vec2(e.x, 0.0), 0.0).rgb, b = textureLod(uC, v - vec2(e.x, 0.0), 0.0).rgb,
         d = textureLod(uC, v + vec2(0.0, e.y), 0.0).rgb, f = textureLod(uC, v - vec2(0.0, e.y), 0.0).rgb;
    vec3 lo = min(c, min(min(a, b), min(d, f))), hi = max(c, max(max(a, b), max(d, f)));
    c = clamp(c + (c * 4.0 - a - b - d - f) * 0.16 * uSharp, lo - 0.06 * uSharp, hi + 0.06 * uSharp);
  }
  c = lin(c);
  vec3 L = light(z);
  float far = 0.0;
  if (uBlur > 0.0) { vec4 b = textureLod(uB, v, 0.0); far = smoothstep(0.06, 0.45, b.a) * uBlur; c = mix(c, b.rgb, far); }
  if (!sky) {
    // Затінення слабше на яскравому і підбирає колір самої поверхні.
    vec3 t = min(c * 1.4, 0.9); float a = mix(1.0, L.r, uAO * (1.0 - 0.5 * far));
    vec3 k = max(vec3(a), ((a * (2.0404 * t - 0.3324) - 4.7951 * t + 0.6417) * a + 2.7552 * t + 0.6903) * a);
    c *= mix(k, vec3(1.0), smoothstep(0.5, 2.0, lum(c)) * 0.6);
    c *= 1.0 - (1.0 - L.b) * uTiny * uDim;
    // Мокре темнішає, а вода — ні.
    c = c * mix(1.0, 0.4, wet.a * smoothstep(0.8, 0.97, src.a)) + wet.rgb;
  }
  vec3 r = mat3(uCam) * normalize(ray(v)); float m = dot(r, uSun), len = sky ? 260.0 : z * length(ray(v));
  // До сонця повітря світиться сильніше, а в тіні майже не світиться.
  float ph = 0.05 + 0.95 * pow(0.3 / sqrt(max(1.49 - 1.4 * m, 0.01)), 3.0) * 1.2, open = clamp(L.g * 60.0 / min(z, 60.0), 0.0, 1.0);
  if (uMist > 0.0) {
    float y = max(uCam[3].y - uBase, -3.0) / 5.0, d = max(r.y * len / 5.0, -1.6);
    float q = 0.02 * uMist * len * exp(-y) * (abs(d) > 0.001 ? (1.0 - exp(-d)) / d : 1.0);
    vec3 f = mix(uFogC * 1.1, uSunC, clamp(ph * 0.8, 0.0, 0.6)) * mix(0.6, 1.0, open);
    c = mix(c, f, 1.0 - exp(-max(q, 0.0)));
  }
  c += uSunC * (1.0 - exp(-L.g * open * ph * uRays * 1.1)) * mix(1.0, 0.35, smoothstep(60.0, 300.0, z));
  // На близькій землі смуги світла схожі на дим, тож там вони слабші.
  c += textureLod(uS, v, 0.0).rgb * uBeam * mix(0.35, 1.0, smoothstep(3.0, 40.0, z)) / (1.0 + lum(c));
  vec3 g = textureLod(uG, v, 0.0).rgb;
  c += g * uBloom;
  c *= uExp * mix(1.0, clamp(sqrt(0.16 / max(textureLod(uE, vec2(0.5), 0.0).r, 0.004)), 0.75, 2.2), uEye);
  // HDR: великі темні й світлі плями вирівнюємо, а дрібні деталі лишаємо.
  if (uHdr > 0.0) c *= mix(1.0, clamp(pow(0.2 / max(lum(g) / 6.0, 0.01), 0.38), 0.6, 1.9), uHdr);
  c = 0.18 * pow(c / 0.18, vec3(uCon));
  c = max(mix(vec3(lum(c)), c, uSat), 0.0);
  c = enc(mix(natural(c), cinema(c * 0.85), uFilm));
  // Небо фарбуємо слабше, щоб лишалося небом.
  c *= mix(vec3(1.0), mix(uLow, uHigh, smoothstep(0.05, 0.85, lum(c))), sky ? 0.45 : 1.0);
  float q = length(v - 0.5) * 1.414; c *= 1.0 - uVig * q * q * q;
  o = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

/* Проходи */

const v3 = () => ({ value: new THREE.Vector3() }),
  v2 = () => ({ value: new THREE.Vector2() }),
  num = () => ({ value: 0 }),
  tex = () => ({ value: null });

const U = {
  uC: tex(), uD: tex(), uI: tex(), uL: tex(), uG: tex(), uW: tex(), uB: tex(), uE: tex(), uS: tex(), uSM: tex(),
  uR: v2(), uH: v2(), uTan: v2(), uStep: v2(), uNF: v3(),
  uCam: { value: new THREE.Matrix4() }, uSMat: { value: new THREE.Matrix4() },
  uSun: v3(), uSunV: v3(), uSunP: v3(), uSunC: v3(), uFogC: v3(), uTop: v3(), uHor: v3(), uLow: v3(), uHigh: v3(),
  uShadow: num(), uTime: num(), uDt: num(), uBase: num(), uDim: num(), uKnee: num(),
  uExp: num(), uEye: num(), uCon: num(), uSat: num(), uFilm: num(), uAO: num(), uTiny: num(), uRays: num(),
  uBeam: num(), uBloom: num(), uMist: num(), uWet: num(), uBlur: num(), uHdr: num(), uSharp: num(), uVig: num(),
};

const post = new THREE.Scene(),
  flat = new THREE.Camera(),
  page = new THREE.Mesh(new THREE.BufferGeometry());

// Один великий трикутник накриває весь екран.
page.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

page.frustumCulled = false;

post.add(page);

let M = null, // матеріали
  T = null, // буфери
  ready = false,
  prev = 0;

function pass(code, defines, add) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: U,
    defines,
    vertexShader: 'in vec3 position; out vec2 v; void main(){ v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: HEAD + code,
    depthTest: false,
    depthWrite: false,
    ...(add && { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
  });
}

// Готує шейдери у фоні. Поки не готові, гра малює без них, а не завмирає.
export function lightReady() {
  if (M) return ready;
  const k = pc() ? 1 : 0.55,
    n = (x) => Math.round(x * k);
  M = {
    light: pass(LIGHT, { AO: n(14), TINY: n(9), RAYS: n(20) }),
    smooth: pass(SMOOTH),
    sun: pass(SUN),
    spread: pass(SPREAD),
    bright: pass(BRIGHT),
    down: pass(DOWN),
    up: pass(UP, null, true),
    mirror: pass(MIRROR, { MARCH: n(34) }),
    lens: pass(LENS, { LENSES: n(34) }),
    eye: pass(EYE),
    final: pass(FINAL),
  };
  const all = new THREE.Scene();
  for (const m of Object.values(M)) all.add(new THREE.Mesh(page.geometry, m));
  R.compileAsync(all, flat).then(() => (ready = true));
  return false;
}

/* Буфери */

const LEVELS = 6;

function make(o) {
  return new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    ...o,
  });
}

function fit(w, h) {
  if (!T) {
    T = { main: make({ samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4) }), a: make(), b: make(), wet: make(), lens: make(), beam: [make(), make()], eye: [make(), make()], glow: [] };
    // З цією позначкою рушій бере ті самі шейдери предметів, що й для екрана, і не збирає їх наново.
    T.main.isXRRenderTarget = true;
    T.main.texture.colorSpace = R.outputColorSpace;
    for (let i = 0; i < LEVELS; i++) T.glow.push(make());
    for (const t of T.eye) t.setSize(1, 1);
  }
  if (T.w === w && T.h === h) return;
  T.w = w;
  T.h = h;
  const half = (k) => [Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k))];
  T.main.setSize(w, h);
  for (const t of [T.a, T.b, T.wet, T.lens]) t.setSize(...half(2));
  for (const t of T.beam) t.setSize(...half(4));
  T.glow.forEach((t, i) => t.setSize(...half(2 << i)));
  U.uR.value.set(w, h);
  U.uH.value.set(T.a.width, T.a.height);
}

// Звільняє пам'ять, коли ввімкнено інший шейдер.
export function lightFree() {
  if (!T) return;
  for (const t of [T.main, T.a, T.b, T.wet, T.lens, ...T.beam, ...T.eye, ...T.glow]) t.dispose();
  T.main.depthTexture.dispose();
  T = null;
}

function draw(m, target, input, sx, sy) {
  page.material = m;
  if (input) U.uI.value = input.texture;
  if (sx !== undefined) U.uStep.value.set(sx, sy);
  R.setRenderTarget(target);
  R.render(post, flat);
}

const hex = new THREE.Color(),
  sunAt = new THREE.Vector3();

const linear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

function set(L) {
  const u = U,
    t = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom,
    now = performance.now() / 1000,
    map = R.shadowMap.enabled && sun.castShadow && sun.shadow.map ? sun.shadow.map.depthTexture : null;
  u.uC.value = T.main.texture;
  u.uD.value = T.main.depthTexture;
  u.uTan.value.set(t * cam.aspect, t);
  u.uNF.value.set(cam.near * cam.far, cam.far, cam.far - cam.near);
  u.uCam.value.copy(cam.matrixWorld);
  u.uSM.value = map;
  u.uShadow.value = map ? 1 : 0;
  u.uSMat.value.copy(sun.shadow.matrix);
  u.uSun.value.copy(sun.position).sub(sun.target.position).normalize();
  u.uSunV.value.copy(u.uSun.value).transformDirection(cam.matrixWorldInverse);
  sunAt.copy(u.uSunV.value);
  u.uSunP.value.set((sunAt.x / -sunAt.z / u.uTan.value.x) * 0.5 + 0.5, (sunAt.y / -sunAt.z / u.uTan.value.y) * 0.5 + 0.5, -sunAt.z);
  const k = Math.min(1.2, sun.intensity);
  u.uSunC.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(k);
  // Яку частку світла забирає тінь: уночі сонця майже немає.
  u.uDim.value = sun.intensity / (sun.intensity + hemi.intensity + 0.001);
  const fog = scene.fog.color;
  u.uFogC.value.set(linear(fog.r), linear(fog.g), linear(fog.b));
  hex.setHex(curEnv.top);
  u.uTop.value.set(hex.r, hex.g, hex.b);
  hex.setHex(curEnv.hor);
  u.uHor.value.set(hex.r, hex.g, hex.b);
  u.uTime.value = now % 1000;
  u.uDt.value = Math.min(0.1, now - prev);
  prev = now;
  u.uBase.value = ground(cam.position.x, cam.position.z);
  for (const [n, key] of [['uExp', 'exp'], ['uEye', 'eye'], ['uCon', 'con'], ['uSat', 'sat'], ['uFilm', 'film'], ['uAO', 'ao'], ['uTiny', 'sun'], ['uRays', 'rays'], ['uBeam', 'beam'], ['uBloom', 'bloom'], ['uKnee', 'knee'], ['uMist', 'mist'], ['uWet', 'wet'], ['uBlur', 'blur'], ['uHdr', 'hdr'], ['uSharp', 'sharp'], ['uVig', 'vig']]) u[n].value = L[key];
  // Під дощем мокро з будь-яким світловим шейдером.
  if (SET.weather === 1) u.uWet.value = 1;
  u.uLow.value.fromArray(L.low);
  u.uHigh.value.fromArray(L.high);
}

// Малює кадр із вибраним виглядом.
export function lightDraw(L) {
  const s = R.getDrawingBufferSize(new THREE.Vector2());
  fit(s.x, s.y);
  R.setRenderTarget(T.main);
  R.render(scene, cam);
  set(L);
  const auto = R.autoClear,
    px = 1 / T.a.width,
    py = 1 / T.a.height;
  R.autoClear = false;
  draw(M.light, T.a);
  draw(M.smooth, T.b, T.a, px, 0);
  draw(M.smooth, T.a, T.b, 0, py);
  T.eye.reverse();
  U.uE.value = T.eye[1].texture;
  draw(M.eye, T.eye[0]);
  U.uE.value = T.eye[0].texture;
  draw(M.mirror, T.wet);
  if (L.blur) draw(M.lens, T.lens);
  // Смуги світла видно, лише коли сонце перед очима або трохи збоку.
  const [b0, b1] = T.beam,
    at = U.uSunP.value,
    out = Math.max(0, Math.abs(at.x - 0.5) - 0.5, Math.abs(at.y - 0.5) - 0.5),
    seen = at.z > 0 ? Math.max(0, 1 - out * 1.6) : 0;
  U.uBeam.value *= seen;
  if (U.uBeam.value) {
    draw(M.sun, b0);
    for (const [to, from, k] of [[b1, b0, 0.11], [b0, b1, 0.11 / 8], [b1, b0, 0.11 / 64]]) draw(M.spread, to, from, k, 0);
  }
  const g = T.glow;
  draw(M.bright, g[0]);
  for (let i = 1; i < LEVELS; i++) draw(M.down, g[i], g[i - 1], 1 / g[i - 1].width, 1 / g[i - 1].height);
  for (let i = LEVELS - 1; i > 0; i--) draw(M.up, g[i - 1], g[i], 0.5 / g[i].width, 0.5 / g[i].height);
  U.uL.value = T.a.texture;
  U.uS.value = b1.texture;
  U.uG.value = g[0].texture;
  U.uW.value = T.wet.texture;
  U.uB.value = T.lens.texture;
  draw(M.final, null);
  R.autoClear = auto;
}

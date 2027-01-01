// Шейдери променів. Промені справжні: кожен шукає перетин із формами предметів, а не з тим, що видно на екрані.
import { LAND, TOP } from '../../world/terrain.js';
import { CLOUD } from '../living.js';

/* Спільне */

const BASE = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
uniform mat4 uCam, uWas; uniform vec3 uNF; uniform vec2 uTan, uR, uAt, uJit;
in vec2 v;
const float PI = 3.14159265;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lin(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 enc(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 ray(vec2 p){ return vec3((p * 2.0 - 1.0 - uJit) * uTan, -1.0); }
// Глибина відома лише в одному місці кожної точки кадру (uAt).
vec2 spot(vec2 p){ return (floor(p * uR - 0.25) + uAt) / uR; }
float far(float d){ return uNF.x / (uNF.y - d * uNF.z); }
// Рід поверхні: 0 — небо, 0,75 — трава, 1 — звичайна, до 2 — світиться сама. Разом із ним записано номер предмета.
float kindOf(float w){ return mod(w, 4.0); }
int whose(float w){ return int(w * 0.25) - 1; }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2s(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
// Нахил хвиль на воді: великі повільні й дрібні брижі. Здалеку дрібне зливається.
vec2 waves(vec2 p, float t, float d){
  vec2 s = vec2(0.0), q; float e = 0.12;
  q = p * 0.9 + vec2(0.31, 0.17) * t; s += vec2(n2s(q + vec2(e, 0.0)) - n2s(q - vec2(e, 0.0)), n2s(q + vec2(0.0, e)) - n2s(q - vec2(0.0, e))) * 0.16;
  q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) * 2.3 - vec2(0.45, 0.28) * t; vec2 r = vec2(n2s(q + vec2(e, 0.0)) - n2s(q - vec2(e, 0.0)), n2s(q + vec2(0.0, e)) - n2s(q - vec2(0.0, e))) * 0.1;
  s += vec2(r.x * 0.8 + r.y * 0.6, r.y * 0.8 - r.x * 0.6) / (1.0 + d * 0.03);
  q = p * 6.1 + vec2(-0.7, 0.9) * t; s += vec2(n2s(q + vec2(e, 0.0)) - n2s(q - vec2(e, 0.0)), n2s(q + vec2(0.0, e)) - n2s(q - vec2(0.0, e))) * 0.045 / (1.0 + d * 0.12);
  return s;
}
// Яскраве не обрізаємо, а м'яко притискаємо, як на плівці; темне й середнє лишається, як було.
vec3 film(vec3 c){ float m = max(c.r, max(c.g, c.b)); if (m <= 0.55) return c; float k = 0.55 + 0.45 * (1.0 - exp((0.55 - m) / 0.45)); return mix(c * k / m, vec3(k), smoothstep(1.0, 6.0, m) * 0.6); }
`;

// Світло сцени й небо.
const LIGHT = `
uniform vec3 uSunD, uSunE, uSky, uSoilL, uTop_, uHor_, uBot_, uDisc, uSun, uCol, uFog, uMist, uGrass;
uniform float uTime, uLit, uHaze; uniform bool uClouds;
uniform vec4 uLamp[28]; uniform int uLamps;
${CLOUD}
// Розсіяне світло з усіх боків, як його рахує звичайний кадр.
vec3 ambient(vec3 n){ return mix(uSoilL, uSky, 0.5 + 0.5 * n.y); }
// Те саме світло, розкладене за напрямами: разом вони дають рівно ambient.
vec3 heaven(vec3 d){ return max(mix(uSoilL, uSky, 0.5 + 0.75 * d.y), 0.0); }
// Лампа, фара чи вогонь: скільки світла падає на поверхню.
vec3 lamp(int i, vec3 p, vec3 n){
  vec4 a = uLamp[i * 4], b = uLamp[i * 4 + 1], c = uLamp[i * 4 + 2];
  vec3 l = a.xyz - p; float d = length(l); l /= max(d, 1e-4);
  float k = max(dot(n, l), 0.0) * (a.w > 0.0 ? pow(clamp(1.0 - d / a.w, 0.0, 1.0), b.w) : 1.0);
  if (c.w > -1.5) k *= smoothstep(c.w, uLamp[i * 4 + 3].x, dot(l, c.xyz));
  return b.rgb * k;
}
vec3 lamps(vec3 p, vec3 n){ vec3 s = vec3(0.0); for (int i = 0; i < uLamps; i++) s += lamp(i, p, n); return s; }
// Небо таким, яким його видно, разом із хмарами.
vec3 heavens(vec3 d, bool clouds){
  float h = d.y;
  vec3 c = h > 0.0 ? mix(uHor_, uTop_, pow(min(1.0, h * 1.6), 0.6)) : mix(uHor_, uBot_, min(1.0, -h * 4.0));
  float s = max(0.0, dot(d, uSun));
  c += uDisc * (smoothstep(0.9990, 0.9996, s) + pow(s, 400.0) * 0.5 + pow(s, 14.0) * 0.12);
  c = mix(c, uFog, uHaze);
  if (clouds && uClouds && h > 0.02) { vec4 q = cloud(d); c = mix(c, q.rgb, q.a); }
  return lin(c);
}
float fogged(float d){ return uMist.y > uMist.x ? smoothstep(uMist.x, uMist.y, d) : 0.0; }
vec3 haze(vec3 c, float d){ return lin(mix(enc(c), uFog, fogged(d))); }
`;

// Предмети й пошук перетинів.
const WORLD = `
uniform sampler2D uTree, uTri, uObj, uMat; uniform sampler2DArray uTex;
uniform int uRoot, uPane, uMost, uHill;
const int END = 9999999;
vec4 cell(sampler2D t, int i){ return texelFetch(t, ivec2(i & 1023, i >> 10), 0); }
${LAND}
// Земля: на рівному це площина, а на пагорбах ідемо за формулою висоти.
float soil(vec3 o, vec3 d, float most){
  vec2 a = o.xz - vec2(4.0, 0.0);
  float A = max(dot(d.xz, d.xz), 1e-9), B = dot(a, d.xz), C = dot(a, a) - 2116.0, t = 0.0;
  if (C < 0.0) {
    float gone = (-B + sqrt(max(B * B - A * C, 0.0))) / A, down = d.y < 0.0 ? max(-o.y / d.y, 0.0) : 1e9;
    if (down < gone) return min(down, most);
    t = gone;
  }
  float fall = max(0.02, length(d.xz) * 0.75 - d.y);
  for (int i = 0; i < uHill; i++) {
    vec3 p = o + d * t;
    if (t > most || (d.y >= 0.0 && p.y > ${TOP.toFixed(1)})) return most;
    float h = p.y - land(p.xz).x;
    if (h < 0.004 + t * 0.001) return t;
    t += h / fall;
  }
  return d.y < 0.0 ? min(t, most) : most;
}

// Що зустрів останній промінь: відстань, предмет (−1 нічого, −2 земля), місце й нахил на самому предметі.
int self = -1; // опуклий предмет не може затінити сам себе
float hT; int hObj, hTri, hKind; vec3 hN, hQ, hPass; vec2 hB;

vec2 skin(int kind, vec3 q, vec3 n){
  if (kind == 0) {
    vec3 a = abs(n);
    return (a.x > 0.5 ? vec2(-q.z * n.x, q.y) : a.y > 0.5 ? vec2(q.x, -q.z * n.y) : vec2(q.x * n.z, q.y)) * 0.5 + 0.5;
  }
  if (kind == 1) return vec2(fract(atan(q.z, -q.x) / (2.0 * PI)), 1.0 - acos(clamp(q.y, -1.0, 1.0)) / PI);
  if (abs(n.y) > 0.999) return vec2(q.z, q.x * sign(n.y)) * 0.5 + 0.5;
  return vec2(fract(atan(q.x, q.z) / (2.0 * PI)), q.y * 0.5 + 0.5);
}
// Котрий із кількох матеріалів предмета.
int side(int kind, vec3 n){
  if (kind == 0) return abs(n.x) > 0.5 ? (n.x > 0.0 ? 0 : 1) : abs(n.y) > 0.5 ? (n.y > 0.0 ? 2 : 3) : n.z > 0.0 ? 4 : 5;
  return kind == 2 && abs(n.y) > 0.999 ? (n.y > 0.0 ? 1 : 2) : 0;
}
vec2 pair(float f){ int i = int(f); return vec2(float(i >> 12), float(i & 4095)) / 256.0 - 8.0; }
vec3 way(float f){
  int i = int(f); vec2 p = vec2(float(i >> 12), float(i & 4095)) / 4095.0 * 2.0 - 1.0;
  vec3 n = vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0);
  return normalize(n);
}
vec3 whole(vec3 d){ return vec3(abs(d.x) < 1e-7 ? 1e-7 : d.x, abs(d.y) < 1e-7 ? 1e-7 : d.y, abs(d.z) < 1e-7 ? 1e-7 : d.z); }

// Колір скла: крізь нього світло проходить забарвленим.
vec3 stain(int mat, vec2 uv){
  vec4 a = cell(uMat, mat * 4), b = cell(uMat, mat * 4 + 1);
  vec3 c = a.rgb;
  if (a.w >= 0.0) c *= textureLod(uTex, vec3(uv * b.xy + b.zw, a.w), 1.0).rgb;
  return mix(vec3(1.0), c, min(cell(uMat, mat * 4 + 2).z * 1.6, 1.0));
}

// mode: 0 — найближче, 1 — чи є хоч щось (тінь), 2 — найближче скло чи вода.
void trace(vec3 O, vec3 D, float most, int mode){
  hT = most; hObj = hTri = -1; hKind = 0; hN = vec3(0.0, 1.0, 0.0); hQ = hPass = vec3(1.0); hB = vec2(0.0);
  D = whole(D);
  if (mode < 2) {
    float g = soil(O, D, most);
    if (g < most) { hT = g; hObj = -2; if (mode == 1) { hPass = vec3(0.0); return; } }
  }
  vec3 o = O, d = D, r = 1.0 / D, tint = vec3(1.0);
  float pane = most;
  int i = mode == 2 ? uPane : uRoot, back = END, obj = 0, fl = 0, mat = 0;
  bool inside = false;
  for (int k = 0; k < uMost; k++) {
    if (i >= END) {
      if (!inside || back >= END) break;
      inside = false; i = back; o = O; d = D; r = 1.0 / D;
    }
    vec4 a = cell(uTree, i * 2), b = cell(uTree, i * 2 + 1);
    vec3 p = (a.xyz - o) * r, q = (b.xyz - o) * r, lo = min(p, q), hi = max(p, q);
    if (max(max(lo.x, lo.y), max(lo.z, 0.0)) > min(min(hi.x, hi.y), min(hi.z, hT))) { i = int(a.w); continue; }
    if (b.w < 0.0) { i++; continue; }
    i = int(a.w);
    int f = int(b.w);
    if (!inside) {
      obj = f; f *= 7;
      vec4 x = cell(uObj, f), y = cell(uObj, f + 1), z = cell(uObj, f + 2), m = cell(uObj, f + 6);
      int code = int(m.x), kind = code & 3; fl = code >> 2; mat = int(m.z);
      if ((mode == 1 && (fl & 1) != 0) || (obj == self && kind != 3)) continue;
      vec3 e = vec3(dot(x.xyz, O) + x.w, dot(y.xyz, O) + y.w, dot(z.xyz, O) + z.w), g = whole(vec3(dot(x.xyz, D), dot(y.xyz, D), dot(z.xyz, D)));
      if (kind == 3) { inside = true; back = i; i = int(m.y); o = e; d = g; r = 1.0 / g; continue; }
      float t = -1.0; vec3 n = vec3(0.0);
      if (kind == 0) {
        vec3 s = 1.0 / g, c = -s * e, w = abs(s), t1 = c - w, t2 = c + w;
        float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
        if (tn < tf) { t = tn; n = -sign(g) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz); }
      } else if (kind == 1) {
        float A = dot(g, g), B = dot(e, g), h = B * B - A * (dot(e, e) - 1.0);
        if (h > 0.0) { t = (-B - sqrt(h)) / A; n = e + g * t; }
      } else {
        // Циліндр або конус: радіус рівно змінюється від дна до верху.
        float K = m.y * 0.5, M0 = 1.0 - abs(m.y) * 0.5, top = m.y > 0.0 ? 1.0 : 1.0 + m.y, low = m.y > 0.0 ? 1.0 - m.y : 1.0;
        float cap = (g.y < 0.0 ? 1.0 : -1.0), tc = (cap - e.y) / g.y; vec2 w = e.xz + g.xz * tc; float R = cap > 0.0 ? top : low;
        if (tc > 0.0 && dot(w, w) <= R * R) { t = tc; n = vec3(0.0, cap, 0.0); }
        else {
          float s = M0 + K * e.y, A = dot(g.xz, g.xz) - K * K * g.y * g.y, B = dot(e.xz, g.xz) - K * g.y * s, h = B * B - A * (dot(e.xz, e.xz) - s * s);
          if (h > 0.0 && abs(A) > 1e-9) {
            float q0 = (-B - sqrt(h)) / A, y0 = e.y + g.y * q0;
            if (q0 > 0.0 && abs(y0) <= 1.0 && M0 + K * y0 >= 0.0) { t = q0; vec3 c = e + g * q0; n = vec3(c.x, -K * (M0 + K * y0), c.z); }
          }
        }
      }
      if (t <= 0.0 || t >= hT) continue;
      vec3 c = e + g * t;
      if (mode < 2 && (fl & 2) != 0) {
        if (mode == 0 && t >= pane) continue;
        vec3 s = stain((fl & 8) != 0 ? mat + side(kind, n) : mat, skin(kind, c, n));
        if (mode == 1) hPass *= s; else { pane = t; tint = s; }
        continue;
      }
      hT = t; hObj = obj; hTri = -1; hKind = kind; hN = n; hQ = c;
      if (mode == 1) { hPass = vec3(0.0); return; }
      continue;
    }
    for (int j = f >> 3, e = j + (f & 7); j < e; j++) {
      vec4 x = cell(uTri, j * 4), y = cell(uTri, j * 4 + 1), z = cell(uTri, j * 4 + 2);
      vec3 P = cross(d, z.xyz); float w = 1.0 / dot(y.xyz, P);
      vec3 T = o - x.xyz; float u0 = dot(T, P) * w;
      if (!(u0 >= 0.0 && u0 <= 1.0)) continue;
      vec3 Q = cross(T, y.xyz); float v0 = dot(d, Q) * w, t = dot(z.xyz, Q) * w;
      if (v0 < 0.0 || u0 + v0 > 1.0 || t <= 0.0005 || t >= hT) continue;
      if ((fl & 4) != 0) {
        vec2 uv = pair(x.w) * (1.0 - u0 - v0) + pair(y.w) * u0 + pair(z.w) * v0;
        if (textureLod(uTex, vec3(uv, max(cell(uMat, mat * 4).w, 0.0)), 1.0).a < 0.38) continue;
        // Листя не суцільне: частина світла проходить і зеленіє.
        if (mode == 1) { hPass *= vec3(0.36, 0.42, 0.26); if (hPass.g < 0.04) { hPass = vec3(0.0); return; } continue; }
      } else if (mode < 2 && (fl & 2) != 0) {
        if (mode == 1) hPass *= mix(vec3(1.0), stain(mat, vec2(0.5)), 0.6);
        else if (t < pane) { pane = t; tint = stain(mat, vec2(0.5)); }
        continue;
      }
      hT = t; hObj = obj; hTri = j; hKind = 3; hB = vec2(u0, v0);
      if (mode == 1) { hPass = vec3(0.0); return; }
    }
  }
  if (mode == 0 && pane < hT) hPass = tint;
}

// Вигляд поверхні, у яку влучили.
vec3 sN, sA, sGlow; float sRough, sMetal, sClear; int sFlags;
void look(vec3 D, float cone){
  int f = hObj * 7;
  vec4 x = cell(uObj, f), y = cell(uObj, f + 1), z = cell(uObj, f + 2), m = cell(uObj, f + 6);
  int mat = int(m.z); sFlags = int(m.x) >> 2;
  vec3 n = hN, c = vec3(1.0); vec2 uv;
  if (hTri >= 0) {
    vec4 a = cell(uTri, hTri * 4), b = cell(uTri, hTri * 4 + 1), e = cell(uTri, hTri * 4 + 2), w = cell(uTri, hTri * 4 + 3);
    vec3 k = vec3(1.0 - hB.x - hB.y, hB);
    uv = pair(a.w) * k.x + pair(b.w) * k.y + pair(e.w) * k.z;
    vec3 flat_ = cross(b.xyz, e.xyz);
    n = way(w.x) * k.x + way(w.y) * k.y + way(w.z) * k.z;
    int q = int(w.w); if ((sFlags & 8) != 0) mat += q & 7; q >>= 3;
    c = vec3(float(q >> 14), float((q >> 7) & 127), float(q & 127)) / 127.0; c *= c;
    if ((sFlags & 4) == 0 && dot(n, flat_) * dot(vec3(dot(x.xyz, D), dot(y.xyz, D), dot(z.xyz, D)), flat_) > 0.0) n = -n;
  } else {
    uv = skin(hKind, hQ, n);
    if ((sFlags & 8) != 0) mat += side(hKind, n);
  }
  sN = normalize(x.xyz * n.x + y.xyz * n.y + z.xyz * n.z);
  vec4 a = cell(uMat, mat * 4), b = cell(uMat, mat * 4 + 1), e = cell(uMat, mat * 4 + 2), g = cell(uMat, mat * 4 + 3);
  if ((sFlags & 4) != 0) { int q = int(m.w); c *= vec3(float(q >> 16), float((q >> 8) & 255), float(q & 255)) / 127.0; }
  c *= a.rgb;
  if (a.w >= 0.0) c *= textureLod(uTex, vec3(uv * b.xy + b.zw, a.w), log2(max(((sFlags & 4) != 0 ? 200.0 : m.w) * cone, 1.0))).rgb;
  bool lamp_ = e.w > 0.5;
  sA = lamp_ ? vec3(0.0) : c; sGlow = g.rgb + (lamp_ ? c : vec3(0.0));
  sRough = e.x; sMetal = e.y; sClear = e.z;
}
`;

/* Що видно в кожній точці кадру: нахил, рух, блиск */

export const FACE = BASE + LIGHT + WORLD + `
uniform sampler2D uD; uniform float uFar; uniform int uPools;
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2; layout(location = 3) out vec4 g3;

// Предмет, на поверхні якого лежить точка. Малюнок і форма для променів трохи різняться, тож беремо найближчу.
int find(vec3 P, float eps){
  int i = uRoot, back = END, obj = 0, best = -1, fl = 0; bool inside = false;
  vec3 o = P; float e = eps, near = 1e9, size = 1.0;
  for (int k = 0; k < uMost; k++) {
    if (i >= END) {
      if (!inside || back >= END) break;
      inside = false; i = back; o = P; e = eps;
    }
    vec4 a = cell(uTree, i * 2), b = cell(uTree, i * 2 + 1);
    if (any(lessThan(o, a.xyz - e)) || any(greaterThan(o, b.xyz + e))) { i = int(a.w); continue; }
    if (b.w < 0.0) { i++; continue; }
    i = int(a.w);
    int f = int(b.w);
    if (!inside) {
      obj = f; f *= 7;
      vec4 x = cell(uObj, f), y = cell(uObj, f + 1), z = cell(uObj, f + 2), m = cell(uObj, f + 6);
      int code = int(m.x), kind = code & 3; fl = code >> 2;
      if ((fl & 2) != 0) continue;
      vec3 q = vec3(dot(x.xyz, P) + x.w, dot(y.xyz, P) + y.w, dot(z.xyz, P) + z.w), S = 1.0 / vec3(length(x.xyz), length(y.xyz), length(z.xyz)), n;
      if (kind == 3) { inside = true; back = i; i = int(m.y); o = q; size = (S.x + S.y + S.z) / 3.0; e = eps / size; continue; }
      float d, more = eps;
      if (kind == 0) {
        vec3 s = (abs(q) - 1.0) * S;
        d = max(s.x, max(s.y, s.z));
        n = sign(q) * (s.x >= d ? vec3(1, 0, 0) : s.y >= d ? vec3(0, 1, 0) : vec3(0, 0, 1));
      } else if (kind == 1) {
        float l = length(q); d = (l - 1.0) * S.x; n = q / max(l, 1e-5); more += S.x * 0.03;
      } else {
        float K = m.y * 0.5, R = 1.0 - abs(m.y) * 0.5 + K * q.y, l = length(q.xz), s = (l - R) * S.x, c = (abs(q.y) - 1.0) * S.y;
        d = max(s, c); n = c > s - S.x * 0.02 && c > -eps ? vec3(0.0, sign(q.y), 0.0) : vec3(q.x / max(l, 1e-5), -K, q.z / max(l, 1e-5));
        more += S.x * 0.05;
      }
      d = abs(d);
      if (d < more && d < near) { near = d; best = obj; hObj = obj; hTri = -1; hKind = kind; hN = n; hQ = q; }
      continue;
    }
    for (int j = f >> 3, g = j + (f & 7); j < g; j++) {
      vec4 x = cell(uTri, j * 4), y = cell(uTri, j * 4 + 1), z = cell(uTri, j * 4 + 2);
      vec3 n = cross(y.xyz, z.xyz), w = o - x.xyz; float nn = dot(n, n), d = abs(dot(w, n)) / sqrt(nn) * size;
      if (d > eps || d >= near) continue;
      float u0 = dot(cross(w, z.xyz), n) / nn, v0 = dot(cross(y.xyz, w), n) / nn;
      if (u0 < -0.04 || v0 < -0.04 || u0 + v0 > 1.04) continue;
      near = d; best = obj; hObj = obj; hTri = j; hKind = 3; hB = clamp(vec2(u0, v0), 0.0, 1.0); hQ = o;
    }
  }
  return best;
}

// Де ця точка була на минулому кадрі.
vec3 before(vec3 w){ vec4 p = uWas * vec4(w, 1.0); return vec3(p.xy / max(p.w, 1e-3) * 0.5 + 0.5 + v - spot(v), p.w); }

vec3 was(vec3 P){
  if (hObj < 0) return P;
  int f = hObj * 7;
  vec4 q = vec4(0.0, 0.0, 0.0, 1.0);
  vec4 x = cell(uObj, f), y = cell(uObj, f + 1), z = cell(uObj, f + 2);
  q.xyz = vec3(dot(x.xyz, P) + x.w, dot(y.xyz, P) + y.w, dot(z.xyz, P) + z.w);
  return vec3(dot(cell(uObj, f + 3), q), dot(cell(uObj, f + 4), q), dot(cell(uObj, f + 5), q));
}

void main(){
  vec2 c = spot(v);
  float d = textureLod(uD, c, 0.0).r, z = far(d);
  vec3 D = mat3(uCam) * ray(c), C = uCam[3].xyz, P = C + D * z; float len = length(D);
  g2 = g3 = vec4(0.0);
  float end = min(z, uFar) * len;
  if (uPane >= 0) {
    trace(C, D / len, end, 2);
    if (hObj >= 0) {
      float t = hT; look(D, 0.01);
      vec3 W = C + D / len * t;
      if (dot(sN, D) > 0.0) sN = -sN;
      bool pool = uPools > 0 && (sFlags & 16) != 0 && sN.y > 0.95 && sRough > 0.08;
      if (pool) { vec2 q = waves(W.xz, uTime, t); sN = normalize(vec3(-q.x, 1.0, -q.y)); }
      else if ((sFlags & 16) != 0 && sN.y > 0.8) {
        // Брижі на воді.
        vec2 q = W.xz * 5.0; float a = uTime * 0.8, b = uTime * 0.7;
        sN = normalize(sN + vec3(n2s(q + a) - n2s(q + vec2(0.4, 0.0) + a), 0.0, n2s(q - b) - n2s(q + vec2(0.0, 0.4) - b)) * (sRough > 0.08 ? 0.05 : 0.008));
      }
      g2 = vec4(sN, t / len);
      g3 = pool ? vec4(-1.0, 0.0, 0.0, -0.02) : vec4(mix(vec3(0.045), sA, sMetal * 0.3), -max(sRough, 0.02)); // воду малює SHOW
    }
  }
  if (z > uFar) { g0 = vec4(0.0, 1.0, 0.0, 1e5); g1 = vec4(before(C + D * 1e4), 0.0); return; }
  hObj = -1;
  float eps = 0.006 + z * 0.0018, kind = 1.0;
  vec3 N, L = land(P.xz);
  if (find(P, eps) >= 0) {
    look(D, z * 0.002);
    N = sN;
    if ((sFlags & 1) != 0) kind = 2.0;
    else if (lum(sGlow) > 0.01) kind = 1.0 + clamp(lum(sGlow) / (lum(sGlow) + lum(sA)), 0.0, 0.9);
    if ((sFlags & 4) == 0 && dot(N, D) > 0.05 * len && hTri >= 0) N = -N;
    if (g2.w == 0.0 && sRough < 0.62 && (sFlags & 5) == 0) { g2 = vec4(N, z); g3 = vec4(mix(vec3(0.04), sA, sMetal), max(sRough, 0.03)); }
  } else if (P.y - L.x < 2.3) { N = normalize(vec3(-L.y, 1.0, -L.z)); kind = 0.75; }
  else {
    // Предмет, якого промені не знають: нахил беремо з глибини.
    vec2 e = 1.0 / uR;
    float l = far(textureLod(uD, c - vec2(e.x, 0.0), 0.0).r), r = far(textureLod(uD, c + vec2(e.x, 0.0), 0.0).r), b = far(textureLod(uD, c - vec2(0.0, e.y), 0.0).r), t = far(textureLod(uD, c + vec2(0.0, e.y), 0.0).r);
    vec3 p = ray(c) * z;
    N = mat3(uCam) * normalize(cross(abs(l - z) < abs(r - z) ? p - ray(c - vec2(e.x, 0.0)) * l : ray(c + vec2(e.x, 0.0)) * r - p, abs(b - z) < abs(t - z) ? p - ray(c - vec2(0.0, e.y)) * b : ray(c + vec2(0.0, e.y)) * t - p));
  }
  g0 = vec4(N, z);
  g1 = vec4(before(was(P)), kind + float(hObj + 1) * 4.0);
}`;

/* Самі промені: сонце, лампи, світло від усього довкола, відбиття */

export const CAST = BASE + LIGHT + WORLD + `
uniform highp sampler2D uG0, uG1, uG2, uG3, uOld, uOldZ; uniform int uTurn, uUse, uKinds; uniform bool uHalf; uniform float uReach, uFar, uDisk; uniform bool uHad;
layout(location = 0) out vec4 oD; layout(location = 1) out vec4 oV; layout(location = 2) out vec4 oS;

uvec3 pcg(uvec3 s){ s = s * 1664525u + 1013904223u; s.x += s.y * s.z; s.y += s.z * s.x; s.z += s.x * s.y; s ^= s >> 16u; s.x += s.y * s.z; s.y += s.z * s.x; s.z += s.x * s.y; return s; }
// Два випадкові числа: з кадру в кадр вони рівно заповнюють увесь проміжок.
vec2 dice(int k){ vec3 h = vec3(pcg(uvec3(ivec2(gl_FragCoord.xy), k))) / 4294967296.0; return fract(h.xy + float(uTurn) * (k == 4 || k == 7 ? vec2(0.8191725134, 0.6710436067) : vec2(0.7548776662, 0.5698402910))); }
mat3 frame(vec3 n){ float s = n.z < 0.0 ? -1.0 : 1.0, a = -1.0 / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }

// Світло з минулого кадру, якщо цю точку в ньому видно: так відбивається й трава, і світло, що відбилося кілька разів.
bool seen(vec3 w, float slack, out vec3 c){
  c = vec3(0.0);
  if (!uHad) return false;
  vec4 p = uWas * vec4(w, 1.0);
  if (p.w < 0.15) return false;
  vec2 u = p.xy / p.w * 0.5 + 0.5;
  if (min(u.x, u.y) < 0.008 || max(u.x, u.y) > 0.992) return false;
  float z = textureLod(uOldZ, u, 0.0).w;
  if (z > p.w * 1.02 + 0.04 || z < p.w * (1.0 - 0.02 - slack * 0.08) - 0.04 - slack) return false;
  c = min(lin(textureLod(uOld, u, 0.0).rgb), 12.0);
  return true;
}

void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uG0, px, 0), m = texelFetch(uG2, px, 0), mf = texelFetch(uG3, px, 0);
  float mark = texelFetch(uG1, px, 0).w, kind = kindOf(mark), z = a.w; int own = whose(mark);
  vec2 c = spot(v);
  vec3 C = uCam[3].xyz, W = mat3(uCam) * ray(c), N = a.xyz, P = C + W * z;
  oD = vec4(0.0); oV = vec4(1.0, 1.0, 1.0, 0.0); oS = vec4(0.0);
  bool lit = z < uFar && kind > 0.5 && kind < 1.95, shine = m.w > 0.0 && m.w < uFar;
  P.y = max(P.y, land(P.xz).x + 0.004); // низ стебла чи предмета буває трохи під землею
  bool mesh = own < 0 || (int(cell(uObj, own * 7 + 6).x) & 3) == 3;
  float gap = mesh ? 0.004 + z * 0.0012 : 0.001 + z * 0.0002 + z * z * 2e-6;
  vec3 from = P + N * gap;
  // Чого бракує влучанню, щоб порахувати його світло: сонця й неба.
  bool wait = false; vec3 wP = vec3(0.0), wN = vec3(0.0), wA = vec3(0.0), wG = vec3(0.0), wE = vec3(0.0), wPass = vec3(1.0); float wT = 0.0; int wObj = -1;
  // Один пошук перетинів на всі вісім променів: шейдер виходить коротким і швидко збирається.
  for (int k = 0; k < uKinds; k++) {
    vec3 o = from, d = vec3(0.0, 1.0, 0.0), e = vec3(0.0); float most = 0.0, sunny = 1.0; int mode = 1;
    vec2 x = dice(k); self = own;
    if (k == 0) {
      if (!lit || (uUse & 1) == 0 || dot(N, uSunD) <= 0.0) continue;
      float q = sqrt(x.x) * uDisk, w = x.y * 2.0 * PI;
      d = normalize(frame(uSunD) * vec3(cos(w) * q, sin(w) * q, 1.0)); most = 260.0;
    } else if (k == 1) {
      if (!lit || uLamps == 0) continue;
      // Одна з ламп, тим частіше, що яскравіша вона тут.
      float sum = 0.0, w[7];
      for (int i = 0; i < 7; i++) { w[i] = i < uLamps ? lum(lamp(i, P, N)) : 0.0; sum += w[i]; }
      if (sum < 0.0005) continue;
      float q = x.x * sum; int j = 0;
      for (int i = 0; i < 6; i++) { if (q < w[i]) break; q -= w[i]; j = i + 1; }
      vec2 y = dice(11);
      vec3 to = uLamp[min(j, 6) * 4].xyz + (vec3(y, x.y) - 0.5) * 0.16 - from; float l = length(to);
      d = to / l; most = l - 0.5;
      if (most < 0.02) continue;
    } else if (k == 2) {
      if (!lit || (uUse & 2) == 0) continue;
      // Світло з усіх боків змінюється плавно: щокадру рахуємо половину кадру, клітинками 8 × 8. Дрібніші відеокарта не прискорить.
      if (uHalf && (((px.x >> 3) + (px.y >> 3) + uTurn) & 1) == 0) { oD.a = 1.0; continue; }
      float q = sqrt(x.x), w = x.y * 2.0 * PI;
      d = normalize(frame(N) * vec3(cos(w) * q, sin(w) * q, sqrt(max(1.0 - x.x, 0.0)))); most = uReach; mode = 0;
    } else if (k == 5) {
      if (!shine || (uUse & 4) == 0) continue;
      float rough = abs(mf.w); rough *= rough;
      vec3 V = normalize(W), M = m.xyz;
      if (mf.w < 0.0) self = -1;
      o = C + W * m.w + M * (mf.w < 0.0 || mesh ? 0.004 + m.w * 0.0012 : gap);
      if (rough > 0.003) {
        float w = x.y * 2.0 * PI, h = sqrt((1.0 - x.x * 0.9) / (1.0 + (rough * rough - 1.0) * x.x * 0.9)), s = sqrt(max(1.0 - h * h, 0.0));
        M = frame(M) * vec3(cos(w) * s, sin(w) * s, h);
      }
      d = reflect(V, M); if (dot(d, m.xyz) < 0.01) d = normalize(d + m.xyz * (0.02 - dot(d, m.xyz)));
      most = 320.0; mode = 0;
    } else {
      if (!wait) continue;
      o = wP + wN * 0.01; self = wObj;
      if (k == 3 || k == 6) {
        // Чи падає сонце туди, куди щойно влучив промінь.
        wE = lamps(wP, wN);
        sunny = (uUse & 1) != 0 ? dot(wN, uSunD) : 0.0;
        d = uSunD; most = 200.0;
      } else {
        // І чи видно звідти небо: у закритій кімнаті без ламп має бути темно.
        wait = false;
        float q = sqrt(x.x), w = x.y * 2.0 * PI;
        d = normalize(frame(wN) * vec3(cos(w) * q, sin(w) * q, sqrt(max(1.0 - x.x, 0.0)))); most = 60.0;
      }
    }
    if (sunny > 0.0) trace(o, d, most, mode);
    if (k == 0) { oV.rgb = hPass; continue; }
    if (k == 1) { oV.a = lum(hPass); continue; }
    if (k == 3 || k == 6) { if (sunny > 0.0) wE += uSunE * sunny * hPass; continue; }
    if (k == 4 || k == 7) {
      e = (wA * (wE + max(heaven(d) * hPass, ambient(wN) * 0.08)) + wG) * wPass;
      if (k == 4) oD.rgb = min(e, 8.0); else oS = vec4(min(haze(e, wT), 12.0), wT);
      continue;
    }
    if (hObj == -1) {
      if (k == 2) oD.rgb = heaven(d) * hPass; else oS = vec4(min(heavens(d, abs(mf.w) < 0.25), 12.0) * hPass, 400.0);
      continue;
    }
    // Влучили в предмет або в землю.
    vec3 h = o + d * hT, s; float cone = hT * (k == 2 ? 0.35 : 0.003 + mf.w * mf.w * 0.5);
    wPass = hPass; wT = hT; wObj = hObj;
    if (hObj == -2) { vec3 l = land(h.xz); wN = normalize(vec3(-l.y, 1.0, -l.z)); wA = uGrass; wG = vec3(0.0); }
    else { look(d, cone); wN = (sFlags & 4) == 0 && dot(sN, d) > 0.0 ? -sN : sN; wA = mix(sA, sA * 0.6 + 0.06, sMetal); wG = sGlow; }
    wP = h;
    // Кольори в грі світліші за справжні, і біла кімната світилася б сама від себе: кожне відбиття трохи втрачає.
    if (k == 2) wA *= 0.8;
    if (seen(h, hObj == -2 ? 1.0 : 0.0, s)) { if (k == 2) oD.rgb = min(s * 0.8 * hPass, 8.0); else oS = vec4(s * hPass, hT); continue; }
    wait = true;
  }
}`;

/* Накопичення: кожен кадр додає трохи променів до попередніх */

export const BLEND = BASE + `
uniform highp sampler2D uG0, uG1, uG2, uG3, uD_, uV_, uS_, uOD, uOV, uOS, uOM, uOG; uniform vec2 uH; uniform bool uHad; uniform float uLong;
layout(location = 0) out vec4 oD; layout(location = 1) out vec4 oV; layout(location = 2) out vec4 oS; layout(location = 3) out vec4 oM;
vec4 fD, fV, fS, fM; float fW, loose;
void take(ivec2 q, float w, float z, vec3 n){
  if (w <= 0.0 || q.x < 0 || q.y < 0 || q.x >= int(uH.x) || q.y >= int(uH.y)) return;
  vec4 g = texelFetch(uOG, q, 0);
  if (abs(g.w - z) > loose + z * 0.03 || dot(g.xyz, n) < 0.8) return;
  fD += texelFetch(uOD, q, 0) * w; fV += texelFetch(uOV, q, 0) * w; fM += texelFetch(uOM, q, 0) * w; fW += w;
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(uG0, px, 0), b = texelFetch(uG1, px, 0), m = texelFetch(uG2, px, 0), mf = texelFetch(uG3, px, 0);
  b.w = kindOf(b.w);
  vec4 d = texelFetch(uD_, px, 0), l = texelFetch(uV_, px, 0), s = texelFetch(uS_, px, 0);
  // Розкид сусідів: за ним видно, що стара тінь уже не тут.
  vec4 m1 = vec4(0.0), m2 = vec4(0.0), d1 = vec4(0.0), d2 = vec4(0.0), s1 = vec4(0.0), s2 = vec4(0.0); float k = 0.0, ks = 0.0, kd = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    ivec2 q = clamp(px + ivec2(x, y), ivec2(0), ivec2(uH) - 1);
    vec4 e = texelFetch(uG0, q, 0);
    if (abs(e.w - g.w) < (b.w < 0.9 ? 0.6 : 0.05) + g.w * 0.05 && dot(e.xyz, g.xyz) > 0.7) { vec4 t = texelFetch(uV_, q, 0); m1 += t; m2 += t * t; k += 1.0; t = texelFetch(uD_, q, 0); if (t.a < 0.5) { d1 += t; d2 += t * t; kd += 1.0; } }
    if (abs(x) < 2 && abs(y) < 2 && texelFetch(uG2, q, 0).w > 0.0) { vec4 t = texelFetch(uS_, q, 0); s1 += t; s2 += t * t; ks += 1.0; }
  }
  k = max(k, 1.0); ks = max(ks, 1.0); kd = max(kd, 1.0);
  bool idle = d.a > 0.5; // цього кадру точка відпочиває
  if (idle && kd == 1.0 && dot(d1, d1) == 0.0) {
    // Сама посеред клітинки: світло позичаємо в сусідніх.
    float w = 0.0;
    for (int i = 0; i < 12; i++) {
      ivec2 q = px + ivec2(round(vec2(cos(float(i) * 1.0472), sin(float(i) * 1.0472)) * (i < 6 ? 5.0 : 8.0)));
      if (min(q.x, q.y) < 0 || q.x >= int(uH.x) || q.y >= int(uH.y)) continue;
      vec4 e = texelFetch(uG0, q, 0), t = texelFetch(uD_, q, 0);
      if (t.a < 0.5 && abs(e.w - g.w) < (b.w < 0.9 ? 0.6 : 0.08) + g.w * 0.06 && dot(e.xyz, g.xyz) > 0.7) { d1 += t; w += 1.0; }
    }
    d1 /= max(w, 1.0);
  }
  m1 /= k; d1 /= kd; s1 /= ks;
  if (idle) d = vec4(d1.rgb, 0.0);
  vec4 mv = sqrt(max(m2 / k - m1 * m1, 0.0)), dv = sqrt(max(d2 / kd - d1 * d1, 0.0)), sv = sqrt(max(s2 / ks - s1 * s1, 0.0));
  fD = fV = fS = fM = vec4(0.0); fW = 0.0; loose = b.w < 0.9 ? 0.5 + b.z * 0.05 : 0.03;
  float n = 1.0, ns = 1.0;
  if (uHad && b.w > 0.5 && b.x > 0.0 && b.y > 0.0 && b.x < 1.0 && b.y < 1.0) {
    vec2 p = b.xy * uH - 0.5, i = floor(p), f = p - i;
    take(ivec2(i), (1.0 - f.x) * (1.0 - f.y), b.z, g.xyz);
    take(ivec2(i) + ivec2(1, 0), f.x * (1.0 - f.y), b.z, g.xyz);
    take(ivec2(i) + ivec2(0, 1), (1.0 - f.x) * f.y, b.z, g.xyz);
    take(ivec2(i) + ivec2(1, 1), f.x * f.y, b.z, g.xyz);
    if (fW > 0.05) {
      fD /= fW; fV /= fW; fM /= fW;
      n = min(fM.x + 1.0, uLong);
      vec4 w = clamp(fV, m1 - mv * 1.6 - 0.02, m1 + mv * 1.6 + 0.02);
      // Тінь перейшла на інше місце: починаємо рахувати наново.
      float moved = clamp(length(w - fV) * 2.0, 0.0, 1.0);
      l = mix(w, l, max(1.0 / n, 1.0 / mix(20.0, 5.0, moved)));
      if (idle) d = fD;
      else d = mix(clamp(fD, d1 - dv * 2.5 - 0.05, d1 + dv * 2.5 + 0.05), d, 1.0 / n);
    }
  }
  if (m.w > 0.0) {
    // Відбиття рухається разом із тим, що в ньому видно, а не з самим дзеркалом.
    float rough = abs(mf.w);
    vec3 C = uCam[3].xyz, W = mat3(uCam) * ray(spot(v)), far_ = C + W * (m.w + min(s1.w, 200.0) * (1.0 - smoothstep(0.05, 0.5, rough)) / length(W));
    vec4 p = uWas * vec4(far_, 1.0), q = uWas * vec4(C + W * m.w, 1.0);
    vec2 u = p.xy / p.w * 0.5 + 0.5 + v - spot(v), t = q.xy / q.w * 0.5 + 0.5 + v - spot(v);
    if (mf.w > 0.0 && rough > 0.3) u = b.xy;
    if (uHad && p.w > 0.1 && min(u.x, u.y) > 0.0 && max(u.x, u.y) < 1.0) {
      vec4 was = textureLod(uOM, t, 0.0);
      if (was.y > 0.5 && abs(was.z - q.w) < 0.05 + q.w * 0.04) {
        ns = min(was.y + 1.0, mix(8.0, 24.0, smoothstep(0.02, 0.4, rough)));
        fS = clamp(textureLod(uOS, u, 0.0), s1 - sv * 1.5 - 0.01, s1 + sv * 1.5 + 0.01);
        s = mix(fS, s, 1.0 / ns);
      }
    }
  }
  oD = vec4(d.rgb, 0.0); oV = l; oS = s; oM = vec4(n, m.w > 0.0 ? ns : 0.0, m.w, 1.0);
}`;

/* Згладжування шуму: сусідні точки тієї самої поверхні допомагають одна одній */

export const EASE = BASE + `
uniform highp sampler2D uG0, uG1, uG2, uG3, uD_, uV_, uS_, uM_; uniform vec2 uH; uniform int uStep;
layout(location = 0) out vec4 oD; layout(location = 1) out vec4 oV; layout(location = 2) out vec4 oS;
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy), top = ivec2(uH) - 1;
  vec4 g = texelFetch(uG0, px, 0), m = texelFetch(uG2, px, 0), d = texelFetch(uD_, px, 0), l = texelFetch(uV_, px, 0), s = texelFetch(uS_, px, 0), age = texelFetch(uM_, px, 0);
  float rough = abs(texelFetch(uG3, px, 0).w);
  oD = d; oV = l; oS = s;
  float kind = kindOf(texelFetch(uG1, px, 0).w), thick = (kind < 0.9 ? 0.3 : 0.01) + g.w * 0.004;
  bool lit = kind > 0.5, shine = m.w > 0.0 && rough > 0.06;
  if (!lit && !shine) return;
  vec3 P = ray(spot(v)) * g.w, N = g.xyz * mat3(uCam);
  // Напівтінь шумить сильніше, ніж суцільна тінь чи світло, тож тільки її й згладжуємо.
  vec4 soft = 2.2 * sqrt(max(l * (1.0 - l), 0.0) / max(min(age.x, 12.0), 1.0)) + 0.05;
  float wide = mix(1.0, 0.25, smoothstep(4.0, 40.0, age.x)), wd = 1.0, ws = 1.0; vec4 wl = vec4(1.0);
  vec3 tone = vec3(0.9 + 1.4 * wide) * (d.rgb + 0.02);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    ivec2 q = px + ivec2(x, y) * uStep;
    if (q.x < 0 || q.y < 0 || q.x > top.x || q.y > top.y) continue;
    float k = (x == 0 || y == 0) ? 0.5 : 0.25;
    if (lit) {
      vec4 e = texelFetch(uG0, q, 0);
      vec3 p = ray(spot((vec2(q) + 0.5) / uH)) * e.w - P;
      float flat_ = exp(-abs(dot(p, N)) / thick) * pow(max(dot(e.xyz, g.xyz), 0.0), 24.0) * k;
      if (flat_ > 0.001) {
        vec4 t = texelFetch(uD_, q, 0);
        vec3 f = exp(-abs(t.rgb - d.rgb) / tone); float w = flat_ * min(f.r, min(f.g, f.b));
        oD.rgb += t.rgb * w; wd += w;
        if (uStep < 5) { t = texelFetch(uV_, q, 0); vec4 b = flat_ * exp(-abs(t - l) / soft); oV += t * b; wl += b; }
      }
    }
    if (shine && uStep < 9) {
      vec4 e = texelFetch(uG2, q, 0);
      if (e.w > 0.0) {
        float w = k * pow(max(dot(e.xyz, m.xyz), 0.0), 64.0) * exp(-abs(e.w - m.w) / (0.02 + m.w * 0.02)) * smoothstep(0.05, 0.25, rough);
        vec4 t = texelFetch(uS_, q, 0); w *= exp(-abs(lum(t.rgb) - lum(s.rgb)) / (0.1 + 2.0 * lum(s.rgb)));
        oS += t * w; ws += w;
      }
    }
  }
  oD.rgb /= wd; oV /= wl; oS /= ws;
}`;

/* Готовий кадр: те саме зображення, але освітлене променями */

export const LIT = BASE + LIGHT + LAND + `
uniform highp sampler2D uC, uD, uG0, uG1, uG2, uG3, uD_, uV_, uS_; uniform vec2 uH; uniform vec3 uSunW; uniform float uFar, uGain; uniform int uUse;
out vec4 o;
// Скільки блиску дає поверхня під цим кутом.
vec3 gloss(vec3 f0, float r, float c){
  vec4 q = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(q.x * q.x, exp2(-9.28 * c)) * q.x + q.y; vec2 k = vec2(-1.04, 1.04) * a + q.zw;
  return f0 * k.x + k.y;
}
void main(){
  vec4 src = textureLod(uC, v, 0.0);
  float z = far(textureLod(uD, v, 0.0).r);
  o = src;
  if (z > uFar) return;
  // Буфер променів менший за кадр: беремо сусідів, що лежать на тій самій поверхні.
  vec2 f = v * uH - 0.5, b = floor(f); f -= b;
  vec4 d = vec4(0.0), l = vec4(0.0), s = vec4(0.0), g = vec4(0.0); float w = 0.0, kind = 0.0, faced = 0.0;
  vec3 C = uCam[3].xyz, W = mat3(uCam) * ray(spot(v)), P = C + W * z;
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(ivec2(b) + ivec2(i & 1, i >> 1), ivec2(0), ivec2(uH) - 1);
    vec4 a = texelFetch(uG0, q, 0);
    if (a.w > uFar) continue;
    float what = kindOf(texelFetch(uG1, q, 0).w);
    vec3 p = C + mat3(uCam) * ray(spot((vec2(q) + 0.5) / uH)) * a.w;
    float k = ((i & 1) == 1 ? f.x : 1.0 - f.x) * ((i >> 1) == 1 ? f.y : 1.0 - f.y) + 0.002;
    k *= 1.0 / (0.002 + abs(dot(P - p, a.xyz)) / ((what < 0.9 ? 0.7 : 0.02) + z * 0.01) + abs(a.w - z) / z * 0.5);
    if (what > 1.95) k *= 0.02; // те, що світиться саме, про сусідів не каже нічого
    vec4 m = texelFetch(uG2, q, 0), mf = texelFetch(uG3, q, 0);
    float c = max(dot(a.xyz, uSunD), 0.0) * k;
    d += texelFetch(uD_, q, 0) * k; l += texelFetch(uV_, q, 0) * vec4(c, c, c, k); g += a * k; kind += min(what, 1.9) * k; faced += c;
    if (m.w > 0.0 && mf.w > 0.0) { vec3 h = gloss(mf.rgb, mf.w, max(dot(m.xyz, -normalize(W)), 0.0)); s += vec4(texelFetch(uS_, q, 0).rgb * h, lum(h)) * k; }
    w += k;
  }
  if (w == 0.0) return; // довкола саме небо
  d /= w; l /= w; s /= w; g /= w; kind /= w;
  vec3 N = normalize(g.xyz + 1e-5);
  float fade = smoothstep(uFar, uFar * 0.75, z), mist = fogged(z);
  // Знімаємо туман, міняємо світло й повертаємо туман на місце.
  vec3 c = lin(mist < 0.97 ? (src.rgb - uFog * mist) / (1.0 - mist) : src.rgb);
  bool up = (uUse & 1) != 0;
  vec3 amb = ambient(N), sun = up ? uSunE : vec3(0.0), lm = lamps(P, N);
  // Дрібка звичайного світла лишається всюди, щоб і в закритій кімнаті було щось видно.
  vec3 now = ((uUse & 2) != 0 ? mix(d.rgb * uGain, amb, 0.1) : amb) + sun * l.rgb + lm * l.a, was = amb + (up ? uSunW : vec3(0.0)) * faced / w + lm;
  // Яку частину точки займає предмет, що світиться сам, каже прозорість (legacy-look.js).
  vec3 k = mix(vec3(1.0), now / max(was, 1e-4), clamp(2.0 - kind, 0.0, 1.0) * fade * (1.0 - clamp((src.a - 1.0) * 64.0, 0.0, 1.0)));
  c = c * k * (1.0 - s.a * 0.6 * fade) + s.rgb * fade;
  o.rgb = mix(enc(c), uFog, mist);
  if (mist >= 0.97) o.rgb = src.rgb;
}`;

// На самому краї точка належить двом поверхням, а промені знають лише про одну, тож вона виходить надто світлою чи темною.
// Якщо до променів її колір лежав між сусідами з обох боків краю, то й тепер має лежати між ними.
export const TIDY = `
precision highp float; uniform highp sampler2D uC, uL; out vec4 o;
float top(vec3 c){ return max(c.r, max(c.g, c.b)); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uC, 0) - 1;
  vec3 x = texelFetch(uC, p, 0).rgb, to = vec3(0.0), lo = vec3(99.0), hi = vec3(0.0), was = lo, were = hi; float most = 0.0;
  o = texelFetch(uL, p, 0);
  for (int i = 0; i < 8; i++) {
    int q = i & 3; bool near = i < 4;
    ivec2 d = (q == 0 ? ivec2(1, 0) : q == 1 ? ivec2(0, 1) : q == 2 ? ivec2(1) : ivec2(1, -1)) * (near ? 1 : 2), a = clamp(p - d, ivec2(0), m), b = clamp(p + d, ivec2(0), m);
    vec3 A = texelFetch(uC, a, 0).rgb, B = texelFetch(uC, b, 0).rgb, E = A - B, nA = texelFetch(uL, a, 0).rgb, nB = texelFetch(uL, b, 0).rgb;
    float k = clamp((dot(x - B, E) + 5e-5) / (dot(E, E) + 1e-4), 0.0, 1.0),
          off = top(abs(x - B - E * k)), out_ = top(near ? max(o.rgb - max(nA, nB), min(nA, nB) - o.rgb) : o.rgb - max(nA, nB)),
          w = smoothstep(0.015, 0.06, out_) * smoothstep(0.1, 0.04, off - top(abs(E)) * 0.12);
    if (w * out_ > most) { most = w * out_; to = mix(o.rgb, mix(nB, nA, k), w); }
    if (near) { was = min(was, min(A, B)); were = max(were, max(A, B)); lo = min(lo, min(nA, nB)); hi = max(hi, max(nA, nB)); }
  }
  if (most > 0.0) o.rgb = to;
  // Самотня цятка, якої до променів не було.
  if (top(max(x - were, was - x)) < 0.02) o.rgb = clamp(o.rgb, lo, hi);
}`;

/* Світло в повітрі: серпанок, крізь який видно сонячне проміння */

export const AIR = BASE + LIGHT + WORLD + `
uniform highp sampler2D uG0, uG2, uG3, uAO; uniform int uTurn, uUse, uAirN; uniform float uMurk, uBeam; uniform bool uHad;
out vec4 o;
uvec3 pcg(uvec3 s){ s = s * 1664525u + 1013904223u; s.x += s.y * s.z; s.y += s.z * s.x; s.z += s.x * s.y; s ^= s >> 16u; s.x += s.y * s.z; s.y += s.z * s.x; s.z += s.x * s.y; return s; }
void main(){
  ivec2 size = textureSize(uG0, 0), px = clamp(ivec2(v * vec2(size)), ivec2(0), size - 1);
  vec4 g = texelFetch(uG0, px, 0), m = texelFetch(uG2, px, 0);
  float z = g.w;
  if (m.w > 0.0 && texelFetch(uG3, px, 0).r < 0.0) z = min(z, m.w);
  vec3 C = uCam[3].xyz, D = mat3(uCam) * ray(v); float len = length(D), end = min(z * len, 60.0); D /= len;
  vec3 h = vec3(pcg(uvec3(ivec2(gl_FragCoord.xy), 21))) / 4294967296.0, sum = vec3(0.0);
  float c = dot(D, uSunD), phase = 0.55 + 0.45 * min(0.64 / pow(1.36 - 1.2 * c, 1.5), 5.0);
  bool sun = (uUse & 1) != 0;
  for (int i = 0; i < uAirN; i++) {
    float u = (float(i) + fract(h.x + float(uTurn) * 0.6180339887 + float(i) * 0.37)) / float(uAirN), t = end * u;
    vec3 p = C + D * t, L = vec3(0.0);
    if (sun) { trace(p, uSunD, 130.0, 1); L += uSunE * phase * hPass; }
    // Промені ліхтарів, фар і вогню.
    if (uLamps > 0) {
      int j = int(fract(h.y + float(uTurn) * 0.7548776662 + float(i) * 0.41) * float(uLamps)); j = min(j, uLamps - 1);
      vec3 l = uLamp[j * 4].xyz - p; float d = length(l);
      vec3 e = lamp(j, p, l / max(d, 1e-4)) * float(uLamps);
      if (lum(e) > 0.002) { if (d > 0.7) { trace(p, l / d, d - 0.6, 1); e *= hPass; } L += min(e, 6.0) * 0.8; }
    }
    sum += L * exp(-max(p.y, 0.0) * 0.05 - t * uMurk);
  }
  sum *= uMurk * uBeam * end / float(uAirN);
  // Додаємо до попередніх кадрів.
  vec4 q = uWas * vec4(C + D * min(end, 14.0), 1.0); vec2 w = q.xy / max(q.w, 1e-3) * 0.5 + 0.5;
  float k = 1.0;
  if (uHad && q.w > 0.05 && min(w.x, w.y) > 0.0 && max(w.x, w.y) < 1.0) { vec4 was = textureLod(uAO, w, 0.0); k = abs(was.a - end) > 0.25 * end + 0.5 ? 0.3 : 0.07; sum = mix(was.rgb, sum, k); }
  o = vec4(sum, end);
}`;

export const AIRY = `
precision highp float; uniform highp sampler2D uA; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uA, 0) - 1; vec4 c = texelFetch(uA, p, 0); vec3 s = vec3(0.0); float w = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec4 t = texelFetch(uA, clamp(p + ivec2(x, y), ivec2(0), m), 0);
    float k = exp(-float(x * x + y * y) * 0.22 - abs(t.a - c.a) / (0.4 + c.a * 0.08)); s += t.rgb * k; w += k;
  }
  o = vec4(s / w, c.a);
}`;

// Око звикає до темряви й світла: міряємо середню яскравість кадру й плавно підлаштовуємо.
export const METER = BASE + `
uniform highp sampler2D uC, uEyeO; uniform float uKey; uniform bool uHad; out vec4 o;
void main(){
  float s = 0.0, w = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 12; x++) {
    vec2 p = (vec2(x, y) + 0.5) / vec2(12.0, 8.0), q = p - 0.5; float k = exp(-dot(q, q) * 3.0);
    s += log(max(lum(lin(min(textureLod(uC, p, 0.0).rgb, 4.0))), 0.002)) * k; w += k;
  }
  float e = clamp(pow(uKey / exp(s / w), 0.65), 0.75, 2.6), was = texelFetch(uEyeO, ivec2(0), 0).r;
  o = vec4(uHad && was > 0.0 ? mix(was, e, 0.04) : e);
}`;

// Готовий кадр під прозорими предметами: вода, серпанок і яскравість.
export const SHOW = BASE + LIGHT + `
uniform highp sampler2D uC, uD, uG2, uG3, uD_, uV_, uS_, uA, uEye; uniform vec2 uH; uniform float uFar, uMurk; uniform int uPools, uUse; uniform vec4 uPool[12]; uniform vec3 uPoolC[4];
out vec4 o;
float web(vec2 p){ return pow(1.0 - abs(n2s(p + uTime * 0.5) - n2s(p * 1.1 - uTime * 0.45 + 9.0)), 9.0); }
vec3 under(vec2 p){ return lin(textureLod(uC, p, 0.0).rgb); }
void main(){
  vec3 c = under(v), C = uCam[3].xyz, W = mat3(uCam) * ray(v); float z = far(textureLod(uD, v, 0.0).r), len = length(W), end = z;
  if (z > uFar) c *= 1.0 + 7.0 * smoothstep(0.9989, 0.9995, dot(W / len, uSun)) * (1.0 - uHaze); // саме сонце сліпить
  int n = -1;
  for (int i = 0; i < uPools; i++) {
    vec4 a = uPool[i * 3], x = uPool[i * 3 + 1]; float t = (a.y - C.y) / W.y;
    if (t <= 0.0 || t >= end) continue;
    vec2 p = C.xz + W.xz * t - a.xz;
    if (abs(dot(p, x.xy)) < x.z && abs(dot(p, vec2(-x.y, x.x))) < x.w) { n = i; end = t; }
  }
  if (n >= 0) {
    vec3 P = C + W * end, V = W / len; vec2 s = waves(P.xz, uTime, end);
    vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
    // Дно крізь хвилі видно трохи зсунутим.
    float deep = min((z - end) * len, 3.0);
    vec2 q = v + (vec3(N.x, 0.0, N.z) * mat3(uCam)).xy * deep * 0.3 / (end * uTan * 2.0); float zz = far(textureLod(uD, clamp(q, 0.001, 0.999), 0.0).r);
    if (zz < end || min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) { q = v; zz = z; }
    float L = min((zz - end) * len, 60.0);
    vec3 b = under(q), F = C + mat3(uCam) * ray(q) * zz; vec4 vis = textureLod(uV_, q, 0.0);
    bool sun = (uUse & 1) != 0;
    vec3 lit = textureLod(uD_, q, 0.0).rgb * 0.7 + (sun ? uSunE * max(uSunD.y, 0.12) * vis.rgb : vec3(0.0)) + lamps(P, vec3(0.0, 1.0, 0.0)) * vis.a * 0.7;
    if (zz > uFar) lit = ambient(vec3(0.0, 1.0, 0.0)) + (sun ? uSunE * max(uSunD.y, 0.12) : vec3(0.0));
    if (sun) b *= 1.0 + web(F.xz * 1.5 + F.y) * 1.5 * lum(vis.rgb) * min(uSunD.y * 2.0 + 0.2, 1.0) * exp(-L * 0.25);
    b = b * exp(-L * vec3(0.5, 0.14, 0.1)) + uPoolC[n] * lit * (1.0 - exp(-L * 0.3)) * 0.55;
    // Відбиття пораховане в меншому кадрі: беремо сусідів, що теж лежать на воді.
    vec2 f = v * uH - 0.5, a = floor(f); f -= a; vec4 r = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      ivec2 t = clamp(ivec2(a) + ivec2(i & 1, i >> 1), ivec2(0), ivec2(uH) - 1);
      if (texelFetch(uG3, t, 0).r >= 0.0) continue;
      r += vec4(texelFetch(uS_, t, 0).rgb, 1.0) * (((i & 1) == 1 ? f.x : 1.0 - f.x) * ((i >> 1) == 1 ? f.y : 1.0 - f.y) + 1e-3);
    }
    vec3 R = reflect(V, N); R.y = abs(R.y);
    r.rgb = r.a > 0.0 ? r.rgb / r.a : min(heavens(R, true), 12.0);
    float k = 0.03 + 0.97 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
    c = mix(b, r.rgb, k);
    c = mix(c, lin(uFog), fogged(end));
  }
  // Серпанок.
  float far_ = min(end * len, 60.0);
  vec2 sz = vec2(textureSize(uA, 0)), f = v * sz - 0.5, a = floor(f); f -= a; vec4 air = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 t = texelFetch(uA, clamp(ivec2(a) + ivec2(i & 1, i >> 1), ivec2(0), ivec2(sz) - 1), 0);
    air += vec4(t.rgb, 1.0) * (((i & 1) == 1 ? f.x : 1.0 - f.x) * ((i >> 1) == 1 ? f.y : 1.0 - f.y) + 1e-3) / (0.03 + abs(t.a - far_) / far_);
  }
  c = c * exp(-far_ * uMurk * 0.35) + air.rgb / air.a;
  o = vec4(enc(film(c * texelFetch(uEye, ivec2(0), 0).r)), 1.0);
}`;

// Відбиття на склі й воді лягає зверху.
export const PANE = BASE + `
uniform highp sampler2D uD, uG2, uG3, uS_, uEye; uniform vec2 uH; out vec4 o;
void main(){
  vec2 f = v * uH - 0.5, b = floor(f); f -= b;
  vec4 s = vec4(0.0); float w = 0.0; vec3 W = mat3(uCam) * normalize(ray(v));
  float z = far(textureLod(uD, v, 0.0).r);
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(ivec2(b) + ivec2(i & 1, i >> 1), ivec2(0), ivec2(uH) - 1);
    vec4 m = texelFetch(uG2, q, 0), mf = texelFetch(uG3, q, 0);
    float k = ((i & 1) == 1 ? f.x : 1.0 - f.x) * ((i >> 1) == 1 ? f.y : 1.0 - f.y) + 1e-4;
    w += k;
    if (m.w <= 0.0 || mf.w >= 0.0 || mf.r < 0.0 || m.w > z * 1.02 + 0.05) continue;
    float c = 1.0 - max(dot(m.xyz, -W), 0.0), h = mf.r + (1.0 - mf.r) * pow(c, 5.0);
    s += vec4(texelFetch(uS_, q, 0).rgb, 1.0) * h * k;
  }
  if (s.a <= 0.0005) discard;
  float h = s.a / w;
  o = vec4(enc(film(s.rgb / s.a * texelFetch(uEye, ivec2(0), 0).r)) * h, h);
}`;

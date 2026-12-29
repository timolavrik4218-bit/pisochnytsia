// Сніг, що лежить. Глибина = кучугури (формула, однакова в усіх) + зміни в клітинках: сліди, відтале, насипане.
// Клітинки ті самі, що й у трави (grass.js): вона знає, хто де стоїть, і викликає press().
import * as THREE from 'three';
import { pc } from '../core/device.js';
import { SET, saveSet } from '../core/settings.js';
import { scene } from '../render/renderer.js';
import { LAND, ground, setRide } from './terrain.js';

const N = 256,
  C = 0.2,
  M = N - 1,
  SOLID = -9; // під спорудами снігу немає

const V = new Float32Array(N * N), // кучугури: 0…1
  D = new Float32Array(N * N), // зміна глибини, м
  K = new Float32Array(N * N), // утрамбованість: 0 пухкий, 0,5 збитий, 1 лід
  T = new Float32Array(N * N).fill(-9), // коли тут востаннє тиснули
  wx = new Int32Array(N * N), // яка клітинка світу тут лежить
  wz = new Int32Array(N * N);

let A = 0, // середня глибина, м
  ox = 0,
  oz = 0,
  ready = false,
  dirty = true, // щось змінилося
  marks = false, // чи є де-небудь сліди або насипане
  storm = 1,
  now = 0,
  step = 0.016,
  fillT = 0;

const rows = new Uint8Array(N).fill(1); // які рядки сітки перерахувати для відеокарти

function mark(i) {
  rows[i >> 8] = 1;
  marks = dirty = true;
}

function markAll() {
  rows.fill(1);
  dirty = true;
}

export const SNOW = { min: 5, max: 100, step: 5, def: 35 };

export const snowMax = () => (Number.isFinite(SET.sn) ? Math.max(SNOW.min, Math.min(SNOW.max, SET.sn)) : SNOW.def);

export function setSnowMax(v) {
  SET.sn = v;
  saveSet();
  A = Math.min(A, snowMax() / 100);
}

export const snowAmount = () => A;

export function setSnow(a) {
  A = Math.max(0, Math.min(1, a));
  if (!A) {
    D.forEach((d, i) => d !== SOLID && (D[i] = 0));
    K.fill(0);
    old.clear();
    marks = false;
    markAll();
  }
}

export const setStorm = (k) => (storm = k);

/* Формула кучугур: у JS і в шейдері однакова */

export const drift = (x, z) =>
  0.5 +
  0.24 * Math.sin(0.31 * x + 1.7 * Math.sin(0.17 * z)) +
  0.18 * Math.sin(0.43 * z + 1.3 * Math.sin(0.23 * x + 2)) +
  0.08 * Math.sin(1.1 * x + 0.7 * z + Math.sin(0.9 * z));

const base = (v) => Math.max(0, A * (0.25 + 1.5 * v) - 0.04 * (1 - v));

export const DRIFT = `
uniform float uSA;
float drift(vec2 p) {
  return 0.5 + 0.24 * sin(0.31 * p.x + 1.7 * sin(0.17 * p.y)) + 0.18 * sin(0.43 * p.y + 1.3 * sin(0.23 * p.x + 2.0)) + 0.08 * sin(1.1 * p.x + 0.7 * p.y + sin(0.9 * p.y));
}
float snowBase(vec2 p) {
  float v = drift(p);
  return max(0.0, uSA * (0.25 + 1.5 * v) - 0.04 * (1.0 - v));
}
`;

export const uSA = { value: 0 };

// Сани, сніговик і пінгвін тримаються на снігу, а не на землі під ним.
// Пухкий сніг тримає на частку b.ride, а втрамбований стежкою — точно на своїй поверхні.
setRide((b) => {
  if (!A) return 0;
  const { x, z } = b.position,
    top = b.ride * base(drift(x, z));
  let low = 0;
  if (ready && marks) {
    for (const [a, c] of FEEL) {
      const i = at(x + a, z + c);
      if (i >= 0 && D[i] !== SOLID) low += firm(i) * (top - Math.max(0, base(V[i]) + D[i]));
    }
    low /= FEEL.length;
  }
  // Просідаємо плавно, щоб межа стежки не підкидала сани.
  const t = b.world ? b.world.stepnumber : 0;
  if (!b.world || b.rideQ === undefined) b.rideQ = low;
  else if (b.rideT !== t) b.rideQ += (low - b.rideQ) * 0.12;
  b.rideT = t;
  return Math.max(0, top - b.rideQ);
});

const FEEL = [[0, 0], [0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]];

// Наскільки сніг у клітинці вже не просідає.
const firm = (i) => Math.min(1, K[i] * 1.6);

/* Клітинки */

const old = new Map(); // сліди, від яких камера від'їхала

const key = (x, z) => (x + 32768) * 65536 + z + 32768;

const code = (c) => Math.round(K[c] * 100) * 10 + Math.max(-4, D[c]) + 4;

// Повернути в клітинку слід, який тут був.
function recall(c) {
  const k = key(wx[c], wz[c]),
    d = old.get(k);
  if (d === undefined) return;
  K[c] = Math.floor(d / 10) / 100;
  D[c] = (d % 10) - 4;
  old.delete(k);
}

// Клітинка c тепер показує місце (x, z) світу.
export function snowCell(c, x, z) {
  // Одне число на клітинку: сотні — утрамбованість, решта — зміна глибини.
  if (ready && (Math.abs(D[c]) > 0.015 || K[c] > 0.05) && D[c] !== SOLID) {
    old.set(key(wx[c], wz[c]), code(c));
    if (old.size > 120000) old.delete(old.keys().next().value);
  }
  wx[c] = x;
  wz[c] = z;
  D[c] = K[c] = 0;
  T[c] = -9;
  if (old.size) recall(c);
  rows[c >> 8] = 1;
  dirty = true;
}

export const snowDrift = (c, v) => (V[c] = v);

export function snowBlock(c) {
  D[c] = SOLID;
  rows[c >> 8] = 1;
  dirty = true;
}

export function snowWindow(x, z) {
  ox = x;
  oz = z;
  ready = true;
}

// Вище цього снігу точно немає.
export const snowTop = () => (A || marks ? A * 1.75 + (marks ? 0.9 : 0) : 0);

// Щось притискає сніг у клітинці до висоти y над землею; (dx, dz) — куди вичавлює.
// sink — на скільки тіло вминає пухкий сніг під собою; збитий не вминається.
export function press(i, y, dx, dz, sink = 0) {
  if (D[i] === SOLID) return;
  const b = base(V[i]),
    was = b + D[i];
  if (was < 0.012 || y > was + 0.03) return;
  // Кожен новий прохід збиває сніг міцніше, а хто стоїть на місці, лише трохи втоптує.
  if (now - T[i] > 0.6) K[i] = Math.min(1, K[i] + 0.27);
  else if (K[i] < 0.5) K[i] += step * 0.12;
  T[i] = now;
  mark(i);
  const to = Math.max(y - sink * (1 - firm(i)), was > b ? b * 0.3 : b * 0.14, Math.min(b, 0.03));
  if (was <= to + 0.004) return;
  D[i] = to - b;
  const cut = was - to;
  if (cut < 0.02) return;
  const l = Math.hypot(dx, dz) || 1,
    n = ((((i >> 8) + Math.round((dz / l) * 2)) & M) << 8) | ((i + Math.round((dx / l) * 2)) & M);
  if (D[n] > -0.02 && D[n] < b * 0.3) {
    D[n] += Math.min(cut * 0.22, 0.05);
    mark(n);
  }
}

// Крок обвалює сніг довкола сліду, тож за кілька проходів виходить рівна стежка.
export function trample(i) {
  if (D[i] === SOLID) return;
  const b = base(V[i]),
    was = b + D[i],
    to = Math.max(was * 0.55, Math.min(b, 0.03));
  if (was < 0.012) return;
  if (to < was) D[i] = to - b;
  K[i] = Math.min(1, K[i] + 0.12);
  mark(i);
}

export function melt(i, m) {
  if (D[i] === SOLID) return;
  const b = base(V[i]);
  if (b + D[i] <= 0) return;
  D[i] = Math.max(-b - 0.03, D[i] - m);
  K[i] = Math.max(0, K[i] - m * 3);
  mark(i);
}

const at = (x, z) => {
  const i = Math.floor(x / C),
    j = Math.floor(z / C);
  return i < ox || j < oz || i > ox + M || j > oz + M ? -1 : ((j & M) << 8) | (i & M);
};

export function snowAt(x, z) {
  const c = ready ? at(x, z) : -1;
  return c < 0 ? base(drift(x, z)) : Math.max(0, base(V[c]) + D[c]);
}

// Ожеледь у точці: 0 — не слизько, 1 — чистий лід.
export function iceAt(x, z) {
  const c = ready && marks ? at(x, z) : -1;
  if (c < 0 || D[c] === SOLID || base(V[c]) + D[c] < 0.004) return 0;
  const k = Math.max(0, Math.min(1, (K[c] - 0.5) / 0.4));
  return k * k * (3 - 2 * k);
}

// Насипати купку або зібрати сніг (h < 0) у радіусі r.
export function pile(x, z, r, h) {
  let got = 0;
  for (let a = -r; a <= r; a += C)
    for (let b = -r; b <= r; b += C) {
      const u = 1 - Math.hypot(a, b) / r,
        k = u * u * (3 - 2 * u),
        c = u > 0 ? at(x + a, z + b) : -1;
      if (c < 0 || D[c] === SOLID) continue;
      const was = D[c],
        lim = base(V[c]);
      D[c] = h > 0 ? Math.max(was, Math.min(0.8, Math.max(was, -lim) + h * k)) : Math.max(-lim * 0.8, was + h * k);
      if (h < 0 && D[c] > was) D[c] = was;
      if (h > 0) K[c] = Math.max(0, K[c] - h * k * 4);
      got += was - D[c];
      mark(c);
    }
  return got;
}

// Зняти сніг у колі: take(k, глибина) — скільки метрів; give отримує клітинку й об'єм. Збитий тримається міцніше.
export function tear(x, z, R, take, give) {
  for (let j = Math.floor((z - R) / C); j * C <= z + R; j++)
    for (let i = Math.floor((x - R) / C); i * C <= x + R; i++) {
      const cx = (i + 0.5) * C,
        cz = (j + 0.5) * C,
        k = 1 - Math.hypot(cx - x, cz - z) / R,
        c = k > 0 ? at(cx, cz) : -1;
      if (c < 0 || D[c] === SOLID) continue;
      const deep = base(V[c]) + D[c];
      if (deep < 0.01) continue;
      const t = Math.min(deep, take(k, deep) * (1 - 0.55 * K[c]));
      if (t < 0.004) continue;
      D[c] -= t;
      // Знизу відкривається пухкіший сніг.
      K[c] = Math.max(0, K[c] - t * 2);
      mark(c);
      give(cx, cz, deep, k, t * C * C);
    }
}

// Грудка впала: її об'єм лягає пологою купкою, більший — ширшою.
export function settle(x, z, vol) {
  const r = Math.max(0.32, Math.cbrt(vol) * 2.4);
  pile(x, z, r, vol / (0.94 * r * r));
}

// Глибина в клітинці сітки.
export const cellSnow = (c) => (D[c] === SOLID ? 0 : Math.max(0, base(V[c]) + D[c]));

// Де промінь входить у сніг (відстань) або -1.
export function snowRay(o, d, max) {
  if (!A && !marks) return -1;
  for (let t = 0.3; t < max; t += 0.15 + t * 0.012) {
    const x = o.x + d.x * t,
      z = o.z + d.z * t,
      deep = snowAt(x, z);
    if (deep > 0.02 && o.y + d.y * t < ground(x, z) + deep) return t;
  }
  return -1;
}

// Глибина перед тілом, що рухається: під ним самим сніг уже прим'ято.
export function snowAhead(b, r) {
  const v = b.velocity,
    l = Math.hypot(v.x, v.z) || 1;
  return snowAt(b.position.x + (v.x / l) * r, b.position.z + (v.z / l) * r);
}

/* Поверхня */

// Глибина, утрамбованість і споруди. Половинна точність: її згладжують і телефони.
const half = THREE.DataUtils.toHalfFloat,
  DK = new Uint16Array(N * N * 4),
  tex = new THREE.DataTexture(DK, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.magFilter = tex.minFilter = THREE.LinearFilter;

export const uSD = { value: tex };

function upload() {
  const one = half(1);
  for (let j = 0; j < N; j++) {
    if (!rows[j]) continue;
    rows[j] = 0;
    for (let i = j * N, e = i + N; i < e; i++) {
      const solid = D[i] === SOLID,
        low = -base(V[i]);
      // Де снігу не лишилося, поверхню ховаємо глибше: край виходить рівний, без клаптиків.
      DK[i * 4] = solid || !D[i] ? 0 : half(D[i] < low + 0.006 ? low - 0.07 : D[i]);
      DK[i * 4 + 1] = K[i] ? half(K[i]) : 0;
      DK[i * 4 + 2] = solid ? one : 0;
    }
  }
  tex.needsUpdate = true;
  dirty = false;
}

const uO = { value: new THREE.Vector2() };

// Сітка навколо камери: поруч дрібна, далі рідша. rings: [пів сторони, крок] у клітинках.
function rings(list) {
  const pos = [],
    idx = [];
  let inner = 0;
  for (const [R, step] of list) {
    const n = (R * 2) / step + 1,
      s = pos.length / 3,
      hole = inner - 2; // кільця трохи заходять одне на одне, щоб не було щілин
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = i * step - R,
          z = j * step - R;
        pos.push(x, 0, z);
        if (!i || !j) continue;
        if (Math.max(Math.abs(x), Math.abs(x - step), Math.abs(z), Math.abs(z - step)) <= hole) continue;
        const a = s + j * n + i;
        idx.push(a - n - 1, a - 1, a, a - n - 1, a, a - n);
      }
    inner = R;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}

function surface() {
  const g = rings(pc() ? [[40, 0.5], [126, 1]] : [[24, 0.5], [64, 1], [126, 2]]),
    mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSA, uO, uD: uSD });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D uD;
uniform vec2 uO;
varying vec4 vS;
varying vec2 vK;
${LAND}${DRIFT}
// Кубічне згладжування сліду: клітинок не видно, лишаються м'які форми.
vec2 soft(vec2 p) {
  p -= 0.5;
  vec2 i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f, o = 1.0 - f;
  vec2 w0 = o * o * o / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 a = w0 + w1, b = 1.0 - a;
  vec2 u = (i - 0.5 + w1 / a) / ${N}.0, v = (i + 1.5 + w3 / b) / ${N}.0;
  return a.y * (a.x * textureLod(uD, u, 0.0).rg + b.x * textureLod(uD, vec2(v.x, u.y), 0.0).rg)
    + b.y * (a.x * textureLod(uD, vec2(u.x, v.y), 0.0).rg + b.x * textureLod(uD, v, 0.0).rg);
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 sc = position.xz + uO, sp = sc * ${C};
vec3 sl = land(sp);
float sb = snowBase(sp), low = -sb - 0.09;
vec2 sk = soft(sc);
float sd = max(sk.x, low);
vec2 sg = vec2(max(soft(sc + vec2(0.5, 0.0)).x, low) - max(soft(sc - vec2(0.5, 0.0)).x, low), max(soft(sc + vec2(0.0, 0.5)).x, low) - max(soft(sc - vec2(0.0, 0.5)).x, low)) / ${C};
sg = clamp(sg, -1.4, 1.4) + (vec2(snowBase(sp + vec2(0.3, 0.0)), snowBase(sp + vec2(0.0, 0.3))) - sb) / 0.3;
vec3 objectNormal = normalize(vec3(-sl.y - sg.x, 1.0, -sl.z - sg.y));
vS = vec4(sp, sb + sd, sd);
vK = vec2(sk.y, textureLod(uD, sc / ${N}.0, 0.0).b);`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(sp.x, sl.x + vS.z + mix(-0.05, 0.012, smoothstep(0.0, 0.012, vS.z)), sp.y);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vS;
varying vec2 vK;
float grain(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float fluff(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `float gr = fluff(vS.xy * 14.0);
if (vK.y > 0.7 || vS.z < 0.002 + gr * 0.012) discard;
// Прим'ятий сніг синюватий, свіжий білий.
diffuseColor.rgb = mix(vec3(0.20, 0.25, 0.34), vec3(0.34, 0.37, 0.425), smoothstep(-0.22, 0.0, vS.w));
// Збитий сірішає й гладшає, далі береться льодом.
float hard = smoothstep(0.05, 0.5, vK.x);
float wob = sin(vS.x * 5.1 + sin(vS.y * 3.7) * 1.4) * sin(vS.y * 4.3 + sin(vS.x * 2.9) * 1.7);
float icy = smoothstep(0.5, 0.9, vK.x + wob * 0.07);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.285, 0.345), hard * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.165, 0.222) * (1.0 + wob * 0.18), icy * 0.85);
diffuseColor.rgb *= 0.97 + gr * 0.06 * (1.0 - icy);
// Іскорки: маленькі круглі блискітки, що зникають удалині, а не миготять.
vec2 sq = vS.xy * 34.0, si = floor(sq);
float seed = grain(si), px = max(fwidth(sq.x), fwidth(sq.y));
vec2 sc = 0.3 + 0.4 * vec2(fract(seed * 91.7), fract(seed * 47.3));
diffuseColor.rgb *= 1.0 + 0.5 * step(0.985, seed) * (1.0 - smoothstep(0.08, 0.2 + px, length(sq - si - sc))) * (1.0 - smoothstep(0.4, 1.2, px)) * (1.0 - hard);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.13, icy);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#ifdef USE_FOG
// Лід віддзеркалює небо, найдужче під гострим кутом.
totalEmissiveRadiance += fogColor * icy * (0.05 + 0.5 * pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.0));
#endif`,
      );
  };
  mat.customProgramCacheKey = () => 'snow';
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.receiveShadow = true;
  m.visible = false;
  scene.add(m);
  return m;
}

const sheet = surface();

/* Шапки снігу на листі, стінах і рампах */

export function snowCap(mat, name) {
  const was = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    was.call(mat, s, r);
    s.uniforms.uSA = uSA;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vCap;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 capN = vec4(objectNormal, 0.0);
#ifdef USE_INSTANCING
capN = instanceMatrix * capN;
#endif
vCap = normalize((modelMatrix * capN).xyz + 1e-5).y;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCap;\nuniform float uSA;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float cap = smoothstep(0.2, 0.62, vCap) * min(1.0, uSA * 6.0);
diffuseColor.rgb = mix(diffuseColor.rgb, ${mat.isMeshLambertMaterial ? 'vec3(0.52, 0.56, 0.62)' : 'vec3(0.34, 0.37, 0.425)'}, cap * 0.92);`,
      )
      // Під снігом не видно ні рельєфу бетону, ні блиску металу.
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - cap;\nroughnessFactor = mix(roughnessFactor, 1.0, cap);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cap));');
  };
  mat.customProgramCacheKey = () => 'cap-' + name;
  return mat;
}

/* Кадр */

export function snowTick(dt) {
  now += dt;
  step = dt;
  const w = SET.weather || 0,
    max = snowMax() / 100;
  if (w === 2 && A < max) A = Math.min(max, A + (dt * max * storm) / 80);
  if (w === 1 && A > 0) setSnow(A - (dt * max) / 60);
  // Поки сніжить, сліди потроху замітає, а розтале знову біліє.
  fillT += dt;
  if (fillT > 0.5) {
    if (marks) {
      const fall = w === 2 ? storm : w === 1 ? 2 : 0;
      let any = false;
      for (let i = 0; i < D.length; i++) {
        const d = D[i],
          p = K[i];
        if ((!d && !p) || d === SOLID) continue;
        any = true;
        // Відкрита втрамбована стежка з часом замерзає, занесена снігом знову пухка.
        if (p) {
          if (p > 0.25 && p < 1 && w !== 1 && d < -0.6 * base(V[i])) K[i] = Math.min(1, p + fillT / 45);
          else if (fall) K[i] = p < 0.02 ? 0 : p * Math.exp((-fillT * fall) / 50);
          if (K[i] !== p) mark(i);
        }
        if (d && fall) {
          D[i] = Math.abs(d) < 0.004 ? 0 : d * Math.exp((-fillT * fall) / (70 * (1 + p * 1.5)));
          mark(i);
        }
      }
      marks = any || old.size > 0;
    }
    fillT = 0;
  }
  uSA.value = A;
  sheet.visible = A > 0.001 || marks;
  // Вершини стоять на місці, коли камера їде: центр зсувається лише на крок найрідшої сітки.
  uO.value.set(Math.floor((ox + N / 2) / 2) * 2, Math.floor((oz + N / 2) / 2) * 2);
  if (dirty && sheet.visible) upload();
}

/* Стежки й лід у збереженнях */

const LIMIT = 60000; // клітинок; більше не влізе в пам'ять браузера

// Смужки сусідніх клітинок: x, z, довжина, далі пари «глибина в сантиметрах, утрамбованість».
export function snowMarks() {
  const all = new Map(old);
  for (let c = 0; c < D.length; c++)
    if (ready && D[c] !== SOLID && (Math.abs(D[c]) > 0.015 || K[c] > 0.05)) all.set(key(wx[c], wz[c]), code(c));
  if (!all.size) return '';
  const out = [];
  let last = -9,
    len = 0;
  // Ключі впорядковані за x, потім за z.
  for (const k of [...all.keys()].slice(-LIMIT).sort((a, b) => a - b)) {
    const v = all.get(k);
    if (k !== last + 1 || out[len] === 255) {
      const x = Math.floor(k / 65536),
        z = k % 65536;
      out.push(x >> 8, x & 255, z >> 8, z & 255, 0);
      len = out.length - 1;
    }
    out.push(Math.max(0, Math.min(255, Math.round(((v % 10) - 4) * 100) + 180)), Math.round((Math.floor(v / 10) / 100) * 255));
    out[len]++;
    last = k;
  }
  let s = '';
  for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
  return btoa(s);
}

export function loadMarks(t) {
  old.clear();
  D.forEach((d, i) => d !== SOLID && (D[i] = 0));
  K.fill(0);
  T.fill(-9);
  marks = false;
  markAll();
  if (typeof t !== 'string' || !t) return;
  const s = atob(t),
    b = (i) => s.charCodeAt(i);
  for (let i = 0; i + 5 < s.length; ) {
    const k = (b(i) * 256 + b(i + 1)) * 65536 + b(i + 2) * 256 + b(i + 3),
      n = b(i + 4);
    i += 5;
    for (let j = 0; j < n && i + 1 < s.length; j++, i += 2) old.set(k + j, Math.round((b(i + 1) / 255) * 100) * 10 + (b(i) - 180) / 100 + 4);
  }
  marks = old.size > 0;
  if (ready) for (let c = 0; c < D.length; c++) if (D[c] !== SOLID) recall(c);
}

// Для перевірок: утрамбованість у точці.
export const packAt = (x, z) => {
  const c = at(x, z);
  return c < 0 ? 0 : K[c];
};

export const snowY = (x, z) => ground(x, z) + snowAt(x, z);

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
  dirty = true,
  marks = false, // чи є де-небудь сліди або насипане
  storm = 1,
  now = 0,
  step = 0.016,
  fillT = 0;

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
    dirty = true;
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

// Клітинка c тепер показує місце (x, z) світу.
export function snowCell(c, x, z) {
  // Одне число на клітинку: сотні — утрамбованість, решта — зміна глибини.
  if (ready && (Math.abs(D[c]) > 0.015 || K[c] > 0.05) && D[c] !== SOLID) {
    old.set(key(wx[c], wz[c]), Math.round(K[c] * 100) * 10 + Math.max(-4, D[c]) + 4);
    if (old.size > 120000) old.delete(old.keys().next().value);
  }
  wx[c] = x;
  wz[c] = z;
  D[c] = K[c] = 0;
  T[c] = -9;
  if (old.size) {
    const k = key(x, z),
      d = old.get(k);
    if (d !== undefined) {
      K[c] = Math.floor(d / 10) / 100;
      D[c] = (d % 10) - 4;
      old.delete(k);
    }
  }
  dirty = true;
}

export const snowDrift = (c, v) => (V[c] = v);

export const snowBlock = (c) => (D[c] = SOLID);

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
  if (now - T[i] > 0.35) K[i] = Math.min(1, K[i] + 0.27);
  else if (K[i] < 0.5) K[i] += step * 0.12;
  T[i] = now;
  marks = dirty = true;
  const to = Math.max(y - sink * (1 - firm(i)), was > b ? b * 0.3 : b * 0.14, Math.min(b, 0.03));
  if (was <= to + 0.004) return;
  D[i] = to - b;
  const cut = was - to;
  if (cut < 0.02) return;
  const l = Math.hypot(dx, dz) || 1,
    n = ((((i >> 8) + Math.round((dz / l) * 2)) & M) << 8) | ((i + Math.round((dx / l) * 2)) & M);
  if (D[n] > -0.02 && D[n] < b * 0.3) D[n] += Math.min(cut * 0.22, 0.05);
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
  marks = dirty = true;
}

export function melt(i, m) {
  if (D[i] === SOLID) return;
  const b = base(V[i]);
  if (b + D[i] <= 0) return;
  D[i] = Math.max(-b - 0.03, D[i] - m);
  K[i] = Math.max(0, K[i] - m * 3);
  marks = dirty = true;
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
      const k = 1 - Math.hypot(a, b) / r,
        c = k > 0 ? at(x + a, z + b) : -1;
      if (c < 0 || D[c] === SOLID) continue;
      const was = D[c],
        lim = base(V[c]);
      D[c] = h > 0 ? Math.min(0.8, was + h * k) : Math.max(-lim * 0.8, was + h * k);
      if (h < 0 && D[c] > was) D[c] = was;
      if (h > 0) K[c] = Math.max(0, K[c] - h * k * 4);
      got += was - D[c];
    }
  marks = dirty = true;
  return got;
}

// Глибина перед тілом, що рухається: під ним самим сніг уже прим'ято.
export function snowAhead(b, r) {
  const v = b.velocity,
    l = Math.hypot(v.x, v.z) || 1;
  return snowAt(b.position.x + (v.x / l) * r, b.position.z + (v.z / l) * r);
}

/* Поверхня */

const DK = new Float32Array(N * N * 2),
  tex = new THREE.DataTexture(DK, N, N, THREE.RGFormat, THREE.FloatType);

export const uSD = { value: tex };

const uO = { value: new THREE.Vector2() };

function surface() {
  const step = pc() ? 1 : 2,
    n = N / step,
    pos = new Float32Array(n * n * 3),
    idx = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      pos[(j * n + i) * 3] = i * step;
      pos[(j * n + i) * 3 + 2] = j * step;
      if (i && j) {
        const a = j * n + i;
        idx.push(a - n - 1, a - 1, a, a - n - 1, a, a - n);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSA, uO, uD: uSD });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D uD;
uniform vec2 uO;
varying vec4 vS;
varying float vK;
${LAND}${DRIFT}
float cellD(vec2 c) { return texelFetch(uD, ivec2(c) & ${M}, 0).r; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 sc = position.xz + uO, sp = (sc + 0.5) * ${C};
vec3 sl = land(sp);
float sb = snowBase(sp), sd = max(cellD(sc), -sb), low = -sb;
vec2 sg = vec2(max(cellD(sc + vec2(1.0, 0.0)), low) - max(cellD(sc - vec2(1.0, 0.0)), low), max(cellD(sc + vec2(0.0, 1.0)), low) - max(cellD(sc - vec2(0.0, 1.0)), low)) / ${2 * C};
sg = clamp(sg, -1.4, 1.4) + (vec2(snowBase(sp + vec2(0.3, 0.0)), snowBase(sp + vec2(0.0, 0.3))) - sb) / 0.3;
vec3 objectNormal = normalize(vec3(-sl.y - sg.x, 1.0, -sl.z - sg.y));
vS = vec4(sp, sb + sd, sd);
vK = texelFetch(uD, ivec2(sc) & ${M}, 0).g;`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(sp.x, sl.x + vS.z + (vS.z > 0.0 ? 0.012 : -0.06), sp.y);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vS;
varying float vK;
float grain(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }`,
      )
      .replace(
        '#include <color_fragment>',
        `float gr = grain(floor(vS.xy * 90.0));
if (vS.z < 0.002 + gr * 0.012) discard;
// Прим'ятий сніг синюватий, свіжий білий з іскорками.
diffuseColor.rgb = mix(vec3(0.20, 0.25, 0.34), vec3(0.34, 0.37, 0.425), smoothstep(-0.22, 0.0, vS.w));
// Збитий сірішає й гладшає, далі береться льодом.
float hard = smoothstep(0.05, 0.5, vK);
float wob = sin(vS.x * 5.1 + sin(vS.y * 3.7) * 1.4) * sin(vS.y * 4.3 + sin(vS.x * 2.9) * 1.7);
float icy = smoothstep(0.5, 0.9, vK + wob * 0.07);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.285, 0.345), hard * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.165, 0.222) * (1.0 + wob * 0.18), icy * 0.85);
diffuseColor.rgb *= 0.975 + gr * 0.05 * (1.0 - icy);
if (gr > 0.994) diffuseColor.rgb *= 1.0 + 0.35 * (1.0 - hard);`,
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
diffuseColor.rgb = mix(diffuseColor.rgb, ${mat.isMeshLambertMaterial ? 'vec3(0.52, 0.56, 0.62)' : 'vec3(0.34, 0.37, 0.425)'}, smoothstep(0.2, 0.62, vCap) * min(1.0, uSA * 6.0) * 0.92);`,
      );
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
          if (K[i] !== p) dirty = true;
        }
        if (d && fall) {
          D[i] = Math.abs(d) < 0.004 ? 0 : d * Math.exp((-fillT * fall) / (70 * (1 + p * 1.5)));
          dirty = true;
        }
      }
      marks = any || old.size > 0;
    }
    fillT = 0;
  }
  uSA.value = A;
  sheet.visible = A > 0.001 || marks;
  uO.value.set(ox, oz);
  if (dirty && sheet.visible) {
    for (let i = 0, j = 0; i < D.length; i++) {
      DK[j++] = D[i];
      DK[j++] = K[i];
    }
    tex.needsUpdate = true;
    dirty = false;
  }
}

// Для перевірок: утрамбованість у точці.
export const packAt = (x, z) => {
  const c = at(x, z);
  return c < 0 ? 0 : K[c];
};

export const snowY = (x, z) => ground(x, z) + snowAt(x, z);

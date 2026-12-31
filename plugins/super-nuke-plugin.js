// Плагін «Цар-бомба»: у 100 разів потужніша за звичайну ядерну бомбу гри.
// Інвентар → «Цар-бомба». «Дія» на ній запускає таймер.
// Впала з 30 м або вище — вибухає одразу від удару.
// Клацни на бомбу коліщатком миші, щоб відкрити її налаштування.
// На телефоні те саме робить інструмент «Налаштування бомби».
const { THREE, CANNON } = api;
const NAME = 'Цар-бомба';
if (window.pisSuperNuke) {
  api.toast('Плагін «Цар-бомба» уже працює');
  return;
}

/* ---------- Налаштування ---------- */
const phone = !matchMedia('(hover: hover) and (pointer: fine)').matches;
const DEF = { mult: 100, fall: 1, height: 30, timer: 10, life: 45, fx: phone ? 0 : 1, color: 0, shake: 100, sound: 100, siren: 1, flash: 1, melt: 0 };
const KEYS = Object.keys(DEF);
const LIMIT = { mult: [1, 200], fall: [0, 1], height: [5, 200], timer: [1, 60], life: [20, 90], fx: [0, 2], color: [0, 3], shake: [0, 200], sound: [0, 100], siren: [0, 1], flash: [0, 1], melt: [0, 1] };
const STORE = 'pis_tsar_bomba';

const clean = (o) => {
  const r = {};
  for (const k of KEYS) {
    const v = Number(o && o[k]);
    r[k] = o && o[k] != null && Number.isFinite(v) ? Math.max(LIMIT[k][0], Math.min(LIMIT[k][1], Math.round(v))) : DEF[k];
  }
  return r;
};
let mine = clean(null); // з такими налаштуваннями з'являються нові бомби
try {
  mine = clean(JSON.parse(localStorage.getItem(STORE)));
} catch (e) {}
const remember = (c) => {
  mine = { ...c };
  try {
    localStorage.setItem(STORE, JSON.stringify(mine));
  } catch (e) {}
};

const rnd = (a = 1, b) => (b == null ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const k = clamp((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const V3 = (p) => new THREE.Vector3(p.x, p.y, p.z);

/* ---------- Вигляд бомби ---------- */
const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const BODY = std(0x39424a, 0.55, 0.4),
  BAND = std(0xf2b01e, 0.2, 0.5),
  DARK = std(0x1b2025, 0.5, 0.5),
  RED = std(0xc8322b, 0.3, 0.45);

const SIGN = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f2b01e';
  g.beginPath();
  g.arc(64, 64, 62, 0, 7);
  g.fill();
  g.fillStyle = '#15181c';
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
    g.beginPath();
    g.moveTo(64, 64);
    g.arc(64, 64, 52, a - Math.PI / 6, a + Math.PI / 6);
    g.fill();
  }
  g.fillStyle = '#f2b01e';
  g.beginPath();
  g.arc(64, 64, 17, 0, 7);
  g.fill();
  g.fillStyle = '#15181c';
  g.beginPath();
  g.arc(64, 64, 10, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, transparent: true, alphaTest: 0.5 });
})();

// Бомба стоїть носом донизу.
function bombMesh() {
  const g = new THREE.Group();
  const put = (geo, m, x, y, z) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const prof = [[0.001, -1.4], [0.18, -1.36], [0.36, -1.22], [0.5, -0.95], [0.56, -0.6], [0.56, 0.35], [0.48, 0.75], [0.3, 1.15], [0.26, 1.3], [0.001, 1.3]];
  put(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 32), BODY, 0, 0, 0);
  put(new THREE.CylinderGeometry(0.568, 0.568, 0.12, 32, 1, true), BAND, 0, -0.5, 0);
  put(new THREE.CylinderGeometry(0.568, 0.568, 0.05, 32, 1, true), RED, 0, 0.28, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4,
      f = put(new THREE.BoxGeometry(0.04, 0.6, 0.42), DARK, Math.sin(a) * 0.42, 1.08, Math.cos(a) * 0.42);
    f.rotation.y = a;
  }
  put(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x1b2025, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }), 0, 1.3, 0);
  for (const s of [1, -1]) {
    const o = put(new THREE.CircleGeometry(0.26, 24), SIGN, 0, -0.1, 0.575 * s);
    if (s < 0) o.rotation.y = Math.PI;
  }
  const led = put(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0x330000 }), 0, 1.38, 0);
  g.userData.led = led;
  return g;
}

/* ---------- Звук ---------- */
let AC = null,
  out = null,
  loud = null,
  noise = null;
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      out = AC.createDynamicsCompressor();
      loud = AC.createGain();
      out.connect(loud);
      loud.connect(AC.destination);
      noise = AC.createBuffer(1, AC.sampleRate * 4, AC.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0, b = 0; i < d.length; i++) {
        b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.02; // глибокий, «коричневий» шум
        d[i] = b * 4 + (Math.random() * 2 - 1) * 0.12;
      }
    } catch (e) {
      AC = null;
    }
  }
  if (loud) loud.gain.value = api.volume ? api.volume() : 1;
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  return AC;
}

// Шар шуму: гучність наростає за up секунд і згасає за down.
function roar(at, vol, up, down, from, to) {
  const s = AC.createBufferSource(),
    f = AC.createBiquadFilter(),
    g = AC.createGain();
  s.buffer = noise;
  s.loop = true;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + up + down);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + up);
  g.gain.exponentialRampToValueAtTime(0.0001, at + up + down);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(at, Math.random() * 2);
  s.stop(at + up + down + 0.1);
}

function thunder(dist, vol, size) {
  if (vol <= 0 || !audio()) return;
  try {
    const at = AC.currentTime + 0.03 + dist / SPEED,
      v = vol * clamp(1.15 - dist / 2500, 0.2);
    roar(at, v * 1.6, 0.015, 1.6, 7000, 200);
    roar(at, v * 1.5, 0.2, 5 + 4 * size, 900, 60);
    roar(at + 1.2, v * 0.9, 1.5, 10 + 8 * size, 260, 45);
    roar(at + 3, v * 0.45, 2, 8 + 6 * size, 500, 90); // відлуння від пагорбів
    const o = AC.createOscillator(),
      g = AC.createGain();
    o.frequency.setValueAtTime(95, at);
    o.frequency.exponentialRampToValueAtTime(24, at + 2.5);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 4);
    o.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + 4.1);
  } catch (e) {}
}

function beep(vol, high) {
  if (vol <= 0 || !audio()) return;
  const o = AC.createOscillator(),
    g = AC.createGain(),
    t = AC.currentTime;
  o.type = 'square';
  o.frequency.value = high ? 1320 : 880;
  g.gain.setValueAtTime(0.06 * vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + 0.12);
}

function siren(vol) {
  if (vol <= 0 || !audio()) return null;
  const o = AC.createOscillator(),
    l = AC.createOscillator(),
    lg = AC.createGain(),
    g = AC.createGain(),
    f = AC.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.value = 480;
  l.frequency.value = 0.28;
  lg.gain.value = 190;
  f.type = 'lowpass';
  f.frequency.value = 1300;
  g.gain.setValueAtTime(0.0001, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.09 * vol, AC.currentTime + 0.6);
  l.connect(lg);
  lg.connect(o.frequency);
  o.connect(f);
  f.connect(g);
  g.connect(out);
  o.start();
  l.start();
  return () => {
    try {
      g.gain.setTargetAtTime(0.0001, AC.currentTime, 0.12);
      o.stop(AC.currentTime + 0.7);
      l.stop(AC.currentTime + 0.7);
    } catch (e) {}
  };
}

/* ---------- Клуби вогню й диму ---------- */
const RING = 14.01; // сила вибухів, що валять ліс довкола; друг упізнає їх за цим числом
const SPEED = 340; // ударна хвиля й звук, м/с
const HIGH = 190; // висота шапки гриба при ×100
const COLORS = [
  { n: 'Вогняний', c: [0xd92a06, 0xff8a1c, 0xfff3c4], sky: '255,120,40' },
  { n: 'Зелений', c: [0x0b7a1c, 0x5df03a, 0xf0ffd0], sky: '90,255,80' },
  { n: 'Синій', c: [0x1230c8, 0x33a6ff, 0xe6f7ff], sky: '70,150,255' },
  { n: 'Фіолетовий', c: [0x6a10b8, 0xe04bff, 0xffe6ff], sky: '200,90,255' },
];

// Текстура шуму: висота й нахил, щоб клуби мали рельєф.
const NOISE = (() => {
  const n = 128,
    h = new Float32Array(n * n);
  for (let o = 4, a = 0.5; o <= 64; o *= 2, a *= 0.55) {
    const g = Array.from({ length: o * o }, () => Math.random()),
      at = (x, y) => g[(y % o) * o + (x % o)];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * o,
          v = (y / n) * o,
          i = u | 0,
          j = v | 0,
          p = smooth(0, 1, u - i),
          q = smooth(0, 1, v - j);
        h[y * n + x] += a * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
      }
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const v of h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const at = (i, j) => (h[((y + j + n) % n) * n + ((x + i + n) % n)] - lo) / (hi - lo),
        k = (y * n + x) * 4;
      px[k] = at(0, 0) * 255;
      px[k + 1] = clamp(0.5 + (at(1, 0) - at(-1, 0)) * 2.5) * 255;
      px[k + 2] = clamp(0.5 + (at(0, 1) - at(0, -1)) * 2.5) * 255;
      px[k + 3] = 255;
    }
  const t = new THREE.DataTexture(px, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();

// Гриб вищий за край видимості гри, тому далекі частини притискаємо до нього, а не відрізаємо.
const DEEP = 'if (gl_Position.z > gl_Position.w * 0.9998) gl_Position.z = gl_Position.w * 0.9998;';

const cloudMat = (color) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uN: { value: NOISE },
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uDay: { value: 1 },
      uLow: { value: new THREE.Color(COLORS[color].c[0]) },
      uMid: { value: new THREE.Color(COLORS[color].c[1]) },
      uTop: { value: new THREE.Color(COLORS[color].c[2]) },
      uBolt: { value: new THREE.Vector4() },
      uBoltR: { value: 30 },
    },
    vertexShader: `
attribute vec4 aPos; attribute vec4 aLook; attribute vec4 aCol;
varying vec2 vP; varying vec4 vLook; varying vec4 vCol; varying float vBolt; varying vec2 vRot;
uniform vec4 uBolt; uniform float uBoltR;
void main(){
  vP = position.xy * 2.0; vLook = aLook; vCol = aCol;
  float c = cos(aLook.y), s = sin(aLook.y);
  vRot = vec2(c, s);
  vBolt = uBolt.w * exp(-dot(aPos.xyz - uBolt.xyz, aPos.xyz - uBolt.xyz) / (uBoltR * uBoltR));
  vec4 v = viewMatrix * vec4(aPos.xyz, 1.0);
  v.xy += vP * aPos.w;
  gl_Position = projectionMatrix * v;
  ${DEEP}
}`,
    fragmentShader: `
uniform sampler2D uN; uniform vec3 uSun, uLow, uMid, uTop; uniform float uDay;
varying vec2 vP; varying vec4 vLook; varying vec4 vCol; varying float vBolt; varying vec2 vRot;
void main(){
  float r2 = dot(vP, vP);
  if (r2 > 1.0) discard;
  mat2 M = mat2(vRot.x, vRot.y, -vRot.y, vRot.x);
  vec2 q = M * vP;
  vec3 n1 = texture2D(uN, q * 0.21 + vLook.z).rgb, n2 = texture2D(uN, q * 0.55 + vLook.z * 3.7).rgb;
  float h = n1.r * 0.65 + n2.r * 0.35, r = sqrt(r2);
  float a = smoothstep(1.0, 0.5, r + (0.5 - h) * 0.75) * smoothstep(1.0, 0.86, r);
  a *= vCol.a;
  if (a < 0.01) discard;
  vec2 g = ((n1.gb - 0.5) * 1.3 + (n2.gb - 0.5) * 0.9) * M;
  vec3 N = normalize(vec3(vP * 0.95 - g * 1.6, sqrt(1.0 - r2) + 0.2));
  float lit = clamp(dot(N, uSun) * 0.62 + 0.45, 0.0, 1.0);
  vec3 c = vCol.rgb * mix(vec3(0.30, 0.29, 0.34), vec3(1.12, 1.06, 0.98), lit) * (0.72 + 0.4 * h) * uDay;
  // Розпечене світиться з глибини, між клубами диму.
  float t = vLook.x * 1.25 + (0.5 - h) * 1.1 * smoothstep(0.0, 0.25, vLook.x) * smoothstep(1.6, 0.7, vLook.x);
  vec3 f = uLow * smoothstep(0.0, 0.4, t);
  f = mix(f, uMid, smoothstep(0.3, 0.75, t));
  f = mix(f, uTop, smoothstep(0.7, 1.15, t));
  c = mix(c, f, smoothstep(0.05, 0.55, t)) + uLow * vLook.x * 0.25;
  c += vec3(0.65, 0.8, 1.0) * vBolt * (0.5 + h);
  gl_FragColor = vec4(c, a);
}`,
  });

const QUAD = new THREE.PlaneGeometry(1, 1);

const shellMat = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(0xffffff) }, uE: { value: 3 } },
    vertexShader: `varying vec3 vN, vV; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -v.xyz; gl_Position = projectionMatrix * v; ${DEEP} }`,
    fragmentShader:
      'uniform float uA, uE; uniform vec3 uC; varying vec3 vN, vV; void main(){ float k = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC, uA * pow(k, uE) * smoothstep(1.0, 0.8, k)); }',
  });

const glareMat = (color) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: 0 }, uS: { value: 1 }, uC: { value: new THREE.Color(COLORS[color].c[1]).lerp(new THREE.Color(0xffffff), 0.35) } },
    vertexShader: `uniform float uS; varying vec2 v; void main(){ v = position.xy * 2.0; vec4 q = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); q.xy += v * uS; gl_Position = projectionMatrix * q; ${DEEP} }`,
    fragmentShader: `uniform float uA; uniform vec3 uC; varying vec2 v; void main(){
  float r = length(v); if (r > 1.0) discard;
  float e = 1.0 - r, a = 0.05 / (r * r + 0.03) * e * e + pow(e, 3.0) * 0.5;
  a += exp(-abs(v.y) * 60.0) * pow(max(0.0, 1.0 - abs(v.x)), 3.0) * 0.7; // смуга, як в об'єктиві
  gl_FragColor = vec4(uC * a * uA, 1.0); }`,
  });

/* ---------- Екран ---------- */
const layer = (css) => {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;' + css;
  document.body.append(d);
  return d;
};
const white = layer('background:#fff;z-index:7'),
  warm = layer('z-index:0;mix-blend-mode:screen'),
  clock = layer('inset:auto;left:50%;top:18%;transform:translateX(-50%);font:800 clamp(40px,9vw,92px)/1 inherit;color:#ff4a3a;text-shadow:0 0 24px #ff2010,0 2px 4px #000;z-index:3;font-variant-numeric:tabular-nums');

/* ---------- Світло ---------- */
// Нових джерел світла не додаємо: гра від цього завмирає. Підсилюємо сонце й небо, а потім повертаємо.
const lights = api.scene.children.filter((o) => o.isDirectionalLight || o.isHemisphereLight).map((l) => ({ l, base: l.intensity, set: null, col: l.color.clone(), cset: null }));
const daylight = () => {
  const s = lights.find((q) => q.l.isDirectionalLight);
  return s ? s.base : 1.3;
};
function shine(k, color) {
  for (const q of lights) {
    // Гра сама змінила світло (час доби): приймаємо нове значення.
    if (q.set === null || q.l.intensity !== q.set) q.base = q.l.intensity;
    if (q.cset === null || !q.l.color.equals(q.cset)) q.col.copy(q.l.color);
    q.l.intensity = q.base + k * (q.l.isDirectionalLight ? 1.6 : 1.1);
    q.l.color.copy(q.col).lerp(color, clamp(k * 0.8, 0, 0.85));
    q.set = q.l.intensity;
    q.cset = (q.cset || new THREE.Color()).copy(q.l.color);
  }
}

/* ---------- Вибух ---------- */
const blasts = [];
const COUNT = { cap: 780, stem: 380, surge: 380, front: 320, halo: 150, spark: 170, ash: 170 };
const FX = [0.4, 1, 1.7]; // частка клубів: слабкий пристрій, звичайний, максимум
const BROWN = new THREE.Color(0x8a6f5c),
  GREY = new THREE.Color(0xb9b2ab),
  DUST = new THREE.Color(0xa8916f);

class Blast {
  constructor(p, c) {
    this.p = V3(p);
    this.c = c;
    this.t = 0;
    this.g0 = api.groundY(p.x, p.z);
    this.vs = Math.cbrt(c.mult / 100); // розмір гриба
    this.R = 21 * c.mult; // звичайна ядерна бомба дістає на 21 м
    this.hit = new WeakSet();
    this.rings = [];
    this.bolt = 0;
    const f = FX[c.fx],
      big = 1 / Math.cbrt(f), // менше клубів — кожен більший
      P = (this.P = []);
    const add = (type, n, fn) => {
      for (let i = 0; i < Math.round(n * f); i++) P.push({ type, a: rnd(Math.PI * 2), r: Math.random(), u: Math.random(), k: Math.random(), rot: rnd(Math.PI * 2), spin: rnd(-0.25, 0.25), seed: rnd(20), big: big * rnd(0.75, 1.25), ...(fn ? fn(i) : {}) });
    };
    add('cap', COUNT.cap, () => ({ phi: rnd(Math.PI * 2), r: Math.sqrt(Math.random()) }));
    add('stem', COUNT.stem);
    add('surge', COUNT.surge, () => ({ r: Math.pow(Math.random(), 0.6) }));
    add('front', COUNT.front, (i) => ({ a: (i / (COUNT.front * f)) * Math.PI * 2 }));
    add('halo', COUNT.halo, (i) => ({ ring: i % 3 }));
    add('spark', COUNT.spark, () => ({ v: rnd(25, 85), up: rnd(0.3, 1.4) }));
    add('ash', COUNT.ash, () => ({ x: rnd(40), y: rnd(24), z: rnd(40) }));
    const n = P.length,
      g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = QUAD.index;
    g.setAttribute('position', QUAD.attributes.position);
    for (const k of ['aPos', 'aLook', 'aCol']) {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, b);
    }
    g.instanceCount = 0;
    this.tmp = new Float32Array(n * 12);
    this.key = new Float32Array(n);
    this.order = [];
    this.mat = cloudMat(c.color);
    const mesh = (geo, m, o) => {
      const q = new THREE.Mesh(geo, m);
      q.frustumCulled = false;
      q.raycast = () => {};
      q.renderOrder = o;
      api.scene.add(q);
      return q;
    };
    this.shock = mesh(new THREE.SphereGeometry(1, 48, 24), shellMat(), 5);
    this.wilson = mesh(this.shock.geometry, shellMat(), 6);
    this.wilson.material.uniforms.uE.value = 1.3;
    this.cloud = mesh(g, this.mat, 7);
    this.glare = mesh(QUAD, glareMat(c.color), 8);
    this.shock.position.copy(this.p);
    this.wilson.position.copy(this.p);
    this.meshes = [this.shock, this.wilson, this.cloud, this.glare];
  }

  height(t) {
    return 14 * this.vs + HIGH * this.vs * (1 - Math.exp(-t / 9)) + t * 0.35 * this.vs;
  }

  // Рахує всі клуби, сортує від далеких до близьких і передає відеокарті.
  draw(dt) {
    const { t, vs, p, g0, P, tmp, key, order } = this,
      cam = api.camera.position,
      dir = api.camera.getWorldDirection(new THREE.Vector3()),
      fog = api.scene.fog,
      end = this.c.life,
      gone = 1 - smooth(end - 12, end, t),
      H = this.height(t),
      R = vs * 58 * (1 - Math.exp(-t / 8)) + vs * 0.45 * t,
      rr = vs * (26 * (1 - Math.exp(-t * 4)) + 14 * (1 - Math.exp(-t / 9))),
      roll = 22 * (1 - Math.exp(-t / 14)),
      hot = Math.exp(-t / 7),
      grey = smooth(6, 26, t),
      wind = t * t * 0.012 * vs; // вершину потроху зносить
    let n = 0;
    order.length = 0;
    const put = (q, x, y, z, s, heat, col, alpha) => {
      const dx = x - cam.x,
        dy = y - cam.y,
        dz = z - cam.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      alpha *= clamp(d / s - 0.25); // клуб перед самими очима не закриває екран
      if (alpha < 0.012 || dx * dir.x + dy * dir.y + dz * dir.z < -s) return;
      // Унизу хмара тане в тумані разом із землею.
      const m = 0.8 * smooth(fog.near, fog.far * 1.25, d) * (1 - smooth(8 * vs, 60 * vs, y - g0)),
        o = n * 12;
      tmp[o] = x;
      tmp[o + 1] = y;
      tmp[o + 2] = z;
      tmp[o + 3] = s;
      tmp[o + 4] = heat * (1 - m * 0.5);
      tmp[o + 5] = q.rot + q.spin * t;
      tmp[o + 6] = q.seed;
      tmp[o + 8] = col.r + (fog.color.r * 1.15 - col.r) * m;
      tmp[o + 9] = col.g + (fog.color.g * 1.15 - col.g) * m;
      tmp[o + 10] = col.b + (fog.color.b * 1.15 - col.b) * m;
      tmp[o + 11] = alpha;
      key[n] = dx * dir.x + dy * dir.y + dz * dir.z;
      order.push(n++);
    };
    const smoke = new THREE.Color().copy(BROWN).lerp(GREY, grey),
      fall = -api.world.gravity.y || 9.8;
    for (const q of P) {
      const ca = Math.cos(q.a),
        sa = Math.sin(q.a);
      if (q.type === 'cap') {
        // Кільце диму, що вивертається назовні: угору всередині, донизу ззовні.
        const f = q.phi - roll * (0.75 + 0.4 * q.k),
          c = Math.cos(f),
          s = Math.sin(f),
          m = R * (0.55 + 0.45 * q.u) + rr * q.r * c,
          x = p.x + ca * m + wind,
          y = Math.max(g0 + 2, p.y + H + rr * 0.8 * q.r * s + rr * 0.25),
          under = clamp(0.6 - s * 0.45 - (m / (R + rr + 1)) * 0.25);
        put(q, x, y, p.z + sa * m, vs * (8 + 11 * (1 - Math.exp(-t / 5))) * q.big, t < 1.2 ? 1.3 : hot * (0.55 + under * 0.9) * (0.7 + 0.5 * q.k), smoke, 0.8 * gone);
      } else if (q.type === 'stem') {
        if (t < 0.5) continue;
        const u = (q.u + t * 0.1) % 1,
          y = u * H,
          w = vs * (7 + 15 * Math.pow(1 - u, 4) + 7 * Math.pow(u, 5)) * (0.4 + 0.6 * q.r),
          a = q.a + t * 0.5 + u * 3;
        put(q, p.x + Math.cos(a) * w + wind * u * u, g0 + y, p.z + Math.sin(a) * w, vs * (6 + 5 * (1 - u) + 4 * u) * q.big, Math.exp(-t / 5.5) * (0.35 + 0.75 * u) * (0.6 + 0.6 * q.k), smoke, 0.75 * smooth(0, 0.08, u) * smooth(1, 0.9, u) * smooth(0.5, 1.6, t) * gone);
      } else if (q.type === 'surge') {
        // Пилова хмара котиться землею від епіцентру.
        const m = vs * 170 * (1 - Math.exp(-t / (5 + 3 * q.k))) * (0.25 + 0.75 * q.r),
          x = p.x + ca * m,
          z = p.z + sa * m,
          s = vs * (5 + 10 * (1 - Math.exp(-t / 6))) * q.big;
        put(q, x, api.groundY(x, z) + s * (0.35 + q.u * 0.9), z, s, Math.exp(-t / 1.6) * (1.1 - q.r), DUST, 0.62 * smooth(0, 0.6, t) * (1 - smooth(16, 32, t)) * gone);
      } else if (q.type === 'front') {
        if (t > 2.6) continue;
        const m = Math.min(this.R, SPEED * t * (0.86 + 0.14 * q.k)),
          x = p.x + ca * m,
          z = p.z + sa * m,
          s = (3 + 9 * t) * Math.max(0.6, vs) * q.big;
        put(q, x, api.groundY(x, z) + s * 0.5, z, s, 0, DUST, 0.6 * (1 - t / 2.6) * smooth(0.02, 0.12, t));
      } else if (q.type === 'halo') {
        // Білі кільця пари навколо ніжки й шапки.
        const t0 = 2 + q.ring * 1.3,
          k = t - t0;
        if (k < 0 || k > 13) continue;
        const m = vs * (34 + q.ring * 13 + 24 * (1 - Math.exp(-k / 4))) * (0.93 + 0.14 * q.r);
        put(q, p.x + ca * m, p.y + H * (0.42 + q.ring * 0.26) + (q.u - 0.5) * 3 * vs, p.z + sa * m, vs * 6.5 * q.big, 0, WHITE, 0.4 * smooth(0, 1.5, k) * (1 - smooth(5, 13, k)));
      } else if (q.type === 'spark') {
        if (t > 9) continue;
        const v = q.v * Math.sqrt(vs),
          m = v * t * Math.cos(q.up),
          x = p.x + ca * m,
          z = p.z + sa * m,
          y = p.y + 2 + v * Math.sin(q.up) * t - (fall * t * t) / 2;
        if (y < api.groundY(x, z)) continue;
        put(q, x, y, z, vs * (0.35 + 0.7 * q.k), 1.25 * Math.exp(-t / 5), BROWN, 1);
      } else {
        // Попіл сиплеться навколо гравця, коли гриб уже виріс.
        const k = smooth(9, 16, t) * gone * clamp(1.6 - Math.hypot(cam.x - p.x, cam.z - p.z) / (400 * vs));
        if (k <= 0) continue;
        const wrap = (v, s) => ((v % s) + s) % s - s / 2,
          x = cam.x + wrap(q.x + Math.sin(t + q.a) * 0.6 - cam.x, 40),
          y = cam.y + wrap(q.y - t * (0.8 + q.k) - cam.y, 24),
          z = cam.z + wrap(q.z + Math.cos(t * 0.8 + q.a) * 0.6 - cam.z, 40);
        put(q, x, y, z, 0.03 + 0.05 * q.u, q.k > 0.85 ? 0.9 : 0, GREY, 0.85 * k);
      }
    }
    order.sort((a, b) => key[b] - key[a]);
    const [A, B, C] = ['aPos', 'aLook', 'aCol'].map((k) => this.geo.attributes[k]);
    for (let i = 0; i < n; i++) {
      const o = order[i] * 12;
      for (let j = 0; j < 4; j++) {
        A.array[i * 4 + j] = tmp[o + j];
        B.array[i * 4 + j] = tmp[o + 4 + j];
        C.array[i * 4 + j] = tmp[o + 8 + j];
      }
    }
    for (const b of [A, B, C]) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, n * 4);
      b.needsUpdate = true;
    }
    this.geo.instanceCount = n;

    const U = this.mat.uniforms,
      s = lights.find((q) => q.l.isDirectionalLight);
    if (s) U.uSun.value.copy(s.l.position).sub(s.l.target.position).normalize().transformDirection(api.camera.matrixWorldInverse);
    U.uDay.value = clamp(0.22 + daylight() * 0.62, 0.22, 1.05);
    // Блискавки всередині хмари.
    this.bolt *= Math.exp(-dt * 9);
    if (t > 2.5 && t < end * 0.6 && Math.random() < dt * 1.8) {
      const a = rnd(Math.PI * 2),
        m = R * rnd(0.3, 1);
      U.uBolt.value.set(p.x + Math.cos(a) * m, p.y + H + rnd(-0.6, 0.6) * rr, p.z + Math.sin(a) * m, 0);
      U.uBoltR.value = vs * rnd(14, 30);
      this.bolt = rnd(0.7, 1.5);
    }
    U.uBolt.value.w = this.bolt;

    const sh = this.shock.material.uniforms.uA;
    this.shock.scale.setScalar(Math.max(0.1, Math.min(this.R, SPEED * t)));
    sh.value = 0.5 * (1 - smooth(0.2, 2.2, t));
    this.shock.visible = sh.value > 0.004;
    const wi = this.wilson.material.uniforms.uA;
    this.wilson.scale.setScalar(vs * (50 + 95 * Math.sqrt(t)));
    wi.value = 0.55 * smooth(0.25, 0.7, t) * (1 - smooth(0.9, 2.8, t)) * U.uDay.value;
    this.wilson.visible = wi.value > 0.004;
    this.glare.position.set(p.x, p.y + Math.min(H, 60 * vs), p.z);
    this.glare.material.uniforms.uS.value = vs * (260 + 60 * Math.exp(-t));
    this.glare.material.uniforms.uA.value = 1.5 * Math.exp(-t / 1.1);
    this.glare.visible = t < 6;
  }

  // Хвиля доходить до предметів не одразу: далекі летять пізніше.
  push() {
    const front = SPEED * this.t;
    if (this.done) return;
    if (front > this.R + 50) this.done = true;
    const near = Math.min(front, this.R),
      past = (this.past || 0) - 12;
    this.past = front;
    const shove = (b, top) => {
      if (this.hit.has(b) || b.type !== CANNON.Body.DYNAMIC) return;
      const dx = b.position.x - this.p.x,
        dy = b.position.y - this.p.y,
        dz = b.position.z - this.p.z,
        d = Math.hypot(dx, dy, dz) || 0.1;
      if (d > near) return;
      this.hit.add(b);
      if (d < past) return; // з'явився вже після хвилі
      // Понад 110 м/с фізика гри не встигає, і предмети провалювалися б крізь землю.
      const v = Math.min(top, 77 * this.c.mult * (1 - d / this.R) ** 2, 38 + top * Math.exp(-d / (130 * this.vs))) * rnd(0.85, 1.1),
        h = Math.hypot(dx, dz) || 0.1,
        up = rnd(0.25, 0.5);
      b.wakeUp();
      b.velocity.x += (dx / h) * v;
      b.velocity.z += (dz / h) * v;
      b.velocity.y += Math.min(48, v * up);
      if (!b.fixedRotation) b.angularVelocity.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
    };
    for (const e of api.entities()) {
      if (e.dead || e.remote) continue;
      for (const pt of e.parts) if (!pt.frozen && pt.mass > 0) shove(pt.body, 110);
    }
    const me = walker();
    if (me) shove(me, 45);
    // Ліс навколо падає там, куди вже дійшла хвиля.
    while (this.rings.length && this.rings[0].d < front) {
      const q = this.rings.shift();
      boom({ x: q.x, y: api.groundY(q.x, q.z) + 4, z: q.z }, RING, true);
    }
  }

  tick(dt) {
    this.t += dt;
    this.push();
    this.draw(dt);
    if (this.t > this.c.life) this.end();
  }

  end() {
    this.over = true;
    for (const m of this.meshes) {
      api.scene.remove(m);
      if (m.geometry !== QUAD) m.geometry.dispose();
      m.material.dispose();
    }
  }
}
const WHITE = new THREE.Color(0xf4f6f8);

// Тіло гравця: без предмета, 70 кг.
const walker = () => api.world.bodies.find((b) => !b.ent && b.mass === 70 && b.material && b.material.name === 'c');

// Вибух гри: валить дерева, палить траву, підпалює й трощить предмети. Поштовх і тряску робимо самі,
// бо її власні на такій силі викидають предмети за край світу.
function boom(p, power, quiet) {
  const cam = api.camera.position,
    was = cam.clone(),
    had = [];
  for (const b of api.world.bodies) if (b.type === CANNON.Body.DYNAMIC) had.push([b, b.velocity.clone(), b.angularVelocity.clone()]);
  const n = api.scene.children.length;
  cam.set(p.x, 1e5, p.z); // гра валить ліс навколо камери, а тряска залежить від відстані до неї
  // Кожен вибух пускає хвилю травою. Від шістнадцяти хвиль разом гра гальмує, тож лишаємо одну, від самої бомби.
  const push = Array.prototype.push;
  if (quiet)
    Array.prototype.push = function (...a) {
      const w = a[0];
      return w && w.r === 0 && w.R > 0 && w.a > 0 && w.x === p.x ? this.length : push.apply(this, a);
    };
  try {
    api.explode(p, power);
  } finally {
    Array.prototype.push = push;
    cam.copy(was);
    for (const [b, v, a] of had) {
      b.velocity.copy(v);
      b.angularVelocity.copy(a);
    }
  }
  if (quiet) for (const o of api.scene.children.slice(n)) if (o.isMesh && o.material.isMeshBasicMaterial && o.geometry.type === 'SphereGeometry') o.visible = false;
}

function detonate(e) {
  if (e.dead || e.remote) return;
  const c = { ...e.conf },
    q = e.parts[0].body.position,
    p = { x: q.x, y: Math.max(q.y, api.groundY(q.x, q.z) + 0.3), z: q.z };
  if (menuFor === e) closeMenu();
  api.remove(e);
  blow(p, c, true);
}

function blow(p, c, own) {
  const vs = Math.cbrt(c.mult / 100);
  if (c.melt)
    for (const o of api.entities()) {
      if (o.dead || o.remote || o.conf) continue;
      if (o.parts.some((pt) => pt.body.position.distanceTo(p) < 45 * vs)) api.remove(o);
    }
  boom(p, clamp(3.5 * vs * 4.64, 3.5, 20));
  const d = api.camera.position.distanceTo(V3(p));
  thunder(d, c.sound / 100, vs);
  // Кілька бомб поряд зливаються в один гриб, щоб гра не захлинулася.
  const twin = blasts.find((b) => b.t < 2 && b.p.distanceTo(V3(p)) < 60 * vs && b.c.mult >= c.mult);
  if (twin) return;
  while (blasts.length >= 2) blasts.shift().end();
  const b = new Blast(p, c);
  if (own && c.mult >= 30)
    for (const [m, k] of [[115, 6], [220, 10]])
      for (let i = 0; i < k; i++) {
        const a = (i / k) * Math.PI * 2 + m;
        if (m < 240 * vs) b.rings.push({ d: m, x: p.x + Math.cos(a) * m, z: p.z + Math.sin(a) * m });
      }
  blasts.push(b);
}

let rolled = false;
function world(dt) {
  let light = 0,
    flash = 0,
    glow = 0,
    amp = 0,
    lead = null;
  for (let i = blasts.length - 1; i >= 0; i--) {
    const b = blasts[i];
    b.tick(dt);
    if (b.over) {
      blasts.splice(i, 1);
      continue;
    }
    const { t, c, vs } = b,
      d = api.camera.position.distanceTo(b.p),
      near = clamp(1.25 - d / (1600 * vs)),
      s = t - d / SPEED;
    light = Math.max(light, near * (3.2 * Math.exp(-t / 0.7) + 0.9 * Math.exp(-t / 6)));
    if (c.flash) flash = Math.max(flash, clamp(near * (t < 0.25 ? 1 : 1.15 * Math.exp(-(t - 0.25) / 0.55))));
    glow = Math.max(glow, near * 0.5 * Math.exp(-t / 7));
    if (s > 0) amp = Math.max(amp, (c.shake / 100) * near * Math.min(1, vs) * (1.3 * Math.exp(-s / 0.6) + 0.4 * Math.exp(-s / 5)));
    lead = lead || b;
  }
  white.style.opacity = flash < 0.01 ? 0 : flash;
  warm.style.opacity = glow < 0.01 ? 0 : glow;
  if (lead) {
    const col = COLORS[lead.c.color];
    if (warm.dataset.c !== col.n) {
      warm.dataset.c = col.n;
      warm.style.background = `radial-gradient(circle at 50% 45%, rgba(${col.sky},.55), rgba(${col.sky},.2) 60%, rgba(${col.sky},.45))`;
    }
    shine(light, new THREE.Color(col.c[1]));
  } else if (lights.some((q) => q.set !== null)) {
    shine(0, WHITE);
    for (const q of lights) q.set = q.cset = null;
  }
  const r = api.camera.rotation;
  if (amp > 0.004) {
    r.x += (Math.random() - 0.5) * amp * 0.05;
    r.y += (Math.random() - 0.5) * amp * 0.05;
    r.z = (Math.random() - 0.5) * amp * 0.07;
    api.camera.position.y += Math.random() * amp * 0.1;
    rolled = true;
  } else if (rolled) {
    r.z = 0;
    rolled = false;
  }
}

/* ---------- Предмет ---------- */
const bombs = new Set();
const far = []; // щойно зниклі бомби друзів

function stopTimer(e) {
  e.fuse = null;
  if (e.hush) e.hush();
  e.hush = null;
  e.led.material.color.setHex(0x330000);
}

function startTimer(e) {
  e.fuse = e.conf.timer;
  e.bt = 0;
  if (e.hush) e.hush();
  e.hush = e.conf.siren ? siren(e.conf.sound / 100) : null;
  api.toast('Цар-бомба: ' + e.conf.timer + ' с! Тікай якнайдалі!');
}

function makeBomb(p) {
  const g = bombMesh(),
    b = new CANNON.Body({ mass: 400, angularDamping: 0.3 }),
    turn = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
  b.addShape(new CANNON.Cylinder(0.58, 0.58, 2.5, 12), new CANNON.Vec3(0, -0.12, 0), turn);
  b.position.set(p.x, p.y + 1.4, p.z);
  const e = api.custom(NAME, g, b);
  e.explosive = true; // вибухає від сусідніх вибухів, вогню й детонатора
  e.conf = { ...mine };
  e.fuse = null;
  e.led = g.userData.led;
  e.top = -Infinity; // звідки почала падати
  // Гра ставить «boom», коли час вибухати. Замість її вибуху робимо свій.
  Object.defineProperty(e, 'boom', { configurable: true, get: () => false, set: (v) => v && detonate(e) });
  b.addEventListener('collide', (ev) => {
    if (e.dead || e.remote || !ev.contact) return;
    const v = Math.abs(ev.contact.getImpactVelocityAlongNormal()),
      fell = e.top - b.position.y;
    // Невелика похибка, бо крок фізики коротший за падіння рівно з 30 м.
    if (e.conf.fall && fell >= e.conf.height - 0.6 && v > 5) e.boomT = 1e-6; // цього ж кадру
  });
  e.use = () => (e.fuse == null ? startTimer(e) : (stopTimer(e), api.toast('Таймер зупинено')));
  e.tick = (dt) => {
    const y = b.position.y;
    if (b.velocity.y > -1 || e.parts[0].frozen) e.top = y;
    else e.top = Math.max(e.top, y);
    // Падає носом донизу.
    if (b.velocity.y < -6 && !e.parts[0].frozen) {
      const n = b.vectorToWorldFrame(new CANNON.Vec3(0, 1, 0));
      b.angularVelocity.x = b.angularVelocity.x * 0.94 - n.z * 0.25;
      b.angularVelocity.z = b.angularVelocity.z * 0.94 + n.x * 0.25;
    }
    if (e.fuse == null) return;
    e.fuse -= dt;
    e.bt -= dt;
    e.led.material.color.setHex(((e.fuse * 4) | 0) % 2 ? 0xff2020 : 0x330000);
    if (e.bt <= 0) {
      e.bt = e.fuse < 3 ? 0.25 : 1;
      beep(e.conf.sound / 100, e.fuse < 3);
    }
    if (e.fuse <= 0) detonate(e);
  };
  e.keep = true; // налаштування йдуть у збереження
  e.aux = () => KEYS.map((k) => e.conf[k]);
  e.setAux = (a) => {
    if (Array.isArray(a)) e.conf = clean(Object.fromEntries(KEYS.map((k, i) => [k, a[i]])));
  };
  e.onGone = () => {
    if (e.hush) e.hush();
    e.hush = null;
    bombs.delete(e);
    if (e.remote) far.push({ p: V3(b.position), c: { ...e.conf }, t: performance.now() });
    if (menuFor === e) closeMenu();
  };
  bombs.add(e);
  return e;
}

/* ---------- Меню ---------- */
let menuFor = null,
  relock = null;
const sheet = document.createElement('div');
sheet.className = 'sheet';
sheet.id = 'tsarSheet';
sheet.innerHTML = '<div class="head"><h2 style="flex:1">Цар-бомба</h2><button class="pill" data-x>Закрити</button></div><div class="pane"></div>';
document.body.append(sheet);
const pane = sheet.querySelector('.pane');

function closeMenu(back) {
  sheet.classList.remove('on');
  menuFor = null;
  const cv = relock;
  relock = null;
  if (back && cv && cv.requestPointerLock) {
    try {
      const r = cv.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch (e) {}
  }
}

function openMenu(e) {
  if (e.remote) return api.toast('Ця бомба зараз у друга. Торкнись її хапачем і спробуй ще');
  relock = document.pointerLockElement;
  if (relock) document.exitPointerLock();
  for (const b of ['#bInv', '#bMenu', '#invSheet', '#menuSheet']) {
    const o = document.querySelector(b);
    if (o) o.classList.remove('on');
  }
  menuFor = e;
  render();
  sheet.classList.add('on');
}

function render() {
  const e = menuFor,
    top = pane.scrollTop;
  pane.innerHTML = '';
  const title = (t) => {
    const h = document.createElement('h3');
    h.textContent = t;
    pane.append(h);
  };
  const set = (k, v) => {
    e.conf[k] = v;
    e.conf = clean(e.conf);
    remember(e.conf);
  };
  const slide = (k, name, step, text) => {
    const l = document.createElement('label'),
      i = document.createElement('input'),
      o = document.createElement('output');
    l.className = 'set';
    l.style.gridTemplateColumns = '150px minmax(0,1fr) 70px';
    i.type = 'range';
    [i.min, i.max] = LIMIT[k];
    i.step = step;
    i.value = e.conf[k];
    o.textContent = text(e.conf[k]);
    i.oninput = () => {
      set(k, +i.value);
      o.textContent = text(e.conf[k]);
    };
    l.append(name, i, o);
    pane.append(l);
  };
  const row = (items) => {
    const r = document.createElement('div');
    r.className = 'row';
    for (const [t, on, f, red] of items) {
      const b = document.createElement('button');
      b.className = 'pill' + (on ? ' on' : '') + (red ? ' red' : '');
      b.textContent = t;
      b.onclick = f;
      r.append(b);
    }
    pane.append(r);
  };
  const pick = (k, names) =>
    row(names.map((n, i) => [n, e.conf[k] === i, () => {
      set(k, i);
      render();
    }]));
  const flip = (list) =>
    row(list.map(([k, n]) => [n + ': ' + (e.conf[k] ? 'так' : 'ні'), !!e.conf[k], () => {
      set(k, e.conf[k] ? 0 : 1);
      render();
    }]));

  row([
    ['Підірвати зараз', false, () => {
      closeMenu(true);
      detonate(e);
    }, true],
    [e.fuse == null ? 'Запустити таймер' : 'Зупинити таймер', false, () => {
      if (e.fuse == null) startTimer(e);
      else stopTimer(e);
      closeMenu(true);
    }],
    ['Скинути налаштування', false, () => {
      e.conf = clean(null);
      remember(e.conf);
      render();
    }],
  ]);
  title('Потужність');
  slide('mult', 'Сила', 1, (v) => '×' + v);
  row([1, 10, 50, 100, 200].map((n) => ['×' + n, e.conf.mult === n, () => {
    set('mult', n);
    render();
  }]));
  flip([['melt', 'Випаровувати предмети в епіцентрі']]);
  title('Підрив');
  flip([['fall', 'Вибух від падіння']]);
  slide('height', 'Висота падіння', 5, (v) => v + ' м');
  slide('timer', 'Таймер', 1, (v) => v + ' с');
  title('Спецефекти');
  pick('fx', ['Слабкий пристрій', 'Звичайні', 'Максимум']);
  pick('color', COLORS.map((c) => c.n));
  slide('life', 'Гриб тримається', 5, (v) => v + ' с');
  slide('shake', 'Тряска камери', 10, (v) => v + '%');
  slide('sound', 'Гучність', 5, (v) => v + '%');
  flip([['flash', 'Білий спалах'], ['siren', 'Сирена']]);
  const p = document.createElement('p');
  p.style.marginTop = '10px';
  p.textContent = 'Нові бомби з’являтимуться з такими самими налаштуваннями.';
  pane.append(p);
  pane.scrollTop = top;
}

sheet.querySelector('[data-x]').onclick = () => closeMenu(true);

// Бомба під прицілом, якщо її не заступає інший предмет.
function aimed(x, y) {
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), api.camera);
  const h = rc.intersectObjects(api.entities().flatMap((e) => e.parts.map((p) => p.mesh)), true)[0];
  if (h) return bombs.has(h.object.userData.ent) ? h.object.userData.ent : null;
  let best = null,
    bd = Infinity;
  for (const e of bombs) {
    const q = V3(e.parts[0].body.position),
      d = q.distanceTo(rc.ray.origin);
    if (q.clone().sub(rc.ray.origin).dot(rc.ray.direction) > 0 && rc.ray.distanceToPoint(q) < 1 + d * 0.02 && d < bd) {
      best = e;
      bd = d;
    }
  }
  return best;
}

addEventListener(
  'mousedown',
  (ev) => {
    if (!ev.target || ev.target.tagName !== 'CANVAS') return;
    if (ev.button !== 1) {
      if (menuFor) closeMenu();
      return;
    }
    ev.preventDefault(); // без прокрутки браузера
    if (menuFor) return closeMenu(true);
    const lk = !!document.pointerLockElement,
      e = aimed(lk ? innerWidth / 2 : ev.clientX, lk ? innerHeight / 2 : ev.clientY);
    if (e) openMenu(e);
  },
  true,
);
addEventListener(
  'keydown',
  (ev) => {
    if (menuFor && ['Escape', 'KeyE', 'KeyM'].includes(ev.code)) closeMenu(ev.code === 'Escape');
  },
  true,
);
for (const b of ['#bInv', '#bMenu']) {
  const o = document.querySelector(b);
  if (o) o.addEventListener('click', () => menuFor && closeMenu(), true);
}

/* ---------- Запуск ---------- */
api.addEntity(NAME, makeBomb, 0xf2b01e, bombMesh);
api.addTool(
  'Налаштування бомби',
  (hit) => {
    const e = hit && hit.ent;
    if (e && bombs.has(e)) openMenu(e);
    else api.toast('Торкнись Цар-бомби');
  },
  'Налаштування бомби: торкнись Цар-бомби, щоб відкрити її меню.',
);
api.onTick((dt) => {
  world(dt);
  let left = Infinity;
  for (const e of bombs) if (e.fuse != null) left = Math.min(left, e.fuse);
  const text = left < Infinity ? Math.max(0, left).toFixed(1) : '';
  if (clock.textContent !== text) clock.textContent = text;
  clock.style.opacity = text ? 1 : 0;
});
// Бомба друга вибухнула: гра передає сюди місце й силу. true — показали самі.
window.pisSuperNuke = (p, power) => {
  if (Math.abs(power - RING) < 0.001) return true; // повалені дерева гра передає окремо
  const now = performance.now(),
    i = far.findIndex((q) => now - q.t < 3000 && q.p.distanceTo(V3(p)) < 25);
  if (i < 0) return false;
  const { c } = far.splice(i, 1)[0];
  if (far.length > 20) far.length = 0;
  // Якість і звук — за власним пристроєм, решта — як у друга.
  blow({ x: p.x, y: p.y, z: p.z }, { ...c, fx: Math.min(c.fx, mine.fx), sound: Math.min(c.sound, mine.sound) }, false);
  return true;
};
api.toast('Цар-бомба готова. Шукай її в інвентарі');

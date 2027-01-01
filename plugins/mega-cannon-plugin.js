// Плагін «Мегагармата»: заряджається будь-чим і стріляє цим на кілометри.
// Поклади предмет хапачем у дуло, або натисни «Зарядити», або торкнись предмета інструментом «Зарядити мегагармату».
// Поки предмет у стволі, він захищений: таймер стоїть, вибухи й вогонь на нього не діють, тож бомба там не вибухне.
// «Дія» на гарматі — сісти за приціл: миша чи свайп наводить, перша кнопка стріляє.
// Клацни на гармату коліщатком миші, щоб відкрити налаштування. На телефоні — інструмент «Меню мегагармати».
const { THREE, CANNON } = api;
const NAME = 'Мегагармата';
if (window.pisCannon) {
  api.toast('Плагін «Мегагармата» уже працює');
  return;
}

/* ---------- Налаштування ---------- */
const DEF = { speed: 500, impact: 1, all: 1, spread: 0, cam: 1, auto: 1, line: 1, sound: 100, shake: 100 };
const LIMIT = { speed: [20, 500], impact: [0, 1], all: [0, 1], spread: [0, 15], cam: [0, 1], auto: [0, 1], line: [0, 1], sound: [0, 100], shake: [0, 200] };
const KEYS = Object.keys(DEF);
const STORE = 'pis_cannon';
const LOW = -0.17, // найменший і найбільший кут ствола, радіани
  HIGH = 1.48,
  ROOM = 12, // скільки предметів вміщує
  MASS = 5000,
  LEN = 4.3, // від осі ствола до дула
  AXLE = 0.75, // вісь ствола над центром тіла
  FEET = 0.8, // від центра тіла до землі
  CEIL = 200, // вище цього предмет лише малюється: гра видаляє все, що залетіло за 250 м
  STEP = 1 / 60;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const clean = (o) => {
  const r = {};
  for (const k of KEYS) {
    const v = o == null || o[k] == null ? NaN : Number(o[k]);
    r[k] = Number.isFinite(v) ? clamp(Math.round(v), ...LIMIT[k]) : DEF[k];
  }
  return r;
};
let mine = clean(null);
try {
  mine = clean(JSON.parse(localStorage.getItem(STORE)));
} catch (e) {}
const remember = (c) => {
  mine = { ...c };
  try {
    localStorage.setItem(STORE, JSON.stringify(mine));
  } catch (e) {}
};
const sens = () => {
  try {
    return +JSON.parse(localStorage.getItem('pis_set')).sens || 1;
  } catch (e) {
    return 1;
  }
};

const V3 = (p) => new THREE.Vector3(p.x, p.y, p.z);
const deg = (r) => Math.round((r * 180) / Math.PI);
const UP = new THREE.Vector3(0, 1, 0);
const aimDir = (yaw, pitch) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const far = (m) => (m < 1000 ? Math.round(m) + ' м' : (m / 1000).toFixed(1) + ' км');

const cannons = new Set();
const shots = []; // випущені предмети, за якими ще стежимо
const later = new WeakMap(); // щойно випущене назад не заряджаємо
// Забирає предмет у друга в кімнаті, якщо той його не тримає. Каже, чи предмет тепер наш.
const take = (o) => {
  if (o.remote && api.claim) api.claim(o, true);
  return !o.remote;
};
let SP = null;
let driving = null, // гармата, за прицілом якої сидить гравець
  lastCannon = null,
  follow = null; // політ, за яким летить камера

/* ---------- Вигляд ---------- */
const std = (color, metalness, roughness, o) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });
const IRON = std(0x3a424c, 0.75, 0.38, { side: THREE.DoubleSide }),
  GOLD = std(0xd9a441, 0.8, 0.32),
  WOOD = std(0x7a2f22, 0.1, 0.6),
  DARK = std(0x1c2025, 0.5, 0.5);

function cannonMesh() {
  const g = new THREE.Group(),
    yoke = new THREE.Group(),
    brl = new THREE.Group(),
    slide = new THREE.Group();
  const put = (to, geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  put(g, new THREE.BoxGeometry(2.3, 0.3, 3), WOOD, 0, -0.35, 0);
  put(g, new THREE.CylinderGeometry(1.05, 1.15, 0.22, 32), DARK, 0, -0.1, 0);
  for (const x of [-1.32, 1.32])
    for (const z of [-0.95, 0.95]) {
      const w = put(g, new THREE.CylinderGeometry(0.5, 0.5, 0.26, 24), DARK, x, -0.3, z),
        h = put(g, new THREE.CylinderGeometry(0.17, 0.17, 0.32, 16), GOLD, x, -0.3, z);
      w.rotation.z = h.rotation.z = Math.PI / 2;
    }
  for (const x of [-0.86, 0.86]) {
    put(yoke, new THREE.BoxGeometry(0.2, 1, 1.1), WOOD, x, 0.45, 0);
    put(yoke, new THREE.CylinderGeometry(0.2, 0.2, 0.3, 16), GOLD, x, AXLE, 0).rotation.z = Math.PI / 2;
  }
  g.add(yoke);
  // Ствол порожній усередині й дивиться вздовж -Z.
  const prof = [[0, -1.5], [0.5, -1.42], [0.74, -1.1], [0.74, 0.4], [0.62, 0.6], [0.55, 3.5], [0.7, 3.8], [0.74, LEN], [0.5, LEN], [0.46, 3.7], [0.46, 0.5], [0, 0.5]];
  put(slide, new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 36), IRON);
  put(slide, new THREE.CircleGeometry(0.46, 24), DARK, 0, 1.2, 0).rotation.x = -Math.PI / 2;
  put(slide, new THREE.SphereGeometry(0.22, 16, 12), GOLD, 0, -1.6, 0);
  for (const [y, r] of [[-0.9, 0.77], [0.35, 0.77], [2, 0.61], [3.75, 0.71]]) put(slide, new THREE.CylinderGeometry(r, r, 0.12, 36, 1, true), GOLD, 0, y, 0);
  slide.rotation.x = -Math.PI / 2;
  brl.add(slide);
  brl.position.y = AXLE;
  brl.rotation.x = 0.25;
  g.add(brl);
  Object.assign(g.userData, { yoke, brl, slide });
  return g;
}

/* ---------- Дим і звук ---------- */
const PUFFS = 220,
  puffs = [],
  smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), PUFFS);
smoke.frustumCulled = false;
smoke.raycast = () => {};
smoke.count = 0;
for (let i = 0; i < PUFFS; i++) smoke.setColorAt(i, new THREE.Color(1, 1, 1));
const puff = (p, v, size, grow, life, color) => {
  if (puffs.length >= PUFFS) puffs.shift();
  puffs.push({ p: p.clone(), v, size, grow, life, t: 0, c: new THREE.Color(color) });
};
const M4 = new THREE.Matrix4(),
  Q0 = new THREE.Quaternion(),
  S3 = new THREE.Vector3();
function smokeTick(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const q = puffs[i];
    q.t += dt;
    if (q.t >= q.life) puffs.splice(i, 1);
    else {
      q.p.addScaledVector(q.v, dt);
      q.v.multiplyScalar(Math.exp(-2.5 * dt));
      q.v.y += 0.6 * dt;
    }
  }
  if (!puffs.length && !smoke.count) return;
  smoke.count = puffs.length;
  puffs.forEach((q, i) => {
    const k = q.t / q.life,
      s = (q.size + q.grow * Math.sqrt(k)) * Math.min(1, (1 - k) * 2.5);
    smoke.setMatrixAt(i, M4.compose(q.p, Q0, S3.setScalar(Math.max(0.001, s))));
    smoke.setColorAt(i, q.c);
  });
  smoke.instanceMatrix.needsUpdate = smoke.instanceColor.needsUpdate = true;
}

let AC = null,
  noise = null;
function bang(vol) {
  vol *= (api.volume ? api.volume() : 1);
  if (!vol) return;
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      noise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    const t = AC.currentTime,
      s = AC.createBufferSource(),
      f = AC.createBiquadFilter(),
      g = AC.createGain(),
      o = AC.createOscillator(),
      og = AC.createGain();
    s.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3000, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 1.4);
    g.gain.setValueAtTime(vol * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    s.connect(f).connect(g).connect(AC.destination);
    s.start(t);
    s.stop(t + 1.9);
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    og.gain.setValueAtTime(vol * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    o.connect(og).connect(AC.destination);
    o.start(t);
    o.stop(t + 0.85);
  } catch (e) {}
}

/* ---------- Предмет у стволі ---------- */
// Усе, що рухається разом: частини предмета й приварене чи прив'язане до нього. null — тримається за нерухоме.
function groupOf(ent) {
  const all = new Set([ent]);
  for (let n = 0; n !== all.size; ) {
    n = all.size;
    for (const c of api.world.constraints)
      for (const [a, b] of [[c.bodyA, c.bodyB], [c.bodyB, c.bodyA]]) {
        if (!a || !b || !all.has(a.ent)) continue;
        if (!b.ent) return null;
        all.add(b.ent);
      }
  }
  return [...all];
}

// Через ці властивості гра підриває, розбиває чи підпалює предмет. У стволі їх немає.
const RISKY = { explosive: false, glass: false, balloon: false, slime: false, fuse: null, boomT: 0, fire: 0, burnt: true, tick: undefined };

function why(e, ent) {
  if (!ent || ent.dead) return 'Немає що заряджати';
  if (cannons.has(ent)) return 'Гармату в гармату не покладеш';
  if (e.load.length >= ROOM) return 'Ствол повний: ' + ROOM + ' предметів';
  if (ent.parts.some((p) => p.mass <= 0)) return ent.kind + ' не зрушити з місця';
  if (ent.parts.some((p) => p.frozen)) return ent.kind + ' заморожено. Спершу розморозь';
  const g = groupOf(ent);
  if (!g) return ent.kind + ' прив’язано до землі';
  if (g.some((o) => cannons.has(o) || o.parts.some((p) => p.frozen || p.mass <= 0))) return ent.kind + ' прикріплено до того, що не зрушити';
  return '';
}

function put(e, ent, quiet) {
  const no = why(e, ent);
  if (no) {
    if (!quiet) api.toast(no);
    return false;
  }
  const group = groupOf(ent);
  if (!take(e) || !group.every(take)) {
    if (!quiet) api.toast((e.remote ? 'Гармата' : ent.kind) + ' зараз у друга');
    return false;
  }
  letGo();
  group.forEach(show);
  const root = ent.parts[0].body,
    o = root.position,
    it = { ent, group, was: new Map(), parts: [], q: V4(root.quaternion), R: 0 };
  for (const x of group) {
    if (x.hush) {
      x.hush(); // сирена Цар-бомби
      x.hush = null;
    }
    const w = {};
    for (const k in RISKY) {
      w[k] = Object.prototype.hasOwnProperty.call(x, k) ? [x[k]] : null;
      x[k] = RISKY[k];
    }
    it.was.set(x, w);
    for (const p of x.parts) {
      const b = p.body;
      it.parts.push({ p, b, d: V3(b.position).sub(V3(o)), type: b.type, mass: b.mass, group: b.collisionFilterGroup, scale: p.mesh.scale.clone() });
      it.R = Math.max(it.R, Math.hypot(b.position.x - o.x, b.position.y - o.y, b.position.z - o.z) + b.boundingRadius);
      b.type = CANNON.Body.STATIC;
      b.mass = 0;
      b.updateMassProperties();
      b.collisionFilterGroup = 0;
      p.mesh.scale.setScalar(0.001); // сховано в стволі
    }
  }
  e.load.push(it);
  hold(e);
  if (!quiet) api.toast('Заряджено: ' + ent.kind + (e.load.length > 1 ? ' · усього ' + e.load.length : ''));
  if (menuFor === e) render();
  return true;
}
const V4 = (q) => new THREE.Quaternion(q.x, q.y, q.z, q.w);

// Щокадру: предмет їде разом із гарматою, і ніщо не може його підірвати.
function hold(e) {
  const c = pivot(e);
  for (let i = e.load.length - 1; i >= 0; i--) {
    const it = e.load[i];
    if (it.group.some((x) => x.dead || x.remote)) {
      // Видалили або забрав друг.
      e.load.splice(i, 1);
      wake(it);
      if (menuFor === e) render();
      continue;
    }
    for (const x of it.group) {
      x.boomT = 0;
      x.fire = 0;
      x.fuse = null;
      if (x.lit) it.lit = x;
    }
    for (const q of it.parts) {
      q.b.position.set(c.x + q.d.x, c.y + q.d.y, c.z + q.d.z);
      q.b.velocity.set(0, 0, 0);
      q.b.angularVelocity.set(0, 0, 0);
    }
  }
}

// Повертає предметові все, що забрали в стволі.
function wake(it) {
  for (const [x, w] of it.was) {
    for (const k in w) {
      if (w[k]) x[k] = w[k][0];
      else delete x[k];
    }
    if (x.remote) x.fuse = null;
    if (!x.dead) later.set(x, performance.now() + 1500);
  }
  for (const q of it.parts) {
    q.p.mesh.scale.copy(q.scale);
    q.b.collisionFilterGroup = q.group;
    q.b.mass = q.mass;
    if (q.b.ent.remote) continue; // рухає друг
    q.b.type = q.type;
    q.b.updateMassProperties();
    q.b.wakeUp();
  }
}

// Виймає предмет зі ствола в точку at. turn — як повернути його перший корпус.
function release(it, at, turn, v) {
  wake(it);
  const r = turn ? turn.clone().multiply(it.q.clone().invert()) : null;
  for (const { b, p, d } of it.parts) {
    const o = r ? d.clone().applyQuaternion(r) : d;
    b.position.set(at.x + o.x, at.y + o.y, at.z + o.z);
    b.previousPosition.copy(b.position);
    if (r) {
      const q = r.clone().multiply(V4(b.quaternion));
      b.quaternion.set(q.x, q.y, q.z, q.w);
    }
    b.velocity.set(v ? v.x : 0, v ? v.y : 0, v ? v.z : 0);
    b.angularVelocity.set(0, 0, 0);
    b.aabbNeedsUpdate = true;
    p.mesh.position.copy(b.position);
    p.mesh.quaternion.copy(b.quaternion);
  }
  for (const x of it.group) if ('top' in x && typeof x.top === 'number') x.top = -Infinity; // Цар-бомба рахує падіння заново
}

function unload(e, quiet) {
  if (!e.load.length) return api.toast('Мегагармата порожня');
  const c = pivot(e),
    side = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
  let d = 2.2;
  for (const it of e.load.splice(0)) {
    d += it.R;
    const at = c.clone().addScaledVector(side, d);
    at.y = api.groundY(at.x, at.z) + it.R + 0.1;
    d += it.R + 0.3;
    release(it, at);
  }
  if (!quiet) api.toast('Розряджено');
  if (menuFor === e) render();
}

// Відпускає предмет із хапача: гра робить це сама, коли палець чи кнопку піднято.
let finger = null;
function letGo() {
  const cv = document.querySelector('canvas');
  if (finger != null && cv && !driving) cv.dispatchEvent(new PointerEvent('pointercancel', { pointerId: finger, bubbles: true }));
}

function nearest(e) {
  const c = pivot(e);
  let best = null,
    bd = 14;
  for (const o of api.entities()) {
    if (o === e || e.load.some((it) => it.group.includes(o)) || why(e, o)) continue;
    const d = V3(o.parts[0].body.position).distanceTo(c);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
function loadNear(e) {
  if (e.load.length >= ROOM) return api.toast('Ствол повний: ' + ROOM + ' предметів');
  const o = nearest(e);
  if (o) put(e, o);
  else api.toast('Поруч немає що зарядити. Поклади предмет ближче, до 14 м');
}

/* ---------- Приціл ---------- */
const pivot = (e) => {
  const p = e.parts[0].body.pointToWorldFrame(new CANNON.Vec3(0, AXLE, 0));
  return V3(p);
};
const damping = (it) => (it ? it.parts[0].b.linearDamping : 0.01);

// Шлях снаряда. Рахує так само, як фізика гри. each(x, y, z, t) повертає true, щоб зупинити.
function path(p, v, damp, each) {
  const g = api.world.gravity.y * STEP,
    k = Math.pow(1 - damp, STEP);
  let { x, y, z } = p,
    vx = v.x,
    vy = v.y,
    vz = v.z;
  for (let i = 1; i < 7200; i++) {
    vx *= k;
    vy = (vy + g) * k;
    vz *= k;
    x += vx * STEP;
    y += vy * STEP;
    z += vz * STEP;
    if (each(x, y, z, i * STEP)) return;
  }
}

const startAt = (e, yaw, pitch, R) => pivot(e).addScaledVector(aimDir(yaw, pitch), LEN + R + 0.4);

// Де й коли впаде.
function landing(e) {
  const it = e.load[0],
    R = it ? it.R : 0.5,
    p = startAt(e, e.yaw, e.pitch, R),
    v = aimDir(e.yaw, e.pitch).multiplyScalar(e.conf.speed),
    side = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)),
    pts = [p.clone()];
  let end = null,
    was = p.clone(),
    n = 0;
  path(p, v, damping(it), (x, y, z, t) => {
    const low = y < 25 && y <= api.groundY(x, z);
    if (low || ++n % 6 === 0) {
      const q = new THREE.Vector3(x, y, z);
      if (!low && pts.length < 60) {
        // Стіни й дерева ближче до гармати.
        // Снаряд товстий: зачепитися може й краєм.
        const w = side.clone().multiplyScalar(Math.min(R, 1.2)),
          skip = new Set([e.parts[0].body]);
        let h = ray(was, q, skip);
        for (const k of [1, -1]) if (!h) h = ray(was.clone().addScaledVector(w, k), q.clone().addScaledVector(w, k), skip);
        if (h) {
          end = { p: h, t };
          return true;
        }
        was = q;
      }
      pts.push(q);
      if (low) end = { p: q, t };
    }
    return low;
  });
  const c = pivot(e);
  return { pts, end, dist: end ? Math.hypot(end.p.x - c.x, end.p.z - c.z) : 0 };
}

// Кут, під яким снаряд потрапить у точку. null — не дістане.
function solve(e, to, high) {
  const c = pivot(e),
    D = Math.hypot(to.x - c.x, to.z - c.z),
    it = e.load[0],
    R = it ? it.R : 0.5;
  const miss = (a) => {
    // У площині пострілу: x — уперед.
    const L = LEN + R + 0.4;
    let h = -Infinity,
      px = Math.cos(a) * L,
      py = c.y + Math.sin(a) * L;
    if (px >= D) return py - to.y;
    path({ x: px, y: py, z: 0 }, { x: Math.cos(a) * e.conf.speed, y: Math.sin(a) * e.conf.speed, z: 0 }, damping(it), (x, y) => {
      if (x >= D) {
        h = py + ((y - py) * (D - px)) / (x - px);
        return true;
      }
      px = x;
      py = y;
      return y < -60;
    });
    return h - to.y;
  };
  let a = LOW,
    m;
  if (high) {
    // Навісом: згори вниз шукаємо кут, з якого вже долітає.
    if (miss(HIGH) > 0) return null;
    a = HIGH;
    for (let b = HIGH - 0.02; b > 0.6; b -= 0.02) {
      if (miss(b) < 0) {
        a = b;
        continue;
      }
      for (let i = 0; i < 18; i++) {
        m = (a + b) / 2;
        if (miss(m) < 0) a = m;
        else b = m;
      }
      return b;
    }
    return null;
  }
  if (miss(a) > 0) return null;
  for (let b = LOW + 0.012; b < 0.9; b += 0.012) {
    if (miss(b) < 0) {
      a = b;
      continue;
    }
    for (let i = 0; i < 18; i++) {
      m = (a + b) / 2;
      if (miss(m) < 0) a = m;
      else b = m;
    }
    return b;
  }
  return null;
}

function aimAt(e, to) {
  const c = pivot(e);
  e.yaw = Math.atan2(c.x - to.x, c.z - to.z);
  const a = solve(e, to);
  if (a == null) return api.toast('Не влучити: ціль надто близько або задалеко для такої сили');
  // Якщо прямо щось заважає, пробуємо кинути навісом.
  const off = () => {
    const { end } = landing(e);
    return end ? Math.hypot(end.p.x - to.x, end.p.z - to.z) : Infinity;
  };
  e.pitch = a;
  let d = off();
  if (d > 12) {
    const b = solve(e, to, true);
    if (b != null) {
      e.pitch = b;
      const h = off();
      if (h < d) d = h;
      else e.pitch = a;
    }
  }
  lineT = 0;
  api.toast('Націлено: ' + far(Math.hypot(c.x - to.x, c.z - to.z)) + (d > 12 ? '. Але на шляху щось стоїть' : ''));
}

/* Лінія польоту */
const DOTS = 90,
  dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.85, fog: false, depthWrite: false }), DOTS),
  ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff4a2e, transparent: true, opacity: 0.9, fog: false, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
dots.frustumCulled = ring.frustumCulled = false;
dots.raycast = ring.raycast = () => {};
dots.visible = ring.visible = false;
ring.rotation.x = -Math.PI / 2;
let lineT = 0;
function lineTick(dt) {
  const e = driving || menuFor;
  dots.visible = ring.visible = !!(e && !follow && !e.dead && e.conf.line);
  if (!e || follow || e.dead) return;
  lineT -= dt;
  if (lineT > 0) return;
  lineT = 0.1;
  const L = (e.path = landing(e)),
    eye = api.camera.position;
  if (!dots.visible) return;
  // Точки густіші біля гармати.
  const N = Math.min(DOTS, L.pts.length);
  for (let i = 0; i < N; i++) {
    const p = L.pts[Math.round(Math.pow(i / Math.max(1, N - 1), 1.7) * (L.pts.length - 1))];
    dots.setMatrixAt(i, M4.compose(p, Q0, S3.setScalar(clamp(p.distanceTo(eye) * 0.004, 0.04, 8))));
  }
  dots.count = N;
  dots.instanceMatrix.needsUpdate = true;
  ring.visible = !!L.end;
  if (L.end) {
    ring.position.copy(L.end.p);
    ring.position.y += 0.15;
    ring.scale.setScalar(clamp(L.end.p.distanceTo(eye) * 0.025, 1, 60));
  }
}

/* ---------- Постріл ---------- */
const plane = api.world.bodies.find((b) => b.shapes[0] && b.shapes[0].type === CANNON.Shape.types.PLANE);
const RES = new CANNON.RaycastResult();
// Перше тіло на відрізку, крім skip і землі (її висоту дає groundY).
function ray(a, b, skip) {
  const off = [...skip];
  if (plane) off.push(plane);
  const was = off.map((x) => x.collisionFilterGroup);
  for (const x of off) x.collisionFilterGroup = 0;
  RES.reset();
  api.world.raycastClosest(new CANNON.Vec3(a.x, a.y, a.z), new CANNON.Vec3(b.x, b.y, b.z), { skipBackfaces: true }, RES);
  off.forEach((x, i) => (x.collisionFilterGroup = was[i]));
  return RES.hasHit ? V3(RES.hitPointWorld) : null;
}

const BOMBS = ['Бомба', 'Ракета', 'Міна', 'Снаряд', 'Касетний заряд'];
const explodes = (x) => !!(x.explosive || x.dyn || x.nuke || x.grenade || x.cluster || BOMBS.includes(x.kind));
const isTsar = (x) => x.kind === 'Цар-бомба';

function turnFor(ent, yaw, dir) {
  const q = new THREE.Quaternion();
  if (isTsar(ent)) return q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); // носом уперед
  if (ent.kind === 'Ракета' || ent.kind === 'Феєрверк') return q.setFromUnitVectors(UP, dir);
  return q.setFromAxisAngle(UP, yaw);
}

function fire(e) {
  if (e.dead || e.cd > 0) return;
  if (!take(e)) return api.toast('Гармата зараз у друга');
  if (!e.load.length) return api.toast('Мегагармата порожня: поклади щось у дуло або натисни «Зарядити»');
  const list = e.conf.all ? e.load.slice() : [e.load[0]],
    c = pivot(e),
    dir = aimDir(e.yaw, e.pitch);
  let L = LEN + 0.4;
  const at = list.map((it) => {
    L += it.R;
    const p = c.clone().addScaledVector(dir, L);
    L += it.R + 0.2;
    return p;
  });
  // Бомба не має вдаритися об щось просто біля дула.
  const end = c.clone().addScaledVector(dir, L),
    skip = new Set([e.parts[0].body]);
  let low = false;
  for (let i = 0; i < at.length; i++) low = low || at[i].y - Math.min(list[i].R, 1.2) < api.groundY(at[i].x, at[i].z);
  if (low) return api.toast('Дуло впирається в землю: підніми ствол вище');
  if (ray(c, end, skip)) return api.toast('Перед дулом щось стоїть: прибери або поверни ствол');
  e.load = e.load.filter((it) => !list.includes(it));
  e.cd = 0.5;
  e.fired = (e.fired + 1) % 1e6;
  const right = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)),
    up = right.clone().cross(dir),
    mates = new Set(list.flatMap((it) => it.group)),
    born = [];
  list.forEach((it, i) => {
    const s = (e.conf.spread * Math.PI) / 180,
      r = s * Math.sqrt(Math.random()),
      a = Math.random() * 6.283,
      v = dir
        .clone()
        .addScaledVector(right, Math.cos(a) * Math.tan(r))
        .addScaledVector(up, Math.sin(a) * Math.tan(r))
        .normalize()
        .multiplyScalar(e.conf.speed);
    for (const x of it.group) if (x.on && /дрон/i.test(x.kind)) x.on = false; // увімкнений дрон загальмував би
    release(it, at[i], turnFor(it.ent, e.yaw, dir), v);
    born.push(track(it, mates, e.conf));
  });
  blast(e);
  if (e.conf.cam) watch(born[0]);
  if (menuFor === e) closeMenu(true);
}

// Дим, звук, відкат. Друзі в кімнаті бачать і чують те саме.
function blast(e) {
  const c = pivot(e),
    dir = aimDir(e.yaw, e.pitch),
    m = c.clone().addScaledVector(dir, LEN),
    big = clamp(e.conf.speed / 500, 0.35, 1);
  for (let i = 0; i < 46; i++) {
    const hot = i < 14,
      v = dir.clone().multiplyScalar((hot ? 26 : 14) * big * (0.3 + Math.random()));
    v.x += (Math.random() - 0.5) * 9 * big;
    v.y += (Math.random() - 0.5) * 9 * big;
    v.z += (Math.random() - 0.5) * 9 * big;
    puff(m, v, 0.25, (hot ? 1 : 2.2) * big, hot ? 0.35 : 1.6 + Math.random() * 1.6, hot ? (i % 2 ? 0xffd36a : 0xff8a2a) : i % 3 ? 0xb9bdc2 : 0x7d8287);
  }
  const d = api.camera.position.distanceTo(c);
  bang((e.conf.sound / 100) * clamp(1.1 - d / 400, 0.1, 1));
  shake = Math.max(shake, (e.conf.shake / 100) * big * clamp(1 - d / 80));
  e.kick = 1;
}

/* ---------- Кімната ---------- */
// Гармату рухає друг: тут її ствол лише показуємо, а заряд у ній ховаємо.
const hidden = new Map();
function show(x) {
  const was = hidden.get(x);
  if (!was) return;
  hidden.delete(x);
  x.parts.forEach((p, i) => {
    p.mesh.scale.copy(was[i].scale);
    p.body.collisionFilterGroup = was[i].group;
  });
}
function roomTick(dt) {
  const inside = new Set();
  for (const e of cannons) {
    if (!e.remote) {
      if (e.away) {
        // Щойно взяли гармату в друга: заряд переходить разом із нею.
        e.away = 0;
        // Одразу, поки заряд ще сховано: інакше гармата виштовхне його.
        if (!e.load.length) refill(e, e.count, 0.6);
      }
      continue;
    }
    e.away = (e.away || 0) + dt;
    e.kick = e.kick > 0.004 ? e.kick * Math.exp(-4 * dt) : 0;
    e.pose();
    if (e.load.length) {
      // Гармату забрав друг. Заряд забере його гра, а якщо ні — висипаємо поруч.
      hold(e);
      if (e.away > 3) unload(e, true);
    } else if (e.count) {
      const c = pivot(e);
      for (const o of api.entities())
        if (o.remote && o !== e && V3(o.parts[0].body.position).distanceTo(c) < 0.6) for (const x of groupOf(o) || [o]) inside.add(x);
    }
    if (e.conf.auto && e.away > 1) mouth(e);
  }
  for (const x of [...hidden.keys()]) if (!inside.has(x) || !x.remote || x.dead) show(x);
  for (const x of inside)
    if (!hidden.has(x)) {
      hidden.set(x, x.parts.map((p) => ({ scale: p.mesh.scale.clone(), group: p.body.collisionFilterGroup })));
      for (const p of x.parts) {
        p.mesh.scale.setScalar(0.001);
        p.body.collisionFilterGroup = 0;
      }
    }
}

/* ---------- Політ ---------- */
function track(it, mates, conf) {
  const s = { it, ent: it.ent, root: it.ent.parts[0].body, bodies: it.parts.map((q) => q.b), own: new Set(it.parts.map((q) => q.b)), mates: new Set([...mates].flatMap((x) => x.parts.map((p) => p.body))), v: new Map(), t: 0, h: 0, hit: null, stuck: 0, trail: 0 };
  s.arm = !!conf.impact && it.group.some(explodes);
  s.boom = it.group.some(isTsar) ? 2 : s.arm ? 1 : 0; // як далеко відлітає камера
  shots.push(s);
  return s;
}

function untrack(s) {
  drawAt(s, 0);
  shots.splice(shots.indexOf(s), 1);
}

// Гра видаляє предмети вище 250 м. Тому вище CEIL тіло лишається на місці, а висоту h додаємо лише до картинки.
function drawAt(s, h) {
  s.h = h;
  for (const q of s.it.parts) {
    const m = q.p.mesh;
    if (!h) delete m.updateMatrix;
    else if (!Object.prototype.hasOwnProperty.call(m, 'updateMatrix'))
      m.updateMatrix = function () {
        THREE.Object3D.prototype.updateMatrix.call(this);
        this.matrix.elements[13] += s.h;
      };
  }
}
const seenAt = (s) => {
  const p = V3(s.root.position);
  p.y += s.h;
  return p;
};

// Удар — це дотик і різка зміна швидкості. На подію collide покладатися не можна: коли в ту саму мить
// зникають далекі дерева, фізика плутає номери тіл і губить її.
function struck(s) {
  if (s.hit || !s.v.size) return;
  for (const c of api.world.contacts) {
    const b = s.own.has(c.bi) ? c.bi : s.own.has(c.bj) ? c.bj : null;
    if (!b || s.mates.has(b === c.bi ? c.bj : c.bi)) continue;
    const was = s.v.get(b);
    if (!was || was.distanceTo(b.velocity) < 4) continue;
    if (s.touch == null) s.touch = s.t;
    if (!s.arm) return; // ящик чи м'яч може збити дерево й летіти далі
    s.hit = V3(b.position);
    for (const x of s.it.group) if (explodes(x) && !x.dead && !x.remote) x.boomT = 1e-6; // цього ж кадру
    return;
  }
}

// Перед рухом тіл: на 500 м/с за крок пролітають 8 м, тож без цього предмет проскочив би крізь стіну чи зайшов у землю.
api.world.addEventListener('preStep', () => {
  for (const s of shots) {
    if (s.ent.dead || s.ent.remote || s.h > 0) continue;
    struck(s);
    const v0 = s.root.velocity;
    if (Math.hypot(v0.x, v0.y, v0.z) < 25) continue;
    let k = 1;
    for (const b of s.bodies) {
      const p = b.position,
        v = b.velocity,
        n = new THREE.Vector3(p.x + v.x * STEP, p.y + v.y * STEP, p.z + v.z * STEP);
      if (b.aabbNeedsUpdate) b.updateAABB();
      const A = b.aabb,
        low = p.y - A.lowerBound.y - 0.05 - s.stuck * 0.3,
        under = (t) => p.y + v.y * STEP * t - low < api.groundY(p.x + v.x * STEP * t, p.z + v.z * STEP * t);
      if (n.y - low < 25 && under(1)) {
        let a = 0,
          c = 1;
        for (let i = 0; i < 10; i++) {
          const m = (a + c) / 2;
          if (under(m)) c = m;
          else a = m;
        }
        k = Math.min(k, c);
      }
      const len = Math.hypot(v.x, v.y, v.z) * STEP;
      if (len < 0.1) continue;
      const hx = (A.upperBound.x - A.lowerBound.x) / 2,
        hy = (A.upperBound.y - A.lowerBound.y) / 2,
        hz = (A.upperBound.z - A.lowerBound.z) / 2,
        ux = (v.x * STEP) / len,
        uy = (v.y * STEP) / len,
        uz = (v.z * STEP) / len,
        // Відстань від центра до краю в напрямку руху, трохи менша, щоб тіла торкнулися.
        edge = Math.min(hx / Math.max(1e-6, Math.abs(ux)), hy / Math.max(1e-6, Math.abs(uy)), hz / Math.max(1e-6, Math.abs(uz))) * 0.9 * Math.pow(0.6, s.stuck),
        h = ray(p, { x: n.x + ux * edge, y: n.y + uy * edge, z: n.z + uz * edge }, s.own);
      if (h) k = Math.min(k, clamp((h.distanceTo(V3(p)) - edge) / len));
    }
    if (k >= 1) {
      s.stuck = 0;
      continue;
    }
    s.stuck = Math.min(8, s.stuck + 1);
    for (const b of s.bodies) {
      b.position.x -= b.velocity.x * STEP * (1 - k);
      b.position.y -= b.velocity.y * STEP * (1 - k);
      b.position.z -= b.velocity.z * STEP * (1 - k);
    }
  }
});

api.world.addEventListener('postStep', () => {
  for (const s of shots) {
    s.t += STEP;
    if (s.ent.dead || s.ent.remote) continue;
    if (!(s.h > 0)) struck(s); // PhysX розповідає про удари аж після кроку
    for (const b of s.bodies) s.v.set(b, b.velocity.clone());
    const y = s.root.position.y + s.h,
      h = Math.max(0, y - CEIL);
    if (h !== s.h) {
      const d = s.h - h;
      for (const b of s.bodies) b.position.y += d;
      drawAt(s, h);
    }
  }
  if (follow && !driving) look();
});

function shotsTick(dt) {
  for (const s of shots.slice()) {
    const v = s.root.velocity,
      speed = Math.hypot(v.x, v.y, v.z);
    if (!s.hit && s.touch != null && (speed < 12 || s.t - s.touch > 15)) s.hit = seenAt(s);
    if (s.ent.dead || s.ent.remote || s.t > 200 || (s.hit && s.h === 0 && speed < 20)) {
      if (s.ent.dead && !s.hit) s.hit = seenAt(s);
      untrack(s);
      continue;
    }
    // Димний слід.
    s.trail += speed * dt;
    if (!s.hit && speed > 30 && s.trail > 5) {
      s.trail = 0;
      puff(seenAt(s), new THREE.Vector3(), 0.25, 0.7, 1.1, 0xd5d8dc);
    }
  }
}

/* ---------- Камера ---------- */
let shake = 0;
function watch(s) {
  const eye = api.camera.position;
  if (!follow) follow = { back: eye.clone() };
  follow.s = s;
  follow.end = 0;
  follow.pos = null;
  follow.dir = V3(s.root.velocity).normalize();
  api.toast('Камера летить за снарядом. Натисни на екран, щоб повернути її');
}

function unwatch() {
  if (!follow) return;
  api.camera.position.copy(follow.back); // у ходьбі та в техніці гра поставить камеру сама
  follow = null;
}

// Ставить камеру за снарядом, а після влучання — збоку від місця падіння.
function look() {
  const f = follow,
    s = f.s,
    cam = api.camera;
  if (!f.at || !s.ent.dead) f.at = seenAt(s);
  const v = s.root.velocity;
  if (!s.hit && !s.ent.dead && Math.hypot(v.x, v.y, v.z) > 5) f.dir.set(v.x, v.y, v.z).normalize();
  let want;
  if (s.hit || s.ent.dead) {
    const D = s.boom === 2 ? 330 : s.boom ? 32 : 14 + s.it.R * 2,
      flat = new THREE.Vector3(f.dir.x, 0, f.dir.z);
    if (flat.lengthSq() < 1e-4) flat.set(0, 0, -1);
    want = f.at.clone().addScaledVector(flat.normalize(), -D);
    want.y = f.at.y + D * 0.4;
  } else {
    want = f.at.clone().addScaledVector(f.dir, -(8 + s.it.R * 2.5));
    want.y += 2 + s.it.R;
  }
  want.y = Math.max(want.y, api.groundY(want.x, want.z) + 1.5);
  if (!f.pos || !(s.hit || s.ent.dead)) f.pos = want;
  else f.pos.lerp(want, s.boom === 2 ? 0.12 : 0.06);
  cam.position.copy(f.pos);
  const m = new THREE.Matrix4().lookAt(f.pos, f.at, UP);
  cam.quaternion.setFromRotationMatrix(m);
}

function camTick(dt) {
  if (follow) {
    const s = follow.s;
    if (s.hit || s.ent.dead || s.ent.remote || s.t > 200) {
      follow.end += dt;
      if (follow.end > (s.boom === 2 ? 11 : s.boom ? 3.5 : 4)) unwatch();
    }
  }
  if (follow && !driving) look();
  if (shake > 0.003) {
    const k = shake * 0.5;
    if (!driving) api.camera.position.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(k));
    shake *= Math.exp(-5 * dt);
  } else shake = 0;
}

// За прицілом камеру рухає гра (position.lerp і lookAt), тож підміняємо саме ці два виклики.
function seat(e) {
  const cam = api.camera,
    p = cam.position;
  if (driving === e) return;
  driving = e;
  if (!e) {
    delete p.lerp;
    delete cam.lookAt;
    return;
  }
  lastCannon = e;
  p.lerp = function (w, k) {
    if (follow) {
      look();
      return this;
    }
    const dir = aimDir(driving.yaw, driving.pitch),
      want = pivot(driving).addScaledVector(dir, -(driving.camDist || 9));
    want.y += 2.6;
    want.y = Math.max(want.y, api.groundY(want.x, want.z) + 0.6);
    THREE.Vector3.prototype.lerp.call(this, want, Math.min(1, k * 2.5));
    if (shake) this.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shake * 0.5));
    return this;
  };
  cam.lookAt = function () {
    if (follow) return;
    const to = pivot(driving).addScaledVector(aimDir(driving.yaw, driving.pitch), 60);
    THREE.Object3D.prototype.lookAt.call(this, to);
  };
}

/* ---------- Сама гармата ---------- */
function makeCannon(p) {
  const e = SP.find((d) => d.id === 'tank').make(p), // танк уміє «сісти за кермо»
    part = e.parts[0],
    b = part.body,
    base = e.tick;
  e.kind = NAME;
  while (part.mesh.children.length) part.mesh.remove(part.mesh.children[0]);
  const body = cannonMesh(),
    { yoke, brl, slide } = body.userData;
  body.traverse((o) => {
    o.userData.ent = e;
    o.userData.part = 0;
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  part.mesh.add(body);
  for (const s of b.shapes.slice()) b.removeShape(s);
  b.addShape(new CANNON.Box(new CANNON.Vec3(1.45, 0.4, 1.5)), new CANNON.Vec3(0, -FEET + 0.4, 0));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.9, 0.45, 0.6)), new CANNON.Vec3(0, 0.3, 0));
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.6, 0.6, (LEN + 1.4) / 2 - 0.1))); // ствол
  b.material = api.world.contactmaterials[0].materials[0];
  b.mass = part.mass = MASS;
  b.linearDamping = 0.3;
  b.angularDamping = 0.9;
  b.updateMassProperties();
  b.updateBoundingRadius();
  b.position.y += FEET + 0.02 - 0.47;
  part.mesh.position.copy(b.position);

  const start = e.getYaw();
  Object.assign(e, { conf: { ...mine }, load: [], yaw: start, pitch: 0.09, cd: 0, kick: 0, refill: 0, count: 0, fired: 0, away: 0, camDist: 9, path: null });
  delete e.engF;
  e.getYaw = () => e.yaw;
  e.ctlHint = 'Веди мишею чи пальцем — приціл. Джойстик рухає ствол точно. «Вогонь» — постріл.';
  e.modeText = () => {
    e.seen = 2; // гра питає напис лише тоді, коли гравець за прицілом
    const L = e.path;
    return (
      'Мегагармата · ' +
      (e.load.length ? (e.load.length === 1 ? e.load[0].ent.kind : 'у стволі ' + e.load.length) : 'порожня') +
      ' · ' + e.conf.speed + ' м/с · кут ' + deg(e.pitch) + '°' +
      (L && L.end ? ' · влучить за ' + far(L.dist) + ', ' + L.end.t.toFixed(L.end.t < 10 ? 1 : 0) + ' с' : '')
    );
  };
  const exit = e.buttons.find((x) => x[0] === 'Вийти')[1];
  e.buttons = [
    ['Вогонь', () => (follow ? unwatch() : fire(e)), true],
    ['Зарядити', () => loadNear(e), true],
    ['Розрядити', () => unload(e)],
    ['Меню', () => openMenu(e)],
    ['Вийти', () => {
      unwatch();
      exit();
    }],
  ];
  const brlQ = new THREE.Quaternion(),
    eul = new THREE.Euler(0, 0, 0, 'YXZ');
  let was = '';
  e.pose = () => {
    // Ствол тримає кут відносно обрію, навіть коли лафет стоїть на схилі.
    const inv = V4(b.quaternion).invert();
    brlQ.setFromEuler(eul.set(e.pitch, e.yaw, 0)).premultiply(inv);
    brl.quaternion.copy(brlQ);
    const d = aimDir(e.yaw, 0).applyQuaternion(inv);
    yoke.rotation.y = Math.atan2(-d.x, -d.z);
    slide.position.z = e.kick * 1.1; // відкат
    const key = [brlQ.x, brlQ.y, brlQ.z].map((v) => v.toFixed(4)).join();
    if (key === was) return;
    was = key;
    const o = new THREE.Vector3(0, 0, -(LEN - 1.4) / 2).applyQuaternion(brlQ);
    b.shapeOffsets[2].set(o.x, AXLE + o.y, o.z);
    b.shapeOrientations[2].set(brlQ.x, brlQ.y, brlQ.z, brlQ.w);
    b.updateBoundingRadius();
    b.aabbNeedsUpdate = true;
  };
  e.tick = (dt) => {
    if (e.cd > 0) e.cd -= dt;
    e.kick = e.kick > 0.004 ? e.kick * Math.exp(-4 * dt) : 0;
    if (e.refill) refill(e, e.refill, 0.05);
    if (driving === e && !follow) {
      // Танк рахує рух із джойстика й клавіш; беремо звідти, куди тиснуть, а сама гармата стоїть.
      const v = b.velocity.clone(),
        w = b.angularVelocity.clone(),
        f = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1));
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      e.gT = 1;
      base(dt);
      const go = (b.velocity.x * f.x + b.velocity.z * f.z) / (9 * dt),
        turn = b.angularVelocity.y / 0.39;
      b.velocity.copy(v);
      b.angularVelocity.copy(w);
      if (Math.abs(go) > 0.4) e.pitch += clamp(go, -1, 1) * 0.2 * dt;
      if (Math.abs(turn) > 0.2) e.yaw += clamp(turn, -1, 1) * 0.3 * dt;
    }
    e.pitch = clamp(e.pitch, LOW, HIGH);
    // Гра штовхає вибухами все однаково, хоч скільки воно важить. П'ять тонн так не літають.
    if (finger == null && b.velocity.length() > 5) {
      const k = 1 / b.velocity.length();
      b.velocity.scale(k, b.velocity);
      b.angularVelocity.scale(k, b.angularVelocity);
    }
    // Перекинулася — стає на колеса.
    const up = b.vectorToWorldFrame(new CANNON.Vec3(0, 1, 0));
    if (up.y < 0.5 && b.velocity.length() < 1 && !part.frozen) {
      b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), e.yaw);
      b.position.y = api.groundY(b.position.x, b.position.z) + FEET + 0.3;
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
    }
    e.pose();
    hold(e);
    if (e.conf.auto && e.load.length < ROOM && !e.remote) mouth(e);
  };
  e.keep = true;
  e.aux = () => [...KEYS.map((k) => e.conf[k]), Math.round(e.yaw * 1e4) / 1e4, Math.round(e.pitch * 1e4) / 1e4, e.load.length, e.fired];
  e.setAux = (a) => {
    if (!Array.isArray(a)) return;
    const n = KEYS.length;
    e.conf = clean(Object.fromEntries(KEYS.map((k, i) => [k, a[i]])));
    if (Number.isFinite(a[n])) e.yaw = a[n];
    if (Number.isFinite(a[n + 1])) e.pitch = clamp(a[n + 1], LOW, HIGH);
    e.count = clamp(a[n + 2] || 0, 0, ROOM);
    const f = a[n + 3] || 0;
    if (e.remote && e.away > 0.5 && f !== e.fired) blast(e);
    e.fired = f;
    if (!e.remote && !e.load.length) e.refill = e.count;
  };
  e.onGone = () => {
    if (menuFor === e) closeMenu();
    if (e.load.length) unload(e);
    cannons.delete(e);
    if (lastCannon === e) lastCannon = null;
  };
  cannons.add(e);
  lastCannon = e;
  e.pose();
  return e;
}

// Знову заряджає те, що вже лежить у стволі: після завантаження сцени або коли гармату взяли в друга.
function refill(e, n, near) {
  e.refill = 0;
  const c = pivot(e);
  for (const o of api.entities()) {
    if (n <= 0) break;
    if (o !== e && !e.load.some((it) => it.group.includes(o)) && V3(o.parts[0].body.position).distanceTo(c) < near && put(e, o, true)) n--;
  }
}

// Те, що підносять або кидають у дуло, залітає всередину. Нерухоме перед гарматою не чіпаємо.
function mouth(e) {
  const m = pivot(e).addScaledVector(aimDir(e.yaw, e.pitch), LEN),
    now = performance.now();
  for (const o of api.entities()) {
    if (o === e || cannons.has(o) || (o.remote && e.remote) || later.get(o) > now) continue;
    if (o.nsid || o.kind === 'Куля') continue; // кулі турелі, гранати й чужі снаряди пролітають повз
    const b = o.parts[0].body;
    if (b.type !== CANNON.Body.DYNAMIC || b.sleepState === 2 || b.velocity.length() < 0.4) continue;
    if (V3(b.position).distanceTo(m) > 1.5 + Math.min(1.2, b.boundingRadius * 0.6)) continue;
    if (shots.some((s) => s.it.group.includes(o))) continue;
    if (!put(e, o, !!why(e, o))) later.set(o, now + 1500);
  }
}

/* ---------- Меню ---------- */
let menuFor = null,
  relock = null;
const sheet = document.createElement('div');
sheet.className = 'sheet';
sheet.id = 'cannonSheet';
sheet.innerHTML = '<div class="head"><h2 style="flex:1">Мегагармата</h2><button class="pill" data-x>Закрити</button></div><div class="pane"></div>';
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
  if (!take(e)) return api.toast('Ця гармата зараз у друга');
  unwatch();
  relock = document.pointerLockElement;
  if (relock) document.exitPointerLock();
  for (const b of ['#bInv', '#bMenu', '#invSheet', '#menuSheet', '#tsarSheet']) {
    const o = document.querySelector(b);
    if (o) o.classList.remove('on');
  }
  menuFor = lastCannon = e;
  render();
  pane.scrollTop = 0;
  sheet.classList.add('on');
}

function render() {
  const e = menuFor,
    top = pane.scrollTop;
  pane.innerHTML = '';
  const add = (tag, text) => {
    const o = document.createElement(tag);
    o.textContent = text;
    pane.append(o);
    return o;
  };
  const set = (k, v) => {
    e.conf[k] = v;
    e.conf = clean(e.conf);
    remember(e.conf);
    lineT = 0;
  };
  const slider = (name, min, max, step, value, text, on) => {
    const l = document.createElement('label'),
      i = document.createElement('input'),
      o = document.createElement('output');
    l.className = 'set';
    l.style.gridTemplateColumns = '150px minmax(0,1fr) 80px';
    i.type = 'range';
    Object.assign(i, { min, max, step });
    i.value = value;
    o.textContent = text(+value);
    i.oninput = () => {
      on(+i.value);
      o.textContent = text(+i.value);
    };
    l.append(name, i, o);
    pane.append(l);
  };
  const slide = (k, name, step, text) => slider(name, ...LIMIT[k], step, e.conf[k], text, (v) => set(k, v));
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
  const flip = (list) =>
    row(list.map(([k, n]) => [n + ': ' + (e.conf[k] ? 'так' : 'ні'), !!e.conf[k], () => {
      set(k, e.conf[k] ? 0 : 1);
      render();
    }]));

  row([
    ['Вогонь', false, () => fire(e), true],
    ...(driving === e ? [] : [['Сісти за приціл', false, () => {
      closeMenu(true);
      e.use();
    }]]),
    ['Зарядити найближче', false, () => loadNear(e)],
    ['Розрядити', false, () => unload(e)],
    ['Скинути налаштування', false, () => {
      e.conf = clean(null);
      remember(e.conf);
      render();
    }],
  ]);
  add('h3', 'У стволі: ' + e.load.length + ' з ' + ROOM);
  add('p', e.load.length ? e.load.map((it) => it.ent.kind + (it.group.length > 1 ? ' (+' + (it.group.length - 1) + ')' : '')).join(', ') + '. Таймери стоять, вибухнути всередині не можуть.' : 'Порожньо. Поклади предмет хапачем у дуло або натисни «Зарядити найближче».');
  add('h3', 'Потужність');
  slide('speed', 'Швидкість', 10, (v) => v + ' м/с');
  row([['Слабко', 60], ['Середньо', 150], ['Сильно', 300], ['Максимум', 500]].map(([n, v]) => [n, e.conf.speed === v, () => {
    set('speed', v);
    render();
  }]));
  row([['Залпом усе', 1], ['По одному', 0]].map(([n, v]) => [n, e.conf.all === v, () => {
    set('all', v);
    render();
  }]));
  slide('spread', 'Розкид', 1, (v) => v + '°');
  flip([['impact', 'Бомби вибухають від удару']]);
  add('h3', 'Наведення');
  const turn = ((((-e.yaw * 180) / Math.PI) % 360) + 360) % 360;
  slider('Кут угору', deg(LOW), deg(HIGH), 1, deg(e.pitch), (v) => v + '°', (v) => {
    e.pitch = clamp((v * Math.PI) / 180, LOW, HIGH);
    lineT = 0;
  });
  slider('Поворот', 0, 359, 1, Math.round(turn) % 360, (v) => v + '°', (v) => {
    e.yaw = (-v * Math.PI) / 180;
    lineT = 0;
  });
  flip([['line', 'Лінія польоту']]);
  add('h3', 'Інше');
  flip([['cam', 'Камера летить за снарядом'], ['auto', 'Заряджати через дуло']]);
  slide('shake', 'Тряска камери', 10, (v) => v + '%');
  slide('sound', 'Гучність', 5, (v) => v + '%');
  add('p', 'Нові гармати з’являтимуться з такими самими налаштуваннями.').style.marginTop = '10px';
  pane.scrollTop = top;
}

sheet.querySelector('[data-x]').onclick = () => closeMenu(true);

// Гармата під прицілом, якщо її не заступає інший предмет.
function aimed(x, y) {
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), api.camera);
  const h = rc.intersectObjects(api.entities().flatMap((e) => e.parts.map((p) => p.mesh)), true)[0],
    e = h && h.object.userData.ent;
  return cannons.has(e) ? e : null;
}

/* ---------- Керування ---------- */
const onCanvas = (ev) => ev.target && ev.target.tagName === 'CANVAS';
const locked = () => !!document.pointerLockElement;
const fingers = new Map();

addEventListener(
  'pointerdown',
  (ev) => {
    if (!onCanvas(ev)) return;
    if (follow) {
      // Перше торкання лише повертає камеру.
      unwatch();
      ev.stopImmediatePropagation();
      return;
    }
    finger = ev.pointerId;
    fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
  },
  true,
);
for (const t of ['pointerup', 'pointercancel'])
  addEventListener(
    t,
    (ev) => {
      fingers.delete(ev.pointerId);
      if (finger === ev.pointerId) finger = null;
    },
    true,
  );
addEventListener(
  'pointermove',
  (ev) => {
    const f = fingers.get(ev.pointerId);
    let dx, dy, k;
    if (locked()) {
      dx = ev.movementX;
      dy = ev.movementY;
      k = 0.0013;
      if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return;
    } else if (f) {
      dx = ev.clientX - f[0];
      dy = ev.clientY - f[1];
      k = 0.003;
      f[0] = ev.clientX;
      f[1] = ev.clientY;
    } else return;
    if (!driving || follow || menuFor) return;
    k *= sens();
    driving.yaw -= dx * k;
    driving.pitch = clamp(driving.pitch - dy * k, LOW, HIGH);
    lineT = Math.min(lineT, 0.03);
  },
  true,
);
addEventListener(
  'mousedown',
  (ev) => {
    if (!onCanvas(ev)) return;
    if (ev.button !== 1) {
      if (menuFor) closeMenu();
      return;
    }
    ev.preventDefault();
    if (menuFor) return closeMenu(true);
    const lk = locked(),
      e = driving || aimed(lk ? innerWidth / 2 : ev.clientX, lk ? innerHeight / 2 : ev.clientY);
    if (e) openMenu(e);
  },
  true,
);
addEventListener(
  'keydown',
  (ev) => {
    if (menuFor && ['Escape', 'KeyE', 'KeyM'].includes(ev.code)) closeMenu(ev.code === 'Escape');
    else if (follow && ['Escape', 'KeyF'].includes(ev.code)) {
      unwatch();
      ev.stopImmediatePropagation();
    }
  },
  true,
);
for (const b of ['#bInv', '#bMenu']) {
  const o = document.querySelector(b);
  if (o) o.addEventListener('click', () => menuFor && closeMenu(), true);
}

/* ---------- Запуск ---------- */
// Список предметів плагінам напряму не дають, тож ловимо його, коли гра додає туди наш предмет.
const push = Array.prototype.push;
Array.prototype.push = function (...a) {
  if (a[0] && a[0].name === NAME && a[0].make) {
    SP = this;
    Array.prototype.push = push;
  }
  return push.apply(this, a);
};
try {
  api.addEntity(NAME, makeCannon, 0x3a424c, cannonMesh);
} finally {
  Array.prototype.push = push;
}
if (!SP || !SP.find((d) => d.id === 'tank')) throw new Error('ця версія гри не підходить');
window.pisCannon = true;
api.scene.add(smoke, dots, ring);

const pickCannon = () => {
  const eye = api.camera.position;
  if (lastCannon && !lastCannon.dead) return lastCannon;
  return [...cannons].sort((a, b) => pivot(a).distanceTo(eye) - pivot(b).distanceTo(eye))[0] || null;
};
api.addTool(
  'Зарядити мегагармату',
  (hit) => {
    const e = pickCannon(),
      o = hit && hit.ent;
    if (!e) return api.toast('Спершу постав гармату: Інвентар → «Мегагармата»');
    if (!o) return api.toast('Торкнись предмета, яким зарядити гармату');
    if (cannons.has(o)) {
      lastCannon = o;
      return api.toast('Заряджатиметься ця гармата');
    }
    put(e, o);
  },
  'Зарядити мегагармату. Торкнись предмета — він опиниться у стволі.',
);
api.addTool(
  'Ціль мегагармати',
  (hit) => {
    const e = pickCannon();
    if (!e) return api.toast('Спершу постав гармату: Інвентар → «Мегагармата»');
    if (hit) aimAt(e, hit.point);
    else api.toast('Торкнись землі або предмета, куди стріляти');
  },
  'Ціль мегагармати. Торкнись місця — гармата націлиться сама.',
);
api.addTool(
  'Меню мегагармати',
  (hit) => {
    if (hit && cannons.has(hit.ent)) openMenu(hit.ent);
    else api.toast('Торкнись гармати');
  },
  'Меню мегагармати. Торкнись гармати, щоб відкрити її меню.',
);
api.onTick((dt) => {
  let at = null;
  for (const e of cannons) if (e.seen > 0 && e.seen--) at = e;
  seat(at);
  roomTick(dt);
  shotsTick(dt);
  camTick(dt);
  lineTick(dt);
  smokeTick(dt);
});
api.toast('Мегагармата готова. Шукай її в інвентарі');

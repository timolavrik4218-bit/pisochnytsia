// Плагін «Вантажний дрон»: великий шестигвинтовий дрон із лебідкою. Піднімає ящики, машини й навіть танк.
// Інвентар → «Вантажний дрон», далі «Дія» на ньому. Керується так само, як звичайний дрон.
// «Гак» чіпляє предмет під дроном, «Спустити» м'яко ставить його на землю й відчіпляє.
// Інструмент «Точка доставки» ставить мітку, кнопка «Доставити» везе туди вантаж сама.
const { THREE, CANNON } = api;
const NAME = 'Вантажний дрон';
const MASS = 250,
  REACH = 25, // на скільки метрів униз дістає гак
  MAX_ROPE = 30,
  DRUM = -0.45, // звідки виходить трос відносно центра дрона
  FEET = 1.05; // від центра до низу лап

const drones = new Set();
let SP = null; // список предметів гри: звідти беремо звичайний дрон, бо він уміє «сісти за кермо»
let goal = null; // мітка доставки

/* ---------- Вигляд ---------- */
const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const YEL = std(0xf2b01e, 0.2, 0.45),
  DARK = std(0x23282f, 0.4, 0.5),
  STEEL = std(0x9aa4ae, 0.8, 0.35),
  BLADE = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.6, transparent: true, opacity: 0.85 }),
  ROPE = std(0x2b2b2b, 0.3, 0.7);

function droneMesh() {
  const g = new THREE.Group(),
    rot = [];
  const put = (geo, m, x, y, z, to = g) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  put(new THREE.BoxGeometry(1.1, 0.42, 1.7), YEL, 0, 0, 0);
  put(new THREE.BoxGeometry(0.8, 0.16, 1.2), DARK, 0, 0.28, 0.05);
  put(new THREE.BoxGeometry(1.14, 0.1, 0.3), DARK, 0, 0, -0.45);
  put(new THREE.BoxGeometry(1.14, 0.1, 0.3), DARK, 0, 0, 0.45);
  put(new THREE.SphereGeometry(0.16, 16, 12), DARK, 0, -0.18, -0.86); // камера
  const drum = put(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 16), STEEL, 0, -0.32, 0);
  drum.rotation.z = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6,
      x = Math.sin(a),
      z = Math.cos(a);
    const arm = put(new THREE.BoxGeometry(0.12, 0.1, 1.5), DARK, x * 1.1, 0.08, z * 1.1);
    arm.rotation.y = a;
    put(new THREE.CylinderGeometry(0.13, 0.16, 0.26, 14), YEL, x * 1.85, 0.16, z * 1.85);
    const r = new THREE.Group();
    r.position.set(x * 1.85, 0.33, z * 1.85);
    put(new THREE.BoxGeometry(1.6, 0.02, 0.12), BLADE, 0, 0, 0, r);
    put(new THREE.BoxGeometry(0.12, 0.02, 1.6), BLADE, 0, 0, 0, r);
    g.add(r);
    rot.push(r);
  }
  for (const x of [-0.75, 0.75]) {
    put(new THREE.BoxGeometry(0.09, 0.09, 1.9), DARK, x, -1, 0);
    for (const z of [-0.6, 0.6]) {
      const leg = put(new THREE.BoxGeometry(0.07, 0.85, 0.07), DARK, x * 0.85, -0.6, z);
      leg.rotation.z = x > 0 ? 0.28 : -0.28;
    }
  }
  const led = [
    put(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0x35c759 }), 0.5, 0.05, -0.88),
    put(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30 }), -0.5, 0.05, -0.88),
  ];
  g.userData.rot = rot;
  g.userData.led = led;
  return g;
}

function cableMesh() {
  const g = new THREE.Group(),
    rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), ROPE),
    hook = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16, Math.PI * 1.5), STEEL);
  g.add(rope, hook);
  for (const m of g.children) m.raycast = () => {}; // трос не заважає торкатися предметів
  api.scene.add(g);
  return { g, rope, hook };
}

/* ---------- Вантаж ---------- */
const halfH = (b) => {
  b.updateAABB();
  return (b.aabb.upperBound.y - b.aabb.lowerBound.y) / 2;
};
const minRope = (e) => FEET + halfH(e.load.body) + 0.25;

// Найближчий предмет під дроном.
function under(e) {
  const p = e.parts[0].body.position;
  let best = null,
    bd = Infinity;
  for (const o of api.entities()) {
    if (o === e || o.dead) continue;
    for (const pt of o.parts) {
      if (pt.mass <= 0 || pt.frozen) continue;
      const q = pt.body.position,
        dy = p.y - q.y,
        dh = Math.hypot(q.x - p.x, q.z - p.z);
      if (dy < 0.5 || dy > REACH || dh > 4) continue;
      const d = dy + dh * 2;
      if (d < bd) {
        bd = d;
        best = { ent: o, part: pt, body: pt.body };
      }
    }
  }
  return best;
}

// Усе, що рухається разом із вантажем: частини предмета й те, що до них приварено чи прив'язано.
// Сплячі тіла фізика вважає нерухомими, тож без цього лялька чи зв'язка ящиків не відривалася б від землі.
function wakeLoad(e) {
  const all = new Set(e.load.ent.parts.map((p) => p.body)),
    ties = api.world.constraints.filter((c) => c !== e.cable && c.bodyA && c.bodyB);
  for (let n = -1; n !== all.size; ) {
    n = all.size;
    for (const c of ties)
      for (const [a, b] of [[c.bodyA, c.bodyB], [c.bodyB, c.bodyA]]) if (all.has(a) && b.mass > 0 && b !== e.parts[0].body) all.add(b);
  }
  for (const b of all) if (b.sleepState) b.wakeUp();
}

function attach(e) {
  const t = under(e);
  if (!t) return api.toast('Під дроном немає що чіпляти. Стань над предметом, до ' + REACH + ' м');
  if (t.ent.remote) return api.toast('Цей предмет зараз у друга. Торкнись його хапачем і спробуй ще');
  const b = e.parts[0].body;
  e.load = t;
  e.rope = Math.max(b.position.distanceTo(t.body.position), minRope(e));
  e.want = e.rope;
  const c = new CANNON.DistanceConstraint(b, t.body, e.rope);
  // Трос тільки тягне, а не штовхає.
  c.distanceEquation.minForce = -1e6;
  c.distanceEquation.maxForce = 0;
  e.cable = c;
  api.world.addConstraint(c);
  wakeLoad(e);
  api.toast('Зачеплено: ' + t.ent.kind + ', ' + Math.round(t.part.mass) + ' кг');
}

function detach(e, text) {
  if (e.cable) api.world.removeConstraint(e.cable);
  if (e.load) e.load.body.wakeUp();
  e.cable = e.load = e.auto = null;
  if (text) api.toast(text);
}

const onGround = (e) =>
  api.world.contacts.some((c) => {
    const o = c.bi === e.load.body ? c.bj : c.bj === e.load.body ? c.bi : null;
    return o && o !== e.parts[0].body && o.ent !== e.load.ent;
  });

function winch(e, d) {
  if (!e.load) return api.toast('Спершу зачепи вантаж');
  e.want = Math.max(minRope(e), Math.min(MAX_ROPE, e.want + d));
}

function lower(e) {
  if (!e.load) return api.toast('Немає вантажу');
  e.auto = { step: 'down', t: 0 };
  api.toast('Спускаю вантаж');
}

function deliver(e) {
  if (e.auto && e.auto.step !== 'down') {
    e.auto = null;
    return api.toast('Доставку зупинено');
  }
  if (!e.load) return api.toast('Спершу зачепи вантаж');
  if (!goal) return api.toast('Постав мітку: інструмент «Точка доставки»');
  const p = e.parts[0].body.position;
  let top = -Infinity;
  for (let i = 0; i <= 30; i++)
    top = Math.max(top, api.groundY(p.x + ((goal.x - p.x) * i) / 30, p.z + ((goal.z - p.z) * i) / 30));
  e.want = Math.max(minRope(e), Math.min(e.want, 6));
  e.auto = { step: 'up', x: goal.x, z: goal.z, y: top + 12 + e.want + halfH(e.load.body), t: 0 };
  api.toast('Везу вантаж до мітки');
}

/* ---------- Політ ---------- */
const lim = (v, m) => Math.max(-m, Math.min(m, v));

// Автопілот: повертає потрібну швидкість [x, y, z].
function autopilot(e, dt) {
  const a = e.auto,
    p = e.parts[0].body.position;
  if (a.step === 'down') {
    e.want = Math.min(MAX_ROPE, e.want + 3 * dt);
    a.t = onGround(e) ? a.t + dt : 0;
    if (a.t > 0.25) {
      detach(e, 'Вантаж на місці');
      return [0, 0, 0];
    }
    return [a.x == null ? 0 : lim(a.x - p.x, 3), e.want >= 12 ? -3 : 0, a.z == null ? 0 : lim(a.z - p.z, 3)];
  }
  const dx = a.x - p.x,
    dz = a.z - p.z,
    d = Math.hypot(dx, dz) || 1,
    y = lim((a.y - p.y) * 1.2, 6);
  if (a.step === 'up') {
    if (a.y - p.y < 1) a.step = 'go';
    return [0, y, 0];
  }
  const v = Math.min(12, d * 0.6),
    q = e.load.body;
  // Над міткою чекаємо, доки вантаж перестане гойдатися.
  a.t = d < 0.6 && Math.hypot(q.velocity.x, q.velocity.z) < 1 ? a.t + dt : 0;
  if (a.t > 0.4) a.step = 'down';
  return [(dx / d) * v, y, (dz / d) * v];
}

function fly(e, dt, base) {
  const b = e.parts[0].body,
    v = b.velocity,
    g = api.world.gravity.y;
  if (!e.awake) {
    // Перший кадр: курс беремо з тіла, а дрон зі збереження, що висів у повітрі, не має впасти.
    e.awake = true;
    const f = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1));
    e.yaw = Math.atan2(-f.x, -f.z);
    if (b.position.y - api.groundY(b.position.x, b.position.z) > 3) e.on = true;
  }
  e.spin += ((e.on ? 38 : 0) - e.spin) * Math.min(1, dt * 1.5);
  e.rotors.forEach((r, i) => (r.rotation.y += e.spin * dt * (i % 2 ? 1 : -1)));
  e.blink += dt;
  e.leds.forEach((l) => (l.visible = e.on && e.blink % 1 < 0.6));
  e.cmd = null;
  if (!e.on || e.parts[0].frozen) return;
  // Звичайний дрон рахує нахил і бажану швидкість із джойстика; дістаємо її звідти.
  const x = v.x,
    y = v.y,
    z = v.z;
  base(dt);
  let c = [x + (v.x - x) / 0.08, y + (v.y - y + g * dt) / 0.12, z + (v.z - z) / 0.08];
  const manual = Math.hypot(c[0], c[1], c[2]) > 1;
  const heavy = e.load ? 1 / (1 + e.load.part.mass / 900) : 1; // з важким вантажем повільніше
  c = c.map((q) => q * heavy);
  if (e.auto && manual) {
    e.auto = null;
    api.toast('Автопілот вимкнено, керуєш ти');
  } else if (e.auto) c = autopilot(e, dt);
  if (e.landing) {
    c = [0, -2.5, 0];
    e.still = y > -0.4 ? e.still + dt : 0;
    if (e.still > 0.5) {
      e.on = e.landing = false;
      api.toast('Дрон сів');
    }
  }
  v.set(x, y, z);
  e.cmd = c;
}

// Тягу рахуємо щокроку фізики, а не щокадру: так дрон однаково сильний на швидкому й повільному пристрої.
const STEP = 1 / 60;
function thrust(e) {
  const c = e.cmd;
  if (!c || e.remote || e.parts[0].frozen) return;
  const b = e.parts[0].body,
    v = b.velocity;
  // Двигуни додають рівно стільки, скільки важить вантаж на тросі.
  let lift = 0;
  if (e.cable) {
    const q = e.load.body.position,
      n = b.position.distanceTo(q) || 1;
    lift = ((Math.abs(e.cable.distanceEquation.multiplier) * (b.position.y - q.y)) / n / MASS) * STEP;
  }
  v.x += (c[0] - v.x) * 0.06;
  v.y += (c[1] - v.y) * 0.12 - api.world.gravity.y * STEP + Math.max(0, Math.min(lift, 1.5));
  v.z += (c[2] - v.z) * 0.06;
}

const UP = new THREE.Vector3(0, 1, 0);
function cableTick(e, dt) {
  const b = e.parts[0].body;
  if (e.load) {
    const l = e.load;
    if (l.ent.dead) detach(e, 'Вантаж втрачено');
    else if (e.remote || l.ent.remote || l.part.frozen) detach(e, 'Трос відчеплено');
    else {
      e.want = Math.max(e.want, minRope(e));
      e.rope += lim(e.want - e.rope, 3 * dt);
      e.cable.distance = e.rope;
      l.body.wakeUp();
      e.wakeT = (e.wakeT || 0) - dt;
      if (e.wakeT <= 0) {
        e.wakeT = 0.25;
        wakeLoad(e);
      }
      // Стабілізатор: вантаж гойдається, але поступово заспокоюється.
      if (l.body.position.y < b.position.y) {
        const k = Math.min(1, 0.9 * dt);
        l.body.velocity.x += (b.velocity.x - l.body.velocity.x) * k;
        l.body.velocity.z += (b.velocity.z - l.body.velocity.z) * k;
      }
    }
  }
  const { g, rope, hook } = e.vis,
    a = b.pointToWorldFrame(new CANNON.Vec3(0, DRUM, 0)),
    from = new THREE.Vector3(a.x, a.y, a.z),
    to = from.clone();
  if (e.load) {
    const q = e.load.body.position;
    to.set(q.x, q.y + halfH(e.load.body), q.z);
  } else to.y -= 0.35;
  const dir = to.clone().sub(from),
    len = dir.length() || 0.01;
  rope.position.copy(from).addScaledVector(dir, 0.5);
  rope.scale.y = len;
  rope.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
  hook.position.copy(to);
  g.visible = true;
}

/* ---------- Предмет ---------- */
function makeDrone(p) {
  const e = SP.find((d) => d.id === 'drone').make(p),
    part = e.parts[0],
    b = part.body,
    exit = e.buttons.find((x) => x[0] === 'Вийти')[1],
    drive = e.use,
    base = e.tick;
  e.kind = NAME;
  // Новий корпус замість малого.
  while (part.mesh.children.length) part.mesh.remove(part.mesh.children[0]);
  const body = droneMesh();
  body.traverse((o) => {
    o.userData.ent = e;
    o.userData.part = 0;
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  part.mesh.add(body);
  const box = (x, y, z, ox, oy, oz) =>
    b.addShape(new CANNON.Box(new CANNON.Vec3(x, y, z)), new CANNON.Vec3(ox, oy, oz));
  for (const s of b.shapes.slice()) b.removeShape(s);
  box(0.55, 0.3, 0.85, 0, 0.05, 0);
  box(1.9, 0.1, 1.9, 0, 0.2, 0);
  box(0.06, 0.06, 0.95, -0.75, FEET * -1 + 0.06, 0);
  box(0.06, 0.06, 0.95, 0.75, FEET * -1 + 0.06, 0);
  b.mass = part.mass = MASS;
  b.angularDamping = 0.6;
  b.updateMassProperties();
  b.position.y += FEET + 0.02 - 1.2; // звичайний дрон з'являється на висоті 1,2 м
  b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), e.yaw);
  part.mesh.position.copy(b.position);
  part.mesh.quaternion.copy(b.quaternion);

  Object.assign(e, { on: false, spin: 0, blink: 0, still: 0, camDist: 11, camH: 3.5 });
  e.rotors = body.userData.rot;
  e.leds = body.userData.led;
  e.vis = cableMesh();
  e.ctlHint = 'Джойстик — політ, свайп — поворот, ▲▼ — висота. Стань над вантажем і натисни «Гак».';
  e.use = () => {
    e.on = true;
    e.landing = false;
    drive();
  };
  // Гра питає звук двигуна лише тоді, коли за кермом хтось є.
  e.engF = () => {
    e.on = true;
    e.landing = false;
    return [70 + e.spin * 1.6 + (e.load ? 15 : 0), 0.045];
  };
  e.modeText = () => {
    const h = Math.max(0, b.position.y - FEET - api.groundY(b.position.x, b.position.z)).toFixed(0);
    let t = 'Вантажний дрон · висота ' + h + ' м';
    if (e.load) t += ' · ' + e.load.ent.kind + ' ' + Math.round(e.load.part.mass) + ' кг · трос ' + e.rope.toFixed(0) + ' м';
    else {
      const u = under(e);
      if (u) t += ' · під гаком: ' + u.ent.kind;
    }
    if (e.auto) t += e.auto.step === 'down' ? ' · спускає' : ' · автопілот';
    return t;
  };
  e.buttons = [
    ['Гак', () => (e.load ? detach(e, 'Вантаж відчеплено') : attach(e)), true],
    ['Спустити', () => lower(e), true],
    ['Трос −', () => winch(e, -2)],
    ['Трос +', () => winch(e, 2)],
    ['Доставити', () => deliver(e)],
    [
      'Посадити',
      () => {
        if (e.load) return api.toast('Спершу спусти вантаж');
        exit();
        e.landing = true;
        e.still = 0;
      },
    ],
    ['Вийти', exit],
  ];
  e.tick = (dt) => fly(e, dt, base);
  e.onGone = () => {
    detach(e);
    api.scene.remove(e.vis.g);
    drones.delete(e);
  };
  drones.add(e);
  return e;
}

/* ---------- Мітка доставки ---------- */
const flag = new THREE.Group();
{
  const m = new THREE.MeshBasicMaterial({ color: 0xffa51e, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 40), m),
    dot = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), m),
    ray = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 14, 8), m);
  ring.rotation.x = dot.rotation.x = -Math.PI / 2;
  ray.position.y = 7;
  flag.add(ring, dot, ray);
  for (const o of flag.children) o.raycast = () => {};
  flag.visible = false;
}

/* ---------- Запуск ---------- */
// Список предметів плагінам напряму не дають, тож ловимо його, коли гра додає туди наш предмет.
const push = Array.prototype.push;
Array.prototype.push = function (...a) {
  if (a[0] && a[0].name === NAME && a[0].make) {
    SP = this;
    Array.prototype.push = push;
    if (SP.some((d) => d.name === NAME)) return SP.length; // плагін уже запущено
    SP.fresh = true;
  }
  return push.apply(this, a);
};
try {
  api.addEntity(NAME, makeDrone, 0xf2b01e, droneMesh);
} finally {
  Array.prototype.push = push;
}
if (!SP || !SP.find((d) => d.id === 'drone')) throw new Error('ця версія гри не підходить');
if (!SP.fresh) api.toast('Плагін «Вантажний дрон» уже працює');
else {
  delete SP.fresh;
  // Сім кнопок мають уміститися між джойстиком і ▲▼ на телефоні.
  const css = document.createElement('style');
  css.textContent =
    'body:not(.pc) #dbar:has(button:nth-child(7)) .pill{min-width:0;padding-left:9px;padding-right:9px;font-size:12px;white-space:nowrap}';
  document.head.append(css);
  api.scene.add(flag);
  api.world.addEventListener('preStep', () => {
    for (const e of drones) thrust(e);
  });
  api.onTick((dt) => {
    for (const e of drones) cableTick(e, dt);
    if (flag.visible) flag.children[0].scale.setScalar(1 + Math.sin(performance.now() / 250) * 0.06);
  });
  api.addTool(
    'Точка доставки',
    (hit) => {
      if (!hit) return api.toast('Торкнись землі');
      goal = hit.point.clone();
      flag.position.set(goal.x, goal.y + 0.12, goal.z);
      flag.visible = true;
      api.toast('Мітку поставлено. Зачепи вантаж і натисни «Доставити»');
    },
    'Точка доставки: торкнись місця, куди дрон має привезти вантаж.',
  );
  api.toast('Вантажний дрон готовий. Шукай його в інвентарі');
}

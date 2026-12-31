// Розваги, спорт і музика.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { bump } from '../game/progress.js';
import { seated, sitOn } from '../game/seat.js';
import { walk } from '../game/walk.js';
import { UP, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { joy } from '../ui/input.js';
import { ground } from '../world/terrain.js';
import { addPart, ballEnt, bodiesFor, mesh, mkEnt } from './core.js';
import { FWC } from './explosives.js';
import { fixed } from './fun.js';
import { L3, any, block, burst, col, drive, fwd, ghost, group, kinematic, later, lum, onHit, orb, rnd, screen, solid, spawn, text, tube, turn, vbox } from './kit.js';
import { addScore } from './sport.js';

const note = (at, semi, vol = 0.9) => snd('note', { at, vol, gap: 0, rate: Math.pow(2, (semi - 5) / 12), pure: true, far: 60 });

/* Пінбольний бампер */

const bumpVis = () => {
  const l = lum(0xff3a7a),
    g = group(tube(0.55, 0.65, 0.25, MT.white, 0, 0.12, 0, 28), tube(0.45, 0.45, 0.5, l, 0, 0.45, 0, 28), tube(0.7, 0.6, 0.18, col(0xe02848, { roughness: 0.25 }), 0, 0.78, 0, 28), orb(0.18, MT.white, 0, 0.9, 0));
  g.userData.l = l;
  return g;
};

function bumper(p) {
  const e = mkEnt('Бампер', { live: true }),
    b = fixed(p),
    g = bumpVis(),
    q = turn(1, 0, 0, Math.PI / 2);
  b.addShape(new CANNON.Cylinder(0.66, 0.66, 0.9, 16), L3(0, 0.45, 0), q);
  addPart(e, g, b);
  let t = 0,
    n = 0;
  b.addEventListener('collide', (ev) => {
    const o = ev.body;
    if (!(o.mass > 0) || t > 0.12) return;
    t = 0.25;
    later(() => {
      if (o.ent && o.ent.remote) return;
      const x = o.position.x - b.position.x,
        z = o.position.z - b.position.z,
        d = Math.hypot(x, z) || 1;
      o.velocity.set((x / d) * 13, Math.max(o.velocity.y, 3.5), (z / d) * 13);
      if (walk && o === walk.b) {
        walk.slip = 0.5;
        walk.gT = 0;
      } else o.wakeUp();
      n++;
      addScore(1);
      bump('bumper');
      snd('spring', { at: b.position, vol: 0.9, rate: 1.5 });
    });
  });
  e.info = () => 'влучань: ' + n;
  e.use = () => toast('Бампер відбиває все, що торкнеться: +1 очко');
  e.tick = (dt) => {
    t = Math.max(0, t - dt);
    g.userData.l.color.setHex(t > 0 ? 0xffffff : 0xff3a7a);
    g.scale.setScalar(1 + t * 0.4);
  };
  return e;
}

/* Гольф */

const golfVis = () => {
  const g = group(tube(1.6, 2.2, 0.16, col(0x3fa04a, { roughness: 1 }), 0, 0.08, 0, 32), tube(0.17, 0.17, 0.02, MT.black, 0, 0.17, 0), tube(0.02, 0.02, 2, MT.white, 0, 1.1, 0, 8)),
    f = block(0.5, 0.3, 0.02, MT.red, 0.26, 1.95, 0);
  g.add(f);
  return g;
};

function golf(p) {
  const e = mkEnt('Лунка для гольфу'),
    b = fixed(p),
    q = turn(1, 0, 0, Math.PI / 2);
  b.addShape(new CANNON.Cylinder(1.6, 2.2, 0.16, 20), L3(0, 0.08, 0), q);
  addPart(e, golfVis(), b);
  let ball = null,
    hits = 0,
    from = 6;
  e.info = () => 'ударів: ' + hits;
  // Перша «Дія» кладе м’яч, наступні б’ють по ньому туди, куди дивишся.
  e.use = () => {
    if (!ball || ball.dead) {
      hits = 0;
      const o = b.pointToWorldFrame(L3(0, 0, from));
      ball = spawn('gball', o.x, ground(o.x, o.z), o.z);
      toast('М’яч за ' + from + ' м від лунки. «Дія» на м’ячі — удар туди, куди дивишся');
      return;
    }
    toast('М’яч уже на полі. Бий «Дією» по м’ячу');
  };
  e.tick = () => {
    if (!ball || ball.dead) return;
    hits = ball.hits || 0;
    const o = ball.parts[0].body,
      l = b.pointToLocalFrame(o.position),
      d = Math.hypot(l.x, l.z);
    if (d > 0.45 || l.y > 0.6 || o.velocity.length() > 9) return;
    ball.quiet = ball.gone = true;
    ball = null;
    addScore(Math.max(5, 30 - hits * 5));
    bump('golf');
    snd('win', { vol: 0.7 });
    burst(L3(b.position.x, b.position.y + 0.5, b.position.z), 30, FWC, { v: 3, up: 3 });
    from = Math.min(24, from + 3);
    toast(hits < 2 ? 'Лунка з одного удару!' : 'Лунка за ' + hits + ' уд. Далі відстань більша');
  };
  return e;
}

function gball(p) {
  const e = ballEnt('М’яч для гольфу', 0.12, { x: p.x, y: p.y + 0.14, z: p.z }, MT.white, 0.4, false),
    b = e.parts[0].body;
  b.linearDamping = b.angularDamping = 0.45;
  e.hits = 0;
  e.use = () => {
    e.hits++;
    const d = Math.min(1, Math.max(0.35, 1.1 + S.pitch));
    b.wakeUp();
    b.velocity.set(-Math.sin(S.yaw) * 9 * d, 1.6, -Math.cos(S.yaw) * 9 * d);
    snd('hitWood', { at: b.position, vol: 0.8, rate: 1.6 });
  };
  return e;
}

/* Боксерська груша */

const bagFrame = () => {
  const g = group(block(1.8, 0.15, 1.8, MT.carbon, 0, 0.07, 0), block(0.16, 3.4, 0.16, MT.metal, 0, 1.7, -0.8), block(0.14, 0.14, 1.1, MT.metal, 0, 3.35, -0.35)),
    s = screen(0.7, 0.35, 180);
  s.position.set(0, 2.6, -0.7);
  s.userData.draw((c, w, h) => text(c, w, h, '0'));
  g.add(s);
  g.userData.s = s;
  return g;
};

const bagBall = () => group(tube(0.3, 0.3, 1.1, col(0xb02a22, { roughness: 0.4 }), 0, 0, 0), tube(0.31, 0.31, 0.1, MT.black, 0, 0.3, 0), tube(0.31, 0.31, 0.1, MT.black, 0, -0.3, 0), tube(0.02, 0.02, 1.2, MT.metal, 0, 1.1, 0, 6));

const pbVis = () => {
  const b = bagBall();
  b.position.y = 1.6;
  return group(bagFrame(), b);
};

function punchbag(p) {
  const e = mkEnt('Боксерська груша', { keep: true }),
    f = fixed(p),
    g = bagFrame();
  vbox(f, 1.8, 0.15, 1.8, 0, 0.07, 0);
  vbox(f, 0.16, 3.4, 0.16, 0, 1.7, -0.8);
  addPart(e, g, f);
  const b = new CANNON.Body({ mass: 35, linearDamping: 0.25, angularDamping: 0.6 });
  vbox(b, 0.5, 1.1, 0.5);
  b.position.copy(f.pointToWorldFrame(L3(0, 1.6, 0)));
  b.quaternion.copy(f.quaternion);
  addPart(e, bagBall(), b);
  const c = new CANNON.PointToPointConstraint(f, L3(0, 3.3, 0), b, L3(0, 1.7, 0));
  world.addConstraint(c);
  e.cons.push(c);
  let top = 0,
    last = 0;
  const say = () => g.userData.s.userData.draw((x, w, h) => text(x, w, h, last + ' / ' + top));
  e.aux = () => [last, top];
  e.setAux = (a) => {
    [last, top] = a;
    say();
  };
  const score = (n) => {
    last = Math.round(n);
    if (last > top) {
      top = last;
      if (top > 30) burst(L3(b.position.x, b.position.y + 1, b.position.z), 12, FWC, { v: 2 });
    }
    say();
  };
  onHit({ parts: [e.parts[1]], get dead() { return e.dead; }, get remote() { return e.remote; } }, 2, (v, o) => o !== f && score(v * Math.sqrt(Math.max(1, o.mass)) * 2));
  let combo = 0,
    ct = 0;
  e.use = () => {
    combo = ct > 0 ? combo + 1 : 1;
    ct = 1.2;
    const k = 2.5 + Math.min(6, combo * 0.6);
    b.wakeUp();
    b.velocity.x -= Math.sin(S.yaw) * k;
    b.velocity.z -= Math.cos(S.yaw) * k;
    snd('hitBody', { at: b.position, vol: 1, rate: 0.9 + Math.random() * 0.3, gap: 0 });
    score(k * 9 + Math.random() * 6);
    bump('punch');
    if (combo > 2) toast('Серія ×' + combo + '! Сила ' + last);
  };
  e.tick = (dt) => (ct -= dt);
  return e;
}

/* Гойдалка */

const swFrame = () => {
  const g = new THREE.Group();
  for (const x of [-1.2, 1.2])
    for (const s of [-1, 1]) {
      const m = tube(0.06, 0.06, 3.5, MT.red, x, 1.65, s * 0.5, 10);
      m.rotation.x = s * -0.3;
      g.add(m);
    }
  g.add(block(2.6, 0.12, 0.12, MT.red, 0, 3.3, 0));
  return g;
};

const swSeat = () => group(block(0.8, 0.06, 0.35, MT.plank), block(0.02, 2.7, 0.02, MT.metal, -0.36, 1.35, 0), block(0.02, 2.7, 0.02, MT.metal, 0.36, 1.35, 0));

const swVis = () => {
  const s = swSeat();
  s.position.y = 0.6;
  return group(swFrame(), s);
};

function swing(p) {
  const e = mkEnt('Гойдалка'),
    f = fixed(p);
  for (const x of [-1.2, 1.2]) vbox(f, 0.12, 3.3, 0.9, x, 1.65, 0);
  addPart(e, swFrame(), f);
  const b = kinematic([[0.8, 0.08, 0.35]]);
  b.position.copy(f.pointToWorldFrame(L3(0, 0.6, 0)));
  addPart(e, swSeat(), b);
  let a = 0.02,
    w = 0;
  e.use = () => {
    if (seated() !== e) w += a > 0 ? 0.8 : -0.8;
    sitOn(e, 1, 0, 0.42, 0);
  };
  e.trig = () => (w += w >= 0 ? 1.4 : -1.4);
  e.tick = (dt) => {
    const mine = seated() === e;
    // Розгойдуємось у такт: вперед чи назад підштовхує в бік руху.
    if (mine && Math.abs(joy.y) > 0.3) w += Math.sign(w || 1) * dt * 1.1;
    w += -(Math.max(0, -world.gravity.y) / 2.7) * Math.sin(a) * dt;
    w *= 1 - dt * (mine ? 0.08 : 0.2);
    a += w * dt;
    if (Math.abs(a) > 1.5) {
      a = Math.sign(a) * 1.5;
      w *= -0.3;
    }
    if (mine) {
      S.pitch += -w * dt * 0.25;
      bump('swing', Math.abs(w) * dt);
    }
    drive(b, f, L3(0, 3.3 - Math.cos(a) * 2.7, -Math.sin(a) * 2.7), turn(1, 0, 0, a));
  };
  return e;
}

/* Гойдалка-балансир */

const seesawBase = () => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 3), MT.metal);
  m.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  m.position.y = 0.28;
  return group(m);
};

const seesawBar = () => {
  const g = group(block(0.6, 0.1, 5, col(0x2a8ad8), 0, 0, 0));
  for (const s of [-1, 1]) g.add(block(0.6, 0.02, 0.8, MT.hazard, 0, 0.06, s * 2), tube(0.03, 0.03, 0.5, MT.metal, -0.15, 0.3, s * 1.5, 8), tube(0.03, 0.03, 0.5, MT.metal, 0.15, 0.3, s * 1.5, 8));
  return g;
};

const ssVis = () => {
  const b = seesawBar();
  b.position.y = 0.66;
  b.rotation.x = 0.22;
  return group(seesawBase(), b);
};

function seesaw(p) {
  const e = mkEnt('Балансир'),
    f = fixed(p);
  vbox(f, 0.9, 0.5, 0.25, 0, 0.25, 0);
  addPart(e, seesawBase(), f);
  const b = new CANNON.Body({ mass: 25, angularDamping: 0.15 });
  b.allowSleep = false;
  vbox(b, 0.6, 0.1, 5);
  b.position.copy(f.pointToWorldFrame(L3(0, 0.68, 0)));
  b.quaternion.copy(f.quaternion);
  addPart(e, seesawBar(), b);
  const c = new CANNON.HingeConstraint(f, b, { pivotA: L3(0, 0.68, 0), pivotB: L3(0, 0, 0), axisA: L3(1, 0, 0), axisB: L3(1, 0, 0) });
  c.collideConnected = false;
  world.addConstraint(c);
  e.cons.push(c);
  e.use = (h) => {
    const l = h && h.point ? b.pointToLocalFrame(L3(h.point.x, h.point.y, h.point.z)).z : 2;
    b.angularVelocity.vadd(b.vectorToWorldFrame(L3(l > 0 ? 5 : -5, 0, 0)), b.angularVelocity);
    toast('Поклади щось на один кінець, а на другий кинь важке: полетить!');
  };
  return e;
}

/* Колесо огляду */

const FW = { n: 8, r: 4.6, h: 5.6 };

const fwBase = () => {
  const g = new THREE.Group();
  for (const x of [-1.1, 1.1])
    for (const s of [-1, 1]) {
      const m = block(0.18, 6.1, 0.18, MT.metal, x, FW.h / 2, s * 1.1);
      m.rotation.x = s * -0.4;
      g.add(m);
    }
  g.add(block(2.6, 0.16, 3.6, MT.concrete, 0, 0.08, 0));
  return g;
};

const fwRing = () => {
  const g = new THREE.Group();
  for (const x of [-0.75, 0.75]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(FW.r, 0.07, 8, 48), col(0xe84a8a));
    r.rotation.y = Math.PI / 2;
    r.position.x = x;
    g.add(r);
    for (let i = 0; i < FW.n; i++) {
      const s = block(0.06, FW.r, 0.06, col(0x5ad1ff), x, 0, 0),
        a = (i / FW.n) * Math.PI * 2;
      s.rotation.x = a;
      s.position.set(x, (Math.cos(a) * FW.r) / 2, (Math.sin(a) * FW.r) / 2);
      g.add(s, orb(0.09, lum(FWC[i % FWC.length]), x, Math.cos(a) * FW.r, Math.sin(a) * FW.r));
    }
  }
  const h = tube(0.2, 0.2, 2.4, MT.carbon);
  h.rotation.z = Math.PI / 2;
  g.add(h);
  return g;
};

const cabin = (i) => {
  const m = col([0xff5a5a, 0xffc21f, 0x3ac86a, 0x3a8fff][i % 4]);
  return group(block(1.2, 0.1, 1, m, 0, -0.5, 0), block(1.2, 0.45, 0.06, m, 0, -0.25, -0.5), block(1.2, 0.45, 0.06, m, 0, -0.25, 0.5), block(0.06, 0.45, 1, m, -0.6, -0.25, 0), block(0.06, 0.45, 1, m, 0.6, -0.25, 0), block(0.05, 0.9, 0.05, MT.metal, 0.58, 0.2, 0), block(0.05, 0.9, 0.05, MT.metal, -0.58, 0.2, 0), block(1.3, 0.08, 1.1, m, 0, 0.66, 0));
};

const fwPos = (i, a) => {
  const w = a + (i / FW.n) * Math.PI * 2;
  return L3(0, FW.h + Math.cos(w) * FW.r - 0.65, Math.sin(w) * FW.r);
};

const fwVis = () => {
  const g = fwBase(),
    r = fwRing();
  r.position.y = FW.h;
  g.add(r);
  for (let i = 0; i < FW.n; i++) {
    const c = cabin(i);
    c.position.copy(fwPos(i, 0));
    g.add(c);
  }
  return g;
};

function ferris(p) {
  const e = mkEnt('Колесо огляду', { on: true, saveOn: true }),
    f = fixed(p);
  vbox(f, 2.6, 0.16, 3.6, 0, 0.08, 0);
  for (const x of [-1.1, 1.1]) vbox(f, 0.18, FW.h, 0.3, x, FW.h / 2, 0);
  const fg = fwBase(),
    ring = fwRing();
  ring.position.y = FW.h;
  fg.add(ring);
  addPart(e, fg, f);
  const cs = [];
  for (let i = 0; i < FW.n; i++) {
    const b = kinematic([[1.2, 0.1, 1, 0, -0.5, 0], [1.2, 0.45, 0.06, 0, -0.25, -0.5], [1.2, 0.45, 0.06, 0, -0.25, 0.5], [1.3, 0.08, 1.1, 0, 0.66, 0]]);
    b.position.copy(f.pointToWorldFrame(fwPos(i, 0)));
    b.quaternion.copy(f.quaternion);
    addPart(e, cabin(i), b);
    cs.push(b);
  }
  let a = null,
    w = 0;
  e.trig = null;
  e.use = (h) => {
    // Торкнувся кабінки — сідаєш, опори — вмикаєш чи вимикаєш.
    if (seated() === e || (h && h.part > 0)) return sitOn(e, h && h.part > 0 ? h.part : 1, 0, 0.15, 0);
    e.on = !e.on;
    toast(e.on ? 'Колесо крутиться. Торкнись кабінки, щоб сісти' : 'Колесо зупиняється');
  };
  e.tick = (dt) => {
    if (a === null) {
      const l = f.pointToLocalFrame(cs[0].position);
      a = Math.atan2(l.z, l.y + 0.65 - FW.h);
    }
    w += ((e.on ? 0.32 : 0) - w) * Math.min(1, dt * 0.8);
    a += w * dt;
    ring.rotation.x = a;
    cs.forEach((b, i) => drive(b, f, fwPos(i, a)));
    if (seated() === e) bump('ferris', dt);
  };
  return e;
}

/* Гральний кубик */

const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };

const FACES = [[1, [1, 0, 0]], [6, [-1, 0, 0]], [2, [0, 1, 0]], [5, [0, -1, 0]], [3, [0, 0, 1]], [4, [0, 0, -1]]];

const diceVis = () => {
  const g = group(block(0.8, 0.8, 0.8, col(0xf6f2ea, { roughness: 0.25 })));
  for (const [n, [x, y, z]] of FACES)
    for (const [u, v] of PIPS[n]) {
      const a = u * 0.22,
        b = v * 0.22,
        o = orb(0.075, n === 1 ? MT.red : MT.black, x ? x * 0.39 : a, y ? y * 0.39 : x ? a : b, z ? z * 0.39 : b);
      o.scale.set(x ? 0.3 : 1, y ? 0.3 : 1, z ? 0.3 : 1);
      g.add(o);
    }
  return g;
};

function dice(p) {
  const { e, b } = solid('Гральний кубик', p, 6, 0.42, diceVis(), [[0.8, 0.8, 0.8]]);
  let roll = 0;
  const face = () => FACES.map(([n, d]) => [b.vectorToWorldFrame(L3(...d)).y, n]).sort((x, y) => y[0] - x[0])[0][1];
  e.info = () => 'випало ' + face();
  e.trig = e.use = () => {
    roll = 0.6;
    b.wakeUp();
    b.velocity.set(rnd(4), 6 + Math.random() * 2, rnd(4));
    b.angularVelocity.set(rnd(26), rnd(26), rnd(26));
    snd('throw', { at: b.position, vol: 0.6 });
  };
  e.tick = (dt) => {
    if (!roll) return;
    if (roll > dt) return (roll -= dt);
    if (b.velocity.length() > 0.15 || b.angularVelocity.length() > 0.3) return;
    roll = 0;
    const n = face();
    snd(n === 6 ? 'win' : 'score', { at: b.position, vol: 0.6 });
    addScore(n);
    bump('dice');
    toast(n === 6 ? 'Шістка! +6' : 'Випало ' + n);
  };
  return e;
}

/* Бумеранг */

const boomVis = () => {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const m = block(0.16, 0.04, 0.62, col(0xd8822a, { roughness: 0.4 }), s * 0.2, 0, 0.18);
    m.rotation.y = s * 0.85;
    g.add(m);
    const t = block(0.17, 0.045, 0.1, col(0x2a5ad8), s * 0.37, 0, 0.34);
    t.rotation.y = s * 0.85;
    g.add(t);
  }
  return g;
};

function boomer(p) {
  const { e, b } = solid('Бумеранг', p, 1.5, 0.05, boomVis(), [[0.9, 0.06, 0.5, 0, 0, 0.18]]);
  let t = 0,
    dx = 0,
    dz = 0,
    from = null;
  e.use = () => {
    if (t > 0) return;
    const m = walk ? walk.b.position : cam.position;
    from = m;
    dx = -Math.sin(S.yaw);
    dz = -Math.cos(S.yaw);
    b.position.set(m.x + dx * 1.3, m.y + (walk ? 1 : 0), m.z + dz * 1.3);
    b.wakeUp();
    t = 3.2;
    snd('throw', { vol: 0.9 });
    toast('Бумеранг полетів і повернеться');
  };
  onHit(e, 4, (v, o) => {
    if (t <= 0 || !o.ent) return;
    if (o.ent.hurt) o.ent.hurt(3);
    addScore(1);
  });
  e.tick = (dt) => {
    if (t <= 0) return;
    t -= dt;
    const m = walk ? walk.b.position : cam.position,
      out = t > 1.7;
    let vx, vy, vz;
    if (out) {
      const k = (3.2 - t) * 0.9;
      vx = (dx * Math.cos(k) - dz * Math.sin(k) * 0.7) * 22;
      vz = (dz * Math.cos(k) + dx * Math.sin(k) * 0.7) * 22;
      vy = 1.5 - (3.2 - t);
    } else {
      const x = m.x - b.position.x,
        y = m.y + 0.8 - b.position.y,
        z = m.z - b.position.z,
        d = Math.hypot(x, y, z) || 1;
      vx = (x / d) * 20;
      vy = (y / d) * 20;
      vz = (z / d) * 20;
      if (d < 1.6) {
        t = 0;
        b.velocity.set(0, 0, 0);
        snd('grab', { vol: 0.7 });
        toast('Спіймав!');
        bump('boomer');
        return;
      }
    }
    const k = Math.min(1, dt * 9);
    b.velocity.x += (vx - b.velocity.x) * k;
    b.velocity.y += (vy - b.velocity.y) * k - world.gravity.y * dt;
    b.velocity.z += (vz - b.velocity.z) * k;
    b.angularVelocity.set(0, 24, 0);
  };
  return e;
}

/* Машина мильних бульбашок */

const bubVis = () => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 20), MT.cyan);
  r.position.set(0, 0.75, 0);
  return group(block(0.7, 0.45, 0.6, col(0xff8ac4, { roughness: 0.3 }), 0, 0.23, 0), tube(0.1, 0.16, 0.12, MT.white, 0, 0.5, 0), r);
};

const BUB = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.32, roughness: 0.02, metalness: 0.3, depthWrite: false });

function bubbler(p) {
  const { e, b, g } = solid('Бульбашкова машина', p, 14, 0.02, bubVis(), [[0.7, 0.5, 0.6, 0, 0.23, 0]], { on: true, saveOn: true, live: true });
  const bs = [];
  let t = 0,
    ct = 2;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Бульбашки підхоплюють легкі речі поруч' : 'Бульбашкову машину вимкнено');
  };
  const add = (r, hold) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), BUB);
    m.raycast = () => {};
    const o = b.pointToWorldFrame(L3(0, 0.8, 0));
    m.position.set(o.x, o.y, o.z);
    g.parent.add(m);
    bs.push({ m, t: hold ? 7 : 4 + Math.random() * 3, hold, vx: rnd(1.4), vz: rnd(1.4) });
  };
  const drop = (i) => {
    const q = bs[i].m.position;
    burst(q, 5, [0xdff4ff], { s: 0.04, v: 1.5, life: 0.4 });
    snd('pop', { at: q, vol: 0.35, rate: 1.7, gap: 90 });
    g.parent && g.parent.remove(bs[i].m);
    bs[i].m.geometry.dispose();
    bs.splice(i, 1);
  };
  e.onGone = () => {
    for (const x of bs) x.m.removeFromParent();
  };
  e.tick = (dt) => {
    t -= dt;
    ct -= dt;
    if (e.on && t <= 0 && bs.length < 26) {
      t = 0.35;
      add(0.12 + Math.random() * 0.22);
    }
    if (e.on && ct <= 0) {
      ct = 1.6;
      let x = null;
      bodiesFor((o, m, q) => {
        if (!x && q && q !== e && m <= 14 && q.parts.length === 1 && !q.bub && o.position.distanceTo(b.position) < 3.5 && o.position.y < b.position.y + 2) x = q;
      });
      if (x) {
        x.bub = true;
        add(Math.min(1.2, (x.parts[0].body.boundingRadius || 0.6) + 0.12), x);
      }
    }
    for (let i = bs.length - 1; i >= 0; i--) {
      const s = bs[i];
      s.t -= dt;
      if (s.hold) {
        const o = s.hold.parts[0].body;
        if (s.t <= 0 || s.hold.dead || s.hold.remote) {
          s.hold.bub = false;
          drop(i);
          continue;
        }
        o.wakeUp();
        o.velocity.y += (1.6 - o.velocity.y) * Math.min(1, dt * 4) - world.gravity.y * dt;
        o.velocity.x *= 1 - dt;
        o.velocity.z *= 1 - dt;
        s.m.position.copy(o.position);
      } else {
        s.m.position.x += (s.vx + Math.sin(s.t * 2 + i) * 0.3) * dt;
        s.m.position.y += 0.8 * dt;
        s.m.position.z += (s.vz + Math.cos(s.t * 2 + i) * 0.3) * dt;
        if (s.t <= 0) drop(i);
      }
    }
  };
  return e;
}

/* Конфеті-гармата */

const confVis = () => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.16, 0.9, 20, 1, true), col(0x8a3af0, { side: THREE.DoubleSide }));
  m.position.y = 0.6;
  const g = group(m, tube(0.36, 0.42, 0.18, MT.carbon, 0, 0.09, 0));
  for (let i = 0; i < 5; i++) g.add(orb(0.05, lum(FWC[i % FWC.length]), rnd(0.3), 1.02, rnd(0.3)));
  return g;
};

function confetti(p) {
  const { e, b } = solid('Конфеті-гармата', p, 12, 0.02, confVis(), [[0.7, 1.05, 0.7, 0, 0.5, 0]]);
  e.trig = e.use = () => {
    const o = b.pointToWorldFrame(L3(0, 1.1, 0)),
      u = b.vectorToWorldFrame(UP);
    for (let i = 0; i < 70; i++) puff(o.x, o.y, o.z, FWC[i % FWC.length], 0.06 + Math.random() * 0.04, 1.6 + Math.random(), u.y * (4 + Math.random() * 6), u.x * 6 + rnd(6), u.z * 6 + rnd(6));
    snd('pop', { at: o, vol: 1, rate: 0.6 });
    snd('cheer', { at: o, vol: 0.5, gap: 2500 });
    // Хто заглядав у дуло, той підлетить.
    bodiesFor((x) => {
      if (x === b) return;
      const l = b.pointToLocalFrame(x.position);
      if (Math.hypot(l.x, l.z) < 0.9 && l.y > 0.8 && l.y < 2.6) {
        x.velocity.vadd(u.scale(12), x.velocity);
        x.wakeUp();
      }
    });
  };
  return e;
}

/* Ігровий автомат */

const SYM = ['🍒', '🍋', '⭐', '💎', '💣', '🦆'];

const slotVis = () => {
  const s = screen(0.86, 0.36, 258);
  s.position.set(0, 1.35, 0.385);
  s.userData.draw((g, w, h) => text(g, w, h, '⭐ ⭐ ⭐', { bg: '#fff', fg: '#111', size: 0.6 }));
  const a = group(tube(0.03, 0.03, 0.55, MT.steel, 0, 0.27, 0, 8), orb(0.08, MT.red, 0, 0.56, 0));
  a.position.set(0.58, 1, 0.1);
  const g = group(block(1.1, 1.9, 0.75, col(0xc21f4a, { roughness: 0.3 }), 0, 0.95, 0), block(1, 0.3, 0.1, lum(0xffd21f), 0, 1.72, 0.36), block(0.8, 0.12, 0.3, MT.carbon, 0, 0.5, 0.42), s, a);
  g.userData = { s, a };
  return g;
};

function slots(p) {
  const e = mkEnt('Ігровий автомат'),
    b = fixed(p),
    g = slotVis();
  vbox(b, 1.1, 1.9, 0.8, 0, 0.95, 0);
  addPart(e, g, b);
  let t = 0,
    r = [2, 2, 2],
    d = 0;
  const show = () => g.userData.s.userData.draw((c, w, h) => text(c, w, h, r.map((i) => SYM[i]).join(' '), { bg: '#fff', fg: '#111', size: 0.6 }));
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 2.2;
    addScore(-1);
    snd('switchOn', { at: b.position, vol: 0.9 });
  };
  const win = () => {
    const [a, x, c] = r,
      o = b.pointToWorldFrame(L3(0, 0.5, 1.1)),
      f = b.vectorToWorldFrame(L3(0, 0, 1)),
      out = (id, n) => {
        for (let i = 0; i < n; i++) spawn(id, o.x + rnd(0.8), o.y + i * 0.3, o.z + rnd(0.8), f.x * 3 + rnd(1), 3, f.z * 3 + rnd(1));
      };
    bump('slots');
    if (a === x && x === c) {
      snd('win', { vol: 0.9 });
      burst(o, 40, FWC, { v: 4, up: 4 });
      addScore([30, 30, 50, 100, 0, 40][a]);
      [() => out('apple', 4), () => out('banana', 4), () => out('firework', 3), () => out('gift', 4), () => out('bomb', 3), () => out('duck', 6)][a]();
      return toast(a === 4 ? 'Три бомби! Тікай!' : 'Джекпот ' + SYM[a].repeat(3));
    }
    if (a === x || x === c || a === c) {
      out(any(['ball', 'duck', 'jelly', 'cone', 'gift', 'apple']), 1);
      addScore(3);
      snd('ok', { vol: 0.7 });
      return toast('Дві однакові: приз і +3');
    }
    snd('no', { vol: 0.5 });
    toast('Не пощастило. Смикни ще раз');
  };
  e.tick = (dt) => {
    g.userData.a.rotation.x += ((t > 1.7 ? 1.4 : 0) - g.userData.a.rotation.x) * Math.min(1, dt * 12);
    if (t <= 0) return;
    t -= dt;
    d -= dt;
    if (d <= 0) {
      d = 0.08;
      for (let i = 0; i < 3; i++) if (t > 1.3 - i * 0.55) r[i] = (Math.random() * SYM.length) | 0;
      show();
      snd('click', { at: b.position, vol: 0.35, gap: 60 });
    }
    if (t <= 0) win();
  };
  return e;
}

/* Арка з секундоміром */

const finVis = () => {
  const s = screen(3.4, 0.7, 380);
  s.position.set(0, 3.7, 0.16);
  const s2 = s.clone();
  s2.rotation.y = Math.PI;
  s2.position.z = -0.16;
  s.userData.draw((c, w, h) => text(c, w, h, 'СТАРТ'));
  const g = group(block(0.3, 4.1, 0.3, MT.white, -2.6, 2.05, 0), block(0.3, 4.1, 0.3, MT.white, 2.6, 2.05, 0), block(5.5, 0.9, 0.3, MT.carbon, 0, 3.7, 0), s, s2);
  for (let i = 0; i < 20; i++) g.add(block(0.26, 0.02, 0.26, i % 2 ? MT.white : MT.black, -2.47 + (i % 20) * 0.26, 0.02, 0.13), block(0.26, 0.02, 0.26, i % 2 ? MT.black : MT.white, -2.47 + (i % 20) * 0.26, 0.02, -0.13));
  g.userData.s = s;
  return g;
};

const sec = (t) => (t >= 60 ? ((t / 60) | 0) + ':' : '') + (t >= 60 && t % 60 < 10 ? '0' : '') + (t % 60).toFixed(1).replace('.', ',');

function finish(p) {
  const e = mkEnt('Арка з секундоміром', { keep: true, live: true }),
    b = fixed(p),
    g = finVis();
  for (const x of [-2.6, 2.6]) vbox(b, 0.3, 4.1, 0.3, x, 2.05, 0);
  vbox(b, 5.5, 0.9, 0.3, 0, 3.7, 0);
  addPart(e, g, b);
  let go = -1,
    rec = 0,
    side = 0,
    d = 0;
  const say = (t) => g.userData.s.userData.draw((c, w, h) => text(c, w, h, t));
  e.aux = () => [rec];
  e.setAux = (a) => (rec = a[0]);
  e.info = () => (rec ? 'рекорд кола ' + sec(rec) : 'рекорду ще немає');
  e.use = () => {
    go = -1;
    say('СТАРТ');
    toast('Проїдь крізь арку, щоб почати коло. ' + (rec ? 'Рекорд ' + sec(rec) : ''));
  };
  e.tick = (dt) => {
    if (go >= 0) {
      go += dt;
      d -= dt;
      if (d <= 0) {
        d = 0.1;
        say(sec(go));
      }
    }
    const q = S.ctl ? S.ctl.parts[0].body.position : walk ? walk.b.position : null;
    if (!q) return;
    const l = b.pointToLocalFrame(q),
      n = Math.sign(l.z) || 1;
    if (Math.abs(l.x) < 2.6 && l.y < 3.6 && l.y > -1 && side && n !== side && Math.abs(l.z) < 3) {
      if (go < 0) {
        go = 0;
        snd('beep', { vol: 0.8, rate: 1.5 });
        toast('Коло почалося!');
      } else if (go > 3) {
        const t = Math.round(go * 10) / 10,
          best = !rec || t < rec;
        if (best) rec = t;
        go = 0;
        bump('lap');
        snd(best ? 'win' : 'score', { vol: 0.8 });
        burst(L3(b.position.x, b.position.y + 3, b.position.z), 30, FWC, { v: 5 });
        toast('Коло ' + sec(t) + (best ? '. Рекорд!' : ' · рекорд ' + sec(rec)));
      }
    }
    side = n;
  };
  return e;
}

/* Барабани */

const DR = [[-0.75, 0.55, 0, 0.32, 1.5], [0, 0.5, 0.1, 0.42, 0.7], [0.75, 0.55, 0, 0.32, 1.15], [1.2, 1.05, -0.35, 0.36, 2.4]];

const drumsVis = () => {
  const g = new THREE.Group();
  g.userData.d = DR.map(([x, y, z, r], i) => {
    const m = i === 3 ? tube(r, r, 0.02, MT.copper, x, y, z, 28) : group(tube(r, r, 0.36, col(0xc2262f, { roughness: 0.25 }), 0, -0.18, 0, 28), tube(r * 0.97, r * 0.97, 0.03, MT.white, 0, 0.01, 0, 28));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  });
  g.add(tube(0.02, 0.02, 1.05, MT.metal, 1.2, 0.52, -0.35, 8));
  for (const x of [-0.75, 0.75]) g.add(tube(0.03, 0.03, 0.4, MT.metal, x, 0.1, 0, 8));
  return g;
};

const BEAT = [[1, 3], [3], [0, 3], [3], [1, 3], [1], [0, 3], [2]];

function drums(p) {
  const { e, b, g } = solid('Барабани', p, 30, 0.12, drumsVis(), [[2.4, 0.5, 0.8, 0.1, 0.12, 0]], { on: false, live: true, keep: true });
  const ht = DR.map(() => 0);
  let t = 0,
    i = 0,
    n = 0,
    key = 0,
    heard = -1;
  b.shapeOffsets[0].y = 0.13;
  const hit = (k, mine = true) => {
    ht[k] = 0.12;
    snd(k === 3 ? 'hitTin' : 'drum', { at: b.position, vol: k === 3 ? 0.5 : 0.9, rate: DR[k][4], gap: 0, pure: k !== 3 });
    if (mine) {
      n++;
      key = k;
      bump('note');
    }
  };
  e.aux = () => [n, key, e.on ? 1 : 0];
  e.setAux = (a) => {
    if (heard >= 0 && heard !== a[0] && DR[a[1]] && !e.on) hit(a[1], false);
    heard = n = a[0];
    e.on = !!a[2];
  };
  const near = (q) => {
    let k = 0,
      best = 9;
    DR.forEach(([x, , z], j) => {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < best) {
        best = d;
        k = j;
      }
    });
    return [k, best];
  };
  e.use = (h) => {
    const l = h && h.point ? b.pointToLocalFrame(L3(h.point.x, h.point.y, h.point.z)) : null;
    if (l && l.y > 0.35) return hit(near(l)[0]);
    e.on = !e.on;
    i = 0;
    toast(e.on ? 'Барабани грають самі. Торкайся зверху, щоб грати' : 'Барабани мовчать');
  };
  b.addEventListener('collide', (ev) => {
    if (e.remote || !ev.contact || Math.abs(ev.contact.getImpactVelocityAlongNormal()) < 1.2 || !(ev.body.mass > 0)) return;
    const l = b.pointToLocalFrame(ev.body.position);
    if (l.y > 0.4) later(() => hit(near(l)[0]));
  });
  e.tick = (dt) => {
    g.userData.d.forEach((m, k) => {
      ht[k] = Math.max(0, ht[k] - dt);
      m.position.y = DR[k][1] - ht[k] * 0.4;
    });
    if (!e.on) return;
    t -= dt;
    if (t > 0) return;
    t = 0.24;
    for (const k of BEAT[i++ % BEAT.length]) hit(k, false);
  };
  return e;
}

/* Дзвін */

const bellFrame = () => group(block(0.2, 3, 0.2, MT.woodb, -1.1, 1.5, 0), block(0.2, 3, 0.2, MT.woodb, 1.1, 1.5, 0), block(2.7, 0.22, 0.24, MT.woodb, 0, 3.05, 0), block(0.3, 0.12, 1.2, MT.woodb, -1.1, 0.06, 0), block(0.3, 0.12, 1.2, MT.woodb, 1.1, 0.06, 0));

const bellCup = () => {
  const m = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.55], [0.18, 0.53], [0.3, 0.4], [0.36, 0], [0.44, -0.3], [0.6, -0.5], [0.56, -0.52], [0.4, -0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 28), col(0xd8a02a, { roughness: 0.22, metalness: 0.75, side: THREE.DoubleSide }));
  return group(m, orb(0.12, MT.iron, 0, -0.5, 0), tube(0.03, 0.03, 0.5, MT.iron, 0, 0.75, 0, 8));
};

const bellVis = () => {
  const c = bellCup();
  c.position.y = 2;
  return group(bellFrame(), c);
};

function bell(p) {
  const e = mkEnt('Дзвін'),
    f = fixed(p);
  for (const x of [-1.1, 1.1]) vbox(f, 0.2, 3.1, 0.3, x, 1.55, 0);
  vbox(f, 2.7, 0.22, 0.24, 0, 3.05, 0);
  addPart(e, bellFrame(), f);
  const b = new CANNON.Body({ mass: 60, linearDamping: 0.1, angularDamping: 0.3 });
  vbox(b, 0.85, 1, 0.85);
  b.position.copy(f.pointToWorldFrame(L3(0, 2, 0)));
  b.quaternion.copy(f.quaternion);
  addPart(e, bellCup(), b);
  const c = new CANNON.PointToPointConstraint(f, L3(0, 2.95, 0), b, L3(0, 0.95, 0));
  c.collideConnected = false;
  world.addConstraint(c);
  e.cons.push(c);
  let echo = [],
    n = 0,
    heard = -1;
  const ring = (v, mine = true) => {
    const vol = Math.min(1.3, 0.4 + v * 0.12);
    for (const [k, l] of [[-19, 1], [-12, 0.5], [-7, 0.35], [-4, 0.25]]) note(b.position, k, vol * l);
    echo = [[0.5, 0.45], [1, 0.25], [1.6, 0.12]].map(([t, k]) => [t, vol * k]);
    if (mine) {
      n++;
      bump('bell');
      // Дзвін чути всім: живі озираються й зупиняються.
      bodiesFor((o, m, t) => t && t.hurt && o.position.distanceTo(b.position) < 18 && (t.stun = 2.5));
    }
  };
  e.live = true;
  e.aux = () => [n];
  e.setAux = (a) => {
    if (heard >= 0 && a[0] !== heard) ring(4, false);
    heard = n = a[0];
  };
  e.trig = e.use = () => {
    b.wakeUp();
    b.velocity.vadd(f.vectorToWorldFrame(L3(0, 0, any([-3, 3]))), b.velocity);
    ring(5);
  };
  b.addEventListener('collide', (ev) => {
    const v = ev.contact && !e.remote ? Math.abs(ev.contact.getImpactVelocityAlongNormal()) : 0;
    if (v > 1.5) later(() => ring(v));
  });
  e.tick = (dt) => {
    for (let i = echo.length - 1; i >= 0; i--)
      if ((echo[i][0] -= dt) <= 0) {
        note(b.position, -19, echo[i][1]);
        echo.splice(i, 1);
      }
  };
  return e;
}

/* Танцювальна доріжка-ксилофон */

const SCALE = [0, 2, 4, 5, 7, 9, 11, 12],
  XC = [0xff4a4a, 0xff8a2a, 0xffd21f, 0x6ad83a, 0x2ad8a0, 0x2a9aff, 0x6a5aff, 0xd85aff];

const xyVis = () => {
  const g = group(block(8.2, 0.06, 1.4, MT.carbon, 0, 0.03, 0));
  g.userData.k = XC.map((c, i) => {
    const m = block(0.92, 0.08, 1.2, lum(c), -3.5 + i, 0.08, 0);
    g.add(m);
    return m;
  });
  return g;
};

function xylo(p) {
  const e = mkEnt('Музична доріжка', { live: true }),
    b = fixed(p),
    g = xyVis(),
    on = SCALE.map(() => 0),
    was = SCALE.map(() => false);
  vbox(b, 8.2, 0.12, 1.4, 0, 0.06, 0);
  addPart(e, g, b);
  const play = (i) => {
    on[i] = 0.35;
    note(b.pointToWorldFrame(L3(-3.5 + i, 0.3, 0)), SCALE[i]);
    bump('note');
  };
  e.use = (h) => {
    if (!h || !h.point) return SCALE.forEach((_, i) => play(i));
    play(Math.max(0, Math.min(7, Math.round(b.pointToLocalFrame(L3(h.point.x, h.point.y, h.point.z)).x + 3.5))));
  };
  e.tick = (dt) => {
    const now = SCALE.map(() => false),
      see = (q, r) => {
        const l = b.pointToLocalFrame(q);
        if (Math.abs(l.z) > 0.8 || l.y < 0 || l.y > r + 0.3) return;
        const i = Math.round(l.x + 3.5);
        if (i >= 0 && i < 8) now[i] = true;
      };
    if (walk) see(walk.b.position, 0.4);
    bodiesFor((o, m, t) => t && see(o.position, Math.min(1.4, o.boundingRadius || 0.5)));
    now.forEach((v, i) => {
      if (v && !was[i]) play(i);
      was[i] = v;
      on[i] = Math.max(0, on[i] - dt);
      const m = g.userData.k[i];
      m.material.color.setHex(on[i] > 0 ? 0xffffff : XC[i]);
      m.position.y = on[i] > 0 ? 0.06 : 0.08;
    });
  };
  return e;
}

/* Нотний блок: грає від «Дії», кнопки, таймера чи датчика */

const NN = ['до', 'до♯', 'ре', 'ре♯', 'мі', 'фа', 'фа♯', 'соль', 'соль♯', 'ля', 'ля♯', 'сі', 'до²'];

const nbVis = () => {
  const s = screen(0.6, 0.6, 96);
  s.position.z = 0.411;
  s.userData.draw((g, w, h) => text(g, w, h, '♪', { bg: '#5a3018', fg: '#ffd08a', size: 0.8 }));
  const g = group(block(0.8, 0.8, 0.8, MT.plank), s);
  g.userData.s = s;
  return g;
};

function noteblk(p) {
  const { e, b, g } = solid('Нотний блок', p, 9, 0.41, nbVis(), [[0.8, 0.8, 0.8]], { keep: true, live: true });
  let k = 0,
    n = 0,
    heard = -1;
  const say = () => g.userData.s.userData.draw((c, w, h) => text(c, w, h, NN[k], { bg: '#5a3018', fg: '#ffd08a', size: 0.42 }));
  const play = () => {
    note(b.position, k);
    puff(b.position.x, b.position.y + 0.6, b.position.z, XC[k % 8], 0.1, 0.9, 1.4);
  };
  e.aux = () => [k, n];
  e.setAux = (a) => {
    if (NN[a[0]]) k = a[0];
    say();
    if (heard >= 0 && a[1] !== heard) play();
    heard = n = a[1] || 0;
  };
  e.info = () => NN[k];
  // Кнопка грає ноту, «Дія» ще й підвищує її.
  e.trig = () => {
    n++;
    play();
  };
  e.use = () => {
    k = (k + 1) % NN.length;
    say();
    e.trig();
    bump('note');
    toast('Нота ' + NN[k] + '. Кнопка чи таймер поруч грають її');
  };
  return e;
}

export const PLAY = [
  ['bumper', 'Бампер', bumpVis, bumper],
  ['golf', 'Лунка для гольфу', golfVis, golf],
  ['punchbag', 'Боксерська груша', pbVis, punchbag],
  ['swing', 'Гойдалка', swVis, swing],
  ['seesaw', 'Балансир', ssVis, seesaw],
  ['ferris', 'Колесо огляду', fwVis, ferris],
  ['dice', 'Гральний кубик', diceVis, dice],
  ['boomer', 'Бумеранг', boomVis, boomer],
  ['bubbler', 'Бульбашкова машина', bubVis, bubbler],
  ['confetti', 'Конфеті-гармата', confVis, confetti],
  ['slots', 'Ігровий автомат', slotVis, slots],
  ['finish', 'Арка з секундоміром', finVis, finish],
  ['drums', 'Барабани', drumsVis, drums],
  ['bell', 'Дзвін', bellVis, bell],
  ['xylo', 'Музична доріжка', xyVis, xylo],
  ['noteblk', 'Нотний блок', nbVis, noteblk],
];

export const PLAY_X = { gball };

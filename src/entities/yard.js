// Двір і будова: сходи, міст, паркан, труба, гірка, люк, мішок, світлофор, вказівник, прапор.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { setHome } from '../game/home.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { MI, world } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { addPart, bodiesFor, mesh, mkEnt } from './core.js';
import { block, fixed, tube, vbox } from './fun.js';
import { climbable } from './home.js';
import { L3, awake, burst, col, drive, ghost, group, kinematic, lum, onHit, orb, rnd, screen, solid, spawn, text, turn } from './kit.js';
import { addScore } from './sport.js';

// Похила дошка-опора: від точки (y0, z0) до (y1, z1).
function slab(b, w, y0, z0, y1, z1, t = 0.12) {
  const dy = y1 - y0,
    dz = z1 - z0,
    l = Math.hypot(dy, dz),
    a = Math.atan2(dy, -dz);
  b.addShape(new CANNON.Box(L3(w / 2, t / 2, l / 2)), L3(0, (y0 + y1) / 2 - (t / 2) * Math.cos(a), (z0 + z1) / 2 - (t / 2) * Math.sin(a)), turn(1, 0, 0, a));
}

function slabVis(w, y0, z0, y1, z1, t, m) {
  const l = Math.hypot(y1 - y0, z1 - z0),
    a = Math.atan2(y1 - y0, -(z1 - z0)),
    q = block(w, t, l, m, 0, (y0 + y1) / 2 - (t / 2) * Math.cos(a), (z0 + z1) / 2 - (t / 2) * Math.sin(a));
  q.rotation.x = a;
  return q;
}

/* Сходи */

const STEPS = 9;

const stairsVis = () => {
  const g = new THREE.Group();
  for (let i = 0; i < STEPS; i++) g.add(block(2, (i + 1) * 0.3, 0.42, MT.concrete, 0, (i + 1) * 0.15, -i * 0.42));
  return g;
};

function stairs(p) {
  const e = mkEnt('Сходи'),
    b = fixed(p),
    top = STEPS * 0.3;
  // Нога йде по схилу, а не чіпляється за кожну сходинку.
  slab(b, 2, 0, 0.62, top, -(STEPS - 1) * 0.42 + 0.21);
  vbox(b, 2, top, 0.42, 0, top / 2, -(STEPS - 1) * 0.42);
  for (let i = 2; i < STEPS - 1; i += 2) vbox(b, 1.98, i * 0.3 - 0.15, 0.84, 0, i * 0.15 - 0.075, -i * 0.42);
  addPart(e, stairsVis(), b);
  return e;
}

/* Підвісний міст */

const BR = { n: 11, w: 0.62, h: 1.5 };

const pier = () => {
  const g = group(block(2.2, BR.h, 1, MT.concrete, 0, BR.h / 2, 0), slabVis(2, 0, 3.4, BR.h, 0.45, 0.14, MT.plank));
  for (const x of [-0.95, 0.95]) g.add(block(0.16, 1.7, 0.16, MT.woodb, x, BR.h + 0.85, -0.3));
  return g;
};

const deck = () => block(1.8, 0.1, BR.w - 0.08, MT.plank);

const bridgeVis = () => {
  const g = new THREE.Group(),
    a = pier(),
    b = pier(),
    L = BR.n * BR.w + 1;
  b.position.z = -L;
  b.rotation.y = Math.PI;
  g.add(a, b);
  for (let i = 0; i < BR.n; i++) {
    const k = (i + 0.5) / BR.n,
      d = deck();
    d.position.set(0, BR.h - 0.05 - Math.sin(k * Math.PI) * 0.4, -0.5 - (i + 0.5) * BR.w);
    g.add(d);
  }
  return g;
};

function bridge(p) {
  const e = mkEnt('Підвісний міст'),
    L = BR.n * BR.w + 1,
    A = fixed(p),
    q = A.quaternion,
    piers = [A, new CANNON.Body({ mass: 0 })];
  piers[1].position.copy(A.pointToWorldFrame(L3(0, 0, -L)));
  piers[1].quaternion.copy(q.mult(turn(0, 1, 0, Math.PI)));
  for (const b of piers) {
    vbox(b, 2.2, BR.h, 1, 0, BR.h / 2, 0);
    slab(b, 2, 0, 3.4, BR.h, 0.45);
    addPart(e, pier(), b);
  }
  let last = A,
    lz = -0.5;
  const link = (a, pa, b, pb) => {
    for (const x of [-0.8, 0.8]) {
      const c = new CANNON.PointToPointConstraint(a, L3(x, pa.y, pa.z), b, L3(pb.f ? -x : x, pb.y, pb.z));
      c.collideConnected = false;
      world.addConstraint(c);
      e.cons.push(c);
    }
  };
  for (let i = 0; i < BR.n; i++) {
    const b = new CANNON.Body({ mass: 14, linearDamping: 0.25, angularDamping: 0.6 });
    vbox(b, 1.8, 0.1, BR.w - 0.04);
    b.position.copy(A.pointToWorldFrame(L3(0, BR.h - 0.05, -0.5 - (i + 0.5) * BR.w)));
    b.quaternion.copy(q);
    addPart(e, deck(), b);
    link(last, last === A ? { y: BR.h - 0.05, z: lz } : { y: 0, z: -BR.w / 2 }, b, { y: 0, z: BR.w / 2 });
    last = b;
  }
  link(last, { y: 0, z: -BR.w / 2 }, piers[1], { y: BR.h - 0.05, z: -0.5, f: 1 });
  e.use = () => {
    for (const x of e.parts.slice(2)) {
      x.body.wakeUp();
      x.body.velocity.y += rnd(6);
    }
    toast('Міст гойдається!');
  };
  return e;
}

/* Паркан: ламається від сильного удару */

const fenceVis = () => {
  const g = group(block(2.6, 0.12, 0.05, MT.plank, 0, 0.35, 0.04), block(2.6, 0.12, 0.05, MT.plank, 0, 0.95, 0.04));
  for (let i = 0; i < 9; i++) {
    const x = -1.2 + i * 0.3;
    g.add(block(0.2, 1.2, 0.05, col(0xf0ece0), x, 0.62, 0));
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 4), col(0xf0ece0));
    t.rotation.y = Math.PI / 4;
    t.scale.z = 0.3;
    t.position.set(x, 1.31, 0);
    g.add(t);
  }
  return g;
};

function fence(p) {
  const e = mkEnt('Паркан'),
    b = fixed(p);
  vbox(b, 2.6, 1.35, 0.12, 0, 0.67, 0);
  addPart(e, fenceVis(), b);
  const crash = (v = 3) => {
    if (e.gone) return;
    e.quiet = e.gone = true;
    snd('hitPlank', { at: b.position, vol: 1 });
    for (let i = 0; i < 5; i++) {
      const o = b.pointToWorldFrame(L3(-1.1 + i * 0.55, 0.7, 0));
      spawn('slat', o.x, o.y - 0.6, o.z, rnd(v), 2 + Math.random() * 2, rnd(v));
    }
  };
  onHit(e, 7, (v) => crash(v));
  e.hurt = (n) => n > 2 && crash(6);
  e.use = () => toast('Паркан витримує поштовх, але не машину');
  return e;
}

const slatVis = () => block(0.2, 1.2, 0.05, col(0xf0ece0));

const slat = (p) => solid('Штахета', p, 2, 0.6, slatVis(), [[0.2, 1.2, 0.05]]).e;

/* Повітряна труба: всмоктує з одного кінця, вистрілює з другого */

const PL = 5;

const pipeVis = () => {
  const m = col(0x9fe0ff, { transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide }),
    t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, PL, 24, 1, true), m),
    g = group(t);
  t.rotation.x = Math.PI / 2;
  t.position.y = 1.15;
  g.userData.r = [];
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.07, 8, 28), i ? lum(0x2a8ad8) : col(0xff7a1a));
    r.position.set(0, 1.15, PL / 2 - (i * PL) / 4);
    g.add(r);
    g.userData.r.push(r);
  }
  for (const z of [-1.8, 1.8]) g.add(block(1.5, 0.2, 0.3, MT.carbon, 0, 0.1, z));
  return g;
};

function pipe(p) {
  const e = mkEnt('Повітряна труба', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = pipeVis();
  // Стінки з шести граней, усередині порожньо.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.addShape(new CANNON.Box(L3(0.44, 0.05, PL / 2)), L3(Math.sin(a) * 1.08, 1.15 + Math.cos(a) * 1.08, 0), turn(0, 0, 1, -a));
  }
  addPart(e, g, b);
  let t = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Труба тягне повітря' : 'Трубу вимкнено');
  };
  e.tick = (dt) => {
    t += dt;
    g.userData.r.forEach((r, i) => i && r.material.color.setHex(e.on && ((t * 8) | 0) % 4 === i - 1 ? 0xffffff : 0x2a8ad8));
    if (!e.on) return;
    const d = b.vectorToWorldFrame(L3(0, 0, -1));
    bodiesFor((o, m, x) => {
      const l = b.pointToLocalFrame(o.position),
        r = Math.hypot(l.x, l.y - 1.15);
      if (l.z > PL / 2 + 2.2 || l.z < -PL / 2 - 0.3) return;
      const inside = Math.abs(l.z) < PL / 2;
      if (r > (inside ? 1.05 : 1.6)) return;
      const v = o.velocity,
        k = Math.min(1, dt * (inside ? 7 : 2.5)),
        c = b.vectorToWorldFrame(L3(-l.x * 4, (1.15 - l.y - (x ? 0 : 0.4)) * 4, 0)),
        s = inside ? 22 : 7;
      v.x += (d.x * s + c.x - v.x) * k;
      v.y += (d.y * s + c.y - v.y) * k + (inside ? -world.gravity.y * dt : 0);
      v.z += (d.z * s + c.z - v.z) * k;
      if (x) o.wakeUp();
      else {
        walk.gT = 0;
        walk.slip = 0.2;
      }
      snd('portalShot', { at: b.position, vol: 0.4, gap: 900 });
    });
    if (Math.random() < 0.3) {
      const o = b.pointToWorldFrame(L3(rnd(1.4), 1.15 + rnd(1.4), PL / 2 + 1));
      puff(o.x, o.y, o.z, 0xdff4ff, 0.05, 0.4, 0, d.x * 14, d.z * 14);
    }
  };
  return e;
}

/* Гірка */

const slideVis = () => {
  const m = col(0xffc21f, { roughness: 0.2 }),
    r = col(0xe0402a),
    g = group(slabVis(1.3, 3, 1, 0.45, -3.6, 0.1, m), slabVis(1.3, 0.45, -3.6, 0.35, -4.8, 0.1, m), block(1.5, 0.12, 1.3, r, 0, 2.95, 1.6));
  for (const x of [-0.7, 0.7]) {
    g.add(slabVis(0.1, 3.3, 1, 0.75, -3.6, 0.34, r).translateX(x), slabVis(0.1, 0.75, -3.6, 0.65, -4.8, 0.34, r).translateX(x), block(0.1, 3.9, 0.1, MT.metal, x, 1.95, 2.2), block(0.1, 3, 0.1, MT.metal, x, 1.5, 1), block(0.1, 0.1, 1.3, MT.metal, x, 3.85, 1.6));
  }
  for (let i = 1; i < 8; i++) g.add(block(1.3, 0.06, 0.08, MT.metal, 0, i * 0.4, 2.2));
  return g;
};

function slide(p) {
  const e = mkEnt('Гірка', { live: true }),
    b = fixed(p);
  b.material = MI;
  b.ice = true;
  slab(b, 1.3, 3, 1, 0.45, -3.6);
  slab(b, 1.3, 0.45, -3.6, 0.35, -4.8);
  for (const x of [-0.7, 0.7]) {
    b.addShape(new CANNON.Box(L3(0.05, 0.2, 2.62)), L3(x, 1.9, -1.3), turn(1, 0, 0, Math.atan2(2.55, -4.6) + Math.PI));
    vbox(b, 0.1, 0.9, 1.3, x, 3.4, 1.6);
  }
  vbox(b, 1.5, 0.12, 1.3, 0, 2.95, 1.6);
  vbox(b, 1.3, 2.8, 0.1, 0, 1.4, 2.2);
  addPart(e, slideVis(), b);
  e.use = () => toast('Залізь драбинкою ззаду і з’їжджай');
  e.tick = (dt) => {
    climbable(b, -0.65, 0.65, 3, 2.2, dt);
    if (!walk) return;
    const l = b.pointToLocalFrame(walk.b.position);
    if (Math.abs(l.x) > 0.7 || l.z > 0.9 || l.z < -4.9 || l.y > 4.2) return;
    // По жолобу гравця несе вниз.
    const d = b.vectorToWorldFrame(L3(0, 0, -1));
    walk.slip = 0.15;
    if (walk.b.velocity.dot(d) < 13) walk.b.velocity.vadd(d.scale(12 * dt), walk.b.velocity);
  };
  return e;
}

/* Люк */

const HT = 2.6;

const hatchBase = () => {
  const g = new THREE.Group();
  for (const x of [-1.35, 1.35]) g.add(block(0.5, 0.2, 3.2, MT.concrete, x, HT, 0));
  for (const z of [-1.35, 1.35]) g.add(block(2.2, 0.2, 0.5, MT.concrete, 0, HT, z));
  for (const x of [-1.45, 1.45]) for (const z of [-1.45, 1.45]) g.add(block(0.2, HT, 0.2, MT.metal, x, HT / 2, z));
  return g;
};

const leaf = () => group(block(1.08, 0.12, 2.16, MT.hazard));

const hatchVis = () => {
  const g = hatchBase();
  for (const s of [-1, 1]) {
    const l = leaf();
    l.position.set(s * 0.55, HT + 0.02, 0);
    g.add(l);
  }
  return g;
};

function hatch(p) {
  const e = mkEnt('Люк', { on: false, saveOn: true }),
    f = fixed(p);
  for (const x of [-1.35, 1.35]) vbox(f, 0.5, 0.2, 3.2, x, HT, 0);
  for (const z of [-1.35, 1.35]) vbox(f, 2.2, 0.2, 0.5, 0, HT, z);
  for (const x of [-1.45, 1.45]) for (const z of [-1.45, 1.45]) vbox(f, 0.2, HT, 0.2, x, HT / 2, z);
  addPart(e, hatchBase(), f);
  const ls = [-1, 1].map((s) => {
    const b = kinematic([[1.08, 0.12, 2.16]]);
    b.position.copy(f.pointToWorldFrame(L3(s * 0.55, HT + 0.02, 0)));
    b.quaternion.copy(f.quaternion);
    addPart(e, leaf(), b);
    return b;
  });
  let a = 0;
  e.info = () => (e.on ? 'відкрито' : 'закрито');
  e.use = () => {
    e.on = !e.on;
    snd(e.on ? 'doorOpen' : 'doorClose', { at: f.position, vol: 0.9 });
    if (e.on) awake(f.pointToWorldFrame(L3(0, HT, 0)), 3);
    toast(e.on ? 'Люк відкрито!' : 'Люк зачинено');
  };
  e.tick = (dt) => {
    if (e.on && a < 0.05) awake(f.pointToWorldFrame(L3(0, HT, 0)), 3);
    a += Math.sign((e.on ? 1.5 : 0) - a) * Math.min(Math.abs((e.on ? 1.5 : 0) - a), dt * (e.on ? 9 : 2.5));
    ls.forEach((b, i) => {
      const s = i ? 1 : -1;
      drive(b, f, L3(s * (1.1 - Math.cos(a) * 0.55), HT + 0.02 - Math.sin(a) * 0.55, 0), turn(0, 0, 1, s * a));
    });
  };
  return e;
}

/* Мішок з піском: гасить удари */

const bagVis = () => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.55, 6, 14), col(0xb59a68, { roughness: 1 }));
  m.rotation.z = Math.PI / 2;
  m.scale.set(0.75, 1, 1.15);
  return group(m, block(0.03, 0.2, 0.3, col(0x8a7448), 0.46, 0, 0), block(0.03, 0.2, 0.3, col(0x8a7448), -0.46, 0, 0));
};

function sandbag(p) {
  const { e, b } = solid('Мішок з піском', p, 45, 0.18, bagVis(), [[1, 0.35, 0.54]]);
  b.linearDamping = 0.35;
  b.angularDamping = 0.7;
  onHit(e, 5, (v, o) => {
    if (o.mass > 0 && o.mass < 30) o.velocity.scale(0.15, o.velocity);
    burst(b.position, 7, [0xd8c08a], { s: 0.07, v: 1.5 });
    snd('hitSoft', { at: b.position, vol: 0.8, rate: 0.7 });
  });
  e.use = () => toast('Мішок гасить кулі, ядра й удари. Складай із них укриття');
  return e;
}

/* Світлофор */

const LIGHT = [[0xff2a2a, 5], [0xffc21f, 1.2], [0x2aff5a, 6], [0xffc21f, 1.2]];

const tlVis = () => {
  const g = group(tube(0.07, 0.09, 3, MT.carbon, 0, 1.5, 0), block(0.42, 1.15, 0.3, MT.carbon, 0, 3.4, 0)),
    ls = [0, 1, 2].map((i) => orb(0.14, lum([0xff2a2a, 0x3a3010, 0x103a18][i]), 0, 3.75 - i * 0.35, 0.12));
  g.add(...ls);
  g.userData.ls = ls;
  return g;
};

function tlight(p) {
  const e = mkEnt('Світлофор', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = tlVis();
  vbox(b, 0.2, 4, 0.2, 0, 2, 0);
  addPart(e, g, b);
  let k = 0,
    t = LIGHT[0][1],
    fine = 0,
    side = 0;
  e.aux = () => [k];
  e.setAux = (a) => {
    if (LIGHT[a[0]] && a[0] !== k) {
      k = a[0];
      t = LIGHT[k][1];
    }
  };
  e.info = () => (e.on ? ['червоне', 'жовте', 'зелене', 'жовте'][k] : 'вимкнено');
  e.use = () => {
    k = k === 2 ? 0 : 2;
    t = LIGHT[k][1];
    snd('click', { at: b.position, vol: 0.8 });
    toast('Світлофор: ' + e.info());
  };
  e.tick = (dt) => {
    t -= dt;
    fine -= dt;
    if (t <= 0) {
      k = (k + 1) % 4;
      t = LIGHT[k][1];
    }
    const lit = [0, 1, 2, 1][k];
    g.userData.ls.forEach((l, i) => l.material.color.setHex(e.on && i === lit ? LIGHT[i][0] : [0x3a1010, 0x3a3010, 0x103a18][i]));
    // Хто проїхав лінію на червоне, той порушник.
    const c = S.ctl && S.ctl.parts[0].body;
    if (!c) return (side = 0);
    const l = b.pointToLocalFrame(c.position);
    if (Math.abs(l.x) > 9 || Math.abs(l.y) > 5) return (side = 0);
    const n = Math.sign(l.z);
    if (side && n !== side && Math.abs(l.z) < 3 && fine <= 0 && e.on) {
      fine = 3;
      if (k === 0) {
        addScore(-5);
        snd('no', { vol: 0.8 });
        toast('Проїзд на червоне! Штраф 5 очок');
      } else if (k === 2) {
        addScore(1);
        bump('green');
      }
    }
    side = n;
  };
  return e;
}

/* Вказівник */

const SIGNS = ['СТАРТ', 'ФІНІШ', 'НЕБЕЗПЕЧНО!', 'Мій дім', 'Не підривати', 'Секретна база', 'Парковка', 'Зомбі далі', 'Тут був я', 'Кафе «Качка»', 'STOP', 'Вхід', 'Вихід', 'Скарб тут'];

const signVis = () => {
  const s = screen(1.9, 0.7, 380, false);
  s.position.set(0, 1.75, 0.045);
  s.userData.draw((g, w, h) => text(g, w, h, SIGNS[0], { bg: '#c79a5a', fg: '#3a2410' }));
  const g = group(block(2, 0.8, 0.08, MT.plank, 0, 1.75, 0), block(0.12, 1.5, 0.12, MT.woodb, 0, 0.7, -0.04), s);
  g.userData.s = s;
  return g;
};

function sign(p) {
  const e = mkEnt('Вказівник', { keep: true }),
    b = fixed(p),
    g = signVis();
  vbox(b, 2, 0.8, 0.1, 0, 1.75, 0);
  vbox(b, 0.12, 1.4, 0.12, 0, 0.7, 0);
  addPart(e, g, b);
  let k = 0;
  e.aux = () => [k];
  e.setAux = (a) => {
    if (!SIGNS[a[0]] || a[0] === k) return;
    k = a[0];
    g.userData.s.userData.draw((c, w, h) => text(c, w, h, SIGNS[k], { bg: '#c79a5a', fg: '#3a2410' }));
  };
  e.info = () => SIGNS[k];
  e.use = () => {
    e.setAux([(k + 1) % SIGNS.length]);
    toast('Напис: ' + SIGNS[k]);
  };
  return e;
}

/* Прапор: точка повернення */

const flagVis = () => {
  const geo = new THREE.PlaneGeometry(1.5, 0.95, 12, 4).translate(0.75, 0, 0),
    c = [];
  for (let i = 0; i < geo.attributes.position.count; i++) c.push(...new THREE.Color(geo.attributes.position.getY(i) >= 0 ? 0x2a6fe0 : 0xffd21f).toArray());
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const f = mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
  f.position.set(0.04, 3.4, 0);
  const g = group(tube(0.04, 0.05, 4, MT.steel, 0, 2, 0), orb(0.08, MT.copper, 0, 4.03, 0), tube(0.3, 0.36, 0.14, MT.concrete, 0, 0.07, 0), f);
  g.userData.f = f;
  return g;
};

function flag(p) {
  const e = mkEnt('Прапор', { live: true }),
    b = fixed(p),
    g = flagVis(),
    a = g.userData.f.geometry.attributes.position;
  vbox(b, 0.12, 4, 0.12, 0, 2, 0);
  addPart(e, g, b);
  let t = 0;
  e.use = () => {
    setHome(b.position.x + Math.sin(S.yaw) * 1.5, b.position.y, b.position.z + Math.cos(S.yaw) * 1.5);
    snd('full', { vol: 0.7 });
    burst(L3(b.position.x, b.position.y + 3, b.position.z), 14, [0x2a6fe0, 0xffd21f], { v: 2 });
    toast('Точку повернення збережено: клавіша Home або Вміння → Додому');
  };
  e.tick = (dt) => {
    const w = SET.wind || 0;
    t += dt * (3 + w * 0.6);
    g.userData.f.rotation.y = Math.sin(t * 0.13) * 0.2;
    for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(t * 2 - a.getX(i) * 4.5) * 0.1 * a.getX(i) * (1 + w * 0.06));
    a.needsUpdate = true;
    g.userData.f.geometry.computeVertexNormals();
  };
  return e;
}

export const YARD = [
  ['stairs', 'Сходи', stairsVis, stairs],
  ['bridge', 'Підвісний міст', bridgeVis, bridge],
  ['fence', 'Паркан', fenceVis, fence],
  ['pipe', 'Повітряна труба', pipeVis, pipe],
  ['slide', 'Гірка', slideVis, slide],
  ['hatch', 'Люк', hatchVis, hatch],
  ['sandbag', 'Мішок з піском', bagVis, sandbag],
  ['tlight', 'Світлофор', tlVis, tlight],
  ['sign', 'Вказівник', signVis, sign],
  ['flag', 'Прапор', flagVis, flag],
];

export const YARD_X = { slat };

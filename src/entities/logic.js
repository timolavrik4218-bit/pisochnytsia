// Механізми: важіль, таймер, датчик, поршень, поворотний стіл, шипи, пилка, морозильник, стрибкова плита,
// ваги, поливалка, громовідвід, копіювальний апарат, фарбувальна арка.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { world } from '../physics/world.js';
import { bolt } from '../render/bolt.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { addPart, bodiesFor, ents, hist, maxEnts, mkEnt } from './core.js';
import { cloneEnt } from './clone.js';
import { FWC } from './explosives.js';
import { block, fixed, orb, tube, vbox } from './fun.js';
import { L3, awake, breathe, burst, chill, col, douse, drive, ghost, group, kinematic, later, lum, rnd, screen, spawn, text, turn } from './kit.js';
import { command } from './machines.js';
import { PAL, applyPaint } from './modifiers.js';

/* Важіль: вмикає й вимикає, а не перемикає */

const leverVis = () => {
  const a = group(tube(0.04, 0.04, 0.7, MT.steel, 0, 0.35, 0, 10), orb(0.1, MT.red, 0, 0.72, 0)),
    l = lum(0x5a1010),
    g = group(block(0.5, 0.7, 0.4, MT.carbon, 0, 0.35, 0), block(0.3, 0.04, 0.3, MT.hazard, 0, 0.71, 0), block(0.1, 0.1, 0.02, l, 0, 0.5, 0.21), a);
  a.position.y = 0.7;
  a.rotation.x = 0.7;
  g.userData = { a, l };
  return g;
};

function lever(p) {
  const e = mkEnt('Важіль', { ctlr: true, on: false, saveOn: true, live: true }),
    b = fixed(p),
    g = leverVis();
  vbox(b, 0.5, 1.2, 0.4, 0, 0.6, 0);
  addPart(e, g, b);
  e.info = () => (e.on ? 'увімкнено' : 'вимкнено');
  e.use = () => {
    e.on = !e.on;
    const n = command(b.position, e.on);
    snd(e.on ? 'switchOn' : 'switchOff', { at: b.position, vol: 1, rate: 0.7 });
    toast((e.on ? 'Увімкнено' : 'Вимкнено') + ' приладів: ' + n);
    if (n) bump('button');
  };
  e.tick = (dt) => {
    const u = g.userData;
    u.a.rotation.x += ((e.on ? -0.7 : 0.7) - u.a.rotation.x) * Math.min(1, dt * 14);
    u.l.color.setHex(e.on ? 0x3aff6a : 0x5a1010);
  };
  return e;
}

/* Таймер: сам натискає кнопку знову й знову */

const PER = [0.25, 0.5, 1, 2, 4, 8, 16];

const timerVis = () => {
  const s = screen(0.62, 0.34, 124);
  s.position.set(0, 0.62, 0.205);
  s.userData.draw((g, w, h) => text(g, w, h, '1 с', { fg: '#5aff8a' }));
  const l = orb(0.07, lum(0xffc21f), 0, 0.96, 0),
    g = group(block(0.8, 0.9, 0.4, MT.carbon, 0, 0.45, 0), block(0.84, 0.06, 0.44, MT.hazard, 0, 0.12, 0), l, s);
  g.userData = { s, l };
  return g;
};

function timer(p) {
  const e = mkEnt('Таймер', { ctlr: true, keep: true, live: true }),
    b = fixed(p),
    g = timerVis();
  vbox(b, 0.8, 0.95, 0.4, 0, 0.47, 0);
  addPart(e, g, b);
  let k = 2,
    t = 0,
    fl = 0;
  const say = () => g.userData.s.userData.draw((c, w, h) => text(c, w, h, k < 0 ? 'стоп' : PER[k].toString().replace('.', ',') + ' с', { fg: k < 0 ? '#ff6a5a' : '#5aff8a' }));
  e.aux = () => [k];
  e.setAux = (a) => {
    k = a[0] < 0 || a[0] in PER ? a[0] : 2;
    say();
  };
  e.info = () => (k < 0 ? 'стоїть' : 'кожні ' + PER[k] + ' с');
  e.use = () => {
    if (++k >= PER.length) k = -1;
    t = 0;
    say();
    snd('click', { at: b.position, vol: 0.8 });
    toast('Таймер ' + e.info() + ' перемикає прилади в межах 12 м');
  };
  e.tick = (dt) => {
    fl = Math.max(0, fl - dt);
    g.userData.l.material.color.setHex(fl > 0 ? 0xffffff : 0x8a6a10);
    if (k < 0) return;
    t += dt;
    if (t < PER[k]) return;
    t = 0;
    fl = 0.1;
    if (e.remote) return;
    later(() => !e.dead && command(b.position));
    snd('click', { at: b.position, vol: 0.25, far: 25 });
  };
  return e;
}

/* Датчик руху з лазерним променем */

const LEN = 6;

const sensVis = () => {
  const m = lum(0xff2a2a, { transparent: true, opacity: 0.75 }),
    l = block(0.03, 0.03, LEN, m, 0, 0.7, -LEN / 2 - 0.1),
    g = group(tube(0.07, 0.1, 0.9, MT.metal, 0, 0.45, 0), block(0.28, 0.24, 0.24, MT.carbon, 0, 0.7, 0), l, block(0.2, 0.9, 0.12, MT.carbon, 0, 0.45, -LEN - 0.15), block(0.12, 0.12, 0.02, MT.white, 0, 0.7, -LEN - 0.08));
  l.castShadow = false;
  g.userData.m = m;
  return g;
};

function sensor(p) {
  const e = mkEnt('Датчик руху', { ctlr: true, live: true }),
    b = fixed(p),
    g = sensVis();
  vbox(b, 0.28, 0.85, 0.24, 0, 0.42, 0);
  vbox(b, 0.2, 0.9, 0.12, 0, 0.45, -LEN - 0.15);
  addPart(e, g, b);
  let was = false,
    n = 0,
    ck = 0;
  e.info = () => 'спрацював: ' + n;
  e.use = () => toast('Перетни промінь, і датчик увімкне прилади в межах 12 м. Вийдеш — вимкне');
  e.tick = (dt) => {
    ck -= dt;
    if (ck > 0) return;
    ck = 0.05;
    let hit = false;
    const see = (q, r) => {
      const l = b.pointToLocalFrame(q);
      if (l.z < 0 && l.z > -LEN - 0.1 && Math.abs(l.x) < r && Math.abs(l.y - 0.7) < r + 0.15) hit = true;
    };
    if (walk) {
      const q = walk.b.position;
      see(q, 0.45);
      see(L3(q.x, q.y + 0.7, q.z), 0.45);
    }
    bodiesFor((o, m, t) => t && t !== e && see(o.position, Math.min(1.2, (o.boundingRadius || 0.5) * 0.75)));
    if (hit === was) return;
    was = hit;
    g.userData.m.color.setHex(hit ? 0x3aff6a : 0xff2a2a);
    if (e.remote) return;
    if (hit) {
      n++;
      snd('beep', { at: b.position, vol: 0.6 });
    }
    later(() => !e.dead && command(b.position, hit));
  };
  return e;
}

/* Поршень */

const pistBox = () => group(block(1.2, 1.2, 1.2, MT.metal, 0, 0.62, 0), block(1.24, 0.2, 1.24, MT.hazard, 0, 0.2, 0));

const pistHead = () => {
  const r = tube(0.14, 0.14, 1.9, MT.steel, 0, 0, 1);
  r.rotation.x = Math.PI / 2;
  return group(block(1.15, 1.1, 0.2, MT.plank), r);
};

const pistVis = () => {
  const h = pistHead();
  h.position.set(0, 0.66, -0.75);
  return group(pistBox(), h);
};

function piston(p) {
  const e = mkEnt('Поршень', { on: false, saveOn: true }),
    f = fixed(p);
  vbox(f, 1.2, 1.2, 1.2, 0, 0.62, 0);
  addPart(e, pistBox(), f);
  const b = kinematic([[1.15, 1.1, 0.2]]);
  b.position.copy(f.pointToWorldFrame(L3(0, 0.66, -0.75)));
  b.quaternion.copy(f.quaternion);
  addPart(e, pistHead(), b);
  let x = 0,
    was = false;
  e.info = () => (e.on ? 'висунуто' : 'сховано');
  e.use = () => (e.on = !e.on);
  e.tick = (dt) => {
    if (was !== e.on) {
      was = e.on;
      awake(f.position, 3.5);
      snd('push', { at: f.position, vol: 0.7, rate: e.on ? 1.3 : 0.9 });
    }
    const v = e.on ? 11 : -3;
    x = Math.max(0, Math.min(1.75, x + v * dt));
    drive(b, f, L3(0, 0.66, -0.75 - x));
    if (!e.on || x >= 1.75) return;
    // Швидкий хід підкидає те, що перед ним.
    bodiesFor((o, m) => {
      const l = f.pointToLocalFrame(o.position);
      if (Math.abs(l.x) > 0.9 || l.y > 1.6 || l.y < -0.4 || l.z > -0.7 || l.z < -1.4 - x - (o.boundingRadius || 0.5) * 0.6) return;
      const d = f.vectorToWorldFrame(L3(0, 0, -1)),
        s = 11 * Math.min(1, 160 / m) - o.velocity.dot(d);
      if (s > 0) o.velocity.vadd(d.scale(s), o.velocity);
      if (walk && o === walk.b) walk.slip = 0.3;
      else o.wakeUp();
    });
  };
  return e;
}

/* Поворотний стіл */

const TR = 2.6;

const ttVis = () => {
  const g = group(tube(TR, TR, 0.2, MT.carbon, 0, 0, 0, 36), tube(TR - 0.1, TR - 0.1, 0.02, MT.metal, 0, 0.11, 0, 36));
  for (let i = 0; i < 4; i++) {
    const a = block(0.3, 0.02, 1.6, MT.hazard, 0, 0.125, 0);
    a.position.set(Math.sin((i * Math.PI) / 2) * 1.5, 0.125, Math.cos((i * Math.PI) / 2) * 1.5);
    a.rotation.y = (i * Math.PI) / 2;
    g.add(a);
  }
  return g;
};

const TS = [0.5, 1.5, -0.5, -1.5];

function turntable(p) {
  const e = mkEnt('Поворотний стіл', { on: true, saveOn: true, keep: true }),
    b = fixed(p, 0.11);
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  b.addShape(new CANNON.Cylinder(TR, TR, 0.2, 24), L3(0, 0, 0), turn(1, 0, 0, Math.PI / 2));
  addPart(e, ttVis(), b);
  let k = 0,
    w = 0;
  e.aux = () => [k];
  e.setAux = (a) => (k = a[0] in TS ? a[0] : 0);
  e.use = () => {
    if (!e.on) {
      e.on = true;
      k = 0;
    } else if (++k >= TS.length) {
      k = 0;
      e.on = false;
    }
    toast('Стіл: ' + (e.on ? ['повільно ліворуч', 'швидко ліворуч', 'повільно праворуч', 'швидко праворуч'][k] : 'стоїть'));
  };
  e.tick = (dt) => {
    w += ((e.on ? TS[k] : 0) - w) * Math.min(1, dt * 2);
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, w, 0);
    if (Math.abs(w) < 0.02) return;
    bodiesFor((o, m, t) => {
      const x = o.position.x - b.position.x,
        z = o.position.z - b.position.z,
        y = o.position.y - b.position.y;
      if (Math.hypot(x, z) > TR || y < 0 || y > 2.4) return;
      if (!t) {
        o.position.x += z * w * dt;
        o.position.z -= x * w * dt;
        S.yaw += w * dt;
        return;
      }
      if (y > (o.boundingRadius || 0.7) + 0.4) return;
      const q = Math.min(1, dt * 8);
      o.velocity.x += (z * w - o.velocity.x) * q;
      o.velocity.z += (-x * w - o.velocity.z) * q;
      o.angularVelocity.y += (w - o.angularVelocity.y) * q;
      o.wakeUp();
    });
  };
  return e;
}

/* Шипи */

const spkVis = () => {
  const s = new THREE.Group(),
    m = MT.steel;
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.8, 8), m);
    c.position.set(((i % 4) - 1.5) * 0.45, 0.4, (((i / 4) | 0) - 1.5) * 0.45);
    s.add(c);
  }
  const g = group(block(2, 0.1, 2, MT.carbon, 0, 0.05, 0), block(2.1, 0.06, 2.1, MT.hazard, 0, 0.03, 0), s);
  g.userData.s = s;
  return g;
};

function spikes(p) {
  const e = mkEnt('Шипи', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = spkVis();
  vbox(b, 2, 0.1, 2, 0, 0.05, 0);
  addPart(e, g, b);
  let y = 1,
    was = true,
    cd = 0;
  e.info = () => (e.on ? 'висунуті' : 'сховані');
  e.use = () => {
    e.on = !e.on;
    toast('Шипи ' + e.info() + '. Датчик або плита можуть висувати їх самі');
  };
  e.tick = (dt) => {
    if (was !== e.on) {
      was = e.on;
      snd('hitMetal', { at: b.position, vol: 0.7, rate: 1.5 });
      awake(b.position, 2.5);
    }
    y += ((e.on ? 1 : 0) - y) * Math.min(1, dt * 18);
    g.userData.s.position.y = (y - 1) * 0.85;
    g.userData.s.visible = y > 0.03;
    cd -= dt;
    if (!e.on || cd > 0) return;
    const hit = [];
    bodiesFor((o, m, t) => {
      const l = b.pointToLocalFrame(o.position);
      if (Math.abs(l.x) < 1.05 && Math.abs(l.z) < 1.05 && l.y > -0.2 && l.y < Math.min(1.6, (t ? o.boundingRadius || 0.5 : 0.5) + 0.75)) hit.push([o, t]);
    });
    if (!hit.length) return;
    cd = 0.35;
    for (const [o, t] of hit) {
      o.velocity.y = Math.max(o.velocity.y, 6);
      if (!t) {
        walk.gT = 0;
        S.shake = Math.max(S.shake, 0.2);
        snd('hitBody', { at: b.position, vol: 0.9 });
        toast('Ой! Шипи!');
        continue;
      }
      o.wakeUp();
      if (t.balloon) t.pop = true;
      else if (t.hurt) t.hurt(4);
      else if (t.slime) t.split = true;
      else if (t.glass) t.shatter = true;
    }
  };
  return e;
}

/* Циркулярна пилка */

const blade = () => {
  const s = new THREE.Shape(),
    n = 20;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2,
      r = i % 2 ? 0.78 : 0.95;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), MT.steel);
  m.rotation.y = Math.PI / 2;
  m.position.x = -0.025;
  return group(m, tube(0.18, 0.18, 0.12, MT.red).rotateZ(Math.PI / 2));
};

const sawVis = () => {
  const s = blade(),
    g = group(block(0.9, 0.5, 2.6, MT.carbon, 0, 0.25, 0), block(0.94, 0.08, 2.64, MT.hazard, 0, 0.5, 0), s);
  s.position.y = 0.62;
  g.userData.s = s;
  return g;
};

const WOODY = /ящик|дошка|штахета|доміно|бочка|паркан|паліччя/i;

function saw(p) {
  const e = mkEnt('Циркулярна пилка', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = sawVis();
  vbox(b, 0.9, 0.5, 2.6, 0, 0.25, 0);
  addPart(e, g, b);
  let w = 0,
    x = 0,
    t = 0,
    cd = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Пилка ріже дерево на друзки. Тримай руки далі' : 'Пилку спинено');
  };
  e.tick = (dt) => {
    w += ((e.on ? 26 : 0) - w) * Math.min(1, dt * 2);
    g.userData.s.rotation.x -= w * dt;
    t += e.on ? dt : 0;
    x = Math.sin(t * 1.3) * 0.75;
    g.userData.s.position.z = x;
    cd -= dt;
    if (w < 8) return;
    hold('saw' + (e.id || ''), 'fan', { at: b.position, vol: 0.5, rate: 2.2, far: 35 });
    if (cd > 0) return;
    const c = b.pointToWorldFrame(L3(0, 0.75, x));
    let hit = null;
    bodiesFor((o, m, q) => {
      if (hit || q === e) return;
      const l = b.pointToLocalFrame(o.position),
        r = q ? Math.min(1.1, (o.boundingRadius || 0.4) * 0.75) : 0.3;
      if (Math.abs(l.x) < r && Math.abs(l.z - x) < 0.85 + r && l.y > 0 && l.y < 1.45 + r) hit = [o, q];
    });
    if (!hit) return;
    cd = 0.18;
    const [o, q] = hit,
      d = b.vectorToWorldFrame(L3(0, 0.6, -1));
    for (let i = 0; i < 8; i++) puff(c.x, c.y, c.z, q && WOODY.test(q.kind) ? 0xd8a860 : 0xffd060, 0.05, 0.6, 4 + rnd(4), d.x * 5 + rnd(3), d.z * 5 + rnd(3));
    o.velocity.vadd(L3(d.x * 5, 3, d.z * 5), o.velocity);
    if (!q) {
      walk.slip = 0.4;
      walk.gT = 0;
      snd('hitBody', { at: c, vol: 0.8 });
      return toast('Обережно, пилка!');
    }
    o.wakeUp();
    snd(WOODY.test(q.kind) ? 'hitPlank' : 'hitMetal', { at: c, vol: 0.9, rate: 1.4 });
    if (q.balloon) q.pop = true;
    else if (q.hurt) q.hurt(6);
    else if (q.slime) q.split = true;
    else if (q.glass) q.shatter = true;
    else if (WOODY.test(q.kind) && q.parts.length === 1) {
      q.quiet = q.gone = true;
      const s = q.kind === 'Великий ящик' ? 6 : 3;
      for (let i = 0; i < s; i++) spawn('chunk', c.x + rnd(0.6), c.y + 0.3 + i * 0.1, c.z + rnd(0.6), d.x * 4 + rnd(3), 3 + Math.random() * 2, d.z * 4 + rnd(3));
      bump('saw');
    }
  };
  return e;
}

const chunkVis = () => block(0.45, 0.16, 0.3, MT.plank);

function chunk(p) {
  const e = mkEnt('Тріска'),
    b = new CANNON.Body({ mass: 1.2 });
  vbox(b, 0.45, 0.16, 0.3);
  b.position.set(p.x, p.y + 0.09, p.z);
  addPart(e, chunkVis(), b);
  return e;
}

/* Морозильна гармата: холодний струмінь */

const frzVis = () => {
  const n = tube(0.13, 0.26, 0.6, MT.steel, 0, 0.75, -0.45),
    c = col(0x6ac0f0, { roughness: 0.25 });
  n.rotation.x = -Math.PI / 2;
  return group(block(0.7, 0.7, 0.8, c, 0, 0.7, 0.2), tube(0.4, 0.5, 0.35, MT.carbon, 0, 0.17, 0.1), n, orb(0.22, MT.ice || c, 0, 1.15, 0.2), block(0.72, 0.08, 0.82, MT.white, 0, 0.9, 0.2));
};

function freezer(p) {
  const e = mkEnt('Морозильна гармата', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    st = {};
  vbox(b, 0.8, 1.2, 0.9, 0, 0.6, 0.15);
  addPart(e, frzVis(), b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Струмінь морозить усе на 6 секунд і гасить вогонь' : 'Морозильну гармату вимкнено');
  };
  let t = 0;
  e.tick = (dt) => {
    if (!e.on) return;
    const o = b.pointToWorldFrame(L3(0, 0.75, -0.8)),
      d = b.vectorToWorldFrame(L3(0, 0, -1));
    breathe(st, dt, o, d, 7, 'ice', e);
    hold('frz' + (e.id || ''), 'hum', { at: o, vol: 0.35, rate: 1.6, far: 25 });
    t -= dt;
    if (t > 0) return;
    t = 0.3;
    douse(L3(o.x + d.x * 3.5, o.y, o.z + d.z * 3.5), 3);
    if (!walk) return;
    const l = b.pointToLocalFrame(walk.b.position);
    if (l.z < -0.8 && l.z > -7 && Math.abs(l.x) < 0.5 + -l.z * 0.2 && l.y < 2.5) walk.frozenT = Math.max(walk.frozenT || 0, 0.6);
  };
  return e;
}

/* Стрибкова плита: підкидає під кутом */

const jpVis = () => {
  const l = lum(0x2affd0),
    g = group(tube(0.95, 1.05, 0.12, MT.carbon, 0, 0.06, 0, 28), tube(0.7, 0.7, 0.03, l, 0, 0.13, 0, 28));
  for (let i = 0; i < 2; i++) {
    const a = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.4, 3), MT.black);
    a.rotation.x = -Math.PI / 2;
    a.scale.y = 1;
    a.position.set(0, 0.15, 0.15 - i * 0.35);
    a.scale.z = 0.08;
    g.add(a);
  }
  g.userData.l = l;
  return g;
};

const JP = [[8, 12], [14, 14], [22, 16], [0, 20], [0, 32]];

function jumppad(p) {
  const e = mkEnt('Стрибкова плита', { keep: true, live: true }),
    b = fixed(p),
    g = jpVis();
  b.addShape(new CANNON.Cylinder(1, 1.05, 0.12, 18), L3(0, 0.06, 0), turn(1, 0, 0, Math.PI / 2));
  addPart(e, g, b);
  let k = 1,
    fl = 0;
  const cd = new Map();
  e.aux = () => [k];
  e.setAux = (a) => (k = a[0] in JP ? a[0] : 1);
  e.info = () => (JP[k][0] ? 'вперед ' + JP[k][0] : 'угору ' + JP[k][1]) + ' м/с';
  e.use = () => {
    k = (k + 1) % JP.length;
    snd('click', { at: b.position, vol: 0.8 });
    toast('Стрибкова плита: ' + e.info());
  };
  e.tick = (dt) => {
    fl = Math.max(0, fl - dt);
    g.userData.l.color.setHex(fl > 0 ? 0xffffff : 0x2affd0);
    for (const [o, t] of cd) t <= dt ? cd.delete(o) : cd.set(o, t - dt);
    bodiesFor((o, m, t) => {
      if (cd.has(o)) return;
      const l = b.pointToLocalFrame(o.position);
      if (Math.hypot(l.x, l.z) > 1 || l.y < 0 || l.y > (t ? Math.min(1.6, o.boundingRadius || 0.6) : 0.5) + 0.35) return;
      cd.set(o, 0.6);
      const d = b.vectorToWorldFrame(L3(0, 0, -1));
      o.velocity.set(d.x * JP[k][0], JP[k][1], d.z * JP[k][0]);
      if (!t) {
        walk.gT = 0;
        walk.slip = 1.2;
        walk.jcd = 0.4;
        bump('jumppad');
      } else o.wakeUp();
      fl = 0.2;
      snd('spring', { at: b.position, vol: 1, rate: 1.2 });
      burst(L3(b.position.x, b.position.y + 0.3, b.position.z), 8, [0x2affd0, 0xffffff], { v: 2 });
    });
  };
  return e;
}

/* Ваги */

const sclVis = () => {
  const s = screen(1.1, 0.42, 220);
  s.position.set(0, 1.35, -0.86);
  s.userData.draw((g, w, h) => text(g, w, h, '0 кг'));
  const g = group(block(2.2, 0.16, 2, MT.steel, 0, 0.08, 0), block(2.3, 0.08, 2.1, MT.carbon, 0, 0.04, 0), block(0.1, 1.2, 0.1, MT.metal, 0, 0.7, -0.95), block(1.2, 0.52, 0.1, MT.carbon, 0, 1.35, -0.93), s);
  g.userData.s = s;
  return g;
};

function scale(p) {
  const e = mkEnt('Ваги', { ctlr: true, live: true, keep: true }),
    b = fixed(p),
    g = sclVis();
  vbox(b, 2.2, 0.16, 2, 0, 0.08, 0);
  vbox(b, 1.2, 1.6, 0.12, 0, 0.85, -0.95);
  addPart(e, g, b);
  let v = 0,
    was = '',
    t = 0,
    lim = 0,
    over = false;
  const LIM = [0, 10, 50, 200];
  e.aux = () => [LIM.indexOf(lim)];
  e.setAux = (a) => (lim = LIM[a[0]] || 0);
  e.info = () => Math.round(v) + ' кг' + (lim ? ' · вмикає від ' + lim : '');
  e.use = () => {
    lim = LIM[(LIM.indexOf(lim) + 1) % LIM.length];
    toast(lim ? 'Ваги вмикатимуть прилади поруч, коли на них понад ' + lim + ' кг' : 'Ваги тільки показують вагу');
  };
  e.tick = (dt) => {
    let n = 0;
    bodiesFor((o, m, x) => {
      const l = b.pointToLocalFrame(o.position);
      if (Math.abs(l.x) < 1.15 && Math.abs(l.z) < 1.05 && l.y > 0 && l.y < 6) n += x ? m : 70;
    });
    v += (n - v) * Math.min(1, dt * 6);
    t -= dt;
    if (t > 0) return;
    t = 0.12;
    const s = (v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + ' кг';
    if (s !== was) g.userData.s.userData.draw((c, w, h) => text(c, w, h, (was = s), { fg: lim && v >= lim ? '#5aff8a' : '#ffd08a' }));
    if (!lim || v >= lim === over) return;
    over = v >= lim;
    if (!e.remote) later(() => !e.dead && command(b.position, over));
  };
  return e;
}

/* Поливалка */

const sprVis = () => {
  const h = group(tube(0.05, 0.05, 0.7, MT.steel).rotateZ(Math.PI / 2), orb(0.07, MT.orange, 0.35, 0, 0), orb(0.07, MT.orange, -0.35, 0, 0)),
    g = group(tube(0.05, 0.05, 0.8, MT.steel, 0, 0.4, 0, 10), tube(0.28, 0.34, 0.1, col(0x2f8f4a), 0, 0.05, 0), h);
  h.position.y = 0.82;
  g.userData.h = h;
  return g;
};

function sprinkler(p) {
  const e = mkEnt('Поливалка', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = sprVis();
  vbox(b, 0.3, 0.9, 0.3, 0, 0.45, 0);
  addPart(e, g, b);
  let t = 0,
    c = 0,
    n = 0;
  e.info = () => 'погасила: ' + n;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Поливалка гасить пожежі в радіусі 9 м' : 'Поливалку вимкнено');
  };
  e.tick = (dt) => {
    if (!e.on) return;
    t += dt * 5;
    g.userData.h.rotation.y = t;
    for (const s of [0, Math.PI]) {
      const x = Math.cos(t + s),
        z = -Math.sin(t + s),
        v = 3 + Math.random() * 5;
      puff(b.position.x + x * 0.4, b.position.y + 0.85, b.position.z + z * 0.4, 0x9fd8ff, 0.06, 1.1, 4.5, x * v, z * v);
    }
    hold('spr' + (e.id || ''), 'water', { at: b.position, vol: 0.25, rate: 1.5, far: 20 });
    c -= dt;
    if (c > 0) return;
    c = 0.4;
    n += douse(b.position, 9);
    if (walk && walk.b.position.distanceTo(b.position) < 5) walk.wet = performance.now();
  };
  return e;
}

/* Громовідвід */

const rodVis = () => {
  const l = orb(0.16, lum(0x3a4a6a), 0, 7.1, 0),
    g = group(tube(0.05, 0.09, 7, MT.copper, 0, 3.5, 0, 12), tube(0.5, 0.7, 0.4, MT.concrete, 0, 0.2, 0), l, block(0.7, 0.6, 0.5, MT.carbon, 0.6, 0.3, 0));
  for (const y of [5.6, 6, 6.4]) g.add(tube(0.22, 0.22, 0.06, MT.white, 0, y, 0));
  const c = block(0.5, 0.05, 0.02, lum(0x3affc8), 0.6, 0.12, 0.26);
  g.add(c);
  g.userData = { l, c };
  return g;
};

function rod(p) {
  const e = mkEnt('Громовідвід', { rod: true, live: true, keep: true }),
    b = fixed(p),
    g = rodVis();
  vbox(b, 0.2, 7, 0.2, 0, 3.5, 0);
  vbox(b, 1, 0.5, 0.7, 0.3, 0.25, 0);
  addPart(e, g, b);
  let q = 0,
    fl = 0;
  e.aux = () => [q];
  e.setAux = (a) => (q = Math.max(0, Math.min(5, a[0] | 0)));
  e.info = () => 'заряд ' + q * 20 + '%';
  e.tip = () => b.pointToWorldFrame(L3(0, 7.1, 0));
  // Блискавка в межах 45 м б’є сюди й нікого не ранить.
  e.zap = () => {
    q = Math.min(5, q + 1);
    fl = 1.5;
    bump('rod');
    snd('powerUp', { at: b.position, vol: 0.9 });
    toast('Громовідвід спіймав блискавку: ' + e.info());
  };
  e.use = () => {
    if (!q) return toast('Порожньо. У грозу громовідвід збирає блискавки, а потім ними можна вдарити');
    let t = null,
      d = 40;
    for (const o of ents) {
      const k = o.parts[0].body.position.distanceTo(b.position);
      if (o !== e && o.parts[0].mass > 0 && !o.remote && k < d) {
        d = k;
        t = o;
      }
    }
    if (!t) return toast('Поруч немає цілі');
    q--;
    fl = 0.4;
    const o = t.parts[0].body;
    bolt(e.tip(), o.position, { w: 0.12, life: 0.3, glow: 5 });
    snd('zap', { at: b.position, vol: 1.2 });
    o.velocity.vadd(L3(rnd(6), 9, rnd(6)), o.velocity);
    o.wakeUp();
    if (t.hurt) t.hurt(8);
    toast('Розряд! Залишилося ' + e.info());
  };
  e.tick = (dt) => {
    fl = Math.max(0, fl - dt);
    g.userData.l.material.color.setHex(fl > 0 && Math.random() < 0.6 ? 0xffffff : q ? 0x5ad1ff : 0x3a4a6a);
    g.userData.c.scale.x = Math.max(0.02, q / 5);
  };
  return e;
}

/* Копіювальний апарат */

const cpVis = () => {
  const l = block(1.5, 0.02, 0.12, lum(0x6affc0), 0, 0.23, 0),
    g = group(block(4.2, 0.2, 1.9, MT.carbon, 0, 0.1, 0), block(1.7, 0.04, 1.7, MT.white, -1.1, 0.21, 0), block(1.7, 0.04, 1.7, MT.cyan, 1.1, 0.21, 0), block(0.3, 1.3, 1.9, MT.metal, 0, 0.75, 0), l);
  l.position.x = -1.1;
  g.userData.l = l;
  return g;
};

function copier(p) {
  const e = mkEnt('Копіювальний апарат', { live: true }),
    b = fixed(p),
    g = cpVis();
  vbox(b, 4.2, 0.22, 1.9, 0, 0.11, 0);
  vbox(b, 0.3, 1.4, 1.9, 0, 0.7, 0);
  addPart(e, g, b);
  let t = 0,
    n = 0,
    heard = -1;
  e.aux = () => [n];
  e.setAux = (a) => {
    if (heard >= 0 && a[0] !== heard) t = 1.4;
    heard = n = a[0];
  };
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 1.4;
    n++;
    snd('beep', { at: b.position, vol: 0.8 });
  };
  e.tick = (dt) => {
    g.userData.l.position.z = t > 0 ? Math.sin(t * 9) * 0.75 : 0;
    if (t <= 0) return;
    t -= dt;
    if (t > 0 || e.remote) return;
    let s = null;
    for (const o of ents) {
      if (o === e || o.remote || !o.sid || o.block || o.plant) continue;
      const l = b.pointToLocalFrame(o.parts[0].body.position);
      if (Math.abs(l.x + 1.1) < 1 && Math.abs(l.z) < 1 && l.y > 0 && l.y < 3) s = o;
    }
    if (!s) return toast('Поклади предмет на білу половину');
    if (ents.length >= maxEnts()) return toast('Забагато предметів');
    const d = b.vectorToWorldFrame(L3(2.2, 0.15, 0)),
      c = cloneEnt(s, d.x, d.y, d.z);
    if (!c) return toast('Це не копіюється');
    const i = hist.lastIndexOf(c);
    if (i >= 0) hist.splice(i, 1);
    snd('copy', { at: b.position, vol: 0.9 });
    burst(c.parts[0].body.position, 14, [0x6affc0, 0xffffff], { v: 2 });
    bump('copier');
    toast('Готова копія: ' + s.kind);
  };
  return e;
}

/* Фарбувальна арка */

const pntVis = () => {
  const l = lum(PAL[1]),
    g = group(block(0.3, 3.2, 0.7, MT.white, -1.8, 1.6, 0), block(0.3, 3.2, 0.7, MT.white, 1.8, 1.6, 0), block(3.9, 0.4, 0.7, MT.white, 0, 3.3, 0), block(3.4, 0.1, 0.12, l, 0, 3.06, 0));
  for (const x of [-1.62, 1.62]) for (const y of [0.6, 1.4, 2.2]) g.add(orb(0.09, l, x, y, 0));
  g.userData.l = l;
  return g;
};

const PN = ['випадковий', 'червоний', 'синій', 'зелений', 'жовтий', 'фіолетовий', 'помаранчевий', 'чорний', 'без фарби'];

function painter(p) {
  const e = mkEnt('Фарбувальна арка', { keep: true, live: true }),
    b = fixed(p),
    g = pntVis();
  for (const x of [-1.8, 1.8]) vbox(b, 0.3, 3.2, 0.7, x, 1.6, 0);
  vbox(b, 3.9, 0.4, 0.7, 0, 3.3, 0);
  addPart(e, g, b);
  let k = 0,
    t = 0;
  const seen = new Set();
  e.aux = () => [k];
  e.setAux = (a) => (k = PN[a[0]] ? a[0] : 0);
  e.info = () => PN[k];
  e.use = () => {
    k = (k + 1) % PN.length;
    snd('spray', { at: b.position, vol: 0.6 });
    toast('Колір арки: ' + PN[k] + '. Прокоти крізь неї будь-що');
  };
  e.tick = (dt) => {
    t += dt;
    g.userData.l.color.setHex(k === 8 ? 0xffffff : k ? PAL[k] || 0x222222 : FWC[((t * 3) | 0) % FWC.length]);
    if (e.remote) return;
    for (const o of ents) {
      if (o === e || o.remote || o.block) continue;
      const l = b.pointToLocalFrame(o.parts[0].body.position),
        in_ = Math.abs(l.x) < 1.7 && Math.abs(l.z) < 0.6 && l.y > 0 && l.y < 3.2;
      if (!in_) {
        seen.delete(o);
        continue;
      }
      if (seen.has(o)) continue;
      seen.add(o);
      o.paint = k === 8 ? 0 : k || 1 + ((Math.random() * 7) | 0);
      applyPaint(o);
      snd('spray', { at: b.position, vol: 0.8 });
      burst(o.parts[0].body.position, 14, [PAL[o.paint] || 0xffffff], { v: 2 });
    }
  };
  return e;
}

export const LOGIC = [
  ['lever', 'Важіль', leverVis, lever],
  ['timer', 'Таймер', timerVis, timer],
  ['sensor', 'Датчик руху', sensVis, sensor],
  ['piston', 'Поршень', pistVis, piston],
  ['turntable', 'Поворотний стіл', ttVis, turntable],
  ['spikes', 'Шипи', spkVis, spikes],
  ['saw', 'Циркулярна пилка', sawVis, saw],
  ['freezer', 'Морозильна гармата', frzVis, freezer],
  ['jumppad', 'Стрибкова плита', jpVis, jumppad],
  ['scale', 'Ваги', sclVis, scale],
  ['sprinkler', 'Поливалка', sprVis, sprinkler],
  ['rod', 'Громовідвід', rodVis, rod],
  ['copier', 'Копіювальний апарат', cpVis, copier],
  ['painter', 'Фарбувальна арка', pntVis, painter],
];

export const LOGIC_X = { chunk };

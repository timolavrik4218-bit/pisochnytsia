// Автопарк: автобус, самоскид, мотоцикл, карт, монстр-трак, поліція, пожежна, бульдозер, повітряна куля, ракетоплан, робот.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { addPart, bodiesFor, ents, mkEnt } from '../entities/core.js';
import { rocket } from '../entities/explosives.js';
import { L3, awake, block, breathe, burst, col, fwd, group, lum, orb, rnd, spawn, tube, turn, vbox } from '../entities/kit.js';
import { addScore } from '../entities/sport.js';
import { bullet } from '../entities/weapons.js';
import { best, bump } from '../game/progress.js';
import { MC, UP, world } from '../physics/world.js';
import { curEnv } from '../render/environment.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { joy, keys } from '../ui/input.js';
import { iceAt, snowAhead } from '../world/snow.js';
import { ground, holdSlope } from '../world/terrain.js';
import { control, exitCtl } from './control.js';

const wheel = (r, w) => {
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), [MT.tire, MT.metal, MT.metal]);
  t.rotation.z = Math.PI / 2;
  return t;
};

function wheels(g, r, w, y, at) {
  g.userData.wheels = at.map(([x, z]) => {
    const pv = new THREE.Group();
    pv.rotation.order = 'YXZ';
    pv.position.set(x, y, z);
    pv.add(wheel(r, w));
    g.add(pv);
    return pv;
  });
  return g;
}

const lamps = (g, x, y, z, back) => {
  for (const s of [-x, x]) g.add(block(0.3, 0.16, 0.05, MT.lamp, s, y, z), block(0.26, 0.12, 0.05, MT.tail, s, y, back));
};

const flip = (e, b) => () => {
  b.quaternion.setFromAxisAngle(UP, e.getYaw());
  b.position.y += 1.4;
  b.angularVelocity.set(0, 0, 0);
  b.velocity.set(0, 0, 0);
  b.wakeUp();
};

// Колісна машина: вигляд, вага, розгін, максимальна швидкість, поворот.
function wheeled(kind, p, o) {
  const e = mkEnt(kind, { vehicle: true, live: true, look: 0, gT: 0, camDist: o.cam || 7, camH: o.camH || 2.4, steer: 0 }),
    g = o.vis(),
    W = g.userData.wheels,
    b = new CANNON.Body({ mass: o.mass, material: MC, angularDamping: 0.4, linearDamping: 0.02 });
  b.allowSleep = false;
  for (const s of o.boxes) vbox(b, ...s);
  for (const w of W) b.addShape(new CANNON.Sphere(o.r), L3(w.position.x * (o.narrow || 1), w.position.y, w.position.z));
  b.position.set(p.x, p.y + o.r - W[0].position.y + 0.05, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  b.isCar = e;
  if (o.light) {
    const l = new Glow(0xfff2cc, curEnv.car, 34, 1, 0.55, 0.5);
    l.position.set(0, o.light[0], o.light[1]);
    l.target.position.set(0, o.light[0] - 0.9, o.light[1] - 8);
    g.add(l, l.target);
    e.lamp = l;
  }
  e.getYaw = () => {
    const f = fwd(b);
    return Math.atan2(-f.x, -f.z);
  };
  e.use = () => control(e);
  e.engF = () => [(o.tone || 45) + Math.hypot(b.velocity.x, b.velocity.z) * 4, 0.05];
  e.modeText = () => kind + ' · ' + Math.round(Math.hypot(b.velocity.x, b.velocity.z) * 3.6) + ' км/год' + (o.say ? o.say() : '');
  e.ctlHint = kind + ': вгору — газ, вниз — гальмо й задній хід, вбік — кермо.';
  e.buttons = [...o.buttons(e, b, g), ['Перевернути', flip(e, b)], ['Вийти', () => exitCtl()]];
  e.tick = (dt) => {
    if (e.gT > 0) e.gT -= dt;
    const f = fwd(b),
      rt = b.quaternion.vmult(L3(1, 0, 0)),
      v = b.velocity,
      fs = v.dot(f),
      mine = S.ctl === e && !e.remote,
      th = mine ? joy.y : 0;
    e.steer += ((mine ? joy.x : 0) - e.steer) * Math.min(1, dt * 8);
    if (e.gT > 0 && !e.remote) {
      const rev = th * fs < 0,
        top = (o.top || 22) * (e.fast > 0 ? 1.6 : 1);
      if (Math.abs(fs) < top || rev) {
        v.x += f.x * th * (rev ? 26 : o.acc || 13) * dt;
        v.z += f.z * th * (rev ? 26 : o.acc || 13) * dt;
      }
      const deep = snowAhead(b, 2) * (o.r > 0.6 ? 0.4 : 1),
        glaze = iceAt(b.position.x, b.position.z),
        grip = (e.iceT > 0 ? 0.015 : glaze > 0 || deep > 0.02 ? 0.07 - 0.052 * glaze : o.grip || 0.18) * (e.drift ? 0.25 : 1),
        ss = v.x * rt.x + v.z * rt.z,
        bog = 1 - Math.min(0.8, deep * 1.1) * dt;
      if (e.iceT > 0) e.iceT -= dt;
      v.x = (v.x - rt.x * ss * grip) * bog;
      v.z = (v.z - rt.z * ss * grip) * bog;
      if (!th) {
        holdSlope(b, -world.gravity.y, dt);
        v.x *= 0.985;
        v.z *= 0.985;
      }
      const tn = -e.steer * (o.turn || 2.3) * (e.drift ? 1.5 : 1) * (fs < -0.5 ? -1 : 1) * Math.min(1, Math.abs(fs) / 3);
      b.angularVelocity.y += (tn - b.angularVelocity.y) * 0.3;
    }
    e.fast -= dt;
    W.forEach((w, i) => {
      w.rotation.x -= (fs * dt) / o.r;
      if (w.position.z < 0) w.rotation.y = -e.steer * 0.45;
    });
    if (o.tick) o.tick(dt, e, b, g, fs);
  };
  e.fast = 0;
  return e;
}

const nitro = (e, b, k = 12) => {
  let last = 0;
  return () => {
    const n = performance.now();
    if (n - last < 1800) return;
    last = n;
    e.fast = 1.2;
    const f = fwd(b);
    snd('nitro', { vol: 0.8 });
    b.velocity.x += f.x * k;
    b.velocity.z += f.z * k;
    burst(b.position.vadd(f.scale(-2)), 10, [0x66aaff, 0xffffff], { s: 0.2, v: 1 });
  };
};

const horn = (rate, name = 'horn') => ['Сигнал', () => snd(name, { vol: 0.9, rate, gap: 250 })];

/* Автобус */

const busVis = () => {
  const m = col(0xf2b21c, { roughness: 0.35 }),
    g = group(block(2.3, 0.7, 7, m, 0, 0.2, 0), block(2.25, 1.1, 6.9, MT.glass, 0, 1.05, 0), block(2.3, 0.2, 7, m, 0, 1.68, 0), block(2.34, 0.12, 7.02, MT.black, 0, 0.35, 0));
  for (const z of [-2.2, -0.8, 0.6, 2]) g.add(block(2.31, 1.1, 0.12, m, 0, 1.05, z));
  lamps(g, 0.8, 0.12, -3.52, 3.52);
  return wheels(g, 0.5, 0.35, -0.25, [[-1, -2.3], [1, -2.3], [-1, 2.2], [1, 2.2]]);
};

const RIDE = /лялька|кіт|курча|робот|пінгвін|кролик|жаба|рибка/i;

function bus(p) {
  let n = 0,
    list = [];
  const e = wheeled('Автобус', p, {
    vis: busVis,
    mass: 420,
    r: 0.5,
    boxes: [[2.3, 1.7, 7, 0, 0.9, 0]],
    acc: 9,
    top: 20,
    turn: 1.4,
    cam: 11,
    camH: 3.4,
    light: [0.1, -3.6],
    say: () => ' · пасажирів ' + list.length,
    buttons: (e, b) => [
      [
        'Посадка',
        () => {
          let k = 0;
          for (const t of ents.slice())
            if (RIDE.test(t.kind) && t.sid && !t.remote && list.length < 12 && t.parts[0].body.position.distanceTo(b.position) < 9) {
              list.push(t.sid);
              t.quiet = t.gone = true;
              k++;
            }
          snd('doorOpen', { vol: 0.8 });
          toast(k ? 'Сіли: ' + k + '. Усього ' + list.length : 'Поруч немає пасажирів: ляльок, котів, кроликів…');
        },
        true,
      ],
      [
        'Висадка',
        () => {
          if (!list.length) return toast('Автобус порожній');
          const ids = list;
          list = [];
          ids.forEach((id, i) => {
            const o = b.pointToWorldFrame(L3(2.4, 0, -3 + i * 0.6));
            spawn(id, o.x, ground(o.x, o.z), o.z);
          });
          addScore(ids.length * 2);
          bump('bus', ids.length);
          snd('doorClose', { vol: 0.8 });
          toast('Приїхали! +' + ids.length * 2);
        },
      ],
      horn(0.7),
    ],
  });
  return e;
}

/* Самоскид */

// Повертає кілька форм тіла навколо осі X у точці (y0, z0).
function hinge(b, from, list, y0, z0, a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  list.forEach(([, , , x, y, z], i) => {
    const dy = y - y0,
      dz = z - z0;
    b.shapeOffsets[from + i].set(x, y0 + dy * c - dz * s, z0 + dy * s + dz * c);
    b.shapeOrientations[from + i].setFromAxisAngle(L3(1, 0, 0), a);
  });
  b.updateBoundingRadius();
  b.aabbNeedsUpdate = true;
}

const BED = [[2.2, 0.12, 3.2, 0, 0.62, 1], [0.12, 0.7, 3.2, -1.1, 1, 1], [0.12, 0.7, 3.2, 1.1, 1, 1], [2.2, 0.9, 0.12, 0, 1.05, -0.6]];

const dumpVis = () => {
  const m = col(0xe0861a, { roughness: 0.4 }),
    bed = new THREE.Group();
  for (const [w, h, d, x, y, z] of BED) bed.add(block(w, h, d, m, x, y - 0.55, z - 2.5));
  bed.position.set(0, 0.55, 2.5);
  const g = group(block(1.5, 0.35, 5.2, MT.carbon, 0, 0.2, 0), block(2.1, 1.3, 1.5, m, 0, 0.95, -1.75), block(2, 0.55, 1.2, MT.glass, 0, 1.3, -1.95), bed);
  g.userData.bed = bed;
  lamps(g, 0.75, 0.55, -2.52, 2.62);
  return wheels(g, 0.52, 0.36, -0.1, [[-1, -1.7], [1, -1.7], [-1, 0.6], [1, 0.6], [-1, 1.8], [1, 1.8]]);
};

function dumper(p) {
  let a = 0,
    want = 0;
  const e = wheeled('Самоскид', p, {
    vis: dumpVis,
    mass: 480,
    r: 0.52,
    boxes: [[1.5, 0.35, 5.2, 0, 0.2, 0], [2.1, 1.3, 1.5, 0, 0.95, -1.75], ...BED],
    acc: 8,
    top: 17,
    turn: 1.6,
    cam: 9,
    camH: 3.2,
    light: [0.6, -2.6],
    buttons: (e, b) => [
      [
        'Кузов',
        () => {
          want = want ? 0 : 1;
          awake(b.position, 5);
          snd('powerUp', { vol: 0.6, rate: 0.6 });
        },
        true,
      ],
      horn(0.6),
    ],
    tick: (dt, e, b, g) => {
      const was = a;
      a += Math.sign(want - a) * Math.min(Math.abs(want - a), dt * 0.7);
      if (a === was && a === g.userData.bed.rotation.x) return;
      g.userData.bed.rotation.x = a;
      hinge(b, 2, BED, 0.55, 2.5, a);
      awake(b.position, 5);
    },
  });
  e.trig = () => (want = want ? 0 : 1);
  e.aux = () => [want];
  e.setAux = (x) => (want = x[0] ? 1 : 0);
  return e;
}

/* Мотоцикл */

const motoVis = () => {
  const m = col(0xc8202a, { roughness: 0.25, metalness: 0.4 }),
    f = tube(0.03, 0.03, 0.75, MT.steel, 0, 0.35, -0.62, 8);
  f.rotation.x = 0.4;
  const g = group(block(0.26, 0.3, 0.6, m, 0, 0.42, -0.1), block(0.28, 0.1, 0.6, MT.black, 0, 0.5, 0.42), block(0.22, 0.32, 0.45, MT.iron, 0, 0.08, 0), f, block(0.7, 0.05, 0.05, MT.black, 0, 0.72, -0.48), orb(0.1, MT.lamp, 0, 0.55, -0.68), block(0.14, 0.08, 0.05, MT.tail, 0, 0.5, 0.74)),
    ex = tube(0.05, 0.06, 0.8, MT.steel, 0.17, -0.02, 0.4, 10);
  ex.rotation.x = Math.PI / 2;
  g.add(ex);
  return wheels(g, 0.36, 0.16, -0.08, [[0, -0.75], [0, 0.75]]);
};

function moto(p) {
  let wh = 0,
    lean = 0;
  return wheeled('Мотоцикл', p, {
    vis: motoVis,
    mass: 80,
    r: 0.36,
    boxes: [[0.3, 0.5, 1.1, 0, 0.25, 0]],
    acc: 19,
    top: 34,
    turn: 2.5,
    grip: 0.22,
    cam: 5,
    camH: 1.8,
    tone: 80,
    light: [0.5, -0.8],
    buttons: (e, b) => [
      ['Нітро', nitro(e, b, 16), true],
      [
        'На заднє',
        () => {
          wh = 1.4;
          snd('nitro', { vol: 0.5, rate: 1.4 });
          bump('wheelie');
        },
      ],
      [
        'Стрибок',
        () => {
          if (e.gT <= 0) return;
          b.velocity.y += 7;
          snd('jump', { vol: 0.6 });
        },
      ],
      horn(1.3),
    ],
    // Рівновагу тримає сам: нахиляється в поворот, а на схилі повторює землю.
    tick: (dt, e, b, g, fs) => {
      if (e.remote) return;
      wh -= dt;
      const f = fwd(b),
        yaw = Math.atan2(-f.x, -f.z);
      lean += (e.steer * Math.min(1, Math.abs(fs) / 9) * -0.55 - lean) * Math.min(1, dt * 7);
      let pitch = Math.asin(Math.max(-0.9, Math.min(0.9, f.y)));
      if (wh > 0) pitch += (0.75 - pitch) * Math.min(1, dt * 7);
      else if (e.gT <= 0) pitch += -pitch * Math.min(1, dt * 1.5);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, lean, 'YXZ'));
      b.quaternion.set(q.x, q.y, q.z, q.w);
      b.angularVelocity.z = 0;
      b.angularVelocity.x *= 0.5;
      if (S.ctl === e) best('drive', Math.abs(fs) * 3.6);
    },
  });
}

/* Карт */

const kartVis = () => {
  const m = col(0x2a6fe0, { roughness: 0.3 }),
    g = group(block(1, 0.12, 1.8, MT.carbon), block(0.6, 0.22, 0.7, m, 0, 0.14, -0.7), block(0.9, 0.1, 0.3, m, 0, 0.05, -1.02), block(0.5, 0.5, 0.12, MT.black, 0, 0.34, 0.38), block(0.5, 0.1, 0.45, MT.black, 0, 0.1, 0.12), block(0.7, 0.25, 0.35, MT.iron, 0, 0.18, 0.75)),
    w = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 18), MT.black);
  w.position.set(0, 0.42, -0.3);
  w.rotation.x = -0.6;
  g.add(w);
  return wheels(g, 0.24, 0.26, -0.02, [[-0.6, -0.65], [0.6, -0.65], [-0.62, 0.65], [0.62, 0.65]]);
};

function kart(p) {
  let charge = 0;
  return wheeled('Карт', p, {
    vis: kartVis,
    mass: 60,
    r: 0.24,
    boxes: [[1, 0.2, 1.9, 0, 0.06, 0]],
    acc: 20,
    top: 26,
    turn: 3,
    cam: 4.6,
    camH: 1.6,
    tone: 95,
    say: () => (charge > 0.3 ? ' · занос ' + '●'.repeat(Math.min(3, 1 + (charge | 0))) : ''),
    buttons: (e, b) => [
      [
        'Занос',
        () => {
          e.drift = !e.drift;
          if (!e.drift && charge > 0.5) {
            nitro(e, b, 7 + Math.min(3, charge) * 4)();
            bump('drift');
          }
          charge = 0;
          toast(e.drift ? 'Занос: крути кермо, набирай заряд, натисни ще раз — прискорення' : 'Прискорення!');
        },
        true,
      ],
      [
        'Банан',
        () => {
          const o = b.pointToWorldFrame(L3(0, 0.1, 1.6));
          spawn('peel', o.x, o.y, o.z);
          snd('throw', { vol: 0.6 });
        },
      ],
      horn(1.6),
    ],
    tick: (dt, e, b, g, fs) => {
      if (!e.drift || S.ctl !== e) return;
      if (Math.abs(fs) > 5 && Math.abs(e.steer) > 0.4 && e.gT > 0) {
        charge += dt;
        const o = b.pointToWorldFrame(L3(rnd(1.2), -0.2, 0.8));
        puff(o.x, o.y, o.z, charge > 2 ? 0xff7a1a : charge > 1 ? 0x5ad1ff : 0xdddddd, 0.1, 0.5, 0.8);
        snd('skid', { at: b.position, vol: 0.4, gap: 420 });
      }
    },
  });
}

/* Монстр-трак */

const monVis = () => {
  const m = col(0x7a2ae0, { roughness: 0.3 }),
    g = group(block(2, 0.5, 4, m, 0, 0.75, 0), block(1.8, 0.65, 1.7, MT.glass, 0, 1.3, 0.2), block(1.9, 0.12, 1.6, m, 0, 1.68, 0.2), block(1.2, 0.3, 3, MT.iron, 0, 0.35, 0));
  for (const x of [-0.7, 0.7]) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.5, 4), MT.orange2 || MT.orange);
    f.rotation.x = Math.PI / 2;
    f.scale.set(1, 1, 0.1);
    f.position.set(x * 1.45, 0.78, -0.9);
    f.rotation.y = 0;
    g.add(f, tube(0.05, 0.05, 1, MT.steel, x * 0.8, 2.1, 1.05, 10));
  }
  lamps(g, 0.7, 0.8, -2.02, 2.02);
  return wheels(g, 0.95, 0.75, 0.1, [[-1.35, -1.45], [1.35, -1.45], [-1.35, 1.45], [1.35, 1.45]]);
};

function monster(p) {
  const e = wheeled('Монстр-трак', p, {
    vis: monVis,
    mass: 650,
    r: 0.95,
    boxes: [[2, 1.1, 4, 0, 1, 0]],
    acc: 16,
    top: 24,
    turn: 2.1,
    cam: 9,
    camH: 3.6,
    light: [0.8, -2.1],
    buttons: (e, b) => [
      ['Нітро', nitro(e, b, 14), true],
      [
        'Стрибок',
        () => {
          if (e.gT <= 0) return;
          b.velocity.y += 9;
          snd('spring', { vol: 0.9, rate: 0.6 });
        },
      ],
      horn(0.5),
    ],
  });
  // Легші речі чавить: скло, ящики, паркани, машини.
  let q = null;
  const b = e.parts[0].body;
  b.addEventListener('collide', (ev) => {
    const t = ev.body.ent;
    if (!t || t.remote || e.remote || !ev.contact || Math.abs(ev.contact.getImpactVelocityAlongNormal()) < 4) return;
    q = t;
  });
  const tick = e.tick;
  e.tick = (dt) => {
    tick(dt);
    if (!q) return;
    const t = q;
    q = null;
    if (t.dead) return;
    if (t.hurt) t.hurt(4);
    if (t.kind === 'Ящик' || t.kind === 'Великий ящик' || t.kind === 'Дошка') {
      const o = t.parts[0].body.position;
      t.quiet = t.gone = true;
      for (let i = 0; i < 3; i++) spawn('chunk', o.x + rnd(0.6), o.y, o.z + rnd(0.6), rnd(6), 4, rnd(6));
      snd('hitPlank', { at: o, vol: 1 });
      addScore(1);
      bump('crushcar');
    }
  };
  return e;
}

/* Поліція й пожежна */

const beacon = (g, y, z) => {
  const a = lum(0xff2a2a),
    b = lum(0x2a5aff);
  g.add(block(0.9, 0.08, 0.25, MT.black, 0, y, z), block(0.35, 0.16, 0.22, a, -0.24, y + 0.1, z), block(0.35, 0.16, 0.22, b, 0.24, y + 0.1, z));
  g.userData.bc = [a, b];
};

const siren = () => {
  let t = 0,
    st = 0;
  return (dt, e, b, g) => {
    t += dt;
    const [r, l] = g.userData.bc,
      k = ((t * 6) | 0) % 2;
    r.color.setHex(e.siren && k ? 0xff4a4a : 0x4a0a0a);
    l.color.setHex(e.siren && !k ? 0x4a8aff : 0x0a1a4a);
    if (!e.siren) return;
    st -= dt;
    if (st <= 0) {
      st = 0.42;
      snd('horn', { at: b.position, vol: 0.45, rate: ((t / 0.42) | 0) % 2 ? 1.5 : 1.15, gap: 0, far: 90 });
    }
  };
};

const sirenOn = (e) => [
  'Сирена',
  () => {
    e.siren = !e.siren;
    toast(e.siren ? 'Сирена ввімкнена' : 'Сирену вимкнено');
  },
];

const polVis = () => {
  const g = group(block(1.8, 0.55, 3.8, MT.white, 0, 0.15, 0), block(1.82, 0.2, 1.4, col(0x1c3fa0), 0, 0.15, 0), block(1.55, 0.5, 1.9, MT.glass, 0, 0.66, 0.2), block(1.6, 0.08, 1.6, MT.white, 0, 0.94, 0.2));
  beacon(g, 1.02, 0.2);
  lamps(g, 0.62, 0.22, -1.92, 1.92);
  return wheels(g, 0.4, 0.3, -0.15, [[-0.88, -1.2], [0.88, -1.2], [-0.88, 1.2], [0.88, 1.2]]);
};

const BAD = /зомбі|павук|слайм|гусак|ведмідь/i;

function police(p) {
  const e = wheeled('Поліцейська машина', p, {
    vis: polVis,
    mass: 170,
    r: 0.4,
    boxes: [[1.8, 0.6, 3.8, 0, 0.17, 0], [1.55, 0.5, 1.8, 0, 0.68, 0.2]],
    acc: 18,
    top: 31,
    turn: 2.5,
    light: [0.25, -2],
    buttons: (e, b) => [
      [
        'Затримати',
        () => {
          let n = 0;
          for (const t of ents)
            if (BAD.test(t.kind) && !t.remote && t.parts[0].body.position.distanceTo(b.position) < 14) {
              burst(t.parts[0].body.position, 12, [0x2a5aff, 0xff2a2a], { v: 2 });
              t.quiet = t.gone = true;
              n++;
            }
          snd(n ? 'win' : 'no', { vol: 0.7 });
          if (n) {
            addScore(n * 8);
            bump('arrest', n);
          }
          toast(n ? 'Затримано порушників: ' + n : 'Поруч спокійно: ні зомбі, ні павуків, ні злих гусаків');
        },
        true,
      ],
      sirenOn(e),
      ['Нітро', nitro(e, b)],
    ],
    tick: siren(),
  });
  e.aux = () => [e.siren ? 1 : 0];
  e.setAux = (a) => (e.siren = !!a[0]);
  return e;
}

const fireVis = () => {
  const m = col(0xc81f1f, { roughness: 0.3 }),
    c = new THREE.Group(),
    t = tube(0.09, 0.13, 1.4, MT.steel, 0, 0.12, -0.7, 14);
  t.rotation.x = Math.PI / 2;
  c.add(orb(0.25, MT.iron), t);
  c.position.set(0, 1.95, 0.9);
  const g = group(block(2.1, 1.3, 1.7, m, 0, 0.75, -1.75), block(2.05, 0.6, 1.2, MT.glass, 0, 1.1, -2.05), block(2.1, 1.5, 3.4, m, 0, 0.85, 0.85), block(2.14, 0.14, 5.2, MT.white, 0, 0.55, 0), c);
  for (const x of [-0.75, 0.75]) g.add(block(0.08, 0.08, 3.6, MT.steel, x, 1.72, 0.6));
  for (let i = 0; i < 8; i++) g.add(block(1.5, 0.05, 0.05, MT.steel, 0, 1.72, -1 + i * 0.45));
  beacon(g, 1.45, -1.7);
  g.userData.c = c;
  lamps(g, 0.75, 0.35, -2.62, 2.57);
  return wheels(g, 0.5, 0.36, -0.15, [[-1, -1.7], [1, -1.7], [-1, 1.5], [1, 1.5]]);
};

function firetruck(p) {
  const st = {},
    sr = siren();
  let on = false;
  const e = wheeled('Пожежна машина', p, {
    vis: fireVis,
    mass: 420,
    r: 0.5,
    boxes: [[2.1, 1.4, 5.3, 0, 0.8, 0]],
    acc: 11,
    top: 24,
    turn: 1.8,
    cam: 9,
    camH: 3.2,
    light: [0.4, -2.7],
    buttons: (e) => [
      [
        'Вода',
        () => {
          on = !on;
          toast(on ? 'Лафет поливає вперед: гасить і штовхає' : 'Воду перекрито');
        },
        true,
      ],
      sirenOn(e),
      horn(0.8),
    ],
    tick: (dt, e, b, g) => {
      sr(dt, e, b, g);
      if (!on) return;
      if (S.ctl !== e && !e.remote) return (on = false);
      const o = b.pointToWorldFrame(L3(0, 2.1, -0.6)),
        d = b.vectorToWorldFrame(L3(0, -0.12, -0.99));
      breathe(st, dt, o, d, 20, 'water', e);
      hold('hose', 'water', { at: o, vol: 0.8, far: 40 });
    },
  });
  e.aux = () => [(e.siren ? 1 : 0) + (on ? 2 : 0)];
  e.setAux = (a) => {
    e.siren = !!(a[0] & 1);
    on = !!(a[0] & 2);
  };
  return e;
}

/* Бульдозер */

const BLADE = [[3.2, 1, 0.16, 0, 0.35, -2.2], [0.16, 1, 0.5, -1.55, 0.35, -2.4], [0.16, 1, 0.5, 1.55, 0.35, -2.4]];

const dozVis = () => {
  const m = col(0xf2b21c, { roughness: 0.5 }),
    bl = new THREE.Group();
  for (const [w, h, d, x, y, z] of BLADE) bl.add(block(w, h, d, MT.iron, x, y - 0.3, z + 0.2));
  bl.add(block(0.14, 0.14, 2, m, -1, 0, -1), block(0.14, 0.14, 2, m, 1, 0, -1));
  bl.position.set(0, 0.3, -0.2);
  const g = group(block(1.5, 0.75, 2.2, m, 0, 0.65, -0.4), block(1.4, 1.1, 1.1, MT.glass, 0, 1.4, 0.85), block(1.5, 0.12, 1.3, m, 0, 2, 0.85), tube(0.07, 0.07, 0.8, MT.black, 0.4, 1.4, -0.8, 10), bl);
  for (const x of [-1.05, 1.05]) g.add(block(0.5, 0.85, 3, MT.tread, x, 0.15, 0.1));
  g.userData.bl = bl;
  g.userData.wheels = [[-1.05, -1.1], [1.05, -1.1], [-1.05, 1.2], [1.05, 1.2]].map(([x, z]) => {
    const q = new THREE.Group();
    q.position.set(x, 0.16, z);
    g.add(q);
    return q;
  });
  return g;
};

function dozer(p) {
  let up = 0,
    a = 0;
  const e = wheeled('Бульдозер', p, {
    vis: dozVis,
    mass: 900,
    r: 0.42,
    boxes: [[2.6, 0.7, 2.6, 0, 0.55, 0.1], [1.4, 1.2, 1.1, 0, 1.4, 0.85], ...BLADE],
    acc: 11,
    top: 9,
    turn: 1.3,
    cam: 8,
    camH: 3.4,
    tone: 35,
    buttons: () => [
      [
        'Відвал',
        () => {
          up = up ? 0 : 1;
          snd('powerUp', { vol: 0.5, rate: 0.6 });
        },
        true,
      ],
      horn(0.6),
    ],
    tick: (dt, e, b, g, fs) => {
      const to = up * 0.55;
      if (Math.abs(to - a) > 0.001) {
        a += Math.sign(to - a) * Math.min(Math.abs(to - a), dt * 0.8);
        g.userData.bl.rotation.x = a;
        hinge(b, 2, BLADE, 0.3, -0.2, a);
        awake(b.position, 5);
      }
      if (S.ctl === e && Math.random() < dt * 8) {
        const o = b.pointToWorldFrame(L3(0.4, 1.9, -0.8));
        puff(o.x, o.y, o.z, 0x444444, 0.12, 1, 1.6);
      }
    },
  });
  e.aux = () => [up];
  e.setAux = (x) => (up = x[0] ? 1 : 0);
  return e;
}

/* Повітряна куля */

const abVis = () => {
  const c = [0xe8483b, 0xffffff, 0x2a8ad8, 0xffffff],
    en = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(3, 4, 18, (i / 12) * Math.PI * 2, Math.PI / 6 + 0.01, 0, Math.PI * 0.86), col(c[i % 4], { side: THREE.DoubleSide, roughness: 0.85 }));
    m.scale.y = 1.12;
    en.add(m);
  }
  en.position.y = 6.4;
  const g = group(en, block(1.5, 0.1, 1.5, MT.plank, 0, 0, 0)),
    w = col(0xa8743a, { roughness: 1 });
  for (const s of [-0.75, 0.75]) g.add(block(1.6, 0.85, 0.08, w, 0, 0.42, s), block(0.08, 0.85, 1.6, w, s, 0.42, 0));
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) g.add(block(0.03, 2.6, 0.03, MT.black, x, 2.1, z));
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 10), lum(0xffa030));
  f.position.y = 3;
  f.visible = false;
  g.add(tube(0.18, 0.22, 0.25, MT.steel, 0, 2.3, 0), f);
  g.userData.f = f;
  return g;
};

function airship(p) {
  const e = mkEnt('Повітряна куля', { yaw: S.yaw, vehicle: true, camDist: 16, camH: 4, live: true }),
    g = abVis(),
    b = new CANNON.Body({ mass: 140, linearDamping: 0.15, angularDamping: 0.9 });
  vbox(b, 1.6, 0.1, 1.6);
  for (const s of [-0.75, 0.75]) {
    vbox(b, 1.6, 0.85, 0.08, 0, 0.42, s);
    vbox(b, 0.08, 0.85, 1.6, s, 0.42, 0);
  }
  b.addShape(new CANNON.Sphere(2.9), L3(0, 6.4, 0));
  b.position.set(p.x, p.y + 0.07, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  b.allowSleep = false;
  addPart(e, g, b);
  let heat = 0,
    burn = 0,
    leak = false;
  e.use = () => control(e);
  e.ctlHint = 'Куля: ▲ — пальник угору, ▼ — спуск, джойстик — повільний дрейф. Вітер із меню несе далі.';
  e.modeText = () => 'Повітряна куля · висота ' + Math.max(0, b.position.y - ground(b.position.x, b.position.z)).toFixed(0) + ' м' + (leak ? ' · пробита!' : '');
  e.aux = () => [burn > 0 ? 1 : 0];
  e.setAux = (a) => (burn = a[0] ? 0.4 : 0);
  // Пробити купол може стріла, куля чи гострий удар.
  b.addEventListener('collide', (ev) => {
    if (ev.body.ent && /^(Куля|Спис)$/.test(ev.body.ent.kind) && !leak) {
      leak = true;
      toast('Кулю пробито! Вона падає');
    }
  });
  e.buttons = [
    [
      'Мішок униз',
      () => {
        const o = b.pointToWorldFrame(L3(1.3, -0.4, 0));
        spawn('sandbag', o.x, o.y - 0.5, o.z, b.velocity.x, b.velocity.y - 2, b.velocity.z);
        heat += 3;
        snd('drop', { vol: 0.7 });
      },
      true,
    ],
    [
      'Залатати',
      () => {
        leak = false;
        toast('Купол цілий');
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    burn -= dt;
    g.userData.f.visible = burn > 0;
    if (burn > 0) {
      g.userData.f.scale.y = 0.8 + Math.random() * 0.5;
      hold('burner', 'fire', { at: b.position, vol: 0.9, far: 60 });
    }
    if (e.remote) return;
    const v = b.velocity,
      mine = S.ctl === e;
    if (mine && keys.up) burn = 0.15;
    const want = leak ? -5 : mine && keys.up ? 6 : mine && keys.dn ? -5 : mine ? 0 : -1.6;
    heat += (want - heat) * Math.min(1, dt * 0.9);
    v.y += (heat - v.y) * Math.min(1, dt * 2.2) - world.gravity.y * dt;
    if (b.position.y > 225 && v.y > 0) v.y = 0;
    const s = Math.sin(e.yaw),
      c = Math.cos(e.yaw),
      up = b.position.y - ground(b.position.x, b.position.z) > 1;
    if (mine) {
      if (up) {
        v.x += (-s * joy.y + c * joy.x) * 5 * dt;
        v.z += (-c * joy.y - s * joy.x) * 5 * dt;
      }
      bump('balloonT', up ? dt : 0);
    }
    if (up && SET.wind) v.x += SET.wind * 0.12 * dt;
    // Кошик завжди висить рівно.
    const u = b.vectorToWorldFrame(UP);
    b.angularVelocity.x += -u.z * dt * 14;
    b.angularVelocity.z += u.x * dt * 14;
    b.angularVelocity.y *= 0.95;
  };
  return e;
}

/* Ракетоплан: сідає вертикально на тязі */

const landVis = () => {
  const w = MT.white,
    n = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.4, 24), MT.red),
    g = group(tube(0.7, 0.8, 2.8, w, 0, 0.6, 0, 24), n, orb(0.3, MT.cyan, 0, 1.2, -0.55), tube(0.45, 0.65, 0.4, MT.iron, 0, -1, 0));
  n.position.y = 2.7;
  g.add(tube(0.81, 0.82, 0.2, MT.red, 0, -0.5, 0, 24));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78,
      f = block(0.08, 1.2, 0.8, MT.red, Math.cos(a) * 1, -0.7, Math.sin(a) * 1);
    f.rotation.y = -a + Math.PI / 2;
    g.add(f, orb(0.12, MT.iron, Math.cos(a) * 1.25, -1.35, Math.sin(a) * 1.25));
  }
  return g;
};

function lander(p) {
  const e = mkEnt('Ракетоплан', { yaw: S.yaw, vehicle: true, camDist: 10, camH: 3, live: true }),
    g = landVis(),
    b = new CANNON.Body({ mass: 200, linearDamping: 0.03, angularDamping: 0.7 });
  vbox(b, 1.4, 3, 1.4, 0, 0.5, 0);
  vbox(b, 2.2, 0.3, 2.2, 0, -1.3, 0);
  b.position.set(p.x, p.y + 1.47, p.z);
  b.allowSleep = false;
  addPart(e, g, b);
  let th = 0,
    auto = false,
    air = false,
    vy = 0;
  e.use = () => control(e);
  e.ctlHint = 'Ракетоплан: ▲ — тяга, джойстик — нахил. М’яко сядь (до 3 м/с) — отримаєш очки. «Автопосадка» сяде сама.';
  e.engF = () => [60 + th * 90, 0.05];
  e.modeText = () => `Ракетоплан · ${Math.max(0, b.position.y - 1.4 - ground(b.position.x, b.position.z)).toFixed(0)} м · ${b.velocity.y > 0 ? '↑' : '↓'}${Math.abs(b.velocity.y).toFixed(1)} м/с`;
  e.aux = () => [Math.round(th * 10)];
  e.setAux = (a) => (th = a[0] / 10);
  e.buttons = [
    [
      'Автопосадка',
      () => {
        auto = !auto;
        toast(auto ? 'Комп’ютер саджає ракету' : 'Керуєш сам');
      },
      true,
    ],
    [
      'Старт',
      () => {
        b.velocity.y += 14;
        snd('rocket', { vol: 1 });
        burst(b.position.vsub(L3(0, 1.4, 0)), 26, [0xcccccc, 0xff9a3a], { s: 0.4, v: 5, up: 0.3 });
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    if (th > 0.05) {
      const o = b.pointToWorldFrame(L3(rnd(0.4), -1.3, rnd(0.4))),
        d = b.vectorToWorldFrame(L3(0, -1, 0));
      puff(o.x, o.y, o.z, Math.random() < 0.6 ? 0xffb040 : 0xff6a1a, 0.2 + th * 0.2, 0.4, b.velocity.y + d.y * 12, d.x * 12, d.z * 12);
      hold('lander', 'jet', { at: b.position, vol: 0.4 + th * 0.6, rate: 0.6, far: 90 });
    }
    if (e.remote) return;
    const mine = S.ctl === e,
      h = b.position.y - 1.45 - ground(b.position.x, b.position.z),
      v = b.velocity,
      G = -world.gravity.y;
    let want = mine && keys.up ? 1 : 0,
      jx = mine ? joy.x : 0,
      jy = mine ? joy.y : 0;
    if (!mine && h > 1) auto = true;
    if (auto) {
      const lim = -Math.max(1.2, Math.min(18, Math.sqrt(Math.max(0, h) * 9)));
      want = v.y < lim ? 1 : 0;
      jx = jy = 0;
      const s = Math.sin(e.yaw),
        c = Math.cos(e.yaw);
      jy = Math.max(-0.6, Math.min(0.6, (v.x * s + v.z * c) * 0.2));
      jx = Math.max(-0.6, Math.min(0.6, -(v.x * c - v.z * s) * 0.2));
      if (h < 0.25) auto = false;
    }
    th += (want - th) * Math.min(1, dt * 7);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-jy * 0.45, e.yaw, -jx * 0.45, 'YXZ')),
      k = Math.min(1, dt * 2.5);
    if (h > 0.3) {
      b.quaternion.slerp(new CANNON.Quaternion(q.x, q.y, q.z, q.w), k, b.quaternion);
      b.angularVelocity.scale(0.8, b.angularVelocity);
    }
    const u = b.vectorToWorldFrame(UP);
    v.vadd(u.scale(th * Math.max(24, G * 2.4) * dt), v);
    if (b.position.y > 235 && v.y > 0) v.y = 0;
    if (h > 5) air = true;
    if (air && h < 0.35) {
      air = false;
      const s = Math.abs(vy);
      if (mine && s < 3) {
        addScore(20);
        bump('landing');
        snd('win', { vol: 0.7 });
        toast('Ідеальна посадка! +20');
      } else if (s > 14) {
        e.boom = true;
        e.power = 1.4;
      }
    }
    vy = v.y;
  };
  return e;
}

/* Бойовий робот */

const mechVis = () => {
  const m = col(0x5a6a7a, { roughness: 0.4, metalness: 0.4 }),
    g = group(block(1.5, 1.2, 1.3, m, 0, 1, 0), block(0.9, 0.5, 0.2, MT.cyan, 0, 1.2, -0.66), block(1, 0.4, 0.9, MT.iron, 0, 0.25, 0), block(1.2, 0.5, 0.6, MT.iron, 0, 1.8, 0.3)),
    ls = [];
  for (const s of [-1, 1]) {
    const l = new THREE.Group();
    l.add(block(0.4, 1, 0.45, m, 0, -0.45, 0.1), block(0.34, 0.9, 0.36, MT.iron, 0, -1.2, -0.05), block(0.6, 0.2, 1, m, 0, -1.65, -0.15));
    l.position.set(s * 0.55, 0.25, 0);
    const gn = tube(0.12, 0.14, 1.3, MT.carbon, s * 1.05, 0.8, -0.6, 14);
    gn.rotation.x = Math.PI / 2;
    g.add(l, gn, block(0.45, 0.5, 0.6, m, s * 1, 0.95, 0));
    ls.push(l);
  }
  g.userData.legs = ls;
  return g;
};

function mech(p) {
  const e = mkEnt('Бойовий робот', { yaw: S.yaw, vehicle: true, camDist: 8, camH: 3.2, live: true }),
    g = mechVis(),
    b = new CANNON.Body({ mass: 400, material: MC });
  vbox(b, 1.7, 1.9, 1.3, 0, 1, 0);
  for (const s of [-0.45, 0.45]) b.addShape(new CANNON.Sphere(0.5), L3(s, -0.98, 0));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.position.set(p.x, p.y + 1.5, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  let t = 0,
    cd = 0,
    side = 1,
    air = 0,
    gun = 0,
    st = 0;
  const shot = (big) => {
    if (cd > 0) return;
    side = -side;
    const o = b.pointToWorldFrame(L3(side * 1.05, 0.9, -1.6)),
      s = Math.sin(S.dpitch + 0.18),
      d = new THREE.Vector3(-Math.sin(e.yaw) * Math.cos(S.dpitch), s, -Math.cos(e.yaw) * Math.cos(S.dpitch)).normalize();
    if (big) {
      cd = 0.9;
      snd('rocket', { at: o, vol: 0.9 });
      rocket(new THREE.Vector3(o.x, o.y, o.z), d, true);
    } else {
      cd = 0.09;
      bullet(o, d);
      snd('gun', { at: o, vol: 0.7, gap: 60 });
    }
  };
  e.use = () => control(e);
  e.ctlHint = 'Робот: джойстик — кроки й поворот, ▲ — стрибок на двигунах. Кулемет і ракети стріляють туди, куди дивишся.';
  e.modeText = () => 'Бойовий робот';
  e.buttons = [
    ['Кулемет', () => (gun = 1.2), true],
    ['Ракета', () => shot(true), true],
    [
      'Удар ногою',
      () => {
        if (cd > 0) return;
        cd = 0.8;
        S.shake = Math.max(S.shake, 0.25);
        snd('hitHeavy', { at: b.position, vol: 1.2, rate: 0.7 });
        burst(b.position.vsub(L3(0, 1.3, 0)), 18, [0x9a8a6a], { s: 0.25, v: 5, up: 0.5 });
        bodiesFor((o, m, x) => {
          if (x === e) return;
          const k = o.position.vsub(b.position),
            d = k.length();
          if (d > 6 || !x) return;
          k.y = 0;
          k.normalize();
          const s = Math.min(1.6, 60 / m) * (1 - d / 7);
          o.velocity.vadd(L3(k.x * 9 * s, 6 * s, k.z * 9 * s), o.velocity);
          o.wakeUp();
          if (x.hurt) x.hurt(5);
        });
      },
    ],
    ['Вийти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    cd -= dt;
    const mine = S.ctl === e,
      v = b.velocity,
      gr = b.position.y - 1.48 - ground(b.position.x, b.position.z) < 0.15 || Math.abs(v.y) < 0.1;
    if (gun > 0 && !e.remote) {
      gun -= dt;
      if (mine) shot(false);
    }
    if (!e.remote) {
      const s = Math.sin(e.yaw),
        c = Math.cos(e.yaw),
        k = Math.min(1, dt * (gr ? 7 : 1.5)),
        jy = mine ? joy.y : 0;
      if (mine) e.yaw -= joy.x * dt * 1.7;
      v.x += (-s * jy * 6.5 - v.x) * k;
      v.z += (-c * jy * 6.5 - v.z) * k;
      holdSlope(b, -world.gravity.y, dt);
      if (gr) air = 1.3;
      if (mine && keys.up && air > 0) {
        air -= dt;
        v.y += (7 - v.y) * Math.min(1, dt * 5) - world.gravity.y * dt;
        for (const x of [-0.5, 0.5]) {
          const o = b.pointToWorldFrame(L3(x, 0.3, 0.8));
          puff(o.x, o.y, o.z, 0xffa040, 0.18, 0.35, -6);
        }
        hold('mech', 'jet', { at: b.position, vol: 0.6 });
      }
      b.quaternion.setFromAxisAngle(UP, e.yaw);
    }
    const sp = Math.hypot(v.x, v.z);
    t += dt * Math.min(9, sp * 1.3);
    g.userData.legs.forEach((l, i) => (l.rotation.x = Math.sin(t + i * Math.PI) * Math.min(0.55, sp * 0.12)));
    st -= dt * sp;
    if (st <= 0 && sp > 0.5 && gr) {
      st = 2.5;
      snd('hitHeavy', { at: b.position, vol: 0.5, rate: 0.6 });
    }
  };
  return e;
}

export const FLEET = [
  ['bus', 'Автобус', busVis, bus],
  ['dumper', 'Самоскид', dumpVis, dumper],
  ['moto', 'Мотоцикл', motoVis, moto],
  ['kart', 'Карт', kartVis, kart],
  ['monster', 'Монстр-трак', monVis, monster],
  ['police', 'Поліцейська машина', polVis, police],
  ['firetruck', 'Пожежна машина', fireVis, firetruck],
  ['dozer', 'Бульдозер', dozVis, dozer],
  ['airship', 'Повітряна куля', abVis, airship],
  ['lander', 'Ракетоплан', landVis, lander],
  ['mech', 'Бойовий робот', mechVis, mech],
];

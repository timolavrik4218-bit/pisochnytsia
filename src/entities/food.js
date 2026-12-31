// Їжа: з’їси — отримаєш ефект.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { boost } from '../game/boost.js';
import { addFuel } from '../game/jetpack.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { bodiesFor } from './core.js';
import { FWC } from './explosives.js';
import { addScore } from './sport.js';
import { L3, block, burst, col, group, lum, onHit, orb, rnd, solid, spawn, tube } from './kit.js';

const munch = (e, cs) => {
  snd('hitSoft', { vol: 0.9, rate: 1.5, gap: 0 });
  burst(e.parts[0].body.position, 10, cs, { s: 0.05, v: 1.5 });
  bump('eat');
};

const eaten = (e) => (e.quiet = e.gone = true);

// Проста страва: з’їв — ефект.
const dish = (kind, vis, mass, up, box, cs, eat) => (p) => {
  const { e } = solid(kind, p, mass, up, vis(), [box]);
  e.use = () => {
    munch(e, cs);
    eat(e);
    eaten(e);
  };
  return e;
};

const appleVis = () => {
  const a = orb(0.17, col(0xd8322b, { roughness: 0.3 })),
    l = block(0.1, 0.015, 0.05, col(0x3f9a3a), 0.06, 0.2, 0);
  a.scale.y = 0.92;
  return group(a, block(0.02, 0.09, 0.02, MT.woodb, 0, 0.18, 0), l);
};

const apple = dish('Яблуко', appleVis, 0.5, 0.17, [0.28, 0.3, 0.28], [0xd8322b, 0xf4e8c0], () => {
  addFuel(35);
  toast('Яблуко: +35% палива для джетпака');
});

/* Торт на шість шматків */

const slice = (i) => {
  const g = new THREE.Group(),
    a = (i / 6) * Math.PI * 2,
    w = Math.PI / 3 - 0.03;
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.18, 6, 1, false, a, w), col(0x8a5230)), new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 6, 1, false, a, w), col(0xfff0f4)), new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.18, 6, 1, false, a, w), col(0x8a5230)), new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.07, 6, 1, false, a, w), col(0xff8ab8, { roughness: 0.35 })));
  [-0.14, -0.03, 0.09, 0.2].forEach((y, k) => (g.children[k].position.y = y));
  const x = Math.sin(a + w / 2) * 0.33,
    z = Math.cos(a + w / 2) * 0.33,
    fl = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 6), lum(0xffc040));
  fl.position.set(x, 0.45, z);
  fl.name = 'fl';
  g.add(tube(0.02, 0.02, 0.17, col(i % 2 ? 0x5ad1ff : 0xffe14a), x, 0.31, z, 8), fl);
  return g;
};

const cakeVis = () => {
  const g = group(tube(0.65, 0.65, 0.03, MT.steel, 0, -0.25, 0, 28));
  g.userData.s = [];
  for (let i = 0; i < 6; i++) {
    const s = slice(i);
    g.add(s);
    g.userData.s.push(s);
  }
  return g;
};

function cake(p) {
  const { e, b, g } = solid('Торт', p, 4, 0.27, cakeVis(), [[0.95, 0.52, 0.95]], { keep: true, live: true });
  let left = 6,
    lit = 1;
  const look = () =>
    g.userData.s.forEach((s, i) => {
      s.visible = i < left;
      s.getObjectByName('fl').visible = !!lit;
    });
  e.aux = () => [left, lit];
  e.setAux = (a) => {
    [left, lit] = a;
    look();
  };
  e.info = () => 'шматків: ' + left;
  e.use = () => {
    if (lit) {
      lit = 0;
      look();
      snd('fizz', { vol: 0.5 });
      snd('cheer', { vol: 0.6 });
      burst(L3(b.position.x, b.position.y + 0.6, b.position.z), 40, FWC, { v: 3, up: 3, s: 0.06, life: 1.4 });
      toast('Свічки задуто, загадай бажання. Тепер можна їсти');
      return;
    }
    left--;
    munch(e, [0xff8ab8, 0x8a5230]);
    boost('jump', 2.5, 15, 'Шматок торта: стрибаєш вище 15 секунд');
    if (left <= 0) eaten(e);
    else look();
  };
  return e;
}

/* Кавун */

const melonVis = () => {
  const m = orb(0.42, col(0x2f7a34, { roughness: 0.4 })),
    g = group(m);
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.415, 0.022, 6, 28), col(0x17451c));
    r.rotation.y = (i / 6) * Math.PI;
    g.add(r);
  }
  return g;
};

function melon(p) {
  const { e, b } = solid('Кавун', p, 7, 0.42, melonVis(), [], {});
  b.addShape(new CANNON.Sphere(0.42));
  b.updateMassProperties();
  const split = () => {
    const q = b.position;
    eaten(e);
    snd('hitSoft', { at: q, vol: 1, rate: 0.6 });
    snd('splash', { at: q, vol: 0.5, rate: 1.4 });
    burst(q, 26, [0xe8344a, 0xff6a7a, 0x1a1a1a], { v: 3 });
    for (let i = 0; i < 5; i++) spawn('mslice', q.x + Math.cos(i * 1.26) * 0.35, q.y - 0.2, q.z + Math.sin(i * 1.26) * 0.35, Math.cos(i * 1.26) * 3, 2.5, Math.sin(i * 1.26) * 3);
  };
  e.use = split;
  e.hurt = split;
  onHit(e, 5.5, split);
  return e;
}

const msVis = () => {
  const w = (r, h, c) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14, 1, false, 0, Math.PI), col(c, { roughness: 0.4 }));
    m.rotation.x = Math.PI / 2;
    m.rotation.y = Math.PI / 2;
    return m;
  };
  return group(w(0.26, 0.08, 0x2f7a34), w(0.235, 0.09, 0xe8f0d0), w(0.215, 0.1, 0xe8344a));
};

const mslice = dish('Скибка кавуна', msVis, 0.6, 0.15, [0.5, 0.24, 0.1], [0xe8344a], () => {
  addFuel(12);
  boost('speed', 1.3, 8, 'Соковито! Трохи швидше на 8 секунд');
});

/* Банан і шкірка */

const banVis = () => {
  const g = new THREE.Group(),
    m = col(0xffd92e, { roughness: 0.45 });
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.32,
      s = tube(0.055 - Math.abs(i - 2) * 0.008, 0.055 - Math.abs(i - 2) * 0.008, 0.16, m, Math.sin(a) * 0.4, 0.4 - Math.cos(a) * 0.4, 0, 8);
    s.rotation.z = Math.PI / 2 + a;
    g.add(s);
  }
  g.add(orb(0.025, MT.woodb, -0.3, 0.13, 0));
  return g;
};

const banana = dish('Банан', banVis, 0.4, 0.08, [0.6, 0.14, 0.12], [0xffe88a], (e) => {
  const q = e.parts[0].body.position;
  spawn('peel', q.x, q.y, q.z);
  boost('speed', 1.4, 10, 'Банан з’їдено. Обережно зі шкіркою!');
});

const peelVis = () => {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const s = block(0.1, 0.02, 0.32, col(0xe8c22a), 0, 0, 0.15),
      a = new THREE.Group();
    s.rotation.x = 0.16;
    a.add(s);
    a.rotation.y = (i / 4) * Math.PI * 2 + 0.4;
    g.add(a);
  }
  return g;
};

function peel(p) {
  const { e, b } = solid('Бананова шкірка', p, 0.3, 0.04, peelVis(), [[0.5, 0.05, 0.5]], { live: true });
  let cd = 0;
  e.use = () => toast('Хто наступить, той посковзнеться');
  e.tick = (dt) => {
    cd -= dt;
    if (cd > 0) return;
    bodiesFor((o, m, t) => {
      if (t === e || cd > 0) return;
      const v = Math.hypot(o.velocity.x, o.velocity.z);
      if (v < 1.5 || Math.hypot(o.position.x - b.position.x, o.position.z - b.position.z) > 0.6 + Math.min(1.2, (o.boundingRadius || 0.4) * 0.6) || Math.abs(o.position.y - b.position.y) > 1.4) return;
      cd = 1.2;
      o.velocity.x *= 2.2;
      o.velocity.z *= 2.2;
      o.velocity.y += 2.5;
      snd('skid', { at: b.position, vol: 0.7, rate: 1.4 });
      snd('laugh', { at: b.position, vol: 0.4 });
      bump('peel');
      if (!t) {
        walk.slip = 0.9;
        walk.gT = 0;
        toast('Посковзнувся на шкірці!');
      } else {
        t.iceT = 1.5;
        o.angularVelocity.y += rnd(16);
        o.wakeUp();
      }
    });
  };
  return e;
}

const iceVis = () => {
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 14), col(0xd8a05a));
  c.rotation.x = Math.PI;
  c.position.y = -0.12;
  return group(c, orb(0.15, col(0xffc8dc), 0, 0.13, 0), orb(0.13, col(0x9a6a4a), 0.02, 0.3, 0), orb(0.04, col(0xd8322b), 0, 0.44, 0));
};

const icecream = dish('Морозиво', iceVis, 0.4, 0.33, [0.26, 0.62, 0.26], [0xffc8dc, 0xffffff], () => boost('frost', 1, 8, 'Крижаний подих на 8 секунд: дивись на ціль'));

const cupVis = () => group(tube(0.15, 0.11, 0.3, col(0xf4f4f0)), tube(0.155, 0.14, 0.12, col(0x8a5a34), 0, -0.02, 0), tube(0.16, 0.16, 0.03, col(0x4a3020), 0, 0.16, 0));

const coffee = dish('Кава', cupVis, 0.5, 0.16, [0.28, 0.32, 0.28], [0x4a3020], () => boost('speed', 2.2, 20, 'Кава: біжиш удвічі швидше 20 секунд'));

const pepVis = () => {
  const m = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.42, 10), col(0xe02818, { roughness: 0.25 }));
  m.rotation.z = -Math.PI / 2;
  const t = tube(0.02, 0.03, 0.12, col(0x3f9a3a), -0.26, 0.02, 0, 8);
  t.rotation.z = 1.2;
  return group(m, orb(0.08, col(0xe02818, { roughness: 0.25 }), -0.2, 0, 0), t);
};

const pepper = dish('Перець чилі', pepVis, 0.3, 0.09, [0.5, 0.14, 0.14], [0xff4a1a, 0xffcc33], () => {
  snd('ignite', { vol: 0.8 });
  boost('fire', 1, 7, 'Пече! 7 секунд дихаєш вогнем: дивись на ціль');
});

/* Газованка: струсни — полетить */

const sodaVis = () => group(tube(0.13, 0.13, 0.36, col(0xd8202a, { roughness: 0.25, metalness: 0.4 })), tube(0.1, 0.13, 0.05, MT.steel, 0, 0.2, 0), tube(0.13, 0.1, 0.05, MT.steel, 0, -0.2, 0), tube(0.132, 0.132, 0.08, col(0xffffff), 0, 0.02, 0));

function soda(p) {
  const { e, b } = solid('Газованка', p, 1, 0.23, sodaVis(), [[0.24, 0.45, 0.24]]);
  let t = 0;
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 3.5;
    snd('hiss', { at: b.position, vol: 0.8 });
    toast('Струснув! Тримайся далі');
  };
  onHit(e, 9, () => t <= 0 && (t = 3.5));
  e.tick = (dt) => {
    if (t <= 0) return;
    t -= dt;
    const u = b.vectorToWorldFrame(UP),
      q = b.pointToWorldFrame(L3(0, -0.25, 0));
    b.wakeUp();
    for (let i = 0; i < 2; i++) puff(q.x, q.y, q.z, 0xf4ece0, 0.1, 0.5, -u.y * 5 + rnd(2), -u.x * 5 + rnd(2), -u.z * 5 + rnd(2));
    if (t > 2.8) {
      b.angularVelocity.set(rnd(9), rnd(9), rnd(9));
      return;
    }
    b.velocity.vadd(u.scale(38 * dt), b.velocity);
    b.angularVelocity.x += rnd(20) * dt;
    b.angularVelocity.z += rnd(20) * dt;
    if (t > 0) return;
    eaten(e);
    snd('pop', { at: b.position, vol: 1 });
    burst(b.position, 24, [0xf4ece0, 0xffffff], { v: 4 });
    addScore(2);
  };
  return e;
}

const mushVis = () => {
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 10, 0, 6.3, 0, Math.PI / 2), col(0xd8281f, { roughness: 0.35 }));
  c.position.y = 0.05;
  const g = group(tube(0.1, 0.13, 0.34, col(0xf4ecd8), 0, -0.08, 0), c);
  for (const [a, h] of [[0, 0.17], [1.3, 0.12], [2.6, 0.18], [3.9, 0.12], [5.1, 0.16]]) g.add(orb(0.045, col(0xffffff), Math.cos(a) * 0.2, 0.05 + h, Math.sin(a) * 0.2));
  return g;
};

const mushroom = dish('Чарівний гриб', mushVis, 0.5, 0.25, [0.42, 0.5, 0.42], [0xd8281f, 0xffffff], () => {
  snd('inflate', { vol: 0.8, rate: 0.6 });
  boost('tall', 3, 25);
  boost('jump', 3, 25, 'Ти велетень на 25 секунд!');
});

/* Яйце: розіб’ється — вилупиться курча */

const eggVis = () => {
  const m = orb(0.16, col(0xf6ead2, { roughness: 0.5 }));
  m.scale.y = 1.3;
  return group(m);
};

function egg(p) {
  const { e, b } = solid('Яйце', p, 0.3, 0.21, eggVis(), [[0.24, 0.4, 0.24]]);
  const crack = () => {
    const q = b.position;
    eaten(e);
    snd('glassCrack', { at: q, vol: 0.5, rate: 1.6 });
    burst(q, 14, [0xf6ead2, 0xffc21f], { v: 1.6, s: 0.06 });
    if (Math.random() < 0.6) spawn('chicken', q.x, q.y - 0.15, q.z);
  };
  e.use = () => {
    crack();
    toast('Хто там вилупився?');
  };
  onHit(e, 4, crack);
  return e;
}

export const FOOD = [
  ['apple', 'Яблуко', appleVis, apple],
  ['cake', 'Торт', cakeVis, cake],
  ['melon', 'Кавун', melonVis, melon],
  ['banana', 'Банан', banVis, banana],
  ['icecream', 'Морозиво', iceVis, icecream],
  ['coffee', 'Кава', cupVis, coffee],
  ['pepper', 'Перець чилі', pepVis, pepper],
  ['soda', 'Газованка', sodaVis, soda],
  ['mushroom', 'Чарівний гриб', mushVis, mushroom],
  ['egg', 'Яйце', eggVis, egg],
];

export const FOOD_X = { mslice, peel };

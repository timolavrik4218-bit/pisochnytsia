// Вибухи, зброя й стихії: C4, петарди, дим, спалах, напалм, антиматерія, цукеркова бомба, імпульсна, баліста,
// гейзер, хмара, біла діра, зона часу.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { explode } from '../game/explosions.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { UP, world } from '../physics/world.js';
import { bolt } from '../render/bolt.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { exitCtl } from '../vehicles/control.js';
import { ground } from '../world/terrain.js';
import { addPart, bodiesFor, ents, mkEnt } from './core.js';
import { FWC } from './explosives.js';
import { block, fixed, orb, tube, vbox } from './fun.js';
import { L3, any, burst, col, douse, ghost, group, later, lum, onHit, rnd, screen, solid, spawn, text, turn } from './kit.js';
import { setFire } from './modifiers.js';
import { addScore } from './sport.js';

// Спільне для бомб із запалом: «Дія» чи кнопка запускає відлік.
function charge(e, sec, bang, say) {
  let f = null;
  e.trig = e.use = () => {
    if (f != null) return;
    f = sec;
    snd('fuse', { at: e.parts[0].body.position, vol: 0.7 });
    toast(say);
  };
  e.dyn = false;
  e.info = () => (f == null ? 'готово' : f.toFixed(1) + ' с');
  // Чужий вибух і вогонь підпалюють запал.
  e.hurt = () => f == null && (f = 0.15 + Math.random() * 0.3);
  e.cook = (dt) => {
    if (e.fire > 0 && f == null) f = 0.6;
    if (f == null) return 0;
    f -= dt;
    if (f <= 0 && !e.gone) {
      e.quiet = e.gone = true;
      const p = e.parts[0].body.position.clone();
      later(() => bang(p));
    }
    return f;
  };
  e.tick = (dt) => {
    const k = e.cook(dt);
    if (k > 0 && Math.random() < 0.5) {
      const q = e.parts[0].body.position;
      puff(q.x, q.y + 0.35, q.z, 0xffb040, 0.05, 0.4, 1.5, rnd(1), rnd(1));
    }
  };
  return e;
}

/* C4: липне до всього */

const c4Vis = () => {
  const l = orb(0.03, lum(0xff2a2a), 0.12, 0.09, 0),
    g = group(block(0.44, 0.14, 0.28, col(0xd8d0b0)), block(0.06, 0.15, 0.29, MT.black, -0.14, 0, 0), block(0.06, 0.15, 0.29, MT.black, 0.02, 0, 0), block(0.14, 0.05, 0.14, MT.carbon, 0.13, 0.08, 0), l);
  g.userData.l = l;
  return g;
};

const c4all = () => ents.filter((t) => t.c4 && !t.remote && !t.dead);

function c4(p) {
  const { e, b, g } = solid('C4', p, 2, 0.08, c4Vis(), [[0.44, 0.16, 0.28]], { c4: true });
  let stuck = null,
    t = 0,
    go = 0;
  // Прилипає до першого, чого торкнеться.
  b.addEventListener('collide', (ev) => {
    const o = ev.body;
    if (stuck || e.remote || (walk && o === walk.b) || (o.ent && o.ent.c4)) return;
    stuck = o;
    later(() => {
      if (e.dead || (o.ent && o.ent.dead)) return (stuck = null);
      if (!o.ent) return;
      const c = new CANNON.LockConstraint(o, b, { maxForce: 1e5 });
      c.collideConnected = false;
      world.addConstraint(c);
      e.cons.push(c);
      (o.ent.cons = o.ent.cons || []).push(c);
      snd('clamp', { at: b.position, vol: 0.6 });
    });
  });
  e.hurt = () => go || (go = 0.1 + Math.random() * 0.15);
  e.info = () => 'зарядів: ' + c4all().length;
  e.use = () => {
    const a = c4all();
    a.forEach((x, i) => x.arm(1 + i * 0.12));
    snd('beep', { vol: 0.9 });
    toast('Детонатор! Підривається зарядів: ' + a.length);
  };
  e.trig = () => e.arm(0.05);
  e.arm = (s) => (go = go || s);
  e.tick = (dt) => {
    t += dt;
    g.userData.l.visible = (t * (go ? 12 : 1)) % 1 < 0.5;
    if (e.fire > 0 && !go) go = 0.5;
    if (!go) return;
    go -= dt;
    if (go <= 0) {
      go = 0.01;
      e.power = 1.1;
      e.boom = true;
    }
  };
  return e;
}

/* Петарди: ланцюжок маленьких вибухів */

const petVis = () => {
  const g = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const m = tube(0.045, 0.045, 0.2, i % 2 ? MT.red : col(0xd8a02a), (i % 2 ? 0.08 : -0.08), 0, (i - 5.5) * 0.08, 8);
    m.rotation.z = Math.PI / 2;
    g.add(m);
  }
  g.add(block(0.015, 0.015, 1.1, MT.white, 0, 0.03, 0));
  return g;
};

function petards(p) {
  const { e, b } = solid('Петарди', p, 1, 0.06, petVis(), [[0.3, 0.1, 0.96]]);
  let n = 0,
    t = 0;
  e.trig = e.use = () => {
    if (n) return;
    n = 26;
    t = 0.8;
    snd('fuse', { at: b.position, vol: 0.7 });
  };
  e.hurt = () => e.use();
  e.tick = (dt) => {
    if (e.fire > 0) e.use();
    if (!n) return;
    t -= dt;
    if (t > 0) return;
    t = 0.05 + Math.random() * 0.12;
    const q = b.position;
    snd('pop', { at: q, vol: 0.9, rate: 0.7 + Math.random() * 0.6, gap: 0, far: 60 });
    burst(q, 5, [0xffe14a, 0xff7a1a, 0xffffff], { v: 4, s: 0.06, life: 0.4 });
    b.wakeUp();
    b.velocity.set(rnd(5), 2 + Math.random() * 2.5, rnd(5));
    b.angularVelocity.set(rnd(16), rnd(16), rnd(16));
    // Живі лякаються тріску, а легке розлітається.
    bodiesFor((o, m, x) => {
      if (x === e || !x || o.position.distanceTo(q) > 2.5) return;
      const d = o.position.vsub(q);
      d.normalize();
      o.velocity.vadd(d.scale(Math.min(3, 14 / m)), o.velocity);
      o.wakeUp();
      if (x.balloon) x.pop = true;
    });
    if (--n <= 0) e.quiet = e.gone = true;
  };
  return e;
}

/* Димова шашка */

const smVis = () => group(tube(0.14, 0.14, 0.42, col(0x6a7a6a)), tube(0.145, 0.145, 0.08, MT.white, 0, 0.05, 0), tube(0.06, 0.1, 0.08, MT.steel, 0, 0.24, 0), block(0.03, 0.2, 0.05, MT.steel, 0.12, 0.17, 0));

const SMC = [[0xcfd4d8, 0xb8bec4], [0xff5a5a, 0xe04a4a], [0x5a9aff, 0x3a7ae0], [0x6ae06a, 0x4ac04a]];

function smoke(p) {
  const { e, b } = solid('Димова шашка', p, 1.4, 0.23, smVis(), [[0.28, 0.44, 0.28]], { live: true });
  let t = 0,
    c = 0;
  e.aux = () => [t > 0 ? 1 : 0, c];
  e.setAux = (a) => {
    e.smoky = !!a[0];
    t = a[0] ? 5 : 0;
    c = SMC[a[1]] ? a[1] : 0;
  };
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 18;
    c = (Math.random() * SMC.length) | 0;
    e.smoky = true;
    toast('Дим на 18 секунд: у ньому тебе не бачать ні зомбі, ні павуки');
  };
  e.tick = (dt) => {
    if (t <= 0) return;
    t -= dt;
    const q = b.position;
    hold('smoke' + (e.id || ''), 'hiss', { at: q, vol: 0.4, far: 25 });
    for (let i = 0; i < 2; i++) puff(q.x + rnd(1), q.y + 0.3, q.z + rnd(1), any(SMC[c]), 0.8 + Math.random() * 0.9, 3.2, 0.7 + Math.random(), rnd(3), rnd(3));
    if (walk && walk.b.position.distanceTo(q) < 5) S.hidden = performance.now() + 300;
    if (t <= 0 && !e.remote) e.quiet = e.gone = true;
  };
  return e;
}

/* Світлошумова */

const flVis = () => group(tube(0.13, 0.13, 0.4, MT.steel), tube(0.135, 0.135, 0.05, MT.black, 0, 0.12, 0), tube(0.135, 0.135, 0.05, MT.black, 0, -0.12, 0), tube(0.06, 0.08, 0.1, MT.iron, 0, 0.24, 0), block(0.03, 0.24, 0.05, MT.steel, 0.12, 0.14, 0));

export function whiteout(k) {
  const f = $('#flash');
  f.style.transition = 'none';
  f.style.opacity = k;
  requestAnimationFrame(() => {
    f.style.transition = 'opacity 2.5s ease-in';
    f.style.opacity = 0;
  });
}

function flashb(p) {
  const { e } = solid('Світлошумова граната', p, 1.2, 0.22, flVis(), [[0.26, 0.44, 0.26]]);
  return charge(
    e,
    1.5,
    (q) => {
      const d = cam.position.distanceTo(q);
      snd('boomSmall', { at: q, vol: 1.2, rate: 1.6 });
      burst(q, 26, [0xffffff, 0xfff4b0], { v: 7, s: 0.2 });
      if (d < 25 && !S.photo) whiteout(Math.min(0.85, 14 / (d + 6)));
      let n = 0;
      for (const t of ents)
        if ((t.hurt || t.beast) && !t.remote && t.parts[0].body.position.distanceTo(q) < 16) {
          t.stun = 8;
          n++;
        }
      toast('Спалах! Приголомшено живих: ' + n);
    },
    'Відвернися! Спалах за півтори секунди',
  );
}

/* Напалм */

const napVis = () => {
  const m = col(0x4a5a3a, { metalness: 0.3 }),
    b = tube(0.24, 0.24, 1.1, m);
  const g = group(b, orb(0.24, m, 0, 0.55, 0), orb(0.24, m, 0, -0.55, 0), tube(0.245, 0.245, 0.12, MT.orange, 0, 0.25, 0));
  for (let i = 0; i < 4; i++) {
    const f = block(0.02, 0.3, 0.22, m, Math.cos((i * Math.PI) / 2) * 0.28, -0.6, Math.sin((i * Math.PI) / 2) * 0.28);
    f.rotation.y = (-i * Math.PI) / 2 + Math.PI / 2;
    g.add(f);
  }
  return g;
};

function napalm(p) {
  const { e, b } = solid('Напалм', p, 14, 0.82, napVis(), [[0.44, 1.6, 0.44]]);
  onHit(e, 9, () => e.hurt());
  return charge(
    e,
    2,
    (q) => {
      explode(q, 0.7);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28,
          r = 1 + Math.random() * 4;
        spawn('flame', q.x + Math.cos(a) * r, Math.max(ground(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r), q.y - 1), q.z + Math.sin(a) * r, Math.cos(a) * 4, 3, Math.sin(a) * 4);
      }
    },
    'Напалм спалахне за 2 секунди. Відійди!',
  );
}

function flame(p) {
  const e = mkEnt('Палаюча калюжа', { live: true }),
    b = new CANNON.Body({ mass: 2, linearDamping: 0.6, angularDamping: 0.9 }),
    L = new Glow(0xff7a20, 1.4, 9, 1.2),
    g = group(tube(0.7, 0.8, 0.04, lum(0xff8a1a), 0, 0, 0, 14));
  L.position.y = 0.8;
  g.add(L);
  vbox(b, 0.7, 0.06, 0.7);
  b.position.set(p.x, p.y + 0.1, p.z);
  addPart(e, g, b);
  let t = 14 + Math.random() * 4,
    c = 0;
  e.tick = (dt) => {
    t -= dt;
    c -= dt;
    const q = b.position;
    puff(q.x + rnd(1.2), q.y + 0.1, q.z + rnd(1.2), any([0xffcc33, 0xff7a1a, 0x552211]), 0.22, 0.8, 2.6);
    L.intensity = 1.2 + Math.random() * 0.5;
    hold('nap', 'fire', { at: q, vol: 0.5, far: 35 });
    if (e.remote) return;
    if (t <= 0 || ents.some((x) => x.wetAt && x.wetAt(q))) e.quiet = e.gone = true;
    if (c > 0) return;
    c = 0.3;
    for (const x of ents)
      if (x !== e && x.sid !== 'flame' && !x.remote && x.parts.some((k) => k.body.position.distanceTo(q) < 1.3)) {
        if (x.hurt) x.hurt(1);
        if (!(x.fire > 0) && !x.burnt) setFire(x);
      }
    if (walk && walk.b.position.distanceTo(q) < 1.1) {
      walk.b.velocity.y = 6;
      walk.gT = 0;
      snd('fizz', { at: q, vol: 0.7 });
      toast('Гаряче!');
    }
  };
  return e;
}

/* Антиматерія: стирає все в кулі й лишає порожнечу */

const antiVis = () => {
  const c = orb(0.17, lum(0xc86aff), 0, 0, 0),
    a = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 28), lum(0x6affff)),
    r = a.clone();
  r.rotation.x = Math.PI / 2;
  const g = group(c, a, r, tube(0.3, 0.36, 0.1, MT.carbon, 0, 0.42, 0), tube(0.36, 0.3, 0.1, MT.carbon, 0, -0.42, 0));
  for (let i = 0; i < 3; i++) g.add(tube(0.02, 0.02, 0.8, MT.steel, Math.cos(i * 2.1) * 0.32, 0, Math.sin(i * 2.1) * 0.32, 6));
  g.userData = { c, a, r };
  return g;
};

function antimat(p) {
  const { e, b, g } = solid('Антиматерія', p, 8, 0.48, antiVis(), [[0.62, 0.94, 0.62]]);
  onHit(e, 10, () => e.hurt());
  charge(
    e,
    3,
    (q) => {
      snd('hole', { at: q, vol: 1.3, rate: 1.8 });
      snd('nuke', { at: q, vol: 0.6, rate: 1.6 });
      for (let i = 0; i < 60; i++) {
        const a = Math.random() * 6.28,
          y = Math.random() * 2 - 1,
          r = Math.sqrt(1 - y * y);
        puff(q.x + Math.cos(a) * r * 8, q.y + y * 8, q.z + Math.sin(a) * r * 8, any([0xc86aff, 0x6affff, 0xffffff]), 0.25, 0.7, -y * 11, -Math.cos(a) * r * 11, -Math.sin(a) * r * 11);
      }
      let n = 0;
      for (const t of ents.slice())
        if (!t.remote && !t.block && t.parts[0].body.position.distanceTo(q) < 8 && S.ctl !== t) {
          t.quiet = t.gone = true;
          n++;
        }
      if (walk && walk.b.position.distanceTo(q) < 9) {
        const d = walk.b.position.vsub(q);
        d.normalize();
        walk.b.velocity.set(d.x * 20, 12, d.z * 20);
        walk.gT = 0;
      }
      S.shake = Math.max(S.shake, 0.6);
      bump('anti', n);
      toast('Зникло предметів: ' + n);
    },
    'Антиматерія зітре все в радіусі 8 м за 3 секунди!',
  );
  const tick = e.tick;
  let t = 0;
  e.tick = (dt) => {
    tick(dt);
    t += dt * (e.info() === 'готово' ? 1.5 : 9);
    g.userData.a.rotation.y = t;
    g.userData.r.rotation.y = t * 0.7;
    g.userData.c.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
  };
  return e;
}

/* Цукеркова бомба */

const cbVis = () => {
  const g = group(orb(0.36, col(0xff7ac0, { roughness: 0.25 })));
  for (let i = 0; i < 14; i++) {
    const y = 1 - (i / 13) * 2,
      r = Math.sqrt(1 - y * y),
      a = i * 2.4;
    g.add(orb(0.06, col(FWC[i % FWC.length], { roughness: 0.3 }), Math.cos(a) * r * 0.35, y * 0.35, Math.sin(a) * r * 0.35));
  }
  g.add(tube(0.02, 0.02, 0.2, MT.white, 0, 0.44, 0, 6));
  return g;
};

function candyb(p) {
  const { e } = solid('Цукеркова бомба', p, 5, 0.37, cbVis(), [[0.6, 0.7, 0.6]]);
  return charge(
    e,
    2,
    (q) => {
      snd('pop', { at: q, vol: 1.3, rate: 0.5 });
      snd('cheer', { at: q, vol: 0.7 });
      burst(q, 60, FWC, { v: 7, up: 5, s: 0.1, life: 1.5 });
      const ids = ['apple', 'banana', 'cake', 'icecream', 'candy', 'candy', 'candy', 'candy', 'candy', 'candy', 'mushroom', 'soda'];
      ids.forEach((id, i) => {
        const a = (i / ids.length) * 6.28;
        spawn(id, q.x + Math.cos(a) * 0.8, q.y + 0.4, q.z + Math.sin(a) * 0.8, Math.cos(a) * 5, 8 + Math.random() * 3, Math.sin(a) * 5);
      });
    },
    'Солодкий вибух за 2 секунди!',
  );
}

const cndVis = () => {
  const c = any(FWC),
    a = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.14, 6), MT.white),
    z = a.clone();
  a.position.x = 0.19;
  a.rotation.z = Math.PI / 2;
  z.position.x = -0.19;
  z.rotation.z = -Math.PI / 2;
  return group(orb(0.13, col(c, { roughness: 0.2 })), a, z);
};

function candy(p) {
  const { e } = solid('Цукерка', p, 0.3, 0.13, cndVis(), [[0.4, 0.22, 0.22]]);
  e.use = () => {
    snd('hitSoft', { vol: 0.7, rate: 1.9 });
    addScore(1);
    bump('eat');
    e.quiet = e.gone = true;
  };
  return e;
}

/* Імпульсна бомба: вимикає техніку */

const empVis = () => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 28), MT.copper),
    g = group(orb(0.2, lum(0x5ad1ff)), r, tube(0.12, 0.12, 0.8, MT.carbon, 0, 0, 0));
  r.rotation.x = Math.PI / 2;
  for (const y of [-0.2, 0.2]) {
    const q = r.clone();
    q.position.y = y;
    q.scale.setScalar(0.85);
    g.add(q);
  }
  return g;
};

function emp(p) {
  const { e } = solid('Імпульсна бомба', p, 9, 0.41, empVis(), [[0.7, 0.8, 0.7]]);
  return charge(
    e,
    1.5,
    (q) => {
      snd('zap', { at: q, vol: 1.4, rate: 0.6 });
      snd('powerDown', { at: q, vol: 1.2 });
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * 6.28;
        puff(q.x, q.y, q.z, i % 2 ? 0x5ad1ff : 0xffffff, 0.2, 1, 0, Math.cos(a) * 18, Math.sin(a) * 18);
      }
      let n = 0;
      for (const t of ents) {
        const o = t.parts[0].body;
        if (t.remote || o.position.distanceTo(q) > 20) continue;
        if (typeof t.on === 'boolean' && t.on) {
          t.on = false;
          n++;
          if (n < 9) bolt(q, o.position, { w: 0.05, life: 0.25, glow: 0 });
        }
        if (/робот/i.test(t.kind)) t.stun = 15;
        if (t.vehicle) {
          t.dead_ = performance.now() + 8000;
          if (S.ctl === t) {
            exitCtl();
            toast('Техніка заглухла від імпульсу!');
          }
        }
      }
      S.jet = false;
      bump('emp', n);
      toast('Імпульс вимкнув приладів: ' + n);
    },
    'Імпульс за півтори секунди: вимкне всю техніку в радіусі 20 м',
  );
}

/* Баліста */

const balBow = () => {
  const g = group(block(0.22, 0.2, 2.6, MT.plank, 0, 0, 0), block(0.12, 0.05, 2.2, MT.iron, 0, 0.12, -0.1));
  for (const s of [-1, 1]) {
    const a = block(1.4, 0.14, 0.14, MT.woodb, s * 0.65, 0, -0.95);
    a.rotation.y = s * -0.35;
    g.add(a);
    const c = block(1.55, 0.025, 0.025, MT.white, s * 0.62, 0.08, -0.35);
    c.rotation.y = s * -0.52;
    g.add(c);
  }
  return g;
};

const spear = () => {
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 8), MT.steel),
    s = tube(0.035, 0.035, 1.7, MT.woodb, 0, 0, 0, 8);
  c.rotation.x = -Math.PI / 2;
  c.position.z = -1;
  s.rotation.x = Math.PI / 2;
  return group(s, c, block(0.2, 0.02, 0.25, MT.red, 0, 0, 0.75), block(0.02, 0.2, 0.25, MT.red, 0, 0, 0.75));
};

const balVis = () => {
  const b = balBow(),
    s = spear(),
    g = group(b, tube(0.1, 0.12, 0.9, MT.woodb, 0, 0.55, 0));
  b.position.y = 1.1;
  s.position.y = 0.18;
  b.add(s);
  for (let i = 0; i < 3; i++) {
    const l = block(0.12, 0.12, 1.3, MT.woodb, Math.sin(i * 2.1) * 0.45, 0.12, Math.cos(i * 2.1) * 0.45);
    l.rotation.y = i * 2.1;
    g.add(l);
  }
  g.userData = { b, s };
  return g;
};

function ballista(p) {
  const e = mkEnt('Баліста', { live: true }),
    b = fixed(p),
    g = balVis();
  vbox(b, 1.2, 0.25, 1.2, 0, 0.12, 0);
  vbox(b, 0.4, 1.2, 0.4, 0, 0.6, 0);
  addPart(e, g, b);
  let cd = 0,
    fire = false;
  e.aux = () => [Math.round(g.userData.b.rotation.y * 100), Math.round(g.userData.b.rotation.x * 100)];
  e.setAux = (a) => g.userData.b.rotation.set(a[1] / 100, a[0] / 100, 0, 'YXZ');
  const base = 2 * Math.atan2(b.quaternion.y, b.quaternion.w);
  // «Дія» наводить туди, куди дивиться гравець, і стріляє. Кнопка стріляє, як наведено.
  e.use = () => {
    g.userData.b.rotation.set(Math.max(-0.2, Math.min(1.2, S.pitch + 0.1)), S.yaw - base, 0, 'YXZ');
    fire = true;
  };
  e.trig = () => (fire = true);
  e.tick = (dt) => {
    cd -= dt;
    g.userData.s.visible = cd <= 0;
    if (!fire) return;
    fire = false;
    if (cd > 0) return;
    cd = 0.9;
    g.updateMatrixWorld(true);
    const m = g.userData.b,
      o = m.getWorldPosition(new THREE.Vector3()),
      q = m.getWorldQuaternion(new THREE.Quaternion()),
      d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    snd('throw', { at: o, vol: 1.2, rate: 0.7 });
    const s = spawn('spear', o.x + d.x * 1.6, o.y + d.y * 1.6 + 0.18, o.z + d.z * 1.6);
    if (!s) return;
    const x = s.parts[0].body;
    x.position.set(o.x + d.x * 1.6, o.y + d.y * 1.6 + 0.18, o.z + d.z * 1.6);
    x.quaternion.set(q.x, q.y, q.z, q.w);
    x.velocity.set(d.x * 55, d.y * 55, d.z * 55);
    s.fly = 4;
  };
  return e;
}

function spearE(p) {
  const { e, b } = solid('Спис', p, 6, 0.1, spear(), [[0.14, 0.14, 2]]);
  e.fly = 0;
  b.addEventListener('collide', (ev) => {
    if (e.fly <= 0 || e.remote) return;
    const o = ev.body,
      t = o.ent;
    e.fly = 0;
    later(() => {
      if (e.dead) return;
      snd('hitPlank', { at: b.position, vol: 1 });
      if (t && !t.dead) {
        if (t.hurt) t.hurt(12);
        if (t.balloon) t.pop = true;
        if (t.glass) t.shatter = true;
        if (t.slime) t.split = true;
      }
      if (t && (t.dead || t.gone || t.glass || t.balloon)) return;
      // Встромляється й лишається стирчати.
      b.velocity.scale(0.2, b.velocity);
      if (t && o.mass > 0) {
        const c = new CANNON.LockConstraint(o, b, { maxForce: 1e5 });
        c.collideConnected = false;
        world.addConstraint(c);
        e.cons.push(c);
        (t.cons = t.cons || []).push(c);
      } else {
        b.velocity.set(0, 0, 0);
        b.angularVelocity.set(0, 0, 0);
        b.sleep();
      }
    });
  });
  e.tick = (dt) => {
    if (e.fly <= 0) return;
    e.fly -= dt;
    // У польоті вістря дивиться за швидкістю.
    const v = b.velocity,
      n = v.length();
    if (n < 6) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(v.x / n, v.y / n, v.z / n));
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
  };
  return e;
}

/* Гейзер */

const geyVis = () => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.6, 0.6, 14, 1, true), MT.volcano || MT.basalt);
  m.position.y = 0.3;
  return group(m, tube(0.5, 0.5, 0.02, lum(0x6ac8e8), 0, 0.42, 0));
};

function geyser(p) {
  const e = mkEnt('Гейзер', { live: true }),
    b = fixed(p);
  b.addShape(new CANNON.Cylinder(0.45, 1.6, 0.55, 12), L3(0, 0.27, 0), turn(1, 0, 0, Math.PI / 2));
  addPart(e, geyVis(), b);
  let t = 3,
    on = 0,
    n = 0,
    heard = -1;
  e.aux = () => [n];
  e.setAux = (a) => {
    if (heard >= 0 && a[0] !== heard) on = 3;
    heard = n = a[0];
  };
  e.info = () => (on > 0 ? 'вивергається!' : 'за ' + Math.max(0, Math.ceil(t)) + ' с');
  e.trig = e.use = () => {
    if (on > 0) return;
    t = 0;
    toast('Стань на гейзер: струмінь підкине високо');
  };
  e.tick = (dt) => {
    const q = b.position;
    if (on <= 0) {
      if (!e.remote) t -= dt;
      if (Math.random() < 0.15) puff(q.x + rnd(0.6), q.y + 0.6, q.z + rnd(0.6), 0xdff0f8, 0.2, 1.2, 0.8);
      if (t > 0 || e.remote) return;
      on = 3;
      n++;
      t = 7 + Math.random() * 6;
      snd('splash', { at: q, vol: 1.2, rate: 0.6 });
    }
    on -= dt;
    hold('gey' + (e.id || ''), 'water', { at: q, vol: 1, far: 70, rate: 0.8 });
    for (let i = 0; i < 4; i++) puff(q.x + rnd(0.6), q.y + 0.6 + Math.random() * 6, q.z + rnd(0.6), any([0xffffff, 0xbfe8ff, 0x8accf0]), 0.3 + Math.random() * 0.3, 1.1, 12 + Math.random() * 6, rnd(2.5), rnd(2.5));
    bodiesFor((o, m, x) => {
      const l = b.pointToLocalFrame(o.position);
      if (Math.hypot(l.x, l.z) > 1.3 || l.y < 0 || l.y > 13) return;
      const want = (1 - l.y / 15) * 19;
      if (o.velocity.y < want) o.velocity.y += (want - o.velocity.y) * Math.min(1, dt * 7 * Math.min(1, 120 / m));
      if (x) o.wakeUp();
      else walk.gT = 0;
    });
    if (!e.remote) douse(L3(q.x, q.y + 2, q.z), 4);
  };
  return e;
}

/* Дощова хмара */

const cldVis = () => {
  const m = col(0x8a94a4, { roughness: 1 }),
    g = new THREE.Group();
  for (const [x, y, z, r] of [[0, 0, 0, 1], [0.9, -0.1, 0.2, 0.75], [-0.9, -0.1, -0.1, 0.8], [0.4, 0.35, -0.3, 0.7], [-0.4, 0.3, 0.35, 0.65], [1.5, -0.2, 0, 0.45], [-1.5, -0.2, 0.1, 0.5]]) g.add(orb(r, m, x, y, z));
  for (const x of [-0.25, 0.25]) g.add(orb(0.09, MT.black, x, 0.05, 0.98));
  return g;
};

function raincloud(p) {
  const e = mkEnt('Дощова хмарка', { live: true, on: true, saveOn: true }),
    b = new CANNON.Body({ mass: 8, linearDamping: 0.6, angularDamping: 0.9 });
  b.addShape(new CANNON.Sphere(0.9));
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  b.position.set(p.x, p.y + 5, p.z);
  addPart(e, cldVis(), b);
  let t = 3,
    c = 0,
    foll = false;
  e.wetAt = (q) => e.on && Math.hypot(q.x - b.position.x, q.z - b.position.z) < 2.2 && q.y < b.position.y;
  e.info = () => (e.on ? 'дощить' : 'суха') + (foll ? ' · летить за тобою' : '');
  e.use = () => {
    foll = !foll;
    toast(foll ? 'Хмарка полетіла за тобою' : 'Хмарка лишилася тут');
  };
  e.tick = (dt) => {
    const q = b.position;
    if (e.on) {
      for (let i = 0; i < 2; i++) puff(q.x + rnd(3), q.y - 0.7, q.z + rnd(3), 0x7ab8f0, 0.05, 0.75, -9);
      hold('cld' + (e.id || ''), 'rain', { at: q, vol: 0.3, far: 25 });
      if (walk && e.wetAt(walk.b.position)) walk.wet = performance.now();
    }
    if (e.remote) return;
    const m = foll && walk ? walk.b.position : null,
      y = Math.max(ground(q.x, q.z), m ? m.y : -1e9) + 5;
    b.velocity.y += ((y - q.y) * 1.6 - b.velocity.y) * Math.min(1, dt * 3) - world.gravity.y * dt;
    if (m) {
      b.velocity.x += ((m.x - q.x) * 1.2 - b.velocity.x) * Math.min(1, dt * 2);
      b.velocity.z += ((m.z - q.z) * 1.2 - b.velocity.z) * Math.min(1, dt * 2);
    } else if (SET.wind) b.velocity.x += SET.wind * 0.03 * dt;
    if (!e.on) return;
    c -= dt;
    if (c <= 0) {
      c = 0.4;
      for (const x of ents)
        if (x.fire > 0 && e.wetAt(x.parts[0].body.position)) {
          x.fire = 0;
          snd('fizz', { at: x.parts[0].body.position, vol: 0.6 });
        }
    }
    t -= dt;
    if (t > 0) return;
    t = 4 + Math.random() * 5;
    let v = null;
    for (const x of ents) if (x !== e && !x.block && !x.plant && Math.hypot(x.parts[0].body.position.x - q.x, x.parts[0].body.position.z - q.z) < 2 && x.parts[0].body.position.y < q.y) v = x;
    const g = v ? v.parts[0].body.position : L3(q.x + rnd(3), ground(q.x, q.z), q.z + rnd(3));
    bolt(q, g, { w: 0.05, life: 0.2, glow: 2 });
    snd('zap', { at: q, vol: 0.6 });
    if (v && v.hurt) v.hurt(2);
  };
  return e;
}

/* Біла діра: відштовхує й викидає речі */

const whVis = () => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 10, 40), lum(0xaad8ff, { transparent: true, opacity: 0.8 })),
    g = group(orb(0.6, lum(0xffffff), 0, 1.6, 0), r);
  r.position.y = 1.6;
  r.rotation.x = 1.2;
  g.userData.r = r;
  return g;
};

function whitehole(p) {
  const e = mkEnt('Біла діра', { on: true, saveOn: true, live: true }),
    b = fixed(p),
    g = whVis(),
    L = new Glow(0xcfe6ff, 2, 16, 1);
  L.position.y = 1.6;
  g.add(L);
  b.addShape(new CANNON.Sphere(0.6), L3(0, 1.6, 0));
  addPart(e, g, b);
  let t = 0,
    n = 4;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Біла діра відштовхує все й викидає випадкові речі' : 'Біла діра заснула');
  };
  e.tick = (dt) => {
    t += dt;
    g.userData.r.rotation.z = t * 2;
    g.userData.r.scale.setScalar(e.on ? 1 + ((t * 0.8) % 1) * 1.2 : 1);
    g.userData.r.material.opacity = e.on ? 0.9 - ((t * 0.8) % 1) * 0.8 : 0.4;
    if (!e.on) return;
    const c = b.pointToWorldFrame(L3(0, 1.6, 0));
    hold('wh' + (e.id || ''), 'hole', { at: c, vol: 0.5, rate: 1.7, far: 30 });
    bodiesFor((o, m, x) => {
      if (x === e || (x && x.nograv)) return;
      const d = o.position.vsub(c),
        r = d.length();
      if (r > 11 || r < 0.1) return;
      o.velocity.vadd(d.scale(((1 - r / 11) * 42 * dt) / r), o.velocity);
      if (x) o.wakeUp();
      else if (r < 5) walk.slip = 0.1;
    });
    if (e.remote) return;
    n -= dt;
    if (n > 0) return;
    n = 5;
    // Поруч уже повно — не викидаємо нового.
    if (ents.filter((x) => x.parts[0].body.position.distanceTo(c) < 25).length > 24) return;
    const a = Math.random() * 6.28;
    spawn(any(['ball', 'duck', 'jelly', 'crate', 'apple', 'cone', 'candy', 'dice', 'gift', 'chicken']), c.x + Math.cos(a), c.y, c.z + Math.sin(a), Math.cos(a) * 9, 6, Math.sin(a) * 9);
    snd('portalShot', { at: c, vol: 0.8 });
  };
  return e;
}

/* Зона часу: усередині все сповільнене або пришвидшене */

const TZ = 4;

const tzVis = () => {
  const m = new THREE.MeshBasicMaterial({ color: 0x8a6aff, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
    s = new THREE.Mesh(new THREE.SphereGeometry(TZ, 28, 18), m),
    h = group(block(0.04, 0.5, 0.02, MT.white, 0, 0.25, 0)),
    g = group(tube(0.6, 0.75, 0.2, MT.carbon, 0, 0.1, 0), tube(0.5, 0.5, 0.03, col(0xf4efe2), 0, 0.22, 0), s, h);
  h.rotation.x = -Math.PI / 2;
  h.position.y = 0.26;
  s.position.y = 0.6;
  s.raycast = () => {};
  g.userData = { m, h };
  return g;
};

function timezone(p) {
  const e = mkEnt('Зона часу', { on: true, saveOn: true, keep: true, live: true }),
    b = fixed(p),
    g = tzVis();
  vbox(b, 1.2, 0.22, 1.2, 0, 0.11, 0);
  addPart(e, g, b);
  let fast = 0,
    t = 0;
  e.aux = () => [fast];
  e.setAux = (a) => (fast = a[0] ? 1 : 0);
  e.info = () => (!e.on ? 'вимкнено' : fast ? 'прискорює' : 'сповільнює');
  e.use = () => {
    if (!e.on) {
      e.on = true;
      fast = 0;
    } else if (!fast) fast = 1;
    else e.on = false;
    toast('Зона часу ' + e.info());
  };
  e.tick = (dt) => {
    t += dt * (!e.on ? 0 : fast ? 9 : 0.8);
    g.userData.h.rotation.z = -t;
    g.userData.m.color.setHex(fast ? 0xff9a3a : 0x8a6aff);
    g.userData.m.opacity = e.on ? 0.13 : 0.03;
    if (!e.on) return;
    const c = b.pointToWorldFrame(L3(0, 0.6, 0)),
      k = Math.min(1, dt * 9);
    bodiesFor((o, m, x) => {
      if (o.position.distanceTo(c) > TZ) return;
      const v = o.velocity,
        s = v.length();
      if (fast) {
        if (s > 0.6 && s < 30) v.scale(1 + dt * 1.6, v);
        return;
      }
      // Повільний час: тіло майже зависає, та напрямок зберігає.
      const lim = x ? 1.1 : 2.2;
      if (s > lim) v.scale(1 - k * (1 - lim / s), v);
      v.y += -world.gravity.y * dt * 0.93;
      o.angularVelocity.scale(1 - k * 0.6, o.angularVelocity);
    });
  };
  return e;
}

export const ARMS = [
  ['c4', 'C4', c4Vis, c4],
  ['petards', 'Петарди', petVis, petards],
  ['smoke', 'Димова шашка', smVis, smoke],
  ['flashb', 'Світлошумова граната', flVis, flashb],
  ['napalm', 'Напалм', napVis, napalm],
  ['antimat', 'Антиматерія', antiVis, antimat],
  ['candyb', 'Цукеркова бомба', cbVis, candyb],
  ['emp', 'Імпульсна бомба', empVis, emp],
  ['ballista', 'Баліста', balVis, ballista],
  ['geyser', 'Гейзер', geyVis, geyser],
  ['raincloud', 'Дощова хмарка', cldVis, raincloud],
  ['whitehole', 'Біла діра', whVis, whitehole],
  ['timezone', 'Зона часу', tzVis, timezone],
];

export const ARMS_X = { flame, candy, spear: spearE };

// Машини й прилади: руйнівниця, вітряк, карусель, прес, катапульта, прискорювач, вогнемет, Тесла-вежа,
// кнопка, натискна плита, двері, роздавач, знищувач, генератор щита, вулкан.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { MP, mpClaim } from '../multiplayer/room.js';
import { UP, world } from '../physics/world.js';
import { bolt } from '../render/bolt.js';
import { Glow } from '../render/lights.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { place } from './catalog.js';
import { addPart, ballEnt, bodiesFor, boxEnt, ents, maxEnts, mesh, mkEnt, removeEnt } from './core.js';
import { auto, block, fixed, orb, tube, vbox } from './fun.js';
import { setFire } from './modifiers.js';
import { addScore } from './sport.js';

Object.assign(MT, {
  volcano: std({ map: MT.basalt.map, roughness: 0.95, side: THREE.DoubleSide }),
  copper: std({ color: 0xc8743a, roughness: 0.35, metalness: 0.6 }),
  green: std({ color: 0x1c7040, roughness: 0.5 }),
  scrap: std({ color: 0x8b8f94, roughness: 0.45, metalness: 0.6 }),
  arrow: new THREE.MeshBasicMaterial({ color: 0x3affc8 }),
  shield: new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
});

const L3 = (x, y, z) => new CANNON.Vec3(x, y, z);

const ghost = (b) => {
  b.collisionFilterGroup = 0;
  b.collisionFilterMask = 0;
};

const ALIVE = /лялька|собака|курча|пінгвін|робот|кіт|корова|зомбі/i;

// Рухома частина їде за точкою to основи base, щоб штовхати інших, а не проходити крізь них.
function drive(b, base, to) {
  const t = base.pointToWorldFrame(to),
    v = t.vsub(b.position).scale(30),
    n = v.length();
  if (n > 25 && n < 900) v.scale(25 / n, v);
  if (n >= 900) {
    b.position.copy(t);
    v.set(0, 0, 0);
  }
  b.velocity.copy(v);
  b.angularVelocity.set(0, 0, 0);
  b.quaternion.copy(base.quaternion);
}

/* Куля-руйнівниця */

const WR = { top: 6.2, len: 4.6 };

function wreckFrame() {
  const g = new THREE.Group();
  g.add(block(3.6, 0.3, 3.6, MT.metal, 0, 0.15, 0), block(4.2, 0.28, 0.28, MT.hazard, 0, WR.top, 0));
  for (const x of [-1.9, 1.9]) g.add(block(0.26, 6, 0.26, MT.hazard, x, 3.1, 0));
  for (const x of [-1.9, 1.9])
    for (const s of [-1, 1]) {
      const m = block(0.12, 3.2, 0.12, MT.metal, x, 1.5, s * 0.85);
      m.rotation.x = s * -0.55;
      g.add(m);
    }
  return g;
}

function wreckBall() {
  const g = new THREE.Group();
  g.add(orb(0.75, MT.iron), tube(0.045, 0.045, WR.len - 0.7, MT.metal, 0, WR.len / 2 + 0.35, 0, 8), tube(0.16, 0.3, 0.2, MT.metal, 0, 0.75, 0));
  return g;
}

export function wreckVis() {
  const g = wreckFrame(),
    b = wreckBall();
  b.position.y = WR.top - WR.len;
  g.add(b);
  return g;
}

export function wreck(p) {
  const e = mkEnt('Куля-руйнівниця'),
    f = fixed(p);
  vbox(f, 3.6, 0.3, 3.6, 0, 0.15, 0);
  vbox(f, 4.2, 0.28, 0.28, 0, WR.top, 0);
  for (const x of [-1.9, 1.9]) vbox(f, 0.26, 6, 0.26, x, 3.1, 0);
  addPart(e, wreckFrame(), f);
  const b = new CANNON.Body({ mass: 300, linearDamping: 0.02, angularDamping: 0.3 });
  b.addShape(new CANNON.Sphere(0.75));
  b.position.set(p.x, f.position.y + WR.top - WR.len, p.z);
  b.quaternion.copy(f.quaternion);
  addPart(e, wreckBall(), b);
  const c = new CANNON.PointToPointConstraint(f, L3(0, WR.top, 0), b, L3(0, WR.len, 0), 1e6);
  c.collideConnected = false;
  world.addConstraint(c);
  e.cons.push(c);
  e.use = () => {
    b.wakeUp();
    // Розгойдує в той бік, куди куля вже летить.
    const d = f.vectorToWorldFrame(L3(0, 0, 1)),
      s = b.velocity.dot(d) >= -0.3 && b.velocity.length() > 0.4 ? 1 : -1;
    b.velocity.vadd(d.scale(5 * s), b.velocity);
    // Не вище за перекладину, інакше куля намотається на раму.
    const v = b.velocity.length();
    if (v > 8.6) b.velocity.scale(8.6 / v, b.velocity);
    snd('push', { at: b.position, vol: 0.7 });
    toast('Розгойдуй «Дією»: щоразу сильніше');
  };
  b.addEventListener('collide', (ev) => {
    if (ev.contact && ev.body.mass > 0 && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 5) bump('wreck');
  });
  return e;
}

/* Вітряк */

function millTower() {
  const g = new THREE.Group();
  g.add(tube(0.55, 1.15, 5, MT.brick, 0, 2.5, 0, 10), tube(0.05, 0.85, 0.9, MT.red, 0, 5.4, 0, 10), block(0.6, 1.1, 0.06, MT.plank, 0, 0.6, 1.08), tube(0.1, 0.1, 0.7, MT.metal, 0, 4.4, -0.75, 8));
  g.children[3].rotation.x = Math.PI / 2;
  return g;
}

function millRotor() {
  const g = new THREE.Group();
  g.add(orb(0.18, MT.orange));
  for (let i = 0; i < 4; i++) {
    const q = new THREE.Group();
    q.rotation.z = (i * Math.PI) / 2;
    q.add(block(0.09, 2.5, 0.06, MT.plank, 0, 1.25, 0), block(0.55, 1.9, 0.04, MT.white, 0.28, 1.5, 0.01));
    g.add(q);
  }
  return g;
}

export function millVis() {
  const g = millTower(),
    r = millRotor();
  r.position.set(0, 4.4, -1.15);
  g.add(r);
  return g;
}

export function mill(p) {
  const e = mkEnt('Вітряк', { on: true, saveOn: true }),
    f = fixed(p);
  vbox(f, 1.7, 2.5, 1.7, 0, 1.25, 0);
  vbox(f, 1.2, 3.2, 1.2, 0, 4, 0);
  addPart(e, millTower(), f);
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  vbox(b, 0.7, 5, 0.12);
  vbox(b, 5, 0.7, 0.12);
  b.position.copy(f.pointToWorldFrame(L3(0, 4.4, -1.15)));
  b.quaternion.copy(f.quaternion);
  addPart(e, millRotor(), b);
  let w = 0;
  e.info = () => 'обертів за хвилину: ' + Math.round((w * 60) / 6.283);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Вітряк крутиться: що сильніший вітер, то швидше' : 'Вітряк зупинено');
  };
  e.tick = (dt) => {
    const want = e.on ? 0.8 + (SET.wind || 0) * 0.28 : 0;
    w += (want - w) * Math.min(1, dt * 0.8);
    const ax = f.vectorToWorldFrame(L3(0, 0, -1));
    b.velocity.set(0, 0, 0);
    b.angularVelocity.copy(ax.scale(w));
  };
  return e;
}

/* Карусель */

const CR = 2.6;

export function carouselVis() {
  const g = new THREE.Group(),
    top = mesh(new THREE.ConeGeometry(CR + 0.15, 0.9, 12), MT.magnet);
  top.position.y = 3;
  g.add(tube(CR, CR, 0.24, MT.plank, 0, 0, 0, 28), tube(CR + 0.04, CR + 0.04, 0.1, MT.hazard, 0, -0.02, 0, 28), tube(0.16, 0.16, 2.6, MT.hazard, 0, 1.3, 0), top);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2,
      x = Math.cos(a) * 2,
      z = Math.sin(a) * 2,
      h = new THREE.Group();
    h.add(tube(0.03, 0.03, 2.4, MT.metal, 0, 1.3, 0, 8), block(0.24, 0.3, 0.7, [MT.white, MT.fur, MT.duck][i % 3], 0, 0.75, 0), block(0.18, 0.34, 0.2, [MT.white, MT.fur, MT.duck][i % 3], 0, 1.02, -0.38));
    h.position.set(x, 0, z);
    h.rotation.y = -a;
    g.add(h);
  }
  return g;
}

export function carousel(p) {
  const e = mkEnt('Карусель', { on: true, rev: false, saveOn: true }),
    b = fixed(p, 0.14),
    q = new CANNON.Quaternion();
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  q.setFromAxisAngle(L3(1, 0, 0), Math.PI / 2);
  b.addShape(new CANNON.Cylinder(CR, CR, 0.24, 20), L3(0, 0, 0), q);
  vbox(b, 0.3, 2.6, 0.3, 0, 1.4, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    vbox(b, 0.3, 0.55, 0.5, Math.cos(a) * 2, 0.8, Math.sin(a) * 2);
  }
  addPart(e, carouselVis(), b);
  let w = 0,
    step = 0;
  const SP = [1.1, 2.4, 5, 0];
  e.aux = () => [step];
  e.keep = true;
  e.setAux = (a) => (step = a[0] in SP ? a[0] : 0);
  e.use = () => {
    step = (step + 1) % SP.length;
    e.on = SP[step] > 0;
    toast('Карусель: ' + ['повільно', 'швидко', 'шалено! Тримайся', 'стоп'][step]);
  };
  e.tick = (dt) => {
    // Увімкнули кнопкою чи плитою, коли стояла.
    if (e.on && !SP[step]) step = 0;
    w += ((e.on ? SP[step] : 0) - w) * Math.min(1, dt * 0.9);
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, w, 0);
    if (w < 0.05) return;
    // Тих, хто стоїть на помості, везе із собою.
    bodiesFor((o, m, t) => {
      const l = o.position.vsub(b.position),
        d = Math.hypot(l.x, l.z);
      if (d > CR || l.y < 0 || l.y > 1.6) return;
      if (!t) {
        // Гравець сам гальмує ногами, тож його везе разом із помостом, а на шаленій швидкості зриває.
        o.position.x += l.z * w * dt;
        o.position.z -= l.x * w * dt;
        S.yaw += w * dt;
        if (w > 3) {
          walk.slip = 0.1;
          o.velocity.x += l.x * w * w * 0.35 * dt;
          o.velocity.z += l.z * w * w * 0.35 * dt;
        }
        return;
      }
      const k = Math.min(1, dt * (w > 3 ? 2.2 : 7));
      o.velocity.x += (l.z * w - o.velocity.x) * k;
      o.velocity.z += (-l.x * w - o.velocity.z) * k;
      o.wakeUp();
    });
  };
  return e;
}

/* Прес */

const PT = 2.5;

function pressFrame() {
  const g = new THREE.Group();
  g.add(block(2.2, 0.3, 2.2, MT.metal, 0, 0.15, 0), block(2.2, 0.35, 0.9, MT.hazard, 0, 3.55, 0), tube(0.2, 0.2, 0.9, MT.steel, 0, 3.1, 0));
  for (const x of [-0.98, 0.98]) g.add(block(0.22, 3.3, 0.4, MT.hazard, x, 1.9, 0));
  return g;
}

function pressHead() {
  const g = new THREE.Group();
  g.add(block(1.7, 0.4, 1.9, MT.carbon), block(1.74, 0.1, 1.94, MT.red, 0, -0.16, 0), tube(0.12, 0.12, 1.9, MT.steel, 0, 1.1, 0));
  return g;
}

export function pressVis() {
  const g = pressFrame(),
    h = pressHead();
  h.position.y = 2;
  g.add(h);
  return g;
}

// Кубик, на який прес перетворює предмети.
export const scrap = (p) => boxEnt('Брухт', [0.5, 0.5, 0.5], { x: p.x, y: p.y + 0.26, z: p.z }, MT.scrap, 25);

export function press(p) {
  const e = mkEnt('Прес', { on: true, saveOn: true }),
    f = fixed(p);
  vbox(f, 2.2, 0.3, 2.2, 0, 0.15, 0);
  vbox(f, 2.2, 0.35, 0.9, 0, 3.55, 0);
  for (const x of [-0.98, 0.98]) vbox(f, 0.22, 3.3, 0.4, x, 1.9, 0);
  addPart(e, pressFrame(), f);
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  vbox(b, 1.7, 0.4, 1.9);
  ghost(b);
  b.position.copy(f.pointToWorldFrame(L3(0, PT, 0)));
  b.quaternion.copy(f.quaternion);
  addPart(e, pressHead(), b);
  let t = 0,
    low = false;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Прес працює. Клади під нього що завгодно' : 'Прес зупинено');
  };
  const crush = (y) => {
    for (const o of ents.slice()) {
      if (o === e || o.remote || o.dead || o.sid === 'scrap' || o.parts[0].mass <= 0) continue;
      const q = o.parts[0].body.position,
        l = f.pointToLocalFrame(q);
      if (Math.abs(l.x) > 0.85 || Math.abs(l.z) > 0.95 || l.y < 0.2 || l.y > y) continue;
      if (ALIVE.test(o.kind) || o.vehicle) {
        const out = f.vectorToWorldFrame(L3(0, 0, l.z < 0 ? -1 : 1));
        for (const x of o.parts) {
          x.body.wakeUp();
          x.body.velocity.set(out.x * 6, 2, out.z * 6);
        }
        continue;
      }
      if (o.explosive || o.dyn || o.nuke || o.cluster || o.kind === 'Бомба') {
        o.boom = true;
        continue;
      }
      if (o.balloon) {
        o.pop = true;
        continue;
      }
      if (o.slime) {
        o.split = true;
        continue;
      }
      if (o.glass) {
        o.shatter = true;
        continue;
      }
      const at = q.clone();
      o.quiet = true;
      removeEnt(o);
      const c = auto(scrap(at));
      c.sid = 'scrap';
      c.parts[0].body.position.y = f.position.y + 0.56;
      for (let i = 0; i < 12; i++) puff(at.x, at.y, at.z, i % 2 ? 0x9a9a9a : 0xffcc55, 0.1, 0.6, 1, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      snd('hitHeavy', { at, vol: 1, rate: 0.7 });
      bump('crush');
    }
    if (walk) {
      const l = f.pointToLocalFrame(walk.b.position);
      if (Math.abs(l.x) < 0.9 && Math.abs(l.z) < 1 && l.y > 0.2 && l.y < y + 0.2) {
        const out = f.vectorToWorldFrame(L3(0, 0, l.z < 0 ? -1 : 1));
        walk.b.velocity.set(out.x * 9, 3, out.z * 9);
        toast('Прес ледь не розчавив тебе!');
      }
    }
  };
  e.tick = (dt) => {
    if (e.on || t > 0.02) t = (t + dt / 3) % 1;
    if (!e.on && t < 0.05) t = 0;
    // Швидко вниз, пауза, повільно вгору.
    const k = t < 0.35 ? 0 : t < 0.47 ? ((t - 0.35) / 0.12) ** 2 : t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4,
      y = PT - k * (PT - 1.1);
    drive(b, f, L3(0, y, 0));
    if (k > 0.55 && t < 0.6) crush(y - 0.05);
    if (k > 0.98 && !low) snd('hitHeavy', { at: f.position, vol: 0.9, rate: 0.6 });
    low = k > 0.98;
  };
  return e;
}

/* Катапульта */

const CUP = [0, 1.15, 1.25];

export function catapultVis() {
  const g = new THREE.Group(),
    arm = new THREE.Group();
  for (const x of [-0.7, 0.7]) {
    g.add(block(0.2, 0.24, 3, MT.plank, x, 0.2, 0), block(0.18, 1.5, 0.22, MT.plank, x, 0.95, -0.5));
    for (const z of [-1.1, 1.1]) {
      const w = tube(0.3, 0.3, 0.14, MT.woodb, x * 1.28, 0.26, z);
      w.rotation.z = Math.PI / 2;
      g.add(w);
    }
  }
  const ax = tube(0.08, 0.08, 1.5, MT.metal, 0, 0.8, -0.5);
  ax.rotation.z = Math.PI / 2;
  g.add(ax, block(1.5, 0.16, 0.16, MT.red, 0, 1.68, -0.5));
  arm.position.set(0, 0.8, -0.5);
  arm.add(block(0.18, 0.16, 1.9, MT.slat, 0, 0.05, 0.8), block(1, 0.08, 1, MT.slat, 0, 0.16, CUP[2] + 0.5));
  for (const [x, z, w, d] of [[-0.48, 0, 0.08, 1], [0.48, 0, 0.08, 1], [0, 0.48, 1, 0.08], [0, -0.48, 1, 0.08]]) arm.add(block(w, 0.22, d, MT.plank, x, 0.28, CUP[2] + 0.5 + z));
  g.add(arm);
  g.userData.arm = arm;
  return g;
}

export function catapult(p) {
  const e = mkEnt('Катапульта'),
    b = new CANNON.Body({ mass: 160 }),
    g = catapultVis(),
    arm = g.userData.arm;
  for (const x of [-0.7, 0.7]) {
    vbox(b, 0.2, 0.3, 3, x, 0.17, 0);
    vbox(b, 0.18, 1.5, 0.22, x, 0.95, -0.5);
  }
  vbox(b, 1, 0.1, 1, 0, 0.95, CUP[2]);
  for (const [x, z, w, d] of [[-0.48, 0, 0.08, 1], [0.48, 0, 0.08, 1], [0, 0.48, 1, 0.08], [0, -0.48, 1, 0.08]]) vbox(b, w, 0.22, d, x, 1.08, CUP[2] + z);
  vbox(b, 0.3, 0.6, 0.8, 0, 0.6, CUP[2]);
  b.position.set(p.x, p.y + 0.04, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  let n = 0,
    a = 0,
    cd = 0;
  e.use = e.trig = () => {
    if (cd > 0) return;
    cd = 1.1;
    n++;
    a = 1;
    const c = b.pointToWorldFrame(L3(...CUP)),
      v = b.vectorToWorldFrame(L3(0, 0.75, -1));
    v.normalize();
    v.scale(24, v);
    let k = 0;
    bodiesFor((o, m, t) => {
      if (t === e || o.position.distanceTo(c) > 1.05) return;
      // Спершу піднімаємо над бортиком, щоб не зачепити раму.
      o.position.y += 0.9;
      o.velocity.copy(v);
      if (t) o.wakeUp();
      else walk.gT = 0;
      k++;
    });
    if (k) bump('fling');
    snd('throw', { at: c, vol: 1, rate: 0.7 });
    snd('hitWood', { at: c, vol: 0.8, rate: 0.7 });
    toast(k ? 'Пуск!' : 'Поклади щось у ківш або стань у нього сам');
  };
  e.aux = () => [n];
  e.setAux = (x) => {
    if (x[0] > n) a = 1;
    n = x[0];
  };
  e.tick = (dt) => {
    if (cd > 0) cd -= dt;
    a = Math.max(0, a - dt * 1.4);
    arm.rotation.x = a > 0.75 ? ((1 - a) / 0.25) * 1.5 : (a / 0.75) * 1.5;
  };
  return e;
}

/* Прискорювач */

export function boosterVis() {
  const g = new THREE.Group();
  g.add(block(2.2, 0.06, 3.2, MT.carbon));
  for (const x of [-1.05, 1.05]) g.add(block(0.08, 0.08, 3.2, MT.arrow, x, 0.02, 0));
  g.userData.ar = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x3affc8 }),
      a = new THREE.Group();
    for (const s of [-1, 1]) {
      const q = block(0.78, 0.02, 0.2, m, s * 0.28, 0, 0);
      q.rotation.y = s * -0.75;
      a.add(q);
    }
    a.position.set(0, 0.045, 0.95 - i * 0.95);
    g.add(a);
    g.userData.ar.push(m);
  }
  return g;
}

export function booster(p) {
  const e = mkEnt('Прискорювач', { on: true, saveOn: true }),
    b = fixed(p, 0.035),
    g = boosterVis();
  vbox(b, 2.2, 0.06, 3.2);
  ghost(b);
  addPart(e, g, b);
  let t = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Прискорювач розганяє все, що проїде' : 'Прискорювач вимкнено');
  };
  e.tick = (dt) => {
    t += dt;
    g.userData.ar.forEach((m, i) => m.color.setHex(e.on && ((t * 6) | 0) % 3 === i ? 0xffffff : e.on ? 0x1fae8a : 0x2a3b38));
    if (!e.on) return;
    const d = b.vectorToWorldFrame(L3(0, 0, -1));
    bodiesFor((o, m, q) => {
      const l = b.pointToLocalFrame(o.position);
      if (Math.abs(l.x) > 1.15 || Math.abs(l.z) > 1.7 || l.y < -0.3 || l.y > 1.3) return;
      const v = o.velocity.dot(d);
      if (v > 26) return;
      const a = 95 * dt;
      o.velocity.vadd(d.scale(a), o.velocity);
      if (q) o.wakeUp();
      else walk.gT = 0;
      if (v < 6) snd('nitro', { at: b.position, vol: 0.5, gap: 700 });
      bump('boost', dt);
    });
  };
  return e;
}

/* Вогнемет */

export function flamerVis() {
  const g = new THREE.Group(),
    t = tube(0.22, 0.22, 0.75, MT.red, 0, 0.02, 0.25),
    n = tube(0.05, 0.05, 0.75, MT.metal, 0, 0.24, -0.3),
    m = tube(0.11, 0.06, 0.22, MT.carbon, 0, 0.24, -0.72);
  t.rotation.x = n.rotation.x = Math.PI / 2;
  m.rotation.x = -Math.PI / 2;
  g.add(t, n, m, block(0.6, 0.1, 0.95, MT.carbon, 0, -0.25, 0), block(0.1, 0.4, 0.1, MT.metal, 0, 0, -0.2));
  return g;
}

export function flamer(p) {
  const e = mkEnt('Вогнемет', { on: false, saveOn: true }),
    b = new CANNON.Body({ mass: 25 }),
    g = flamerVis(),
    L = new Glow(0xff7a2a, 0, 14, 1);
  vbox(b, 0.6, 0.6, 0.95);
  b.position.set(p.x, p.y + 0.31, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  L.position.set(0, 0.6, -2.4);
  g.add(L);
  addPart(e, g, b);
  let ft = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Вогнемет палить!' : 'Вогнемет вимкнено');
  };
  e.tick = (dt) => {
    L.intensity = e.on ? 2.5 + Math.random() : 0;
    if (!e.on) return;
    const o = b.pointToWorldFrame(L3(0, 0.24, -0.85)),
      d = b.vectorToWorldFrame(L3(0, 0, -1));
    for (let i = 0; i < 2; i++) {
      const s = 9 + Math.random() * 3;
      puff(o.x, o.y, o.z, [0xffcc33, 0xff7a1a, 0xff4a1a][(Math.random() * 3) | 0], 0.13 + Math.random() * 0.08, 0.55, d.y * s + Math.random() * 1.2, d.x * s + (Math.random() - 0.5) * 1.6, d.z * s + (Math.random() - 0.5) * 1.6);
    }
    ft -= dt;
    if (ft > 0) return;
    ft = 0.15;
    const hot = (q) => {
      const l = b.pointToLocalFrame(q),
        z = -l.z - 0.6;
      return z > 0 && z < 6.5 && Math.hypot(l.x, l.y - 0.2) < 0.5 + z * 0.2;
    };
    for (const t of ents)
      if (t !== e && !t.remote && !(t.fire > 0) && !t.burnt && t.parts.some((x) => hot(x.body.position))) {
        t.fh = (t.fh || 0) + 0.15;
        if (t.fh > 0.3) {
          setFire(t);
          t.fh = 0;
        }
      }
    if (walk && hot(walk.b.position)) {
      walk.b.velocity.vadd(d.scale(3), walk.b.velocity);
      walk.b.velocity.y += 1.5;
      snd('no', { vol: 0.3, gap: 900 });
    }
  };
  return e;
}

/* Тесла-вежа */

export function teslaVis() {
  const g = new THREE.Group();
  g.add(tube(0.6, 0.7, 0.3, MT.carbon, 0, 0.15, 0), tube(0.18, 0.26, 2.4, MT.metal, 0, 1.5, 0));
  for (let i = 0; i < 9; i++) {
    const r = mesh(new THREE.TorusGeometry(0.27 - i * 0.006, 0.045, 8, 20), MT.copper);
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.55 + i * 0.22;
    g.add(r);
  }
  const t = mesh(new THREE.TorusGeometry(0.42, 0.14, 12, 28), MT.steel);
  t.rotation.x = Math.PI / 2;
  t.position.y = 2.85;
  g.add(t, orb(0.14, MT.cyan, 0, 3.02, 0));
  return g;
}

export function tesla(p) {
  const e = mkEnt('Тесла-вежа', { on: true, saveOn: true }),
    b = fixed(p);
  vbox(b, 1.1, 0.3, 1.1, 0, 0.15, 0);
  vbox(b, 0.5, 2.6, 0.5, 0, 1.5, 0);
  vbox(b, 0.9, 0.3, 0.9, 0, 2.85, 0);
  addPart(e, teslaVis(), b);
  let cd = 1;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Тесла-вежа б’є все, що підійде ближче ніж на 9 м' : 'Тесла-вежу вимкнено');
  };
  e.tick = (dt) => {
    if (!e.on) return;
    cd -= dt;
    if (cd > 0) return;
    cd = 0.55 + Math.random() * 0.6;
    const top = b.pointToWorldFrame(L3(0, 3, 0)),
      near = [];
    bodiesFor((o, m, t) => {
      if (t !== e && o.position.distanceTo(top) < 9) near.push([o, m, t]);
    });
    if (!near.length) {
      const a = Math.random() * 6.28;
      bolt(top, { x: top.x + Math.cos(a) * 1.3, y: top.y + Math.random() - 0.4, z: top.z + Math.sin(a) * 1.3 }, { w: 0.02, glow: 1.2 });
      snd('zap', { at: top, vol: 0.3, rate: 1.5, far: 25 });
      return;
    }
    const [o, m, t] = near[(Math.random() * near.length) | 0],
      d = o.position.vsub(top);
    bolt(top, o.position, { w: 0.045 });
    snd('zap', { at: o.position, vol: 0.9 });
    d.y = 0;
    d.normalize();
    const k = Math.min(1, 14 / Math.max(m, 1)) * 7;
    o.velocity.x += d.x * k;
    o.velocity.z += d.z * k;
    o.velocity.y += k * 0.7;
    if (!t) {
      toast('Дзень! Тебе вдарило струмом');
      return;
    }
    o.wakeUp();
    bump('zap');
    for (let i = 0; i < 6; i++) puff(o.position.x, o.position.y, o.position.z, 0xbfe0ff, 0.06, 0.35, Math.random() * 3, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    if (t.slime) {
      t.hp -= 2;
      if (t.hp <= 0) t.split = true;
    } else if (t.hurt) t.hurt(2);
    else if (t.balloon || t.explosive || Math.random() < 0.12) setFire(t);
  };
  return e;
}

/* Керування приладами: кнопка й натискна плита */

const REACH = 12,
  NOT = /дрон|гелікоптер|літак|заправка|тарілка|ховерборд/i;

// Прилади, які слухають кнопку в точці q. on === undefined — перемкнути, інакше саме ввімкнути чи вимкнути.
export function command(q, on) {
  let n = 0;
  for (const t of ents.slice()) {
    if (t.dead || t.ctlr || t.parts[0].body.position.distanceTo(q) > REACH) continue;
    if (t.trig) {
      if (on === false) continue;
      mpClaim(t);
      t.trig();
      n++;
    } else if (typeof t.on === 'boolean' && !t.vehicle && !NOT.test(t.kind)) {
      if (t.on === on) continue;
      mpClaim(t);
      t.on = on === undefined ? !t.on : on;
      n++;
    }
  }
  return n;
}

export function buttonVis() {
  const g = new THREE.Group(),
    cap = tube(0.17, 0.19, 0.12, new THREE.MeshBasicMaterial({ color: 0xff3a2a }), 0, 1.06, 0);
  g.add(tube(0.3, 0.36, 0.12, MT.carbon, 0, 0.06, 0), tube(0.12, 0.16, 0.85, MT.metal, 0, 0.5, 0), tube(0.26, 0.22, 0.12, MT.hazard, 0, 0.95, 0), cap);
  g.userData.cap = cap;
  return g;
}

export function button(p) {
  const e = mkEnt('Кнопка', { ctlr: true }),
    b = fixed(p),
    g = buttonVis(),
    cap = g.userData.cap;
  vbox(b, 0.5, 1.02, 0.5, 0, 0.51, 0);
  addPart(e, g, b);
  let n = 0,
    t = 0;
  e.use = () => {
    n++;
    t = 0.35;
    const k = command(b.position);
    snd('switchOn', { at: b.position, vol: 1, rate: 0.8 });
    toast(k ? 'Перемкнуто приладів: ' + k : 'Поруч немає приладів. Кнопка дістає на ' + REACH + ' м');
    if (k) bump('button');
  };
  e.aux = () => [n];
  e.setAux = (a) => {
    if (a[0] > n) t = 0.35;
    n = a[0];
  };
  e.tick = (dt) => {
    t = Math.max(0, t - dt);
    cap.position.y = t > 0 ? 1.01 : 1.06;
    cap.material.color.setHex(t > 0 ? 0x5aff7a : 0xff3a2a);
  };
  return e;
}

export function plateVis() {
  const g = new THREE.Group(),
    top = block(1.3, 0.08, 1.3, new THREE.MeshStandardMaterial({ color: 0xd84a3a, roughness: 0.6 }), 0, 0.05, 0);
  g.add(block(1.6, 0.08, 1.6, MT.carbon), top);
  g.userData.top = top;
  return g;
}

export function pressPlate(p) {
  const e = mkEnt('Натискна плита', { ctlr: true, down: 0 }),
    b = fixed(p, 0.045),
    g = plateVis(),
    top = g.userData.top;
  vbox(b, 1.6, 0.08, 1.6);
  ghost(b);
  addPart(e, g, b);
  e.aux = () => [e.down];
  e.setAux = (a) => (e.down = a[0] ? 1 : 0);
  e.use = () => toast('Стань на плиту або поклади щось важке: прилади в межах ' + REACH + ' м працюватимуть, поки вона натиснута');
  let off = 0;
  const on = (q) => {
    const l = b.pointToLocalFrame(q);
    return Math.abs(l.x) < 0.95 && Math.abs(l.z) < 0.95 && l.y > -0.2 && l.y < 1.3;
  };
  e.tick = (dt) => {
    top.position.y = e.down ? 0.02 : 0.05;
    top.material.color.setHex(e.down ? 0x3ac86a : 0xd84a3a);
    if (e.remote) return;
    let hit = !!walk && on(walk.b.position);
    if (!hit) for (const a of MP.av.values()) if (a.g.visible && on(L3(a.g.position.x, a.g.position.y + 0.4, a.g.position.z))) hit = true;
    if (!hit)
      for (const t of ents)
        if (t !== e && t.parts.some((x) => x.mass > 0.9 && on(x.body.position))) {
          hit = true;
          break;
        }
    off = hit ? 0 : off + dt;
    const want = hit ? 1 : off > 0.2 ? 0 : e.down;
    if (want === e.down) return;
    e.down = want;
    snd(want ? 'switchOn' : 'switchOff', { at: b.position, vol: 0.9, rate: 0.7 });
    if (command(b.position, !!want) && want) bump('button');
  };
  return e;
}

/* Двері */

function doorFrame() {
  const g = new THREE.Group();
  for (const x of [-1.15, 1.15]) g.add(block(0.3, 5, 0.5, MT.concrete, x, 2.5, 0));
  g.add(block(2.6, 0.3, 0.5, MT.concrete, 0, 5, 0), block(2, 0.05, 0.5, MT.hazard, 0, 0.025, 0));
  return g;
}

function doorLeaf() {
  const g = new THREE.Group();
  g.add(block(2, 2.5, 0.2, MT.metal), block(2.02, 0.14, 0.22, MT.hazard, 0, -1.12, 0));
  for (const y of [-0.6, 0, 0.6]) g.add(block(1.7, 0.08, 0.24, MT.carbon, 0, y, 0));
  return g;
}

export function doorVis() {
  const g = doorFrame(),
    l = doorLeaf();
  l.position.y = 1.9;
  g.add(l);
  return g;
}

export function door(p) {
  const e = mkEnt('Двері', { on: false, saveOn: true }),
    f = fixed(p);
  for (const x of [-1.15, 1.15]) vbox(f, 0.3, 5, 0.5, x, 2.5, 0);
  vbox(f, 2.6, 0.3, 0.5, 0, 5, 0);
  addPart(e, doorFrame(), f);
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  vbox(b, 2, 2.5, 0.2);
  b.position.copy(f.pointToWorldFrame(L3(0, 1.27, 0)));
  b.quaternion.copy(f.quaternion);
  addPart(e, doorLeaf(), b);
  let y = null;
  e.info = () => (e.on ? 'відчинено' : 'зачинено');
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Двері відчиняються' : 'Двері зачиняються');
  };
  e.tick = (dt) => {
    const l = f.pointToLocalFrame(b.position);
    if (y === null) y = Math.max(1.27, Math.min(3.6, l.y));
    const want = e.on ? 3.6 : 1.27;
    let go = Math.sign(want - y) * Math.min(Math.abs(want - y), dt * 3.2);
    // Не чавимо того, хто стоїть на порозі.
    if (go < 0) {
      const foot = y - 1.25,
        busy = (q, r) => {
          const w = f.pointToLocalFrame(q);
          return Math.abs(w.x) < 1 + r * 0.5 && Math.abs(w.z) < 0.15 + r && w.y > -0.3 && w.y - r < foot + 0.1 && w.y + r > foot - 0.35;
        };
      if ((walk && busy(L3(walk.b.position.x, walk.b.position.y + 0.9, walk.b.position.z), 0.4)) || ents.some((t) => t !== e && t.parts.some((x) => x.mass > 0 && busy(x.body.position, 0.4)))) go = 0;
    }
    y += go;
    if (go) snd('hitMetal', { at: b.position, vol: 0.12, rate: 0.5, gap: 350 });
    drive(b, f, L3(0, y, 0));
  };
  return e;
}

/* Роздавач */

const GIVE = [['', 'вимкнено', 0x555a60], ['crate', 'ящики', 0xb5803a], ['ball', 'м’ячі', 0xff5a5a], ['duck', 'качки', 0xffd21f], ['jelly', 'желе', 0xff4f9a], ['barrel', 'бочки', 0x3a7fd8], ['bomb', 'бомби', 0x2a2a2a]];

export function giverVis() {
  const g = new THREE.Group(),
    scr = block(0.8, 0.4, 0.04, new THREE.MeshBasicMaterial({ color: 0xb5803a }), 0, 1.75, -0.76);
  g.add(block(1.9, 2.2, 1.5, MT.green, 0, 1.1, 0), block(2, 0.14, 1.6, MT.white, 0, 2.25, 0), block(1.45, 1.3, 0.1, MT.carbon, 0, 0.78, -0.72), scr, tube(0.2, 0.34, 0.5, MT.metal, 0.4, 2.5, 0.2));
  g.userData.scr = scr;
  return g;
}

export function giver(p) {
  const e = mkEnt('Роздавач', { on: true, mode: 1, keep: true }),
    b = fixed(p),
    g = giverVis();
  vbox(b, 1.9, 2.2, 1.5, 0, 1.1, 0);
  addPart(e, g, b);
  const mine = [];
  let t = 1;
  const set = (m) => {
    e.mode = m;
    g.userData.scr.material.color.setHex(GIVE[m][2]);
  };
  e.aux = () => [e.on ? e.mode : -e.mode];
  e.setAux = (a) => {
    const m = Math.abs(a[0]);
    if (GIVE[m]) set(m || 1);
    e.on = a[0] > 0;
  };
  e.info = () => GIVE[e.on ? e.mode : 0][1];
  e.use = () => {
    const m = e.on ? (e.mode + 1) % GIVE.length : 1;
    e.on = m > 0;
    set(m || 1);
    toast('Роздавач: ' + GIVE[m][1]);
  };
  e.tick = (dt) => {
    g.userData.scr.material.color.setHex(e.on ? GIVE[e.mode][2] : 0x3a3d42);
    if (!e.on || e.remote) return;
    t -= dt;
    if (t > 0) return;
    t = 2;
    for (let i = mine.length - 1; i >= 0; i--) if (mine[i].dead) mine.splice(i, 1);
    if (mine.length >= 12) removeEnt(mine.shift());
    if (ents.length >= maxEnts()) return;
    const q = b.pointToWorldFrame(L3((Math.random() - 0.5) * 0.3, 0.35, -1.75)),
      d = b.vectorToWorldFrame(L3(0, 0.25, -1)),
      n = place(GIVE[e.mode][0], q);
    if (!n || !n.parts) return;
    auto(n);
    n.parts[0].body.velocity.set(d.x * 5, 2, d.z * 5);
    mine.push(n);
  };
  return e;
}

/* Знищувач */

export function shredVis() {
  const g = new THREE.Group(),
    W = 2,
    r = [];
  g.add(block(W, 0.2, W, MT.carbon, 0, 0.1, 0));
  for (const [x, z, w, d] of [[-W / 2, 0, 0.12, W], [W / 2, 0, 0.12, W], [0, -W / 2, W, 0.12], [0, W / 2, W, 0.12]]) g.add(block(w, 1.1, d, MT.hazard, x, 0.6, z), block(w + 0.1, 0.1, d + 0.1, MT.red, x, 1.15, z));
  for (const x of [-0.45, 0.45]) {
    const q = new THREE.Group();
    const c = tube(0.24, 0.24, W - 0.2, MT.metal);
    c.rotation.x = Math.PI / 2;
    q.add(c);
    for (let i = 0; i < 12; i++) {
      const a = (i * 2.4) % 6.28,
        t = block(0.12, 0.2, 0.12, MT.steel, Math.cos(a) * 0.28, Math.sin(a) * 0.28, -0.8 + i * 0.145);
      t.rotation.z = a;
      q.add(t);
    }
    q.position.set(x, 0.55, 0);
    g.add(q);
    r.push(q);
  }
  g.userData.r = r;
  return g;
}

export function shredder(p) {
  const e = mkEnt('Знищувач', { on: true, saveOn: true }),
    b = fixed(p),
    g = shredVis();
  vbox(b, 2, 0.6, 2, 0, 0.3, 0);
  for (const [x, z, w, d] of [[-1, 0, 0.12, 2], [1, 0, 0.12, 2], [0, -1, 2, 0.12], [0, 1, 2, 0.12]]) vbox(b, w, 1.15, d, x, 0.6, z);
  addPart(e, g, b);
  let n = 0;
  e.info = () => 'з’їдено: ' + n;
  e.aux = () => [n];
  e.setAux = (a) => (n = a[0] | 0);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Знищувач голодний: кидай у нього непотріб' : 'Знищувач вимкнено');
  };
  e.tick = (dt) => {
    if (!e.on) return;
    g.userData.r[0].rotation.z -= dt * 5;
    g.userData.r[1].rotation.z += dt * 5;
    const inside = (q, up) => {
      const l = b.pointToLocalFrame(q);
      return Math.abs(l.x) < 0.95 && Math.abs(l.z) < 0.95 && l.y > 0.3 && l.y < up;
    };
    for (const t of ents.slice()) {
      if (t === e || t.remote || t.dead || t.parts[0].mass <= 0) continue;
      const q = t.parts[0].body.position;
      if (!inside(q, 1.35)) continue;
      if (ALIVE.test(t.kind)) {
        for (const x of t.parts) x.body.velocity.set((Math.random() - 0.5) * 6, 9, (Math.random() - 0.5) * 6);
        continue;
      }
      for (let i = 0; i < 14; i++) puff(q.x, q.y, q.z, [0xb58a5a, 0x8a8f96, 0xffcc55][i % 3], 0.09, 0.8, 3 + Math.random() * 3, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
      snd('mine', { at: q, vol: 1, rate: 0.7, gap: 90 });
      n++;
      addScore(1);
      bump('shred');
      t.quiet = true;
      removeEnt(t);
    }
    if (walk && inside(walk.b.position, 1.6)) {
      walk.b.velocity.y = 11;
      toast('Ой! Тебе виплюнуло');
    }
  };
  return e;
}

/* Генератор щита */

const SR = 4.2;

export function shieldVis() {
  const g = new THREE.Group(),
    dome = mesh(new THREE.SphereGeometry(SR, 32, 20), MT.shield);
  dome.userData.dome = true;
  const c = mesh(new THREE.OctahedronGeometry(0.26), MT.cyan);
  c.position.y = 1.15;
  g.add(tube(0.45, 0.6, 0.4, MT.carbon, 0, 0.2, 0), tube(0.2, 0.3, 0.4, MT.metal, 0, 0.6, 0), c, dome);
  g.userData.c = c;
  g.userData.dome = dome;
  return g;
}

export function shield(p) {
  const e = mkEnt('Генератор щита', { on: true, saveOn: true }),
    b = fixed(p),
    g = shieldVis(),
    { c, dome } = g.userData;
  vbox(b, 1, 0.8, 1, 0, 0.4, 0);
  addPart(e, g, b);
  dome.castShadow = dome.receiveShadow = false;
  dome.raycast = () => {};
  dome.material = MT.shield.clone();
  let t = 0,
    hit = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Щит відбиває все, що летить усередину' : 'Щит вимкнено');
  };
  e.tick = (dt) => {
    t += dt;
    hit = Math.max(0, hit - dt * 3);
    dome.visible = e.on;
    dome.material.opacity = 0.1 + Math.sin(t * 2) * 0.02 + hit * 0.35;
    c.rotation.y = t * (e.on ? 2 : 0.2);
    if (!e.on) return;
    bodiesFor((o, m, q) => {
      if (!q || q === e) return;
      const n = o.position.vsub(b.position),
        d = n.length();
      if (d < SR - 1.3 || d > SR + 6) return;
      n.scale(1 / d, n);
      const v = o.velocity.dot(n);
      if (v >= 0 || d + v * Math.max(dt, 1 / 60) * 2 > SR) return;
      o.velocity.vsub(n.scale(v * 1.75), o.velocity);
      if (q.lit) q.boom = true;
      hit = 1;
      snd('portalShot', { at: o.position, vol: 0.6, rate: 0.7, gap: 90 });
      puff(o.position.x, o.position.y, o.position.z, 0x9fe8ff, 0.3, 0.3, 0);
      bump('shield');
    });
  };
  return e;
}

/* Вулкан */

export function volcanoVis() {
  const g = new THREE.Group(),
    pts = [[2.9, 0], [2.3, 0.7], [1.55, 1.7], [1.05, 2.7], [0.8, 3.1], [0.6, 3], [0.55, 2.7]].map(([x, y]) => new THREE.Vector2(x, y)),
    geo = new THREE.LatheGeometry(pts, 14),
    a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const s = 1 + 0.07 * Math.sin(Math.atan2(a.getZ(i), a.getX(i)) * 5 + a.getY(i) * 2);
    a.setXYZ(i, a.getX(i) * s, a.getY(i), a.getZ(i) * s);
  }
  geo.computeVertexNormals();
  g.add(mesh(geo, MT.volcano), tube(0.58, 0.58, 0.05, MT.lava, 0, 2.78, 0));
  for (let i = 0; i < 3; i++) {
    const w = i * 2.1 + 0.5,
      m = block(0.24, 0.05, 1.9, MT.lava, Math.cos(w) * 1.42, 2.08, Math.sin(w) * 1.42);
    m.rotation.set(0, Math.PI / 2 - w, 0);
    m.rotateX(0.98);
    g.add(m);
  }
  return g;
}

export const lavaRock = (p) => ballEnt('Вулканічна бомба', 0.24, p, MT.lava, 6, false);

export function volcano(p) {
  const e = mkEnt('Вулкан', { on: true, saveOn: true }),
    b = fixed(p),
    g = volcanoVis(),
    L = new Glow(0xff5a1a, 2.6, 20, 1);
  for (const [r, h, y] of [[2.3, 0.8, 0.4], [1.65, 0.9, 1.25], [1.1, 1.2, 2.3]]) {
    const q = new CANNON.Quaternion();
    q.setFromAxisAngle(L3(1, 0, 0), Math.PI / 2);
    b.addShape(new CANNON.Cylinder(r, r, h, 12), L3(0, y, 0), q);
  }
  L.position.y = 3.6;
  g.add(L);
  addPart(e, g, b);
  let t = 0,
    cd = 1,
    rush = 0;
  e.use = () => {
    e.on = !e.on;
    if (e.on) rush = 2;
    toast(e.on ? 'Вулкан прокинувся!' : 'Вулкан заснув');
  };
  e.tick = (dt) => {
    t += dt;
    L.intensity = e.on ? 2.4 + Math.sin(t * 5) * 0.4 : 0.4;
    if (!e.on) return;
    const c = b.pointToWorldFrame(L3(0, 3.1, 0));
    if (Math.random() < dt * 9) puff(c.x, c.y, c.z, Math.random() < 0.5 ? 0x4a4644 : 0x6a625c, 0.45, 3, 2 + Math.random(), (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6);
    if (Math.random() < dt * 14) puff(c.x, c.y - 0.2, c.z, 0xff7a1a, 0.14, 0.9, 5 + Math.random() * 3, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4);
    if (e.remote) return;
    rush = Math.max(0, rush - dt);
    cd -= dt;
    if (cd > 0) return;
    cd = rush ? 0.15 : 0.7 + Math.random() * 0.8;
    if (ents.length >= maxEnts() - 10) return;
    const r = lavaRock(c),
      a = Math.random() * 6.28,
      s = 2 + Math.random() * 5,
      rb = r.parts[0].body;
    auto(r);
    r.nsid = 'lavarock';
    r.quiet = true;
    r.life = 5;
    rb.velocity.set(Math.cos(a) * s, 11 + Math.random() * 5, Math.sin(a) * s);
    rb.addEventListener('collide', (ev) => {
      const o = ev.body.ent;
      if (o && o !== e && o !== r && o.sid !== 'volcano' && !(o.fire > 0) && !o.burnt) setTimeout(() => setFire(o));
    });
    r.tick = (d) => {
      r.life -= d;
      if (Math.random() < 0.5) puff(rb.position.x, rb.position.y, rb.position.z, Math.random() < 0.5 ? 0xff7a1a : 0x4a4644, 0.12, 0.5, 0.6);
      if (r.life <= 0) r.gone = true;
    };
    snd('boomSmall', { at: c, vol: 0.45, rate: 0.7, gap: 200, far: 60 });
  };
  return e;
}

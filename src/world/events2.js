// Ще дванадцять подій: дощ із тварин, затемнення, НЛО, повінь, догори дриґом, метеорит, танці та інше.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { place } from '../entities/catalog.js';
import { ballEnt, bodiesFor, ents, hist, maxEnts, removeEnt } from '../entities/core.js';
import { FWC } from '../entities/explosives.js';
import { burst } from '../entities/kit.js';
import { boost } from '../game/boost.js';
import { explode } from '../game/explosions.js';
import { bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { msFwd } from '../missions/missions.js';
import { mpEmit } from '../multiplayer/room.js';
import { world } from '../physics/world.js';
import { bolt } from '../render/bolt.js';
import { TOD, applyEnv, curEnv, cycEnv } from '../render/environment.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { scene } from '../render/renderer.js';
import { evts, startEvent } from './events.js';
import { ground } from './terrain.js';

export const MORE2 = ['Дощ із тварин', 'Затемнення', 'Вторгнення НЛО', 'Повінь', 'Догори дриґом', 'Гігантський метеорит', 'Усі танцюють', 'Магнітна буря', 'Конфеті-вечірка', 'Місячний стрибок', 'Вибуховий дощ', 'Хаос'];

const V3 = (x, y, z) => new CANNON.Vec3(x, y, z);

const any = (a) => a[(Math.random() * a.length) | 0];

const running = new Set();

// Одна подія кожного виду за раз; f(dt, скільки минуло) — щокадру, end — наприкінці.
function run(name, t, f, end) {
  if (running.has(name)) return toast('Ця подія ще триває'), false;
  running.add(name);
  const all = t;
  evts.push({
    t,
    f(dt) {
      try {
        f(dt, all - this.t);
      } finally {
        if (this.t <= 0) {
          running.delete(name);
          if (end) end();
        }
      }
    },
  });
  return true;
}

// Предмет події: не потрапляє в «Скасувати».
function drop(id, x, y, z) {
  if (ents.length >= maxEnts()) return null;
  const e = place(id, V3(x, y, z));
  if (!e || !e.parts) return null;
  if (hist[hist.length - 1] === e) hist.pop();
  return e;
}

function petRain() {
  const { o, f } = msFwd(),
    cx = o.x + f.x * 10,
    cz = o.z + f.z * 10,
    fall = [];
  let k = 0,
    n = 0;
  run('pets', 24, (dt) => {
    k -= dt;
    if (k <= 0 && n < 18) {
      k = 0.6;
      n++;
      const x = cx + (Math.random() - 0.5) * 26,
        z = cz + (Math.random() - 0.5) * 26,
        e = drop(any(['pig', 'sheep', 'cat', 'dog', 'rabbit', 'frog', 'goose', 'penguin', 'chicken', 'cow']), x, ground(x, z) + 24, z);
      if (e) fall.push(e);
    }
    // Спускаються м’яко, наче на парасольках.
    for (const e of fall) {
      if (e.dead) continue;
      const b = e.parts[0].body;
      if (b.velocity.y < -4.5) b.velocity.y = -4.5;
      if (b.position.y - ground(b.position.x, b.position.z) > 2 && Math.random() < 0.15) puff(b.position.x, b.position.y + 1, b.position.z, 0xffffff, 0.12, 0.8, 0.5);
    }
  }) && toast('З неба спускаються звірі!');
}

function eclipse() {
  const back = () => applyEnv(SET.tod < 4 ? TOD[SET.tod] : cycEnv(S.cycT)),
    k = (c, m) => new THREE.Color(c).multiplyScalar(m).getHex();
  if (
    !run(
      'eclipse',
      30,
      (dt, t) => {
        const a = Math.min(1, t / 5, Math.max(0, (30 - t) / 5)),
          d = SET.tod < 4 ? TOD[SET.tod] : cycEnv(S.cycT),
          m = 1 - a * 0.88;
        applyEnv({ ...d, fog: k(d.fog, m), top: k(d.top, m * m), hor: k(d.hor, m), bot: k(d.bot, m), si: d.si * (1 - a * 0.93), hi: d.hi * (1 - a * 0.7), dc: a > 0.5 ? 0xffb060 : d.dc, st: Math.max(d.st, a * 0.9), lamp: Math.max(d.lamp, a * 14), car: Math.max(d.car, a * 6) });
      },
      back,
    )
  )
    return;
  toast('Затемнення! Сонце зникає');
  snd('powerDown', { vol: 0.7, rate: 0.5 });
}

function invasion() {
  const ships = [];
  let down = 0,
    ph = 0;
  if (
    !run(
      'ufo',
      50,
      (dt, t) => {
        const { o } = msFwd();
        ph += dt * 0.35;
        for (const s of ships) {
          const e = s.e;
          if (s.down || e.dead) {
            if (!s.down) {
              s.down = true;
              down++;
            }
            continue;
          }
          const b = e.parts[0].body,
            a = ph + s.a,
            away = t > 44,
            want = V3(o.x + Math.cos(a) * 18, o.y + 13 + Math.sin(ph * 3 + s.a) * 2 + (away ? 80 : 0), o.z + Math.sin(a) * 18),
            d = want.vsub(b.position),
            hit = b.velocity.length() > 34 || b.angularVelocity.length() > 9 || e.burnt || e.fire > 0;
          if (e === S.ctl) continue;
          if (hit && !away) {
            s.down = true;
            down++;
            b.angularDamping = 0.1;
            burst(b.position, 30, [0xff7a1a, 0xffe14a, 0x888888], { v: 8 });
            toast('НЛО збито: ' + down + ' з ' + ships.length);
            bump('ufo');
            continue;
          }
          const l = d.length();
          d.scale(Math.min(16, l * 1.4) / (l || 1), d);
          b.wakeUp();
          b.velocity.set(d.x, d.y - world.gravity.y * dt, d.z);
          b.angularVelocity.scale(0.9, b.angularVelocity);
          s.k -= dt;
          if (s.k > 0 || away) continue;
          s.k = 2.4 + Math.random() * 2.5;
          const r = 3 + Math.random() * 8,
            q = Math.random() * 6.28,
            x = o.x + Math.cos(q) * r,
            z = o.z + Math.sin(q) * r,
            p = V3(x, ground(x, z) + 0.2, z);
          bolt(b.position, p, { col: 0x6affa0, w: 0.12, life: 0.3, glow: 4, wild: 0.02 });
          snd('gun', { at: b.position, vol: 1, rate: 0.5, far: 120 });
          explode(p, 0.35);
        }
      },
      () => {
        for (const s of ships) if (!s.down && !s.e.dead && s.e !== S.ctl) removeEnt(s.e);
        toast('НЛО відлетіли. Збито: ' + down + ' з ' + ships.length);
      },
    )
  )
    return;
  const { o } = msFwd();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28,
      e = drop('saucer', o.x + Math.cos(a) * 40, o.y + 35, o.z + Math.sin(a) * 40);
    if (e) ships.push({ e, a, k: 4 + i, down: false });
  }
  toast('Вторгнення НЛО! Збивай їх вибухами');
  snd('field', { vol: 1, rate: 0.6 });
}

function flood() {
  const { o } = msFwd(),
    base = ground(o.x, o.z),
    m = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900, 1, 1),
      new THREE.MeshPhongMaterial({ color: 0x2f86b8, transparent: true, opacity: 0.62, shininess: 120, side: THREE.DoubleSide, depthWrite: false }),
    );
  m.rotation.x = -Math.PI / 2;
  m.raycast = () => {};
  const add = run(
    'flood',
    45,
    (dt, t) => {
      const a = Math.min(1, t / 9, Math.max(0, (45 - t) / 9)),
        y = base - 2.5 + a * 4.6 + Math.sin(t * 1.4) * 0.07;
      m.position.set(o.x, y, o.z);
      hold('flood', 'water', { vol: 0.35 * a, rate: 0.7 });
      bodiesFor((b, mass, e) => {
        const d = y - b.position.y;
        if (d < -0.4 || (e && e.nograv)) return;
        const deep = Math.min(1, d + 0.4),
          light = !e ? 1.12 : mass < 60 ? 1.5 : mass < 400 ? 1.12 : 0.7;
        b.wakeUp();
        b.velocity.y += (-world.gravity.y * light * deep - b.velocity.y * 2.2 * deep) * dt;
        b.velocity.x += (Math.sin(t * 0.3) * 1.3 - b.velocity.x * 0.9) * deep * dt;
        b.velocity.z += (Math.cos(t * 0.23) * 1.3 - b.velocity.z * 0.9) * deep * dt;
        if (e && e.fire > 0 && d > 0) e.fire = 0;
      });
      if (walk && walk.b.position.y < y - 0.1) walk.gT = Math.max(walk.gT, 0.02);
    },
    () => {
      scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      toast('Вода зійшла');
    },
  );
  if (!add) return m.geometry.dispose();
  scene.add(m);
  toast('Повінь! Вода прибуває');
}

// Тяжіння тягне вгору, але не швидше 4 м/с, тож ніхто не відлітає надто високо.
export function flipAll() {
  run(
    'flip',
    9,
    (dt) => {
      const g = -world.gravity.y * dt;
      bodiesFor((b, mass, e) => {
        if (e && e.nograv) return;
        b.wakeUp();
        b.velocity.y += g * (b.velocity.y < 4 ? 1.7 : 1);
      });
    },
    () => toast('Бережись: усе падає назад!'),
  ) && (toast('Догори дриґом! Небо тягне до себе'), snd('field', { vol: 0.9, rate: 1.3 }));
}

function giant() {
  const { o, f } = msFwd(),
    x = o.x + f.x * 48,
    z = o.z + f.z * 48,
    e = ballEnt('Метеорит', 2.6, { x: x - 60, y: ground(x, z) + 130, z: z - 20 }, MT.basalt, 900, false),
    b = e.parts[0].body;
  hist.pop();
  e.nograv = true;
  b.velocity.set(20, -43, 6.7);
  b.linearDamping = 0;
  b.addEventListener('collide', () => (e.hit = true));
  let t = 0;
  toast('Летить величезний метеорит! Відійди');
  e.tick = (dt) => {
    t += dt;
    b.velocity.y -= world.gravity.y * dt;
    for (let i = 0; i < 4; i++) puff(b.position.x + (Math.random() - 0.5) * 3, b.position.y + Math.random() * 2, b.position.z + (Math.random() - 0.5) * 3, any([0xff7a1a, 0xffcc33, 0xff4a1a, 0x666666]), 0.9, 1.3, 1);
    hold('giant', 'fire', { at: b.position, vol: 2, rate: 0.5, far: 300 });
    if (!e.hit && b.position.y > ground(b.position.x, b.position.z) + 2 && t < 8) return;
    const p = b.position.clone();
    removeEnt(e);
    explode(p, 5);
    S.shake = Math.max(S.shake, 0.6);
    bump('giant');
    for (let i = 0; i < 9 && ents.length < maxEnts(); i++) {
      const c = ballEnt('Уламок метеорита', 0.35 + Math.random() * 0.4, { x: p.x + (Math.random() - 0.5) * 3, y: p.y + 1.5, z: p.z + (Math.random() - 0.5) * 3 }, MT.basalt, 25, false);
      hist.pop();
      c.fire = 6;
      c.parts[0].body.velocity.set((Math.random() - 0.5) * 24, 9 + Math.random() * 10, (Math.random() - 0.5) * 24);
    }
  };
}

const NOTES = [1, 1, 1.5, 1.2, 1, 1.8, 1.5, 1.2];

function dance() {
  let beat = 0,
    n = 0;
  run(
    'dance',
    24,
    (dt) => {
      beat -= dt;
      if (beat > 0) return;
      beat = 0.5;
      n++;
      const { o } = msFwd();
      snd(n % 2 ? 'hitSoft' : 'click', { vol: 0.9, rate: 0.7 });
      snd('note', { vol: 0.5, gap: 0, pure: true, rate: NOTES[n % 8] });
      for (const e of ents) {
        if (e.remote || e.vehicle || e.block || e.parts[0].body.position.distanceTo(o) > 50) continue;
        for (const p of e.parts) {
          if (p.frozen || p.mass <= 0) continue;
          p.body.wakeUp();
          if (Math.abs(p.body.velocity.y) < 2) p.body.velocity.y += e.parts.length > 1 ? 1.6 : 3;
          p.body.angularVelocity.y += n % 2 ? 3 : -3;
        }
        if (Math.random() < 0.5) burst(e.parts[0].body.position, 2, FWC, { v: 1.5, up: 3 });
      }
    },
    () => toast('Музика стихла'),
  ) && toast('Усі танцюють!');
}

function magnetStorm() {
  const { o } = msFwd(),
    was = new Map();
  let k = 0;
  run(
    'magnet',
    22,
    (dt, t) => {
      const c = V3(o.x + Math.cos(t * 0.5) * 12, o.y + 6 + Math.sin(t) * 2, o.z + Math.sin(t * 0.5) * 12);
      hold('mstorm', 'hum', { at: c, vol: 1.2, rate: 1.4, far: 80 });
      bodiesFor((b, mass, e) => {
        if (!e || e.nograv) return;
        const d = c.vsub(b.position),
          l = d.length();
        if (l > 35 || mass < 3) return;
        b.wakeUp();
        d.scale((l > 2 ? 24 * (1 - l / 40) : -8) / (l || 1), d);
        b.velocity.vadd(d.scale(dt), b.velocity);
      });
      k -= dt;
      if (k > 0) return;
      k = 0.35;
      const a = V3(c.x + (Math.random() - 0.5) * 14, c.y + (Math.random() - 0.5) * 6, c.z + (Math.random() - 0.5) * 14);
      bolt(c, a, { col: 0x9a7aff, life: 0.2, w: 0.05 });
      const l = ents.filter((e) => !e.remote && typeof e.on === 'boolean' && e.parts[0].body.position.distanceTo(c) < 40);
      if (l.length) {
        const e = any(l);
        if (!was.has(e)) was.set(e, e.on);
        e.on = !e.on;
      }
    },
    () => {
      for (const [e, v] of was) if (!e.dead) e.on = v;
      toast('Магнітна буря вщухла');
    },
  ) && toast('Магнітна буря! Прилади блимають, речі тягне в повітря');
}

function confetti() {
  const { o, f, r } = msFwd();
  let k = 0;
  for (let i = 0; i < 8; i++) {
    const x = o.x + f.x * 6 + r.x * (i - 3.5) * 1.6,
      z = o.z + f.z * 6 + r.z * (i - 3.5) * 1.6,
      e = drop(i % 4 === 1 ? 'gift' : i % 4 === 3 ? 'cake' : 'balloon', x, ground(x, z) + (i % 2 ? 0 : 1.5), z);
    if (e) e.paint = 0;
  }
  snd('win', { vol: 0.9 });
  run('confetti', 14, (dt) => {
    k -= dt;
    if (k > 0) return;
    k = 0.12;
    const { o: q } = msFwd();
    burst(V3(q.x + (Math.random() - 0.5) * 18, q.y + 7 + Math.random() * 3, q.z + (Math.random() - 0.5) * 18), 9, FWC, { v: 5, up: 1, life: 2.6, s: 0.13 });
    if (Math.random() < 0.12) snd('pop', { vol: 0.7, rate: 0.8 + Math.random() * 0.5 });
  }) && toast('Свято! Лови подарунки');
}

function moon() {
  boost('jump', 2, 30);
  run(
    'moon',
    30,
    (dt) => {
      const g = world.gravity.y * dt * 0.83;
      bodiesFor((b, mass, e) => {
        if (!(e && e.nograv)) b.velocity.y -= g;
      });
    },
    () => toast('Тяжіння знову земне'),
  ) && toast('Місячний стрибок: 30 секунд ніби на Місяці');
}

function bombRain() {
  const { o, f } = msFwd(),
    cx = o.x + f.x * 24,
    cz = o.z + f.z * 24;
  let k = 0,
    n = 0;
  run('bombs', 11, (dt) => {
    k -= dt;
    if (k > 0 || n >= 22) return;
    k = 0.4;
    n++;
    const a = Math.random() * 6.28,
      r = Math.random() * 17,
      x = cx + Math.cos(a) * r,
      z = cz + Math.sin(a) * r,
      e = drop('xbarrel', x, ground(x, z) + 34, z);
    if (!e) return;
    e.parts[0].body.velocity.y = -18;
    e.parts[0].body.addEventListener('collide', () => {
      e.armT = 0;
      e.boom = true;
    });
  }) && toast('Вибуховий дощ попереду! Не йди туди');
}

function chaos() {
  toast('Хаос! Одразу три події');
  const l = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  for (let i = 0; i < 3; i++) start2(l.splice((Math.random() * l.length) | 0, 1)[0]);
  if (Math.random() < 0.5) startEvent(0);
}

const LIST = [
  petRain,
  eclipse,
  invasion,
  flood,
  () => {
    mpEmit('ev', { i: 8 });
    flipAll();
  },
  giant,
  dance,
  magnetStorm,
  confetti,
  moon,
  bombRain,
  chaos,
];

export const start2 = (i) => LIST[i]();

// Спільні цеглинки для великого набору предметів.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { S } from '../core/state.js';
import { iced } from '../game/explosions.js';
import { walk } from '../game/walk.js';
import { UP, world } from '../physics/world.js';
import { std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { ground } from '../world/terrain.js';
import { place } from './catalog.js';
import { addPart, bodiesFor, ents, hist, hooks, maxEnts, mesh, mkEnt } from './core.js';
import { block, orb, tube, vbox } from './fun.js';
import { setFire, setFrozen } from './modifiers.js';

export { block, orb, tube, vbox };

export const L3 = (x, y, z) => new CANNON.Vec3(x, y, z);

export const rnd = (a) => (Math.random() - 0.5) * a;

export const any = (a) => a[(Math.random() * a.length) | 0];

const cols = new Map();

// Один матеріал на колір: предметів багато, а матеріалів має бути мало.
export function col(color, o) {
  const k = color + (o ? JSON.stringify(o) : '');
  if (!cols.has(k)) cols.set(k, std({ color, roughness: 0.7, ...o }));
  return cols.get(k);
}

// Світна поверхня зі своїм кольором, який можна міняти.
export const lum = (color, o) => new THREE.MeshBasicMaterial({ color, ...o });

export function group(...list) {
  const g = new THREE.Group();
  g.add(...list);
  return g;
}

export const ghost = (b) => {
  b.collisionFilterGroup = 0;
  b.collisionFilterMask = 0;
};

// Предмет з одного тіла. up — висота центра над землею, boxes — [ш, в, г, x, y, z].
export function solid(kind, p, mass, up, vis, boxes, o) {
  const e = mkEnt(kind, o),
    b = new CANNON.Body({ mass }),
    g = vis;
  for (const s of boxes) vbox(b, ...s);
  b.position.set(p.x, p.y + up, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  return { e, b, g };
}

export function kinematic(boxes) {
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.allowSleep = false;
  for (const s of boxes) vbox(b, ...s);
  return b;
}

// Рухома частина їде за точкою to основи base й штовхає тих, хто на шляху.
export function drive(b, base, to, q) {
  const t = base.pointToWorldFrame(to),
    v = t.vsub(b.position).scale(30),
    n = v.length();
  if (n > 40 && n < 900) v.scale(40 / n, v);
  if (n >= 900) {
    b.position.copy(t);
    v.set(0, 0, 0);
  }
  b.velocity.copy(v);
  b.angularVelocity.set(0, 0, 0);
  b.quaternion.copy(q ? base.quaternion.mult(q) : base.quaternion);
}

export const turn = (x, y, z, a) => {
  const q = new CANNON.Quaternion();
  q.setFromAxisAngle(L3(x, y, z), a);
  return q;
};

export const fwd = (b) => b.quaternion.vmult(L3(0, 0, -1));

// Створювати й прибирати тіла під час кроку фізики не можна, тож дія чекає наступного кадру.
let queue = [],
  hooked = false;

export function later(f) {
  if (!hooked) {
    hooked = true;
    hooks.push(() => {
      const q = queue;
      queue = [];
      for (const x of q) x();
    });
  }
  queue.push(f);
}

// Сильний удар: f(швидкість, хто вдарив).
export function onHit(e, min, f) {
  for (const p of e.parts)
    p.body.addEventListener('collide', (ev) => {
      if (e.dead || e.remote || !ev.contact) return;
      const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (v > min) later(() => !e.dead && f(v, ev.body));
    });
}

// Ставить щось від імені предмета: без запису в історію скасування.
export function spawn(id, x, y, z, vx = 0, vy = 0, vz = 0) {
  if (ents.length >= maxEnts()) return null;
  const e = place(id, L3(x, y, z));
  if (!e || !e.parts) return null;
  const i = hist.lastIndexOf(e);
  if (i >= 0) hist.splice(i, 1);
  for (const p of e.parts) if (p.mass > 0) p.body.velocity.set(vx, vy, vz);
  return e;
}

export function burst(p, n, cs, { s = 0.1, v = 4, up = 2, life = 0.8 } = {}) {
  for (let i = 0; i < n; i++) puff(p.x, p.y, p.z, cs[i % cs.length], s * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), up * Math.random() * 2, rnd(v * 2), rnd(v * 2));
}

export function chill(t, sec) {
  if (t.remote || t.plant || t.block) return;
  for (const pt of t.parts) {
    if (pt.frozen || pt.mass <= 0) continue;
    setFrozen(pt, true);
    iced.push({ e: t, pt, t: sec });
  }
}

// Гасить усе в межах r; повертає, скільки предметів загасло.
export function douse(p, r) {
  let n = 0;
  for (const t of ents)
    if (t.fire > 0 && t.parts.some((x) => x.body.position.distanceTo(p) < r)) {
      t.fire = 0;
      n++;
    }
  if (n) snd('fizz', { at: p, vol: 0.6, gap: 300 });
  return n;
}

const SPRAY = { fire: [0xffcc33, 0xff7a1a, 0xff4a1a], ice: [0xdff4ff, 0x9fd8ff, 0xffffff], water: [0x6ab8ff, 0xaadcff, 0x3f8fe0] };

// Струмінь із точки o в напрямку d: вогонь палить, лід морозить, вода гасить і штовхає.
export function breathe(st, dt, o, d, len, kind, self) {
  const cs = SPRAY[kind];
  for (let i = 0; i < 2; i++) {
    const s = len * (1.5 + Math.random() * 0.5);
    puff(o.x, o.y, o.z, any(cs), 0.12 + Math.random() * 0.1, 0.55, d.y * s + rnd(2), d.x * s + rnd(2.4), d.z * s + rnd(2.4));
  }
  st.t = (st.t || 0) - dt;
  if (st.t > 0) return;
  st.t = 0.15;
  const hot = (q) => {
    const x = q.x - o.x,
      y = q.y - o.y,
      z = q.z - o.z,
      f = x * d.x + y * d.y + z * d.z;
    return f > 0.2 && f < len && Math.hypot(x - d.x * f, y - d.y * f, z - d.z * f) < 0.6 + f * 0.22;
  };
  for (const t of ents.slice()) {
    if (t === self || t.remote || t.dead || !t.parts.some((x) => hot(x.body.position))) continue;
    if (kind === 'fire') {
      if (t.hurt) t.hurt(0.6);
      if (!(t.fire > 0) && !t.burnt) {
        t.fh = (t.fh || 0) + 0.15;
        if (t.fh > 0.3) {
          setFire(t);
          t.fh = 0;
        }
      }
    } else if (kind === 'ice') chill(t, 6);
    else {
      if (t.fire > 0) {
        t.fire = 0;
        snd('fizz', { at: t.parts[0].body.position, vol: 0.6, gap: 200 });
      }
      for (const x of t.parts)
        if (x.mass > 0 && !x.frozen) {
          const k = Math.min(2.4, 26 / x.mass);
          x.body.velocity.x += d.x * k;
          x.body.velocity.y += d.y * k;
          x.body.velocity.z += d.z * k;
          x.body.wakeUp();
        }
    }
  }
}

// Табличка з написом: draw(g, w, h) малює, коли треба.
export function screen(w, h, px, basic = true) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = Math.round((px * h) / w);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = mesh(new THREE.PlaneGeometry(w, h), basic ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }));
  m.userData.noPaint = true;
  m.userData.draw = (f) => {
    f(c.getContext('2d'), c.width, c.height);
    t.needsUpdate = true;
  };
  return m;
}

export function text(g, w, h, s, { bg = '#101418', fg = '#ffd08a', size = 0.5 } = {}) {
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let px = h * size;
  g.font = `700 ${px}px Rubik,sans-serif`;
  const k = (w * 0.92) / g.measureText(s).width;
  if (k < 1) g.font = `700 ${(px *= k)}px Rubik,sans-serif`;
  g.fillText(s, w / 2, h / 2);
}

export const awake = (p, r) =>
  bodiesFor((b, m, t) => {
    if (t && b.position.distanceTo(p) < r) b.wakeUp();
  });

export const meAt = (b, r) => !!walk && walk.b.position.distanceTo(b.position) < r;

export const above = (p) => p.y - ground(p.x, p.z);

// Гойдає слабке тіло до вертикалі, щоб стояло на ногах.
export const G = () => -world.gravity.y;

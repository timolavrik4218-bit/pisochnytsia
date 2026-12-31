// Ще двадцять інструментів: розмір, вітер, обмін, стінки, містки, потужність, чистка, орбіта, клей, ремонт.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { place, sit } from '../entities/catalog.js';
import { cloneEnt } from '../entities/clone.js';
import { ents, hist, hooks, maxEnts, removeEnt } from '../entities/core.js';
import { KIND } from '../entities/plants.js';
import { FWC } from '../entities/explosives.js';
import { burst, chill, later } from '../entities/kit.js';
import { applyPaint, setFrozen } from '../entities/modifiers.js';
import { explode } from '../game/explosions.js';
import { bump } from '../game/progress.js';
import { canSize, okSize, setSize } from '../game/sandbox.js';
import { walk } from '../game/walk.js';
import { mpClaim } from '../multiplayer/room.js';
import { addLink, links } from '../physics/links.js';
import { UP, world } from '../physics/world.js';
import { cam } from '../render/renderer.js';
import { curPaint } from '../ui/build-bar.js';
import { ground } from '../world/terrain.js';

const V3 = (x, y, z) => new CANNON.Vec3(x, y, z);

const none = () => toast('Тут немає предмета');

const near = (p, r, f) => ents.slice().filter((e) => !e.dead && !e.block && f(e) && e.parts.some((x) => x.body.position.distanceTo(p) < r));

const live = (e) => !e.remote && e.parts.some((p) => p.mass > 0);

const wake = (e) => e.parts.forEach((p) => p.body.wakeUp());

const group = (f) => {
  const g = (S.curGrp = ++S.grpN);
  try {
    f();
  } finally {
    S.curGrp = 0;
  }
  return g;
};

const size = (q) => (h) => {
  const e = h.ent;
  if (!e) return none();
  if (!canSize(e)) return toast('Розмір цього предмета не змінюється: він складений, керований або скляний');
  const k = Math.round((e.scl || 1) * q * 100) / 100;
  if (!okSize(k)) return toast(q > 1 ? 'Більше вже нікуди' : 'Менше вже нікуди');
  if (q > 1) e.parts[0].body.position.y += (e.parts[0].body.boundingRadius || 0.5) * (q - 1);
  setSize(e, k);
  snd('inflate', { at: e.parts[0].body.position, vol: 0.7, rate: q > 1 ? 0.8 : 1.6 });
  bump('size');
  toast(e.kind + ': розмір ' + k.toString().replace('.', ',') + '×');
};

const at = (h) => (h.point ? V3(h.point.x, h.point.y, h.point.z) : null);

const space = (n) => {
  if (ents.length + n <= maxEnts()) return true;
  toast('Забагато предметів');
  return false;
};

/* Орбіта: предмети кружляють навколо гравця */

const orb = [];

let ot = 0;

function orbitTick(dt) {
  if (!orb.length) return;
  ot += dt;
  const c = walk ? walk.b.position : cam.position;
  for (let i = orb.length - 1; i >= 0; i--) if (orb[i].dead || orb[i].remote || (S.grab && S.grab.ent === orb[i])) orb.splice(i, 1);
  orb.forEach((e, i) => {
    const b = e.parts[0].body,
      a = ot * 1.3 + (i / orb.length) * 6.2832,
      r = 2.6 + orb.length * 0.12,
      k = 6;
    b.wakeUp();
    b.velocity.set((c.x + Math.cos(a) * r - b.position.x) * k, (c.y + 1 + Math.sin(a * 2) * 0.3 - b.position.y) * k - world.gravity.y * dt, (c.z + Math.sin(a) * r - b.position.z) * k);
    const n = b.velocity.length();
    if (n > 30) b.velocity.scale(30 / n, b.velocity);
  });
}

/* Клей: намазаний предмет приклеюється до першого, чого торкнеться */

function glue(h) {
  const e = h.ent;
  if (!e) return none();
  const b = e.parts[h.part].body,
    part = h.part;
  if (e.parts[h.part].mass <= 0) return toast('Клей для рухомих предметів');
  if (e.glued) return toast('Уже намазано клеєм');
  e.glued = true;
  burst(b.position, 10, [0xffffff, 0xf4f0d0], { v: 1 });
  snd('spray', { at: b.position, vol: 0.6 });
  toast(e.kind + ': клей намазано. Пристане до першого, чого торкнеться');
  const f = (ev) => {
    const o = ev.body.ent;
    if (!o || o === e || e.dead || e.remote || !e.glued) return;
    e.glued = false;
    b.removeEventListener('collide', f);
    later(() => {
      if (e.dead || o.dead) return;
      addLink('weld', { ent: e, part }, { ent: o, part: o.parts.findIndex((p) => p.body === ev.body) }, new CANNON.LockConstraint(b, ev.body), null);
      snd('clamp', { at: b.position, vol: 0.8 });
      toast('Склеєно: ' + e.kind + ' + ' + o.kind);
      bump('glue');
    });
  };
  b.addEventListener('collide', f);
}

let swapA = null;

const garden = () => [...Object.keys(KIND).flatMap((k) => [k, k + 's']), 'bush', 'bush', 'mushroom'];

export const RUN2 = {
  grow: size(1.25),
  shrink: size(0.8),
  // Тягне предмет до себе ривком
  pull(h) {
    if (!h.ent) return none();
    const b = h.ent.parts[h.part].body,
      d = V3(cam.position.x, cam.position.y, cam.position.z).vsub(b.position),
      l = d.length();
    d.scale(Math.min(24, 6 + l * 0.9) / (l || 1), d);
    b.wakeUp();
    b.velocity.vadd(V3(d.x, d.y + 3, d.z), b.velocity);
    snd('gravgun', { vol: 0.7, rate: 0.8 });
  },
  // Порив вітру конусом
  blow(h) {
    const o = V3(cam.position.x, cam.position.y, cam.position.z),
      d = V3(h.dir.x, h.dir.y, h.dir.z);
    let n = 0;
    for (const e of ents)
      for (const p of e.parts) {
        const q = p.body.position.vsub(o),
          l = q.length();
        if (p.mass <= 0 || p.frozen || e.remote || l > 22 || q.dot(d) < l * 0.82) continue;
        const s = (1 - l / 24) * 26 * Math.min(1, 14 / p.mass + 0.12);
        p.body.wakeUp();
        p.body.velocity.vadd(V3(d.x * s, d.y * s + s * 0.2, d.z * s), p.body.velocity);
        n++;
      }
    for (let i = 0; i < 3; i++) burst(V3(o.x + d.x * (2 + i * 3), o.y + d.y * (2 + i * 3) - 0.2, o.z + d.z * (2 + i * 3)), 8, [0xffffff, 0xdfeeff], { v: 4, s: 0.12, life: 0.5 });
    snd('push', { vol: 0.9, rate: 0.6 });
  },
  chill(h) {
    if (!h.ent) return none();
    chill(h.ent, 8);
    burst(h.point, 12, [0xdff4ff, 0x9fd8ff], { v: 1.5 });
    snd('freeze', { vol: 0.8 });
    toast(h.ent.kind + ' замерзає на 8 секунд');
  },
  // Вибух там, куди торкнувся
  boomt(h) {
    const p = at(h);
    if (!p) return toast('Торкнись землі чи предмета');
    explode(p, 0.9);
  },
  swap(h) {
    if (!h.ent) return none();
    if (!swapA || swapA.dead) {
      swapA = h.ent;
      snd('link', { vol: 0.4 });
      return toast('Вибрано: ' + h.ent.kind + '. Торкнись іншого предмета, і вони поміняються місцями');
    }
    if (swapA === h.ent) return toast('Це той самий предмет');
    mpClaim(swapA);
    const a = swapA.parts[0].body.position.clone(),
      b = h.ent.parts[0].body.position.clone(),
      go = (e, d) =>
        e.parts.forEach((p) => {
          p.body.position.vadd(d, p.body.position);
          p.body.velocity.set(0, 0, 0);
          p.body.wakeUp();
          p.body.aabbNeedsUpdate = true;
        }),
      ra = (swapA.parts[0].body.boundingRadius || 0.5) * 0.6,
      rb = (h.ent.parts[0].body.boundingRadius || 0.5) * 0.6,
      up = V3(0, Math.max(0, ra - rb), 0),
      dn = V3(0, Math.max(0, rb - ra), 0);
    go(swapA, b.vsub(a).vadd(up));
    go(h.ent, a.vsub(b).vadd(dn));
    for (const p of [a, b]) burst(p, 14, [0x9a7aff, 0xffffff], { v: 2 });
    snd('warp', { vol: 0.7 });
    toast(swapA.kind + ' ⇄ ' + h.ent.kind);
    swapA = null;
    bump('swap');
  },
  // Поворот на 45° навколо вертикалі
  turn(h) {
    const e = h.ent;
    if (!e) return none();
    const c = e.parts[0].body.position.clone(),
      q = new CANNON.Quaternion();
    q.setFromAxisAngle(UP, Math.PI / 4);
    for (const p of e.parts) {
      p.body.position.copy(q.vmult(p.body.position.vsub(c)).vadd(c));
      q.mult(p.body.quaternion, p.body.quaternion);
      p.body.aabbNeedsUpdate = true;
      p.body.wakeUp();
    }
    if (typeof e.yaw === 'number') e.yaw += Math.PI / 4;
    snd('click', { vol: 0.8 });
  },
  // Піднімає на метр і лишає висіти
  lift(h) {
    const e = h.ent;
    if (!e) return none();
    for (const p of e.parts) {
      p.body.position.y += 1;
      p.body.velocity.set(0, 0, 0);
      p.body.aabbNeedsUpdate = true;
      if (p.mass > 0 && !p.frozen) setFrozen(p, true);
    }
    snd('lift', { vol: 0.6 });
    toast(e.kind + ' вище на метр і висить. «Заморозка» відпустить');
  },
  // Стос із п’яти копій угору
  stack(h) {
    const e = h.ent;
    if (!e || !e.sid) return none();
    if (e.block || e.plant || e.vehicle) return toast('Із цього стос не складеш');
    if (!space(4)) return;
    const b = e.parts[0].body;
    b.updateAABB();
    let lo = 1e9,
      hi = -1e9;
    for (const p of e.parts) {
      p.body.updateAABB();
      lo = Math.min(lo, p.body.aabb.lowerBound.y);
      hi = Math.max(hi, p.body.aabb.upperBound.y);
    }
    group(() => {
      for (let i = 1; i < 5; i++) {
        const c = cloneEnt(e, 0, (hi - lo + 0.01) * i, 0);
        if (c) for (const p of c.parts) if (p.mass > 0) p.body.sleep();
      }
    });
    snd('copy', { vol: 0.8 });
    toast('Стос: ще 4 ' + '× ' + e.kind);
  },
  // Стінка 5×3 з ящиків
  wallt(h) {
    const p = at(h);
    if (!p) return toast('Торкнись землі');
    if (!space(15)) return;
    const r = [Math.cos(S.yaw), -Math.sin(S.yaw)],
      y = Math.max(...[-2, 0, 2].map((i) => ground(p.x + r[0] * i, p.z + r[1] * i)), p.y);
    group(() => {
      for (let j = 0; j < 3; j++)
        for (let i = -2; i <= 2; i++) {
          const e = place('crate', V3(p.x + r[0] * i * 1.02, y + j * 1.01 - 0.04, p.z + r[1] * i * 1.02));
          e.parts[0].body.quaternion.setFromAxisAngle(UP, S.yaw);
          e.parts[0].body.sleep();
        }
    });
    snd('hitWood', { at: p, vol: 1 });
  },
  // Місток із дощок від гравця до точки
  bridget(h) {
    const p = at(h),
      o = walk ? walk.b.position : cam.position;
    if (!p) return toast('Торкнись точки, куди вести місток');
    const a = V3(o.x, walk ? o.y - 0.5 : ground(o.x, o.z), o.z),
      d = p.vsub(a),
      l = d.length(),
      n = Math.ceil(l / 1.9);
    if (l < 3 || l > 60) return toast('Місток буває від 3 до 60 м');
    if (!space(n)) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(d.x, 0, d.z).normalize()),
      t = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.asin(Math.max(-1, Math.min(1, d.y / l))));
    q.multiply(t);
    group(() => {
      for (let i = 0; i < n; i++) {
        const e = place('plank', V3(0, 0, 0)),
          b = e.parts[0].body,
          k = Math.min(1, ((i + 0.5) * 1.95 + 0.6) / l);
        b.position.set(a.x + d.x * k, a.y + d.y * k + 0.06 + (i % 2) * 0.03, a.z + d.z * k);
        b.quaternion.set(q.x, q.y, q.z, q.w);
        setFrozen(e.parts[0], true);
      }
    });
    snd('hitPlank', { vol: 1 });
    bump('bridge');
  },
  // Коло з восьми копій навколо предмета
  ring(h) {
    const e = h.ent;
    if (!e || !e.sid) return none();
    if (e.block || e.plant) return toast('Коло роблять із предметів');
    if (!space(8)) return;
    const b = e.parts[0].body,
      r = Math.max(2, (b.boundingRadius || 1) * 3);
    group(() => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.2832,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          c = cloneEnt(e, x, ground(b.position.x + x, b.position.z + z) - ground(b.position.x, b.position.z), z);
      }
    });
    snd('copy', { vol: 0.8 });
  },
  // Вмикає й вимикає будь-який прилад здалеку
  power(h) {
    const e = h.ent;
    if (!e) return none();
    if (e.trig) e.trig();
    else if (typeof e.on === 'boolean') e.on = !e.on;
    else return toast('Це не прилад');
    snd(e.on === false ? 'switchOff' : 'switchOn', { vol: 0.8 });
    toast(e.kind + (typeof e.on === 'boolean' ? (e.on ? ': увімкнено' : ': вимкнено') : ': є сигнал'));
  },
  // Прибирає всі предмети такого самого виду
  purge(h) {
    const e = h.ent;
    if (!e) return none();
    const l = ents.filter((x) => x.kind === e.kind && !x.remote && !x.ms);
    for (const x of l) {
      burst(x.parts[0].body.position, 4, [0xcccccc], { v: 1.5 });
      x.quiet = true;
      removeEnt(x);
    }
    snd('remove', { vol: 0.8 });
    toast('Прибрано «' + e.kind + '»: ' + l.length);
  },
  // Фарбує все в радіусі 5 м
  area(h) {
    const p = at(h);
    if (!p) return toast('Торкнись землі чи предмета');
    const c = curPaint(),
      l = near(p, 5, (e) => !e.remote);
    for (const e of l) {
      e.paint = c;
      applyPaint(e);
    }
    const hue = FWC[(Math.random() * FWC.length) | 0];
    burst(p, 40, [hue, 0xffffff], { v: 6, s: 0.16 });
    snd('spray', { vol: 0.9 });
    toast(l.length ? 'Пофарбовано: ' + l.length : 'Поруч немає предметів');
  },
  orbit(h) {
    const e = h.ent;
    if (!e) {
      if (!orb.length) return none();
      const n = orb.length;
      orb.length = 0;
      return toast('Відпущено предметів: ' + n);
    }
    const i = orb.indexOf(e);
    if (i >= 0) {
      orb.splice(i, 1);
      return toast(e.kind + ' більше не кружляє');
    }
    if (!live(e) || e.parts[0].frozen || e.vehicle) return toast('Це не закружляє');
    if (orb.length >= 12) return toast('Навколо тебе вже 12 предметів');
    if (!hooks.includes(orbitTick)) hooks.push(orbitTick);
    orb.push(e);
    snd('field', { vol: 0.6 });
    toast(e.kind + ' кружляє навколо тебе. У небо — відпустити всі');
    bump('orbit');
  },
  glue,
  // Лагодить: здоров’я, тріщини, сажу, вогонь
  repair(h) {
    const e = h.ent;
    if (!e) return none();
    let n = 0;
    if (e.fire > 0) n = 1;
    e.fire = 0;
    if (e.burnt) {
      e.burnt = false;
      e.paint = 0;
      applyPaint(e);
      n = 1;
    }
    if (e.hurt && e.hp0 == null) e.hp0 = Math.max(e.hp || 0, 20);
    if (e.hp != null && e.hp0 && e.hp < e.hp0) {
      e.hp = e.hp0;
      n = 1;
    }
    if (e.glass && e.marks && e.marks.length && e.setAux) {
      e.hp = e.max;
      e.marks.length = 0;
      if (e.redraw) e.redraw();
      n = 1;
    }
    if (e.dead_) {
      e.dead_ = 0;
      n = 1;
    }
    if (typeof e.dirt === 'number') e.dirt = 0;
    burst(e.parts[0].body.position, 12, [0x6affc0, 0xffffff], { v: 1.6 });
    snd(n ? 'ok' : 'click', { vol: 0.7 });
    toast(e.kind + (n ? ': полагоджено' : ': ремонт не потрібен'));
  },
  // Садить рослини там, куди торкнешся
  gardener(h) {
    const p = at(h);
    if (!p) return toast('Торкнись землі');
    if (!space(5)) return;
    const l = garden();
    group(() => {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * 6.28,
          r = i ? 1.2 + Math.random() * 2.4 : 0,
          x = p.x + Math.cos(a) * r,
          z = p.z + Math.sin(a) * r,
          q = V3(x, Math.max(ground(x, z), i ? -1e9 : p.y), z),
          e = place(l[(Math.random() * l.length) | 0], q);
        if (e && e.parts) sit(e, q);
      }
    });
    burst(p, 14, [0x4fae3a, 0x9ad86a], { v: 2 });
    snd('leaf', { at: p, vol: 0.9 });
    bump('garden', 5);
  },
};

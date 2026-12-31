// Події: гроза, дощ із предметів, орда зомбі, невагомість, салют.
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { place } from '../entities/catalog.js';
import { ents, hist, maxEnts } from '../entities/core.js';
import { setFire } from '../entities/modifiers.js';
import { explode } from '../game/explosions.js';
import { walk } from '../game/walk.js';
import { msFwd } from '../missions/missions.js';
import { mpEmit, r2 } from '../multiplayer/room.js';
import { bolt } from '../render/bolt.js';
import { cam } from '../render/renderer.js';
import { setWeather } from '../render/weather.js';
import { world } from '../physics/world.js';
import { evts } from './events.js';
import { ground } from './terrain.js';

export const MORE = ['Гроза', 'Дощ із предметів', 'Орда зомбі', 'Невагомість', 'Салют'];

// Те, що може впасти з неба або вийти з чарівної палички: без вибухівки й велетнів.
export const TOYS = 'crate ball barrel plank wheel ragdoll chicken duck jelly cone gift penguin rollball canister camp cat hoop tramp piano dog bigball robot lamp snowman'.split(' ');

const any = (a) => a[(Math.random() * a.length) | 0];

// Удар блискавки: видно й чути всім; підпалює й розкидає лише той, хто її викликав.
export function strike(p, host) {
  const r = ents.find((e) => e.rod && !e.dead && Math.hypot(e.parts[0].body.position.x - p.x, e.parts[0].body.position.z - p.z) < 45);
  if (r) {
    p = r.tip();
    if (!r.remote) r.zap();
  }
  bolt({ x: p.x + (Math.random() - 0.5) * 26, y: p.y + 75, z: p.z + (Math.random() - 0.5) * 26 }, p, { w: 0.16, life: 0.35, glow: 6, wild: 0.3 });
  const d = cam.position.distanceTo(p);
  const f = $('#flash');
  f.style.transition = 'none';
  f.style.opacity = Math.min(0.28, 12 / (d + 20));
  requestAnimationFrame(() => {
    f.style.transition = 'opacity .5s';
    f.style.opacity = 0;
  });
  snd('thunder', { at: p, vol: 1.3, far: 600, late: Math.min(2.5, d / 340), dull: d > 120, gap: 200 });
  if (!host) return;
  mpEmit('ev', { i: 6, p: [r2(p.x), r2(p.y), r2(p.z)] });
  if (r) return;
  for (const e of ents) if (!e.remote && !(e.fire > 0) && !e.burnt && !e.block && e.parts.some((x) => x.body.position.distanceTo(p) < 2)) setFire(e);
  explode(new CANNON.Vec3(p.x, p.y, p.z), 0.6);
}

function storm() {
  if (S.stormy) return toast('Стихія ще вирує, зачекай');
  S.stormy = true;
  toast('Гроза! Тримайся далі від високого');
  const wind = SET.wind || 0,
    wx = SET.weather || 0;
  SET.storm = [wind, wx];
  setWeather(1);
  SET.wind = 8;
  saveSet();
  evts.push({
    t: 40,
    k: 1.5,
    f(dt) {
      this.k -= dt;
      if (this.k <= 0 && this.t > 1) {
        this.k = 1.6 + Math.random() * 3;
        const { o } = msFwd(),
          a = Math.random() * 6.28,
          r = 10 + Math.random() * 45,
          near = ents.filter((e) => !e.remote && e.parts[0].body.position.distanceTo(o) < 60 && e.parts[0].body.position.distanceTo(o) > 7);
        let x = o.x + Math.cos(a) * r,
          z = o.z + Math.sin(a) * r,
          y = ground(x, z);
        if (near.length && Math.random() < 0.35) ({ x, y, z } = any(near).parts[0].body.position);
        strike(new CANNON.Vec3(x, y, z), true);
      }
      if (this.t > 0) return;
      S.stormy = false;
      SET.wind = wind;
      delete SET.storm;
      setWeather(SET.weather === 1 ? wx : SET.weather);
      toast('Гроза минула');
    },
  });
}

function itemRain() {
  toast('З неба сиплються речі!');
  const { o, f } = msFwd(),
    cx = o.x + f.x * 12,
    cz = o.z + f.z * 12;
  let n = 0;
  evts.push({
    t: 9,
    k: 0,
    f(dt) {
      this.k -= dt;
      if (this.k > 0 || n >= 28 || ents.length >= maxEnts()) return;
      this.k = 0.28;
      n++;
      const a = Math.random() * 6.28,
        r = Math.random() * 13,
        x = cx + Math.cos(a) * r,
        z = cz + Math.sin(a) * r,
        e = place(any(TOYS.filter((t) => t !== 'hoop' && t !== 'lamp')), new CANNON.Vec3(x, ground(x, z) + 22 + Math.random() * 8, z));
      if (!e || !e.parts) return;
      if (hist[hist.length - 1] === e) hist.pop();
      for (const p of e.parts) p.body.velocity.y = -6;
    },
  });
}

function horde() {
  toast('Орда зомбі! Відбивайся');
  const { o } = msFwd();
  snd('zombie', { vol: 1, rate: 0.7 });
  for (let k = 0; k < 10 && ents.length < maxEnts(); k++) {
    const a = (k / 10) * 6.28 + Math.random() * 0.4,
      r = 17 + Math.random() * 10,
      x = o.x + Math.cos(a) * r,
      z = o.z + Math.sin(a) * r;
    place('zombie', new CANNON.Vec3(x, ground(x, z), z));
  }
}

let floating = false;

// Тяжіння не міняється, лише врівноважується: налаштування лишається таким, як було.
export function floatAll() {
  if (floating) return;
  floating = true;
  toast('Невагомість на 20 секунд!');
  snd('field', { vol: 0.8 });
  const kicked = new WeakSet();
  evts.push({
    t: 20,
    f(dt) {
      const g = world.gravity.y * dt;
      for (const e of ents) {
        if (e.remote || e.nograv) continue;
        for (const p of e.parts) {
          if (p.frozen || p.mass <= 0) continue;
          const b = p.body;
          b.wakeUp();
          b.velocity.y -= g;
          if (kicked.has(b)) continue;
          kicked.add(b);
          b.velocity.y += 0.7 + Math.random() * 1.6;
          b.angularVelocity.x += (Math.random() - 0.5) * 1.5;
          b.angularVelocity.z += (Math.random() - 0.5) * 1.5;
        }
      }
      if (walk) walk.b.velocity.y -= g * 0.94;
      if (this.t > 0) return;
      floating = false;
      toast('Тяжіння повернулося');
    },
  });
}

function salute() {
  toast('Салют!');
  const { o, f, r } = msFwd();
  let n = 0;
  evts.push({
    t: 9,
    k: 0,
    f(dt) {
      this.k -= dt;
      if (this.k > 0 || n >= 18 || ents.length >= maxEnts()) return;
      this.k = 0.42;
      const s = ((n % 6) - 2.5) * 4,
        d = 24 + ((n / 6) | 0) * 5,
        x = o.x + f.x * d + r.x * s,
        z = o.z + f.z * d + r.z * s,
        e = place('firework', new CANNON.Vec3(x, ground(x, z), z));
      n++;
      if (!e || !e.parts) return;
      if (hist[hist.length - 1] === e) hist.pop();
      e.lit = true;
      e.fuel = 1.1 + Math.random() * 0.7;
      e.parts[0].body.velocity.y = 6;
    },
  });
}

export function startMore(i) {
  [
    storm,
    itemRain,
    horde,
    () => {
      mpEmit('ev', { i: 7 });
      floatAll();
    },
    salute,
  ][i]();
}

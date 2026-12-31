// Події: метеоритний дощ, землетрус, курчата, слайм-рейд.
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { hold } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { place } from '../entities/catalog.js';
import { ballEnt, bodiesFor, hist } from '../entities/core.js';
import { slime } from '../entities/npc.js';
import { fogFar, fogNear } from './view.js';
import { forestShake } from './forest.js';
import { setStorm } from './snow.js';
import { ground } from './terrain.js';
import { SET } from '../core/settings.js';
import { scene, uHaze } from '../render/renderer.js';
import { WX, setFog, setWeather } from '../render/weather.js';
import { msFwd } from '../missions/missions.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { mpEmit } from '../multiplayer/room.js';
import { closeSheets } from '../ui/panels.js';
import { bump } from '../game/progress.js';
import { MORE2, start2 } from './events2.js';
import { MORE, startMore } from './more-events.js';

export const evts = [];

export function quake() {
  toast('Землетрус!');
  evts.push({
    t: 6,
    f(dt) {
      S.shake = Math.max(S.shake, 0.12);
      forestShake(dt);
      bodiesFor((bd, ms, t) => {
        if (!t) return;
        bd.velocity.x += (Math.random() - 0.5) * 28 * dt;
        bd.velocity.z += (Math.random() - 0.5) * 28 * dt;
        if (Math.random() < 0.08) bd.velocity.y += Math.random() * 2;
        bd.wakeUp();
      });
      hold('quake', 'quake', { vol: 1.2 });
    },
  });
}

let blowing = false;

// Хуртовина: густий сніг, сильний вітер, майже нічого не видно. host — той, хто її почав, міняє погоду для всіх.
export function blizzard(host) {
  if (blowing || S.stormy) return;
  blowing = S.stormy = true;
  toast('Хуртовина!');
  const wind = SET.wind || 0,
    was = SET.weather || 0;
  if (host) {
    SET.storm = [wind, was];
    setWeather(2);
    SET.wind = 15;
  }
  setStorm(4);
  evts.push({
    t: 45,
    f() {
      const k = Math.min(1, (45 - this.t) / 4, Math.max(0, this.t) / 4);
      scene.fog.near = fogNear() * (1 - k) + 2 * k;
      scene.fog.far = fogFar() * (1 - k) + 32 * k;
      uHaze.value = k * 0.96;
      if (SET.weather === 2) WX.material.size = 0.14 + 0.1 * k;
      S.shake = Math.max(S.shake, 0.012 * k);
      if (this.t > 0) return;
      blowing = S.stormy = false;
      setStorm(1);
      uHaze.value = 0;
      // Погоду вертаємо, якщо її за цей час не змінили в меню.
      if (host) {
        SET.wind = wind;
        delete SET.storm;
        setWeather(SET.weather === 2 ? was : SET.weather);
      }
      setFog();
      toast('Хуртовина вщухла');
    },
  });
}

export function startEvent(i) {
  closeSheets();
  bump('event');
  if (i > 4) {
    i < 5 + MORE.length ? startMore(i - 5) : start2(i - 5 - MORE.length);
    return;
  }
  const { o } = msFwd();
  if (i === 0) {
    toast('Метеоритний дощ!');
    let n = 0;
    evts.push({
      t: 7,
      k: 0,
      f(dt) {
        this.k -= dt;
        if (this.k > 0 || n >= 14) return;
        this.k = 0.45;
        n++;
        const a = Math.random() * 6.28,
          r = 4 + Math.random() * 22,
          x = o.x + Math.cos(a) * r,
          z = o.z + Math.sin(a) * r;
        const m = ballEnt('Метеорит', 0.5, { x: x + 8, y: ground(x, z) + 45, z: z + 4 }, MT.basalt, 30, false);
        hist.pop();
        m.nsid = 'meteor';
        m.power = 1.1;
        const mb = m.parts[0].body;
        mb.velocity.set(-8, -30, -4);
        mb.addEventListener('collide', () => {
          m.boom = true;
        });
        m.tick = () => {
          puff(
            mb.position.x,
            mb.position.y,
            mb.position.z,
            Math.random() < 0.5 ? 0xff7a1a : 0xffcc33,
            0.35,
            0.5,
            0,
          );
        };
      },
    });
  }
  if (i === 1) {
    quake();
    mpEmit('ev', { i: 1 });
  }
  if (i === 4) {
    mpEmit('ev', { i: 4 });
    blizzard(true);
  }
  if (i === 2) {
    toast('Нашестя курчат!');
    for (let k = 0; k < 15; k++) {
      const a = Math.random() * 6.28,
        r = 3 + Math.random() * 10;
      const x = o.x + Math.cos(a) * r,
        z = o.z + Math.sin(a) * r;
      place('chicken', new CANNON.Vec3(x, ground(x, z), z));
    }
  }
  if (i === 3) {
    toast('Слайм-рейд!');
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * 6.28,
        r = 14 + Math.random() * 8;
      const x = o.x + Math.cos(a) * r,
        z = o.z + Math.sin(a) * r,
        sl = slime(new CANNON.Vec3(x, ground(x, z), z), 3);
      sl.sid = 'slime';
    }
  }
}

export function init() {
  {
    const el = $('#evRow');
    ['Метеоритний дощ', 'Землетрус', 'Нашестя курчат', 'Слайм-рейд', 'Хуртовина', ...MORE, ...MORE2].forEach((n, i) => {
      const b = document.createElement('button');
      b.className = 'pill';
      b.textContent = n;
      b.onclick = () => startEvent(i);
      el.append(b);
    });
  }
}

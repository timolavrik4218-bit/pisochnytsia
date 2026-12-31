// Дім: меблі, побутова техніка й дрібниці.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { bump } from '../game/progress.js';
import { sitOn } from '../game/seat.js';
import { walk } from '../game/walk.js';
import { UP, MC } from '../physics/world.js';
import { setTOD } from '../render/environment.js';
import { Glow } from '../render/lights.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { joy, keys } from '../ui/input.js';
import { ground } from '../world/terrain.js';
import { bodiesFor, ents, mesh, removeEnt } from './core.js';
import { fixed } from './fun.js';
import { applyPaint, setFire } from './modifiers.js';
import { L3, any, block, burst, col, douse, group, later, lum, onHit, orb, rnd, screen, solid, spawn, text, tube, turn, vbox } from './kit.js';
import { addPart, mkEnt } from './core.js';
import { go } from './creatures.js';

/* Стілець і диван */

const WOOD = 0x9a6a3c;

const chairVis = () => {
  const g = group(block(0.5, 0.06, 0.5, col(WOOD), 0, 0, 0), block(0.5, 0.6, 0.06, col(WOOD), 0, 0.33, 0.22));
  for (const x of [-0.21, 0.21]) for (const z of [-0.21, 0.21]) g.add(block(0.06, 0.46, 0.06, col(0x7a5028), x, -0.24, z));
  return g;
};

function chair(p) {
  const { e } = solid('Стілець', p, 6, 0.48, chairVis(), [[0.5, 0.5, 0.5, 0, -0.22, 0], [0.5, 0.6, 0.06, 0, 0.33, 0.22]]);
  e.use = () => sitOn(e, 0, 0, 0.42, 0);
  return e;
}

const sofaVis = () => {
  const c = col(0x3f6fa8, { roughness: 0.95 }),
    d = col(0x34598a, { roughness: 0.95 });
  return group(block(2.2, 0.35, 0.9, c), block(2.2, 0.7, 0.25, d, 0, 0.45, 0.36), block(0.25, 0.55, 0.9, d, -1.1, 0.15, 0), block(0.25, 0.55, 0.9, d, 1.1, 0.15, 0), block(0.9, 0.12, 0.65, col(0x5a8ac4), -0.48, 0.22, -0.08), block(0.9, 0.12, 0.65, col(0x5a8ac4), 0.48, 0.22, -0.08));
};

function sofa(p) {
  const { e, b } = solid('Диван', p, 45, 0.2, sofaVis(), [[2.2, 0.38, 0.9], [2.2, 0.7, 0.25, 0, 0.45, 0.36], [0.25, 0.55, 0.9, -1.1, 0.15, 0], [0.25, 0.55, 0.9, 1.1, 0.15, 0]]);
  // Сидіння м’яке: хто впав згори, той підскакує.
  b.tramp = false;
  onHit(e, 4, (v, o) => {
    if (o.position.y < b.position.y + 0.3 || !(o.mass > 0)) return;
    o.velocity.y = Math.min(9, v * 0.8);
    snd('spring', { at: b.position, vol: 0.5 });
  });
  let side = 1;
  e.use = () => sitOn(e, 0, (side = -side) * 0.48, 0.65, -0.05);
  return e;
}

/* Ліжко: сон до ранку або до ночі */

const bedVis = () => group(block(1.5, 0.3, 2.3, col(WOOD), 0, -0.05, 0), block(1.4, 0.22, 2.1, col(0xe8e4da), 0, 0.2, 0), block(1.42, 0.24, 1.4, col(0xb8433a, { roughness: 0.95 }), 0, 0.22, -0.36), block(0.9, 0.14, 0.4, col(0xffffff), 0, 0.36, 0.78), block(1.5, 0.9, 0.1, col(0x7a5028), 0, 0.3, 1.18));

function bed(p) {
  const { e, b } = solid('Ліжко', p, 60, 0.22, bedVis(), [[1.5, 0.55, 2.3, 0, 0.06, 0], [1.5, 0.9, 0.1, 0, 0.3, 1.18]]);
  e.use = () => {
    const night = SET.tod === 2 || (SET.tod === 4 && (S.cycT > 0.6 || S.cycT < 0.05));
    snd('ok', { vol: 0.6, rate: 0.6 });
    setTOD(night ? 3 : 2);
    burst(L3(b.position.x, b.position.y + 0.8, b.position.z), 8, [0xffffff, 0xaac8ff], { v: 0.5 });
    toast(night ? 'Виспався: настав світанок' : 'Дрімота до вечора: настала ніч');
  };
  return e;
}

/* Холодильник */

export const FOODS = 'apple cake melon banana icecream coffee pepper soda mushroom egg'.split(' ');

const fridgeVis = () => {
  const m = col(0xdfe5ea, { roughness: 0.3, metalness: 0.2 }),
    g = group(block(0.9, 1.9, 0.75, m), block(0.86, 0.02, 0.02, MT.carbon, 0, 0.3, 0.38)),
    d = group(block(0.88, 1.86, 0.08, m, 0.44, 0, 0), block(0.05, 0.5, 0.06, MT.metal, 0.8, 0.05, 0.07));
  d.position.set(-0.44, 0, 0.42);
  g.add(d);
  g.userData.d = d;
  return g;
};

function fridge(p) {
  const { e, b, g } = solid('Холодильник', p, 70, 0.96, fridgeVis(), [[0.9, 1.9, 0.85]]);
  let t = 0,
    n = 0;
  e.live = true;
  e.aux = () => [n];
  e.setAux = (a) => {
    if (a[0] !== n) t = 1.2;
    n = a[0];
  };
  e.use = () => {
    if (t > 0) return;
    t = 1.2;
    n++;
    snd('doorOpen', { at: b.position, vol: 0.6 });
    const o = b.pointToWorldFrame(L3(0, 0.2, 0.95)),
      f = b.vectorToWorldFrame(L3(0, 0, 1)),
      x = spawn(any(FOODS), o.x, o.y - 0.2, o.z, f.x * 2, 1.5, f.z * 2);
    toast(x ? 'З холодильника: ' + x.kind : 'Забагато предметів');
  };
  e.tick = (dt) => {
    t = Math.max(0, t - dt);
    g.userData.d.rotation.y += ((t > 0.3 ? -1.7 : 0) - g.userData.d.rotation.y) * Math.min(1, dt * 9);
  };
  return e;
}

/* Телевізор */

const CH = ['Новини', 'Мультик', 'Футбол', 'Погода', 'Космос', 'Шум'];

function drawTv(g, w, h, ch, t) {
  g.fillStyle = ['#17335f', '#7fd0ff', '#2f8f3f', '#3a7fc4', '#05060c', '#000'][ch];
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.font = '700 14px Rubik,sans-serif';
  if (ch === 0) {
    g.fillStyle = '#e8b890';
    g.fillRect(w / 2 - 12, 22, 24, 26);
    g.fillStyle = '#26313f';
    g.fillRect(w / 2 - 24, 48, 48, 34);
    g.fillStyle = '#c22';
    g.fillRect(0, h - 22, w, 22);
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.fillText('У Пісочниці знову щось вибухнуло · Качки вимагають басейн · ', w - ((t * 40) % 640), h - 6);
    g.fillRect(w / 2 - 5, 40 + (((t * 6) | 0) % 2) * 2, 10, 2);
  } else if (ch === 1) {
    g.fillStyle = '#6fbf5a';
    g.fillRect(0, h - 20, w, 20);
    const x = (t * 30) % (w + 40) - 20,
      y = h - 30 - Math.abs(Math.sin(t * 5)) * 22;
    g.fillStyle = '#ffd21f';
    g.fillRect(x - 12, y - 8, 24, 16);
    g.fillRect(x + 4, y - 20, 14, 14);
    g.fillStyle = '#ff7a1a';
    g.fillRect(x + 18, y - 14, 7, 4);
  } else if (ch === 2) {
    g.strokeStyle = '#fff';
    g.strokeRect(6, 6, w - 12, h - 12);
    g.beginPath();
    g.moveTo(w / 2, 6);
    g.lineTo(w / 2, h - 6);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#ff4a4a' : '#ffe14a';
      g.fillRect(w / 2 + Math.sin(t * (0.5 + i * 0.13) + i) * w * 0.4, h / 2 + Math.cos(t * (0.7 + i * 0.1) + i * 2) * h * 0.36, 7, 10);
    }
    g.fillStyle = '#fff';
    g.fillRect(w / 2 + Math.sin(t * 1.3) * w * 0.42, h / 2 + Math.sin(t * 2.1) * h * 0.36, 5, 5);
  } else if (ch === 3) {
    g.fillStyle = '#fff';
    g.fillText(['Ясно', 'Дощ', 'Сніг'][SET.weather || 0] + ' · вітер ' + (SET.wind || 0) + ' м/с', w / 2, h - 14);
    g.beginPath();
    g.fillStyle = SET.weather ? '#dfe6ee' : '#ffd21f';
    g.arc(w / 2, 36, 18 + Math.sin(t * 3) * 2, 0, 7);
    g.fill();
  } else if (ch === 4) {
    for (let i = 0; i < 40; i++) {
      const k = ((i * 0.137 + t * 0.35) % 1) ** 2,
        a = i * 2.4;
      g.fillStyle = '#fff';
      g.fillRect(w / 2 + Math.cos(a) * k * w * 0.7, h / 2 + Math.sin(a) * k * w * 0.7, 1 + k * 4, 1 + k * 4);
    }
  } else
    for (let i = 0; i < 300; i++) {
      g.fillStyle = Math.random() < 0.5 ? '#ddd' : '#555';
      g.fillRect(Math.random() * w, Math.random() * h, 5, 3);
    }
}

const tvVis = () => {
  const s = screen(1.6, 0.9, 160);
  s.position.set(0, 0.2, 0.066);
  s.userData.draw((g, w, h) => drawTv(g, w, h, 1, 2));
  const g = group(block(1.75, 1.05, 0.12, MT.carbon, 0, 0.2, 0), block(0.7, 0.05, 0.4, MT.carbon, 0, -0.52, 0), block(0.1, 0.25, 0.08, MT.carbon, 0, -0.42, 0), s);
  g.userData.s = s;
  return g;
};

function tv(p) {
  const { e, b, g } = solid('Телевізор', p, 14, 0.56, tvVis(), [[1.75, 1.05, 0.12, 0, 0.2, 0], [0.7, 0.24, 0.4, 0, -0.43, 0]], { on: true, live: true, keep: true });
  let ch = 0,
    t = 0,
    d = 0,
    off = null;
  e.aux = () => [e.on ? ch : -1];
  e.setAux = (a) => {
    e.on = a[0] >= 0;
    if (e.on && CH[a[0]]) ch = a[0];
  };
  e.info = () => (e.on ? CH[ch] : 'вимкнено');
  e.use = () => {
    if (!e.on) {
      e.on = true;
      ch = 0;
    } else if (++ch >= CH.length) {
      ch = 0;
      e.on = false;
    }
    snd('click', { at: b.position, vol: 0.8 });
    toast('Телевізор: ' + e.info());
  };
  e.tick = (dt) => {
    t += dt;
    d -= dt;
    if (d > 0 || (off === e.on && !e.on)) return;
    d = 0.12;
    off = e.on;
    if (cam.position.distanceTo(b.position) > 45) return;
    g.userData.s.userData.draw((c, w, h) => {
      if (e.on) return drawTv(c, w, h, ch, t);
      c.fillStyle = '#0a0c10';
      c.fillRect(0, 0, w, h);
    });
  };
  return e;
}

/* Дідусів годинник: справжній час */

const clockVis = () => {
  const w = col(0x6a4020, { roughness: 0.5 }),
    f = group(tube(0.26, 0.26, 0.03, col(0xf4efe2), 0, 0, 0, 28)),
    hands = [];
  f.children[0].rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    f.add(block(0.02, 0.05, 0.01, MT.black, Math.sin(a) * 0.21, Math.cos(a) * 0.21, 0.02));
  }
  for (const [l, k] of [[0.13, 0.03], [0.2, 0.02], [0.21, 0.008]]) {
    const h = group(block(k, l, 0.01, k < 0.01 ? MT.red : MT.black, 0, l / 2, 0.028));
    f.add(h);
    hands.push(h);
  }
  f.position.set(0, 0.72, 0.17);
  const pd = group(block(0.02, 0.7, 0.02, MT.copper, 0, -0.35, 0), orb(0.08, MT.copper, 0, -0.7, 0));
  pd.position.set(0, 0.35, 0.17);
  const g = group(block(0.7, 0.7, 0.32, w, 0, 0.72, 0), block(0.5, 1.2, 0.26, w, 0, -0.2, 0), block(0.7, 0.2, 0.34, w, 0, -0.9, 0), block(0.36, 0.95, 0.01, col(0x2a1a10), 0, -0.15, 0.135), f, pd);
  g.userData = { hands, pd };
  return g;
};

function clock(p) {
  const { e, b, g } = solid('Годинник', p, 35, 1.0, clockVis(), [[0.7, 2.05, 0.34, 0, 0.03, 0]], { live: true });
  let t = 0,
    ring = 0,
    rt = 0,
    hour = new Date().getHours();
  e.info = () => new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  e.use = () => {
    ring = new Date().getHours() % 12 || 12;
    toast('Котра година: ' + e.info());
  };
  e.tick = (dt) => {
    t += dt;
    const d = new Date(),
      m = d.getMinutes() + d.getSeconds() / 60,
      u = g.userData;
    u.hands[0].rotation.z = (-(d.getHours() % 12) - m / 60) * (Math.PI / 6);
    u.hands[1].rotation.z = -m * (Math.PI / 30);
    u.hands[2].rotation.z = -d.getSeconds() * (Math.PI / 30);
    u.pd.rotation.z = Math.sin(t * 3.14) * 0.16;
    if (d.getHours() !== hour) {
      hour = d.getHours();
      ring = hour % 12 || 12;
    }
    rt -= dt;
    if (ring > 0 && rt <= 0) {
      ring--;
      rt = 0.9;
      snd('note', { at: b.position, rate: 0.5, vol: 0.9, pure: true, far: 60 });
    }
  };
  return e;
}

/* Робот-пилосос: підбирає дрібне */

const vacVis = () => {
  const l = lum(0x34c759),
    g = group(tube(0.36, 0.38, 0.13, MT.carbon, 0, 0, 0, 28), tube(0.2, 0.2, 0.03, MT.steel, 0, 0.08, 0), orb(0.04, l, 0, 0.1, -0.2));
  g.userData.l = l;
  return g;
};

function vacuum(p) {
  const { e, b, g } = solid('Робот-пилосос', p, 9, 0.09, vacVis(), [[0.6, 0.14, 0.6]], { on: true, saveOn: true });
  b.material = MC;
  b.fixedRotation = true;
  b.updateMassProperties();
  b.allowSleep = false;
  let a = S.yaw,
    n = 0,
    stuck = 0;
  e.info = () => 'зібрано: ' + n;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Пилосос прибирає з підлоги все дрібне, легше за 5 кг' : 'Пилосос відпочиває. Зібрано: ' + n);
  };
  e.tick = (dt) => {
    g.userData.l.color.setHex(e.on ? 0x34c759 : 0xff3a2a);
    let prey = null,
      best = 14;
    if (e.on)
      for (const t of ents) {
        // Сміття — дрібне й неживе. Прилади, тварин і речі на меблях не чіпає.
        if (t === e || t.remote || t.balloon || t.parts[0].body.fixedRotation || t.on !== undefined || (t.use === undefined && t.parts.length > 1)) continue;
        const m = t.parts.reduce((s, x) => s + (x.mass > 0 ? x.mass : 99), 0),
          d = t.parts[0].body.position.distanceTo(b.position);
        if (m <= 5 && d < best && t.parts[0].body.position.y < b.position.y + 0.45) {
          best = d;
          prey = t;
        }
      }
    if (prey && best < 0.75 + Math.min(0.5, prey.parts[0].body.boundingRadius || 0)) {
      n++;
      bump('vacuum');
      burst(prey.parts[0].body.position, 6, [0xcccccc], { s: 0.06, v: 1 });
      snd('pop', { at: b.position, vol: 0.5, rate: 0.6 });
      prey.quiet = true;
      removeEnt(prey);
      return;
    }
    stuck -= dt;
    if (prey && stuck <= 0) {
      const q = prey.parts[0].body.position;
      a = Math.atan2(-(q.x - b.position.x), -(q.z - b.position.z));
    } else if (e.on && Math.hypot(b.velocity.x, b.velocity.z) < 0.3 && stuck <= 0) {
      a += 1.5 + Math.random() * 2;
      stuck = 0.8;
    }
    go(b, -Math.sin(a), -Math.cos(a), e.on ? 1.8 : 0, dt);
  };
  return e;
}

/* Пральна машина: змиває фарбу й сажу з речей поруч */

const washVis = () => {
  const d = tube(0.27, 0.27, 0.05, col(0x9fd0ea, { transparent: true, opacity: 0.55, roughness: 0.05 }), 0, -0.05, 0.33, 28),
    r = tube(0.31, 0.31, 0.04, MT.steel, 0, -0.05, 0.32, 28),
    in_ = group(block(0.4, 0.1, 0.02, col(0xe85a5a), 0, -0.08, 0), block(0.1, 0.36, 0.02, col(0x4a8ae8), 0.05, 0, 0));
  d.rotation.x = r.rotation.x = Math.PI / 2;
  in_.position.set(0, -0.05, 0.345);
  const g = group(block(0.85, 0.95, 0.65, col(0xe4e8ec, { roughness: 0.35 })), r, d, in_, block(0.8, 0.12, 0.02, MT.carbon, 0, 0.38, 0.33));
  g.userData.in_ = in_;
  return g;
};

function washer(p) {
  const { e, b, g } = solid('Пральна машина', p, 55, 0.49, washVis(), [[0.85, 0.95, 0.65]]);
  let t = 0;
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 4;
    toast('Пральна машина: за 4 секунди речі поруч стануть чистими');
  };
  e.tick = (dt) => {
    if (t <= 0) return;
    t -= dt;
    g.userData.in_.rotation.z += dt * (t < 1.5 ? 22 : 8);
    b.wakeUp();
    b.velocity.x += rnd(0.5);
    b.velocity.z += rnd(0.5);
    const q = b.position;
    puff(q.x + rnd(0.8), q.y + 0.5, q.z + rnd(0.8), 0xe8f6ff, 0.07, 1, 0.8);
    if (Math.random() < dt * 6) snd('hitTin', { at: q, vol: 0.3, rate: 0.6 });
    if (t > 0) return;
    let n = 0;
    for (const x of ents)
      if (x !== e && !x.remote && x.parts[0].body.position.distanceTo(q) < 4 && (x.paint || x.burnt || x.fire > 0)) {
        x.paint = 0;
        x.fire = 0;
        x.burnt = false;
        applyPaint(x);
        burst(x.parts[0].body.position, 8, [0xffffff, 0xbfe8ff], { v: 1.5 });
        n++;
      }
    snd('ok', { at: q, vol: 0.8 });
    toast(n ? 'Випрано речей: ' + n : 'Поруч не було нічого брудного чи пофарбованого');
  };
  return e;
}

/* Тостер */

const toastVis = () => {
  const m = MT.steel;
  return group(block(0.42, 0.3, 0.26, m), block(0.3, 0.02, 0.05, MT.black, 0, 0.15, -0.05), block(0.3, 0.02, 0.05, MT.black, 0, 0.15, 0.05), block(0.04, 0.05, 0.06, MT.black, 0.23, 0.02, 0));
};

function toaster(p) {
  const { e, b } = solid('Тостер', p, 3, 0.16, toastVis(), [[0.42, 0.3, 0.26]]);
  let t = 0;
  e.trig = e.use = () => {
    if (t > 0) return;
    t = 1.6;
    snd('click', { at: b.position, vol: 0.8 });
    toast('Тости готуються…');
  };
  e.tick = (dt) => {
    if (t <= 0) return;
    t -= dt;
    if (Math.random() < 0.3) puff(b.position.x, b.position.y + 0.2, b.position.z, 0x999999, 0.05, 0.8, 0.8);
    if (t > 0) return;
    const u = b.vectorToWorldFrame(UP),
      o = b.pointToWorldFrame(L3(0, 0.35, 0));
    for (const k of [-0.4, 0.4]) spawn('bread', o.x, o.y, o.z + k * 0.2, u.x * 7 + rnd(1), u.y * 7, u.z * 7 + k);
    snd('spring', { at: b.position, vol: 0.8, rate: 1.4 });
  };
  return e;
}

const breadVis = () => group(block(0.26, 0.24, 0.05, col(0xc98a4a)), block(0.21, 0.19, 0.055, col(0xe8c488)));

function bread(p) {
  const { e } = solid('Тост', p, 0.4, 0.15, breadVis(), [[0.26, 0.24, 0.06]]);
  e.use = () => {
    snd('hitSoft', { vol: 0.8 });
    toast('Хрум! Смачний тост');
    e.quiet = e.gone = true;
  };
  return e;
}

/* Радіо: народні й класичні мелодії */

// Півтони від «до» першої октави; null — пауза. Щедрик, «Ода до радості», «До Елізи», «Подоляночка».
const TUNES = [
  ['Щедрик', 0.21, [10, 9, 10, 7, 10, 9, 10, 7, 10, 9, 10, 7, 10, 9, 10, 7, 14, 12, 10, 9, 7, 9, 10, 12, 2, 4, 6, 7, 9, 10, 9, 7]],
  ['Ода до радості', 0.3, [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, null, 2, 2, null, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, null, 0, 0]],
  ['До Елізи', 0.19, [16, 15, 16, 15, 16, 11, 14, 12, 9, null, 0, 4, 9, 11, null, 4, 8, 11, 12, null, 4, 16, 15, 16, 15, 16, 11, 14, 12, 9]],
  ['Ой у лузі', 0.27, [4, 9, 9, 11, 12, 11, 9, null, 12, 14, 16, 14, 12, 11, 9, null, 16, 16, 14, 12, 14, 12, 11, null, 4, 9, 11, 12, 11, 9, 9]],
];

const radioVis = () => {
  const c = tube(0.14, 0.14, 0.03, MT.carbon, -0.2, -0.03, 0.115, 20),
    d = c.clone();
  c.rotation.x = d.rotation.x = Math.PI / 2;
  d.position.x = 0.2;
  const a = block(0.015, 0.5, 0.015, MT.metal, 0.3, 0.4, 0);
  a.rotation.z = -0.4;
  return group(block(0.8, 0.42, 0.22, col(0xb5402f, { roughness: 0.4 })), c, d, block(0.3, 0.06, 0.02, lum(0xffd08a), 0, 0.14, 0.11), a, block(0.5, 0.03, 0.04, MT.metal, 0, 0.27, 0));
};

function radio(p) {
  const { e, b } = solid('Радіо', p, 4, 0.22, radioVis(), [[0.8, 0.42, 0.22]], { on: true, live: true, keep: true });
  let k = 0,
    i = 0,
    t = 0.5;
  e.aux = () => [e.on ? k : -1];
  e.setAux = (a) => {
    e.on = a[0] >= 0;
    if (TUNES[a[0]] && a[0] !== k) {
      k = a[0];
      i = 0;
    }
  };
  e.info = () => (e.on ? TUNES[k][0] : 'тиша');
  e.use = () => {
    if (!e.on) {
      e.on = true;
      k = 0;
    } else if (++k >= TUNES.length) {
      k = 0;
      e.on = false;
    }
    i = 0;
    t = 0.4;
    toast('Радіо: ' + e.info());
  };
  e.tick = (dt) => {
    if (!e.on) return;
    t -= dt;
    if (t > 0) return;
    const [, step, m] = TUNES[k],
      n = m[i++ % (m.length + 6)];
    t = step;
    if (n == null) return;
    snd('note', { at: b.position, rate: Math.pow(2, (n - 5) / 12), vol: 0.7, gap: 0, pure: true, far: 40 });
    if (i % 4 === 0) puff(b.position.x + rnd(0.5), b.position.y + 0.4, b.position.z, any([0xff7a1a, 0x5ad1ff, 0xffe14a]), 0.06, 1, 1);
  };
  return e;
}

/* Свічка */

const candleVis = () => {
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 8), lum(0xffc040));
  f.position.y = 0.38;
  const g = group(tube(0.1, 0.11, 0.5, col(0xf3ead2), 0, 0, 0), tube(0.18, 0.2, 0.05, MT.copper, 0, -0.26, 0), block(0.01, 0.06, 0.01, MT.black, 0, 0.27, 0), f);
  g.userData.f = f;
  return g;
};

function candle(p) {
  const { e, b, g } = solid('Свічка', p, 1.5, 0.29, candleVis(), [[0.3, 0.05, 0.3, 0, -0.26, 0], [0.2, 0.5, 0.2]], { on: true, saveOn: true, live: true }),
    L = new Glow(0xffa040, 1, 9, 1.4);
  L.position.y = 0.6;
  g.add(L);
  let t = 0,
    ht = 0;
  e.use = () => {
    e.on = !e.on;
    snd(e.on ? 'ignite' : 'fizz', { at: b.position, vol: 0.4 });
  };
  e.tick = (dt) => {
    t += dt;
    const f = g.userData.f;
    // Сильний вітер, вода чи перекидання гасять полум’я.
    if (e.on && !e.remote && ((SET.wind || 0) > 11 || b.vectorToWorldFrame(UP).y < 0.4)) {
      e.on = false;
      snd('fizz', { at: b.position, vol: 0.3 });
    }
    f.visible = e.on;
    L.intensity = e.on ? 1 + Math.sin(t * 13) * 0.12 + Math.random() * 0.1 : 0;
    if (!e.on) return;
    f.scale.set(1, 1 + Math.sin(t * 17) * 0.15, 1);
    ht -= dt;
    if (ht > 0) return;
    ht = 0.4;
    const q = b.pointToWorldFrame(L3(0, 0.45, 0));
    for (const o of ents) if (o !== e && !o.remote && !(o.fire > 0) && !o.burnt && o.parts.some((x) => x.body.position.distanceTo(q) < 0.45)) setFire(o);
  };
  return e;
}

/* Акваріум */

const FISH = [0xff7a1a, 0x3a8fff, 0xffe14a, 0xff5aa8];

const fishVis = (c) => {
  const b = orb(0.09, col(c, { roughness: 0.3 }));
  b.scale.set(0.5, 0.8, 1.3);
  const t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 4), col(c, { roughness: 0.3 }));
  t.position.z = 0.15;
  t.rotation.x = -Math.PI / 2;
  return group(b, t, orb(0.015, MT.black, 0.04, 0.02, -0.07), orb(0.015, MT.black, -0.04, 0.02, -0.07));
};

const aquaVis = () => {
  const w = block(1.3, 0.62, 0.6, col(0x3fa0e8, { transparent: true, opacity: 0.35, roughness: 0.05 }), 0, -0.02, 0),
    gl = block(1.4, 0.75, 0.7, MT.glass2),
    fs = FISH.map((c) => fishVis(c)),
    g = group(block(1.44, 0.08, 0.74, MT.carbon, 0, -0.4, 0), block(1.3, 0.06, 0.6, col(0xd8c08a), 0, -0.34, 0), ...fs, w, gl);
  for (const x of [-0.4, 0.1, 0.45]) g.add(block(0.03, 0.35, 0.03, col(0x2f8f4a), x, -0.15, 0.15));
  fs.forEach((f, i) => f.position.set(-0.45 + i * 0.3, -0.12 + (i % 2) * 0.16, 0));
  g.userData.fs = fs;
  return g;
};

function aquarium(p) {
  const { e, b, g } = solid('Акваріум', p, 40, 0.45, aquaVis(), [[1.44, 0.88, 0.74]], { live: true });
  let t = Math.random() * 9;
  onHit(e, 5, () => smash());
  const smash = () => {
    if (e.gone) return;
    const q = b.position;
    e.quiet = e.gone = true;
    burst(q, 40, [0x3fa0e8, 0x9fd8ff, 0xffffff], { v: 3, s: 0.12 });
    snd('glassBreak', { at: q, vol: 1 });
    snd('splash', { at: q, vol: 1 });
    douse(q, 4);
    for (let i = 0; i < 3; i++) spawn('fishy', q.x + rnd(1), q.y, q.z + rnd(1), rnd(3), 3, rnd(3));
  };
  e.hurt = (n) => n > 1 && smash();
  e.use = () => {
    toast('Рибки пливуть до тебе. Обережно, акваріум б’ється');
    t += 2;
  };
  e.tick = (dt) => {
    t += dt;
    g.userData.fs.forEach((f, i) => {
      const a = t * (0.5 + i * 0.17) + i * 2;
      f.position.set(Math.sin(a) * 0.5, -0.05 + Math.sin(a * 1.7) * 0.17, Math.cos(a * 1.3) * 0.18);
      f.rotation.y = Math.cos(a) > 0 ? -Math.PI / 2 : Math.PI / 2;
    });
  };
  return e;
}

function fishy(p) {
  const { e, b } = solid('Рибка', p, 0.5, 0.15, fishVis(any(FISH)), [[0.12, 0.16, 0.3]]);
  let t = 0.5;
  e.use = () => {
    b.velocity.set(rnd(3), 5, rnd(3));
    b.wakeUp();
    toast('Рибка хоче у воду');
  };
  e.tick = (dt) => {
    t -= dt;
    if (t > 0 || Math.abs(b.velocity.y) > 0.5) return;
    t = 0.5 + Math.random();
    b.wakeUp();
    b.velocity.set(rnd(2), 2 + Math.random() * 1.5, rnd(2));
    b.angularVelocity.set(rnd(12), rnd(12), rnd(12));
    snd('hitSoft', { at: b.position, vol: 0.25 });
  };
  return e;
}

/* Парасоля: сама падає повільно й тримає того, хто за неї вхопився */

const umbVis = () => {
  const c = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const m = mesh(new THREE.ConeGeometry(0.95, 0.4, 1, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4), col(i % 2 ? 0xffffff : 0xe8483b, { side: THREE.DoubleSide, roughness: 0.8 }));
    c.add(m);
  }
  c.position.y = 0.55;
  const g = group(c, tube(0.02, 0.02, 1.3, MT.metal, 0, 0, 0, 8), tube(0.04, 0.04, 0.18, col(WOOD), 0, -0.65, 0, 8));
  g.userData.c = c;
  return g;
};

function umbrella(p) {
  const { e, b, g } = solid('Парасоля', p, 1.5, 0.76, umbVis(), [[0.1, 1.4, 0.1], [1.3, 0.1, 1.3, 0, 0.55, 0]], { on: true, saveOn: true });
  b.angularDamping = 0.5;
  e.info = () => (e.on ? 'розкрита' : 'складена');
  e.use = () => {
    e.on = !e.on;
    snd('throw', { at: b.position, vol: 0.6, rate: 0.8 });
    toast(e.on ? 'Парасоля розкрита: візьми Хапачем і стрибай з висоти' : 'Парасолю складено');
  };
  e.tick = (dt) => {
    const c = g.userData.c;
    c.scale.x += ((e.on ? 1 : 0.15) - c.scale.x) * Math.min(1, dt * 12);
    c.scale.z = c.scale.x;
    if (!e.on) return;
    const v = b.velocity;
    if (v.y < -1.6) v.y += (-1.6 - v.y) * Math.min(1, dt * 6);
    if (SET.wind) v.x += SET.wind * dt * 0.4;
    // Вирівнюється куполом угору.
    const u = b.vectorToWorldFrame(UP);
    b.angularVelocity.x += -u.z * dt * 20;
    b.angularVelocity.z += u.x * dt * 20;
    if (S.grab && S.grab.ent === e && walk && walk.gT <= 0 && walk.b.velocity.y < -2.4) walk.b.velocity.y += (-2.4 - walk.b.velocity.y) * Math.min(1, dt * 8);
  };
  return e;
}

/* Драбина */

const LAD = 5;

const ladVis = () => {
  const m = col(0xc79a5a),
    g = group(block(0.09, LAD, 0.12, m, -0.4, LAD / 2, 0), block(0.09, LAD, 0.12, m, 0.4, LAD / 2, 0));
  for (let i = 1; i < LAD * 2.5; i++) g.add(block(0.74, 0.06, 0.08, m, 0, i * 0.4, 0));
  return g;
};

// Хто впритул до площини z = 0 тіла b, той лізе: вперед чи вгору — вище, назад — нижче.
export function climbable(b, x0, x1, y1, z0, dt) {
  if (!walk || walk.b.collisionResponse === false) return;
  const w = walk.b,
    l = b.pointToLocalFrame(w.position);
  if (l.x < x0 || l.x > x1 || l.y > y1 + 0.35 || l.y < -0.2 || Math.abs(l.z - z0) > 0.75) return;
  const f = b.vectorToLocalFrame(L3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw))),
    side = l.z > z0 ? -1 : 1,
    look = f.z * side > -0.2 ? 1 : -1,
    want = (keys.up ? 1 : joy.y * look) * 4.2;
  if (walk.gT > 0 && want <= 0) return;
  walk.gT = 0;
  w.velocity.y = want;
  walk.jcd = 0.2;
  // Нагорі перелазимо через край.
  if (l.y > y1 - 0.1 && want > 0) {
    const o = b.vectorToWorldFrame(L3(0, 0, side * 3));
    w.velocity.set(o.x, 4, o.z);
    walk.slip = 0.3;
  }
  bump('climb', Math.max(0, want) * dt);
}

function ladder(p) {
  const e = mkEnt('Драбина', { live: true }),
    b = fixed(p);
  vbox(b, 0.9, LAD, 0.12, 0, LAD / 2, 0);
  addPart(e, ladVis(), b);
  e.use = () => toast('Підійди впритул і йди вперед, щоб лізти вгору');
  e.tick = (dt) => climbable(b, -0.55, 0.55, LAD, 0, dt);
  return e;
}

export const HOME = [
  ['chair', 'Стілець', chairVis, chair],
  ['sofa', 'Диван', sofaVis, sofa],
  ['bed', 'Ліжко', bedVis, bed],
  ['fridge', 'Холодильник', fridgeVis, fridge],
  ['tv', 'Телевізор', tvVis, tv],
  ['clock', 'Годинник', clockVis, clock],
  ['vacuum', 'Робот-пилосос', vacVis, vacuum],
  ['washer', 'Пральна машина', washVis, washer],
  ['toaster', 'Тостер', toastVis, toaster],
  ['radio', 'Радіо', radioVis, radio],
  ['candle', 'Свічка', candleVis, candle],
  ['aquarium', 'Акваріум', aquaVis, aquarium],
  ['umbrella', 'Парасоля', umbVis, umbrella],
  ['ladder', 'Драбина', ladVis, ladder],
];

export const HOME_X = { bread, fishy };

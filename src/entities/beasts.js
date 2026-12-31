// Нові живі: свиня, вівця, кінь, кролик, жаба, гусак, ведмідь, бджоли, павук, привид, дракон, лицар.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { hold, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { boost } from '../game/boost.js';
import { best, bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { MC, UP, world } from '../physics/world.js';
import { curEnv } from '../render/environment.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { joy, keys } from '../ui/input.js';
import { control, exitCtl } from '../vehicles/control.js';
import { ground } from '../world/terrain.js';
import { addPart, ents, mkEnt } from './core.js';
import { body, go, legs, me, stride } from './creatures.js';
import { L3, any, block, breathe, burst, col, group, orb, rnd, spawn, tube } from './kit.js';
import { addScore } from './sport.js';
import { TOYS } from '../world/more-events.js';

const GRR = /зомбі|павук|слайм|ведмідь/i;

const cone = (r, h, m, x, y, z, rx = 0, rz = 0, n = 10) => {
  const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, n), m);
  c.position.set(x, y, z);
  c.rotation.set(rx, 0, rz);
  return c;
};

const eyes = (g, x, y, z, s = 0.05, m = MT.black) => {
  for (const k of [-x, x]) g.add(block(s, s, 0.02, m, k, y, z));
};

// Основа живого: здоров’я, поранення й загибель.
function living(kind, p, vis, { mass, half, y, hp = 0, die = 0x9a8a7a, prize = 0, cry }) {
  const e = mkEnt(kind),
    b = body(p, mass, half, y);
  addPart(e, vis, b);
  e.beast = true;
  if (hp) {
    e.hp = hp;
    e.info = () => 'здоров’я: ' + Math.max(0, Math.ceil(e.hp));
    e.hurt = (n) => {
      if (e.dead || e.gone) return;
      e.hp -= n;
      e.angry = 8;
      if (e.hp > 0) return;
      burst(b.position, 20, [die, 0x555555], { s: 0.15, v: 2 });
      if (cry) snd(cry[0], { at: b.position, vol: 0.9, rate: cry[1] * 0.7 });
      if (prize) addScore(prize);
      bump('beast');
      e.quiet = e.gone = true;
    };
    b.addEventListener('collide', (ev) => {
      const v = ev.contact ? Math.abs(ev.contact.getImpactVelocityAlongNormal()) : 0;
      if (v > 8 && !(ev.body.ent && ev.body.ent.beast)) e.hurt(v / 5);
    });
  }
  return { e, b };
}

const flat = (b) => Math.hypot(b.velocity.x, b.velocity.z);

// Гуляє сам по собі; повертає напрямок і швидкість.
const roam = (st, dt, slow, rest = 0.5) => {
  st.w = (st.w || 0) - dt;
  if (st.w <= 0) {
    const a = Math.random() * 6.28;
    st.w = 1.5 + Math.random() * 4;
    st.dx = Math.cos(a);
    st.dz = Math.sin(a);
    st.s = Math.random() < rest ? 0 : slow;
  }
  return st;
};

const nearest = (b, r, f) => {
  let t = null,
    d = r;
  for (const o of ents) {
    if (o.dead || o.gone || !f(o)) continue;
    const k = o.parts[0].body.position.distanceTo(b.position);
    if (k < d) {
      d = k;
      t = o;
    }
  }
  return t && { t, d, q: t.parts[0].body.position };
};

const hitMe = (b, q, k, say) => {
  if (!walk) return;
  const x = q.x - b.position.x,
    z = q.z - b.position.z,
    d = Math.hypot(x, z) || 1;
  walk.b.velocity.x += (x / d) * k;
  walk.b.velocity.z += (z / d) * k;
  walk.b.velocity.y += k * 0.45;
  walk.gT = 0;
  walk.slip = 0.3;
  snd('hitBody', { at: b.position, vol: 0.9 });
  toast(say);
};

/* Свиня */

const pigVis = () => {
  const m = col(0xe89aa0, { roughness: 0.8 }),
    d = col(0xc8707c),
    g = group(block(0.5, 0.48, 0.95, m), block(0.42, 0.4, 0.36, m, 0, 0.12, -0.6), block(0.2, 0.15, 0.08, d, 0, 0.06, -0.81));
  eyes(g, 0.13, 0.2, -0.785);
  for (const x of [-0.05, 0.05]) g.add(block(0.03, 0.05, 0.01, MT.black, x, 0.06, -0.853));
  for (const x of [-0.15, 0.15]) g.add(cone(0.07, 0.13, d, x, 0.36, -0.55, 0, 0, 4));
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12, 5), d);
  t.position.set(0, 0.12, 0.5);
  g.add(t);
  legs(g, 0.12, 0.28, m, [[-0.16, -0.2, -0.32], [0.16, -0.2, -0.32], [-0.16, -0.2, 0.32], [0.16, -0.2, 0.32]]);
  return g;
};

function pig(p) {
  const g = pigVis(),
    { e, b } = living('Свиня', p, g, { mass: 60, half: [0.26, 0.36, 0.55], y: -0.1, hp: 8, cry: ['zombie', 2.2] }),
    st = {};
  let t = 0,
    dig = 0,
    cd = 3;
  e.use = () => {
    if (dig > 0 || cd > 0) return toast('Свиня ще нічого не нанюхала. Зачекай трохи');
    dig = 2;
    toast('Свиня щось риє…');
  };
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    const run = e.angry > 0;
    e.angry -= dt;
    roam(st, run ? dt * 3 : dt, run ? 6 : 1.2);
    if (dig > 0) {
      dig -= dt;
      go(b, st.dx, st.dz, 0, dt);
      const f = b.quaternion.vmult(L3(0, -0.4, -0.9)).vadd(b.position);
      puff(f.x, f.y, f.z, 0x7a5a3a, 0.09, 0.6, 2.5, rnd(3), rnd(3));
      snd('dig', { at: f, vol: 0.5, gap: 280 });
      if (dig <= 0) {
        cd = 14;
        const o = spawn(any(TOYS), f.x, ground(f.x, f.z) + 0.3, f.z, 0, 4, 0);
        if (o) toast('Свиня викопала: ' + o.kind);
        addScore(3);
        bump('pet');
      }
      return;
    }
    go(b, st.dx, st.dz, st.s, dt);
    stride(g.userData.legs, t, flat(b) * 2);
  };
  return e;
}

/* Вівця */

const sheepVis = () => {
  const w = new THREE.Group(),
    m = col(0xeae6dc, { roughness: 1 }),
    f = col(0x3a3532),
    g = group(block(0.4, 0.4, 0.8, col(0xd8b8a8)), w, block(0.26, 0.3, 0.34, f, 0, 0.22, -0.62));
  for (const [x, y, z, r] of [[0, 0.06, -0.2, 0.36], [0, 0.08, 0.2, 0.37], [0.14, 0.12, 0, 0.32], [-0.14, 0.12, 0, 0.32], [0, 0.2, 0, 0.32], [0, 0.42, -0.6, 0.14]]) w.add(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m).translateX(x).translateY(y).translateZ(z));
  eyes(g, 0.08, 0.26, -0.795, 0.04, MT.white);
  for (const x of [-0.18, 0.18]) g.add(block(0.14, 0.07, 0.05, f, x, 0.3, -0.56));
  legs(g, 0.1, 0.34, f, [[-0.14, -0.16, -0.26], [0.14, -0.16, -0.26], [-0.14, -0.16, 0.26], [0.14, -0.16, 0.26]]);
  g.userData.w = w;
  return g;
};

function sheep(p) {
  const g = sheepVis(),
    { e, b } = living('Вівця', p, g, { mass: 45, half: [0.3, 0.36, 0.5], y: -0.12, hp: 6, cry: ['cow', 1.8] }),
    st = {};
  let t = 0,
    wool = 1;
  e.live = false;
  e.aux = () => [Math.round(wool * 10)];
  e.setAux = (a) => {
    wool = a[0] / 10;
    g.userData.w.scale.setScalar(0.3 + wool * 0.7);
  };
  e.use = () => {
    if (wool < 1) return toast('Вовна ще відростає');
    wool = 0;
    snd('cow', { at: b.position, vol: 0.8, rate: 1.7 });
    for (let i = 0; i < 2; i++) spawn('wool', b.position.x + rnd(0.6), b.position.y + 0.4, b.position.z + rnd(0.6), rnd(3), 3.5, rnd(3));
    burst(b.position, 14, [0xffffff], { v: 1.4 });
    addScore(4);
    bump('pet');
    toast('Вівцю пострижено: +4');
  };
  e.tick = (dt) => {
    t += dt;
    e.angry -= dt;
    wool = Math.min(1, wool + dt / 25);
    g.userData.w.scale.setScalar(0.3 + wool * 0.7);
    // Тікає від хижаків, решту часу тримається отари.
    const foe = nearest(b, 9, (o) => o.kind === 'Собака' || GRR.test(o.kind)),
      kin = nearest(b, 16, (o) => o !== e && o.kind === 'Вівця');
    roam(st, dt, 1.1);
    if (foe) go(b, b.position.x - foe.q.x, b.position.z - foe.q.z, 4.6, dt);
    else if (kin && kin.d > 4 && st.s) go(b, kin.q.x - b.position.x, kin.q.z - b.position.z, 1.6, dt);
    else go(b, st.dx, st.dz, st.s, dt);
    stride(g.userData.legs, t, flat(b) * 2);
  };
  return e;
}

const woolVis = () => group(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), col(0xf4f0e6, { roughness: 1 })));

function wool(p) {
  const e = mkEnt('Клубок вовни'),
    b = new CANNON.Body({ mass: 1, linearDamping: 0.4, angularDamping: 0.4 });
  b.addShape(new CANNON.Sphere(0.3));
  b.position.set(p.x, p.y + 0.3, p.z);
  addPart(e, woolVis(), b);
  // Падіння на вовну м’яке.
  b.tramp = false;
  e.use = () => toast('М’яка вовна. Фарбується, як усе інше');
  return e;
}

/* Кінь: дикий або під вершником */

const horseVis = () => {
  const m = col(0x8a4e28, { roughness: 0.7 }),
    d = col(0x2a1a12),
    g = group(block(0.55, 0.62, 1.5, m), block(0.6, 0.1, 0.5, col(0x7a1f1f), 0, 0.34, 0.02), block(0.08, 0.5, 0.14, d, 0, 0, 0.82)),
    n = new THREE.Group();
  n.position.set(0, 0.25, -0.65);
  n.add(block(0.28, 0.85, 0.36, m, 0, 0.32, -0.1), block(0.26, 0.28, 0.62, m, 0, 0.76, -0.3), block(0.08, 0.85, 0.12, d, 0, 0.42, 0.12), block(0.2, 0.16, 0.08, col(0x5a3018), 0, 0.7, -0.63));
  eyes(n, 0.135, 0.82, -0.3, 0.05);
  for (const x of [-0.09, 0.09]) n.add(cone(0.05, 0.16, m, x, 0.96, -0.12, 0, 0, 4));
  n.rotation.x = -0.35;
  g.add(n);
  g.userData.n = n;
  legs(g, 0.15, 0.85, m, [[-0.19, -0.26, -0.58], [0.19, -0.26, -0.58], [-0.19, -0.26, 0.58], [0.19, -0.26, 0.58]]);
  for (const l of g.userData.legs) l.add(block(0.17, 0.12, 0.17, d, 0, -0.8, 0));
  return g;
};

function horse(p) {
  const g = horseVis(),
    { e, b } = living('Кінь', p, g, { mass: 220, half: [0.3, 0.7, 0.8], y: -0.4 }),
    st = {};
  Object.assign(e, { yaw: S.yaw, vehicle: true, camDist: 5.5, camH: 2.2 });
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  let t = 0,
    cd = 0,
    boosted = 0,
    v0 = 0;
  const floor = () => {
    let y = false;
    for (const c of world.contacts) if ((c.bi === b && c.ni.y < -0.5) || (c.bj === b && c.ni.y > 0.5)) y = true;
    return y;
  };
  e.use = () => {
    e.yaw = Math.atan2(-b.quaternion.vmult(L3(0, 0, -1)).x, -b.quaternion.vmult(L3(0, 0, -1)).z);
    control(e);
  };
  e.ctlHint = 'Кінь: вперед — риссю, вбік — поворот, ▲ — стрибок. «Галоп» на 5 секунд.';
  e.modeText = () => 'Верхи · ' + Math.round(flat(b) * 3.6) + ' км/год';
  const jump = () => {
    if (cd > 0 || !floor()) return;
    cd = 0.6;
    b.velocity.y = 8;
    snd('jump', { at: b.position, vol: 0.6, rate: 0.7 });
  };
  e.buttons = [
    ['Стрибок', jump, true],
    ['Галоп', () => (boosted = 5)],
    ['Іржання', () => snd('laugh', { vol: 0.8, rate: 1.6 })],
    ['Злізти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    cd -= dt;
    boosted -= dt;
    if (S.ctl === e) {
      const s = Math.sin(e.yaw),
        c = Math.cos(e.yaw),
        want = joy.y > 0 ? joy.y * (boosted > 0 ? 17 : 10) : joy.y * 3;
      e.yaw -= joy.x * dt * 2.3;
      v0 += (want - v0) * Math.min(1, dt * 2.5);
      go(b, -s * Math.sign(v0 || 1), -c * Math.sign(v0 || 1), Math.abs(v0), dt);
      b.quaternion.setFromAxisAngle(UP, e.yaw);
      if (keys.up) jump();
      bump('ride', Math.abs(v0) * dt);
    } else {
      v0 = 0;
      roam(st, dt, 2.2, 0.6);
      go(b, st.dx, st.dz, st.s, dt);
    }
    const k = flat(b);
    t += dt * (0.5 + k * 0.09);
    if (k > 1) snd('stepStone', { at: b.position, vol: 0.35, gap: Math.max(90, 520 - k * 28) });
    stride(g.userData.legs, t, k > 0.3 ? 3.5 : 0);
    g.userData.n.rotation.x = -0.35 + Math.sin(t * 11) * Math.min(0.12, k * 0.02) + (k < 0.3 ? -0.5 * Math.max(0, Math.sin(t * 0.8)) : 0);
  };
  return e;
}

/* Кролик */

const rabbitVis = () => {
  const m = col(0xc8bba8, { roughness: 1 }),
    g = group(block(0.22, 0.22, 0.34, m), block(0.18, 0.18, 0.18, m, 0, 0.16, -0.2), orb(0.07, MT.white, 0, 0.02, 0.2));
  eyes(g, 0.06, 0.19, -0.295, 0.035);
  g.userData.e = [-0.05, 0.05].map((x) => {
    const q = group(block(0.05, 0.24, 0.03, m, 0, 0.12, 0), block(0.025, 0.18, 0.01, MT.pink, 0, 0.12, -0.02));
    q.position.set(x, 0.24, -0.17);
    g.add(q);
    return q;
  });
  g.add(block(0.08, 0.06, 0.2, m, -0.08, -0.12, 0.1), block(0.08, 0.06, 0.2, m, 0.08, -0.12, 0.1));
  return g;
};

// Стрибуни: б’ють ногами об землю, лише коли стоять на ній.
function hopper(st, b, dt, dx, dz, far, high, pause) {
  st.h = (st.h || 0) - dt;
  const calm = SET.calm || b.ent.stun > 0;
  if (b.ent.stun > 0) b.ent.stun -= dt;
  const low = Math.abs(b.velocity.y) < 0.4;
  if (low) {
    b.velocity.x *= 1 - Math.min(1, dt * 10);
    b.velocity.z *= 1 - Math.min(1, dt * 10);
  }
  if (st.h > 0 || !low || calm) return false;
  st.h = pause * (0.7 + Math.random() * 0.6);
  const d = Math.hypot(dx, dz) || 1;
  b.velocity.set((dx / d) * far, high, (dz / d) * far);
  b.quaternion.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
  return true;
}

function rabbit(p) {
  const g = rabbitVis(),
    { e, b } = living('Кролик', p, g, { mass: 3, half: [0.12, 0.17, 0.2], y: 0, hp: 2, cry: ['chick', 1.5] }),
    st = {};
  let t = 0;
  e.use = () => {
    b.velocity.y = 6;
    bump('pet');
    burst(L3(b.position.x, b.position.y + 0.4, b.position.z), 5, [0xff5a8a], { v: 0.6, up: 1 });
    toast('Кролику подобається');
  };
  e.tick = (dt) => {
    t += dt;
    roam(st, dt, 1, 0.45);
    const q = me(),
      d = Math.hypot(q.x - b.position.x, q.z - b.position.z),
      foe = nearest(b, 7, (o) => o.kind === 'Собака' || o.kind === 'Кіт' || GRR.test(o.kind));
    if (foe) hopper(st, b, dt, b.position.x - foe.q.x, b.position.z - foe.q.z, 5.5, 3.4, 0.1);
    else if (d < 3) hopper(st, b, dt, b.position.x - q.x, b.position.z - q.z, 4.6, 3.2, 0.15);
    else if (st.s) hopper(st, b, dt, st.dx, st.dz, 2.2, 2.6, 0.5);
    else hopper(st, b, 0, 0, 1, 0, 0, 1);
    g.userData.e.forEach((x, i) => (x.rotation.x = Math.max(-0.2, Math.min(0.9, -b.velocity.y * 0.12)) + Math.sin(t * 3 + i) * 0.08));
  };
  return e;
}

/* Жаба */

const frogVis = () => {
  const m = col(0x4fae3a, { roughness: 0.4 }),
    b = orb(0.26, m);
  b.scale.set(1, 0.7, 1.15);
  const g = group(b, block(0.34, 0.02, 0.02, MT.black, 0, -0.01, -0.3));
  for (const x of [-0.13, 0.13]) g.add(orb(0.08, m, x, 0.18, -0.14), orb(0.045, MT.black, x, 0.2, -0.2));
  const c = orb(0.13, col(0xd8e88a), 0, -0.07, -0.22);
  g.add(c, block(0.12, 0.06, 0.3, m, -0.26, -0.14, 0.1), block(0.12, 0.06, 0.3, m, 0.26, -0.14, 0.1));
  g.userData.c = c;
  return g;
};

function frog(p) {
  const g = frogVis(),
    { e, b } = living('Жаба', p, g, { mass: 2, half: [0.22, 0.18, 0.25], y: 0, hp: 2, cry: ['quack', 0.5] }),
    st = {};
  let say = 2;
  e.use = () => {
    snd('hitSoft', { vol: 0.6, rate: 1.8 });
    if (Math.random() > 0.25) {
      b.velocity.set(rnd(5), 7, rnd(5));
      return toast('Чмок! Просто жаба. Спробуй ще');
    }
    const q = b.position;
    burst(q, 30, [0xffe14a, 0xff7ac0, 0xffffff], { v: 3 });
    snd('win', { vol: 0.7 });
    e.quiet = e.gone = true;
    spawn('knight', q.x, ground(q.x, q.z), q.z);
    bump('prince');
    toast('Жаба виявилася лицарем!');
  };
  e.tick = (dt) => {
    say -= dt;
    roam(st, dt, 1, 0.3);
    if (say < 0) {
      say = 3 + Math.random() * 6;
      snd('quack', { at: b.position, vol: 0.4, rate: 0.45, far: 30 });
    }
    g.userData.c.scale.setScalar(1 + Math.max(0, 0.5 - Math.abs(say - 0.4)) * 1.4);
    // Ловить комах: стрибає на бджіл.
    const fly = nearest(b, 10, (o) => o.kind === 'Рій бджіл');
    if (hopper(st, b, dt, fly ? fly.q.x - b.position.x : st.dx, fly ? fly.q.z - b.position.z : st.dz, 4.5, 6.2, 1.6)) snd('jump', { at: b.position, vol: 0.2, rate: 1.4, far: 20 });
  };
  return e;
}

/* Гусак */

const gooseVis = () => {
  const w = MT.white,
    o = col(0xff8a1f),
    b = orb(0.28, w);
  b.scale.set(0.8, 0.8, 1.35);
  const n = group(tube(0.06, 0.08, 0.5, w, 0, 0.25, 0, 10), orb(0.1, w, 0, 0.52, -0.03), cone(0.05, 0.16, o, 0, 0.51, -0.17, -Math.PI / 2));
  eyes(n, 0.075, 0.55, -0.09, 0.03);
  n.position.set(0, 0.1, -0.3);
  const g = group(b, n, cone(0.12, 0.25, w, 0, 0.05, 0.4, Math.PI / 2)),
    ws = [-1, 1].map((s) => {
      const q = group(block(0.04, 0.26, 0.5, w, 0, -0.1, 0.05));
      q.position.set(s * 0.22, 0.12, 0);
      g.add(q);
      return q;
    });
  g.userData = { n, ws };
  legs(g, 0.05, 0.26, o, [[-0.1, -0.18, 0], [0.1, -0.18, 0]]);
  return g;
};

function goose(p) {
  const g = gooseVis(),
    { e, b } = living('Гусак', p, g, { mass: 7, half: [0.2, 0.32, 0.32], y: -0.1, hp: 5, cry: ['quack', 0.8], prize: 1 }),
    st = {};
  let t = 0,
    cd = 0,
    mad = 0;
  e.use = () => {
    mad = 12;
    snd('quack', { at: b.position, vol: 1, rate: 0.75 });
    toast('Ґа-ґа! Гусак розлютився, тікай!');
  };
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    mad = Math.max(mad, e.angry > 0 ? e.angry : 0) - dt;
    e.angry = 0;
    const q = me(),
      d = Math.hypot(q.x - b.position.x, q.z - b.position.z);
    if (d < 2.5 && mad <= 0 && walk) {
      mad = 6;
      snd('quack', { at: b.position, vol: 0.9, rate: 0.75 });
    }
    if (mad > 0 && d < 40) {
      go(b, q.x - b.position.x, q.z - b.position.z, d > 0.8 ? 6.2 : 0, dt);
      if (d < 1 && cd <= 0 && Math.abs(q.y - b.position.y) < 1.4 && !SET.calm) {
        cd = 1.1;
        hitMe(b, q, 5, 'Гусак ущипнув тебе!');
        snd('quack', { at: b.position, vol: 1, rate: 0.8 });
      }
    } else {
      roam(st, dt, 1.2);
      go(b, st.dx, st.dz, st.s, dt);
    }
    const u = g.userData;
    u.n.rotation.x += ((mad > 0 ? -1 : 0) - u.n.rotation.x) * Math.min(1, dt * 8);
    u.ws.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (mad > 0 ? 0.9 + Math.sin(t * 24) * 0.6 : 0.05)));
    stride(u.legs, t * 1.3, flat(b) * 2);
  };
  return e;
}

/* Ведмідь */

const bearVis = () => {
  const m = col(0x5a3a22, { roughness: 1 }),
    l = col(0x8a6844),
    g = group(block(0.95, 0.9, 1.6, m)),
    h = group(block(0.6, 0.55, 0.55, m), block(0.3, 0.24, 0.2, l, 0, -0.1, -0.35), block(0.12, 0.08, 0.04, MT.black, 0, -0.02, -0.46));
  eyes(h, 0.15, 0.08, -0.285, 0.06);
  for (const x of [-0.22, 0.22]) h.add(orb(0.11, m, x, 0.3, 0));
  h.position.set(0, 0.4, -0.95);
  g.add(h);
  g.userData.h = h;
  legs(g, 0.28, 0.55, m, [[-0.3, -0.35, -0.55], [0.3, -0.35, -0.55], [-0.3, -0.35, 0.55], [0.3, -0.35, 0.55]]);
  return g;
};

function bear(p) {
  const g = bearVis(),
    { e, b } = living('Ведмідь', p, g, { mass: 260, half: [0.48, 0.66, 0.85], y: -0.2, hp: 25, cry: ['zombie', 0.6], prize: 25 });
  let t = 0,
    wake = 0,
    cd = 0,
    fed = 0,
    zz = 0;
  e.info = () => 'здоров’я: ' + Math.ceil(e.hp) + (fed > 0 ? ' · ситий' : wake > 0 ? ' · злий' : ' · спить');
  e.use = () => {
    wake = 12;
    fed = 0;
    snd('zombie', { at: b.position, vol: 1.2, rate: 0.55 });
    toast('Ти розбудив ведмедя! Кинь йому їжу');
  };
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    wake -= dt;
    fed -= dt;
    zz -= dt;
    if (e.angry > 0) wake = 10;
    e.angry = 0;
    const q = me(),
      d = Math.hypot(q.x - b.position.x, q.z - b.position.z),
      snack = nearest(b, 14, (o) => /яблуко|кавун|торт|банан|тост|рибка|морозиво/i.test(o.kind) && !o.remote);
    if (d < 4 && fed <= 0 && wake <= 0 && walk) e.use();
    const up = wake > 0 && fed <= 0;
    if (snack && fed <= 0) {
      go(b, snack.q.x - b.position.x, snack.q.z - b.position.z, 4.5, dt);
      if (snack.d < 1.5) {
        snack.t.quiet = snack.t.gone = true;
        fed = 40;
        wake = 0;
        snd('hitSoft', { at: b.position, vol: 1, rate: 0.7 });
        burst(b.position, 8, [0xff5a8a], { v: 1, up: 2 });
        bump('pet');
        toast('Ведмідь наївся й подобрішав');
      }
    } else if (up && d < 45) {
      go(b, q.x - b.position.x, q.z - b.position.z, d > 1.5 ? 6.4 : 0, dt);
      if (d < 1.9 && cd <= 0 && Math.abs(q.y - b.position.y) < 2 && !SET.calm) {
        cd = 1.6;
        hitMe(b, q, 13, 'Ведмідь махнув лапою!');
      }
    } else {
      go(b, 0, 1, 0, dt);
      if (zz <= 0) {
        zz = 1.1;
        if (fed <= 0) puff(b.position.x, b.position.y + 0.9, b.position.z, 0xdfe6ee, 0.1, 1.4, 0.7);
      }
    }
    const h = g.userData.h;
    h.position.y += ((up || snack ? 0.4 : 0) - h.position.y) * Math.min(1, dt * 4);
    h.rotation.x = cd > 1.2 ? 0.5 : 0;
    stride(g.userData.legs, t * 0.8, flat(b) * 1.6);
  };
  return e;
}

/* Бджоли: вулик і рій */

const hiveVis = () => {
  const g = new THREE.Group();
  [[0.26, -0.24], [0.33, -0.08], [0.33, 0.08], [0.26, 0.23], [0.15, 0.35]].forEach(([r, y]) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, r * 0.42, 10, 20), col(0xd8a13a, { roughness: 1 }));
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    g.add(m);
  });
  g.add(orb(0.09, MT.black, 0, -0.05, 0.32));
  return g;
};

const N = 24,
  beeG = new THREE.SphereGeometry(0.045, 6, 5),
  beeM = new THREE.MeshBasicMaterial({ color: 0xffd21f });

function bees(p) {
  const g = hiveVis(),
    e = mkEnt('Рій бджіл', { live: true }),
    b = new CANNON.Body({ mass: 6, angularDamping: 0.5 });
  b.addShape(new CANNON.Sphere(0.38));
  b.position.set(p.x, p.y + 0.4, p.z);
  addPart(e, g, b);
  const sw = new THREE.InstancedMesh(beeG, beeM, N),
    c = b.position.clone(),
    M = new THREE.Matrix4();
  sw.frustumCulled = false;
  sw.raycast = () => {};
  g.parent.add(sw);
  e.onGone = () => sw.removeFromParent();
  let mad = 0,
    t = 0,
    cd = 0;
  const anger = () => {
    if (mad <= 0) toast('Бджоли розлютилися! Вода чи дим їх заспокоять');
    mad = 15;
  };
  b.addEventListener('collide', (ev) => ev.contact && Math.abs(ev.contact.getImpactVelocityAlongNormal()) > 3 && anger());
  e.use = anger;
  e.info = () => (mad > 0 ? 'злі' : 'збирають мед');
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    mad -= dt;
    const q = me(),
      hot = mad > 0 && Math.hypot(q.x - b.position.x, q.z - b.position.z) < 35 && !SET.calm,
      to = hot ? L3(q.x, q.y + 0.8, q.z) : L3(b.position.x, b.position.y + 0.9, b.position.z),
      d = to.vsub(c),
      n = d.length();
    if (n > 60) c.copy(b.position);
    else if (n > 0.05) c.vadd(d.scale((Math.min(n, (hot ? 5 : 4) * dt)) / n), c);
    const r = hot ? 0.55 : 0.9;
    for (let i = 0; i < N; i++) {
      const a = t * (2.4 + (i % 5) * 0.5) + i * 2.4;
      M.makeTranslation(c.x + Math.cos(a) * r, c.y + Math.sin(a * 1.7 + i) * r * 0.6, c.z + Math.sin(a) * r);
      sw.setMatrixAt(i, M);
    }
    sw.instanceMatrix.needsUpdate = true;
    if (!e.remote && (ents.some((o) => o.smoky && o.parts[0].body.position.distanceTo(c) < 6) || (walk && performance.now() - (walk.wet || 0) < 300))) mad = 0;
    if (Math.random() < dt * 3) snd('zap', { at: c, vol: 0.08, rate: 3, far: 12, gap: 300 });
    if (hot && n < 1 && cd <= 0) {
      cd = 0.8;
      hitMe({ position: c }, L3(c.x + rnd(1), c.y, c.z + rnd(1)), 3, 'Ай! Бджола вжалила');
    }
  };
  return e;
}

/* Павук */

const spiderVis = () => {
  const m = col(0x2a2228, { roughness: 0.6 }),
    b = orb(0.55, m, 0, 0.15, 0.5);
  b.scale.y = 0.8;
  const g = group(b, orb(0.34, m, 0, 0.05, -0.2), block(0.2, 0.02, 0.5, col(0xc8202a), 0, 0.6, 0.5));
  for (const [x, y, s] of [[-0.1, 0.18, 0.05], [0.1, 0.18, 0.05], [-0.2, 0.12, 0.035], [0.2, 0.12, 0.035]]) g.add(orb(s, MT.tail, x, y, -0.5));
  g.userData.l = [];
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const q = new THREE.Group(),
        a = block(0.75, 0.07, 0.07, m, s * 0.34, 0.16, 0),
        c = block(0.07, 0.7, 0.07, m, s * 0.7, -0.05, 0);
      a.rotation.z = s * 0.45;
      q.add(a, c);
      q.position.set(s * 0.2, 0, -0.25 + i * 0.18);
      q.rotation.y = s * (0.6 - i * 0.4);
      q.userData.y = q.rotation.y;
      g.add(q);
      g.userData.l.push(q);
    }
  return g;
};

function spider(p) {
  const g = spiderVis(),
    { e, b } = living('Гігантський павук', p, g, { mass: 50, half: [0.6, 0.36, 0.7], y: 0.04, hp: 10, cry: ['hiss', 1], prize: 15, die: 0x2a2228 }),
    st = {};
  let t = 0,
    cd = 2,
    web = 3;
  e.use = () => toast('Павук плює павутиною: у ній ноги ледве рухаються');
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    web -= dt;
    if (e.fire > 0) e.hurt(dt * 2);
    if (e.gone) return;
    const q = me(),
      d = Math.hypot(q.x - b.position.x, q.z - b.position.z);
    if (d < 30) go(b, q.x - b.position.x, q.z - b.position.z, d > 1.3 ? 4.4 : 0, dt);
    else {
      roam(st, dt, 2);
      go(b, st.dx, st.dz, st.s, dt);
    }
    if (d < 14 && d > 3 && web <= 0 && walk && !SET.calm) {
      web = 5;
      for (let i = 0; i < 14; i++) {
        const k = i / 14;
        puff(b.position.x + (q.x - b.position.x) * k, b.position.y + (q.y + 0.5 - b.position.y) * k + Math.sin(k * 3) * 0.6, b.position.z + (q.z - b.position.z) * k, 0xf4f4f4, 0.09, 0.7);
      }
      snd('spray', { at: b.position, vol: 0.8 });
      boost('slow', 0.4, 3, 'Ти в павутині! 3 секунди повільно');
    }
    if (d < 1.6 && cd <= 0 && Math.abs(q.y - b.position.y) < 1.5 && !SET.calm) {
      cd = 1.4;
      hitMe(b, q, 7, 'Павук вкусив!');
    }
    // Перелазить через стіни.
    if (d < 30 && d > 2 && flat(b) < 0.8 && !SET.calm && !(e.stun > 0)) b.velocity.y = Math.max(b.velocity.y, 3);
    const k = Math.min(0.5, flat(b) * 0.12);
    g.userData.l.forEach((l, i) => (l.rotation.y = l.userData.y + Math.sin(t * 14 + (i % 2) * Math.PI + (i > 3 ? 1.5 : 0)) * k));
  };
  return e;
}

/* Привид */

const ghostVis = () => {
  const m = new THREE.MeshStandardMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.6, emissive: 0x6a8ac0, emissiveIntensity: 0.5, side: THREE.DoubleSide }),
    pts = [[0, 0.55], [0.2, 0.5], [0.33, 0.32], [0.36, 0], [0.42, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)),
    b = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), m),
    g = group(b, orb(0.06, MT.black, -0.12, 0.25, -0.29), orb(0.06, MT.black, 0.12, 0.25, -0.29), orb(0.07, MT.black, 0, 0.07, -0.33));
  g.userData.m = m;
  return g;
};

function ghostly(p) {
  const e = mkEnt('Привид', { nograv: false, live: false }),
    g = ghostVis(),
    b = new CANNON.Body({ mass: 1, linearDamping: 0.4 });
  b.addShape(new CANNON.Sphere(0.45));
  b.collisionResponse = false;
  b.allowSleep = false;
  b.fixedRotation = true;
  b.updateMassProperties();
  b.position.set(p.x, p.y + 1.2, p.z);
  addPart(e, g, b);
  e.beast = true;
  e.hurt = () => {};
  let t = Math.random() * 9,
    shy = 0;
  e.use = () => {
    shy = 5;
    snd('laugh', { at: b.position, vol: 0.7, rate: 0.6 });
    toast('Бу! Привид злякався тебе більше');
  };
  e.tick = (dt) => {
    t += dt;
    shy -= dt;
    const q = me(),
      x = q.x - b.position.x,
      z = q.z - b.position.z,
      d = Math.hypot(x, z) || 1,
      day = curEnv.st < 0.2,
      s = SET.calm ? 0 : shy > 0 ? -5 : d < 40 && d > 1.4 ? (day ? 0.8 : 2.4) : 0,
      y = Math.max(ground(b.position.x, b.position.z) + 1.3, d < 40 ? q.y + 0.6 : 0) + Math.sin(t * 1.7) * 0.35,
      k = Math.min(1, dt * 2);
    b.velocity.x += ((x / d) * s - b.velocity.x) * k;
    b.velocity.z += ((z / d) * s - b.velocity.z) * k;
    b.velocity.y = (y - b.position.y) * 2.5 - world.gravity.y * dt;
    if (d < 60) b.quaternion.setFromAxisAngle(UP, Math.atan2(-x, -z));
    // Удень привид ледь помітний, уночі світиться.
    g.userData.m.opacity = (day ? 0.28 : 0.68) + Math.sin(t * 3) * 0.06;
    if (d < 1.5 && shy <= 0 && walk) {
      shy = 4;
      S.shake = Math.max(S.shake, 0.25);
      snd('laugh', { at: b.position, vol: 1, rate: 0.5 });
      toast('БУ-У-У!');
      bump('boo');
    }
  };
  return e;
}

/* Дракон: на ньому літають */

const dragonVis = () => {
  const m = col(0x2f8a4a, { roughness: 0.45 }),
    l = col(0xd8c070),
    g = group(block(0.8, 0.75, 1.9, m), block(0.6, 0.1, 1.7, l, 0, -0.38, 0), block(0.5, 0.12, 0.5, col(0x7a1f1f), 0, 0.42, 0.1)),
    n = group(block(0.36, 0.4, 0.9, m, 0, 0, -0.35), block(0.55, 0.42, 0.6, m, 0, 0.18, -1), block(0.4, 0.22, 0.45, m, 0, 0.1, -1.45), block(0.3, 0.04, 0.4, MT.tail, 0, -0.03, -1.4)),
    tl = new THREE.Group();
  eyes(n, 0.2, 0.3, -1.31, 0.09, MT.lamp);
  for (const x of [-0.17, 0.17]) n.add(cone(0.06, 0.35, l, x, 0.5, -0.8, 0.6));
  n.position.set(0, 0.3, -0.85);
  n.rotation.x = 0.25;
  for (let i = 0; i < 5; i++) tl.add(block(0.5 - i * 0.09, 0.4 - i * 0.07, 0.5, m, 0, -i * 0.03, 0.25 + i * 0.45), cone(0.09, 0.22, l, 0, 0.3 - i * 0.05, 0.25 + i * 0.45));
  tl.add(cone(0.22, 0.4, l, 0, -0.12, 2.6, Math.PI / 2, 0, 4));
  tl.position.set(0, 0.05, 0.9);
  g.add(n, tl);
  const wm = col(0xc0502a, { side: THREE.DoubleSide, roughness: 0.8 }),
    ws = [-1, 1].map((s) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, s * 2.9, 0.2, -0.7, s * 2.2, 0, 0.6, 0, 0, -0.5, s * 2.2, 0, 0.6, s * 1.2, 0, 0.5, 0, 0, -0.5, s * 1.2, 0, 0.5, 0, 0, 0.7], 3));
      geo.computeVertexNormals();
      const q = group(new THREE.Mesh(geo, wm), block(2.9, 0.09, 0.09, m, s * 1.45, 0.1, -0.6));
      q.position.set(s * 0.38, 0.3, 0);
      g.add(q);
      return q;
    });
  for (const x of [-0.32, 0.32]) for (const z of [-0.6, 0.6]) g.add(block(0.22, 0.42, 0.26, m, x, -0.5, z));
  g.userData = { n, tl, ws };
  return g;
};

function dragon(p) {
  const e = mkEnt('Дракон', { yaw: S.yaw, vehicle: true, camDist: 8, camH: 3, rev: false, live: true, beast: true }),
    g = dragonVis(),
    b = new CANNON.Body({ mass: 160, angularDamping: 0.6, material: MC });
  b.addShape(new CANNON.Box(L3(0.45, 0.55, 1)), L3(0, -0.15, 0));
  b.allowSleep = false;
  b.position.set(p.x, p.y + 0.72, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  const br = {};
  let t = 0,
    tilt = 0,
    fire = 0,
    idle = 3;
  e.use = () => control(e);
  e.ctlHint = 'Дракон: джойстик — політ, вбік — поворот, ▲▼ — висота. «Вогонь» палить усе попереду.';
  e.modeText = () => 'Дракон · висота ' + Math.max(0, b.position.y - ground(b.position.x, b.position.z)).toFixed(0) + ' м · ' + Math.round(b.velocity.length() * 3.6) + ' км/год';
  e.aux = () => [fire > 0 ? 1 : 0];
  e.setAux = (a) => (fire = a[0] ? 0.5 : 0);
  e.buttons = [
    ['Вогонь', () => (fire = 1.8), true],
    ['Рик', () => snd('zombie', { at: b.position, vol: 1.3, rate: 0.45, far: 150 })],
    [
      'Ривок',
      () => {
        b.velocity.x -= Math.sin(e.yaw) * 25;
        b.velocity.z -= Math.cos(e.yaw) * 25;
        snd('push', { vol: 0.8, rate: 0.6 });
      },
    ],
    ['Злізти', () => exitCtl()],
  ];
  e.tick = (dt) => {
    t += dt;
    fire -= dt;
    const u = g.userData,
      y = b.position.y - ground(b.position.x, b.position.z),
      fly = y > 1.3;
    u.ws.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (fly || S.ctl === e ? Math.sin(t * 7) * 0.55 + 0.1 : 1.15)));
    u.tl.rotation.y = Math.sin(t * 1.6) * 0.25;
    u.n.rotation.y = fire > 0 ? 0 : Math.sin(t * 0.9) * 0.2;
    if (fire > 0) {
      const o = b.pointToWorldFrame(L3(0, 0.5, -2.7)),
        d = b.vectorToWorldFrame(L3(0, -0.22, -0.97));
      breathe(br, dt, o, d, 13, 'fire', e);
      hold('dragon', 'fire', { at: o, vol: 1, far: 60 });
    }
    if (e.remote) return;
    const v = b.velocity,
      G = -world.gravity.y * dt;
    if (S.ctl === e) {
      const s = Math.sin(e.yaw),
        c = Math.cos(e.yaw),
        k = Math.min(1, dt * 1.8),
        up = (keys.up ? 1 : 0) - (keys.dn ? 1 : 0);
      e.yaw -= joy.x * dt * 1.6;
      v.x += (-s * joy.y * 24 - v.x) * k;
      v.z += (-c * joy.y * 24 - v.z) * k;
      v.y += (up * 11 - v.y) * Math.min(1, dt * 3) + G;
      if (b.position.y > 235 && v.y > 0) v.y = 0;
      if (Math.sin(t * 7) > 0.95 && fly) snd('push', { at: b.position, vol: 0.4, rate: 0.5, gap: 500 });
      best('drive', v.length() * 3.6);
      bump('dragon', dt);
    } else {
      // Без вершника сідає й дрімає; час від часу пускає дим.
      v.x *= 1 - Math.min(1, dt * 3);
      v.z *= 1 - Math.min(1, dt * 3);
      if (fly) v.y += (-4 - v.y) * Math.min(1, dt * 3) + G;
      idle -= dt;
      if (idle < 0) {
        idle = 3 + Math.random() * 3;
        const o = b.pointToWorldFrame(L3(0, 0.5, -2.6));
        for (let i = 0; i < 4; i++) puff(o.x, o.y, o.z, 0x888888, 0.12, 1.4, 1, rnd(0.6), rnd(0.6));
      }
    }
    tilt += ((S.ctl === e ? joy.x : 0) - tilt) * Math.min(1, dt * 4);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.max(-0.5, Math.min(0.5, v.y * 0.03 * (fly ? 1 : 0))), e.yaw, -tilt * 0.4, 'YXZ'));
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.angularVelocity.set(0, 0, 0);
  };
  return e;
}

/* Лицар: охоронець */

const knightVis = () => {
  const s = MT.steel,
    g = group(block(0.55, 0.75, 0.34, s, 0, 0.2, 0), block(0.4, 0.42, 0.42, s, 0, 0.8, 0), block(0.3, 0.05, 0.02, MT.black, 0, 0.82, -0.215), block(0.06, 0.3, 0.3, MT.red, 0, 1.12, 0.05), block(0.2, 0.3, 0.02, MT.red, 0, 0.25, -0.18)),
    a = new THREE.Group();
  a.position.set(0.38, 0.48, 0);
  a.add(block(0.16, 0.6, 0.18, s, 0, -0.25, 0), block(0.05, 0.05, 0.95, MT.white, 0, -0.52, -0.55), block(0.26, 0.05, 0.05, MT.copper, 0, -0.52, -0.12));
  g.add(a, block(0.06, 0.65, 0.5, col(0x2a4ab0), -0.42, 0.2, -0.12), block(0.02, 0.4, 0.1, MT.copper, -0.46, 0.2, -0.12), block(0.02, 0.1, 0.36, MT.copper, -0.46, 0.25, -0.12));
  g.userData.a = a;
  legs(g, 0.2, 0.7, s, [[-0.14, -0.14, 0], [0.14, -0.14, 0]]);
  return g;
};

function knight(p) {
  const g = knightVis(),
    { e, b } = living('Лицар', p, g, { mass: 90, half: [0.3, 0.92, 0.22], y: 0.08, hp: 20, cry: ['hitMetal', 1] });
  e.follow = true;
  let t = 0,
    cd = 0,
    kills = 0;
  e.info = () => 'здоров’я: ' + Math.ceil(e.hp) + ' · переміг: ' + kills;
  e.use = () => {
    e.follow = !e.follow;
    toast(e.follow ? 'Лицар охороняє тебе від зомбі, павуків і слаймів' : 'Лицар стереже це місце');
  };
  e.tick = (dt) => {
    t += dt;
    cd -= dt;
    const foe = nearest(b, 18, (o) => GRR.test(o.kind) && !o.remote),
      q = me();
    if (foe) {
      go(b, foe.q.x - b.position.x, foe.q.z - b.position.z, foe.d > 1.5 ? 5 : 0, dt);
      if (foe.d < 2.1 && cd <= 0) {
        cd = 0.9;
        snd('hitMetal', { at: b.position, vol: 0.9, rate: 1.3 });
        const x = foe.t.parts[0].body,
          d = foe.d || 1;
        x.velocity.x += ((foe.q.x - b.position.x) / d) * 6;
        x.velocity.z += ((foe.q.z - b.position.z) / d) * 6;
        x.velocity.y += 2;
        if (foe.t.hurt) foe.t.hurt(3);
        else if (foe.t.slime) foe.t.split = true;
        if (foe.t.gone || foe.t.split) kills++;
      }
    } else {
      const x = q.x - b.position.x,
        z = q.z - b.position.z,
        d = Math.hypot(x, z);
      go(b, x, z, e.follow && d > 3.5 && d < 80 ? Math.min(6, (d - 3) * 1.4) : 0, dt);
    }
    g.userData.a.rotation.x = cd > 0.55 ? -1.8 + (0.9 - cd) * 6 : 0;
    stride(g.userData.legs, t * 0.8, flat(b) * 1.5);
  };
  return e;
}

export const BEASTS = [
  ['pig', 'Свиня', pigVis, pig],
  ['sheep', 'Вівця', sheepVis, sheep],
  ['horse', 'Кінь', horseVis, horse],
  ['rabbit', 'Кролик', rabbitVis, rabbit],
  ['frog', 'Жаба', frogVis, frog],
  ['goose', 'Гусак', gooseVis, goose],
  ['bear', 'Ведмідь', bearVis, bear],
  ['bees', 'Рій бджіл', hiveVis, bees],
  ['spider', 'Гігантський павук', spiderVis, spider],
  ['ghost', 'Привид', ghostVis, ghostly],
  ['dragon', 'Дракон', dragonVis, dragon],
  ['knight', 'Лицар', knightVis, knight],
];

export const BEASTS_X = { wool };

// Спільний світ: погода, час, гравітація, з'єднання предметів і їхній стан.
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { SET, saveSet } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { addThr } from '../entities/modifiers.js';
import { coolLava } from '../entities/nature.js';
import { addLink, links, mkAnchor, mkHinge, mkSpring, removeLink } from '../physics/links.js';
import { TOD, setTOD } from '../render/environment.js';
import { puff } from '../render/particles.js';
import { WXN, setWeather } from '../render/weather.js';
import { renderForest, renderTS, renderWX } from '../ui/menu.js';
import { forestMode, setForest } from '../world/forest.js';
import { gravG, setGravG } from '../world/gravity.js';
import { setMap } from '../world/map.js';
import { setSnow, setSnowMax, snowAmount, snowMax } from '../world/snow.js';
import { chatLine } from './chat.js';

// Ці предмети живуть і на чужому екрані: крутяться, світяться, тягнуть чи штовхають твої речі й тебе.
export const LIVE = new Set([
  'Вентилятор',
  'Магніт',
  'Портали',
  'Антигравітаційна зона',
  'Чорна діра',
  'Торнадо',
  'Басейн',
  'Лава',
  'Гравібомба',
  'Турель',
  'Машина',
  'Дрон',
  'Гелікоптер',
  'Конвеєр',
  'Пінгвін',
  'Новорічна ялинка',
  'Снігова гармата',
  'Вітряк',
  'Карусель',
  'Прискорювач',
  'Вогнемет',
  'Тесла-вежа',
  'Багаття',
  'Ліхтар',
  'Диско-куля',
  'Піаніно',
  'Кнопка',
  'Натискна плита',
  'Катапульта',
  'Роздавач',
  'Знищувач',
  'Генератор щита',
  'Вулкан',
  'Літаюча тарілка',
  'Желе',
]);

const TYPES = new Set(['weld', 'clamp', 'rope', 'spring', 'axle', 'balloon']);

const fin = (n) => typeof n === 'number' && isFinite(n);

const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(fin);

const r3 = (n) => Math.round(n * 1000) / 1000;

const open = (id) => document.querySelector(id).classList.contains('on');

/* Світ */

const now = () => ({
  g: gravG,
  w: SET.weather || 0,
  v: SET.wind || 0,
  t: SET.tod,
  m: SET.map ? 1 : 0,
  s: SET.slow ? 1 : 0,
  f: forestMode(),
  q: snowMax(),
});

let known = {},
  ready = false, // чи отримано світ кімнати
  rev = 0, // номер зміни світу: старіші знімки не застосовуємо
  age = 0,
  beat = 0;

function applyWorld(d, who) {
  const say = (t) => who && chatLine(who + ' змінює світ: ' + t);
  if (fin(d.g) && d.g !== gravG) setGravG(d.g);
  if (WXN[d.w] && d.w !== (SET.weather || 0)) {
    setWeather(d.w);
    say(WXN[d.w].toLowerCase());
  }
  if (fin(d.v) && d.v !== (SET.wind || 0)) {
    SET.wind = Math.max(0, Math.min(20, d.v));
    saveSet();
    if (open('#menuSheet')) renderWX();
  }
  if (fin(d.q) && d.q !== snowMax()) {
    setSnowMax(Math.max(5, Math.min(100, d.q)));
    if (open('#menuSheet')) renderWX();
  }
  // Глибина снігу росте в кожного сама, тож виправляємо лише помітну різницю.
  if (fin(d.a) && (Math.abs(d.a - snowAmount()) > 0.03 || (!d.a && snowAmount()))) setSnow(d.a);
  if (fin(d.c)) S.cycT = Math.abs(d.c) % 1;
  if (Number.isInteger(d.t) && d.t >= 0 && d.t <= 4 && d.t !== SET.tod) {
    setTOD(d.t);
    say(d.t < 4 ? TOD[d.t].n.toLowerCase() : 'цикл дня й ночі');
  }
  if ((d.m === 0 || d.m === 1) && d.m !== (SET.map ? 1 : 0)) {
    setMap(d.m === 1);
    say(d.m ? 'чисте поле' : 'полігон');
  }
  if ((d.s === 0 || d.s === 1) && d.s !== (SET.slow ? 1 : 0)) {
    SET.slow = d.s === 1;
    saveSet();
    if (open('#menuSheet')) renderTS();
    say(d.s ? 'сповільнений час' : 'звичайний час');
  }
  if ([0, 1, 2].includes(d.f) && d.f !== forestMode()) {
    setForest(d.f);
    if (open('#menuSheet')) renderForest();
    say(['багато дерев', 'мало дерев', 'без дерев'][d.f]);
  }
  for (const k in known) if (k in d) known[k] = now()[k];
}

const wholeWorld = () => ({ ...known, c: r3(S.cycT), a: r3(snowAmount()), r: 1, n: rev });

function worldTick(emit, host, step) {
  age += step;
  if (!ready) {
    // Ніхто не відповів: лишаємо свій світ.
    if (age > 5) {
      ready = true;
      known = now();
    }
    return;
  }
  const n = now(),
    d = {};
  for (const k in n) if (n[k] !== known[k]) d[k] = n[k];
  if (Object.keys(d).length) {
    known = n;
    if (d.t === 4) d.c = r3(S.cycT);
    d.n = ++rev;
    emit('world', d);
  }
  beat += step;
  if (beat > 4) {
    beat = 0;
    if (host) emit('world', wholeWorld());
  }
}

/* З'єднання */

const byLid = new Map();

let wait = [],
  seq = 0;

const pose = (b) =>
  [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w].map(r3);

const vec = (a) => [a.x ?? a[0], a.y ?? a[1], a.z ?? a[2]].map(r3);

function encLink(l) {
  const a = l.A.ent,
    b = l.B && l.B.ent,
    h = l.h;
  return {
    id: l.lid,
    t: l.type,
    a: [a.mid, l.A.part],
    b: b ? [b.mid, l.B.part] : 0,
    w: l.anchor ? vec(l.anchor.position) : 0,
    d: r3(l.c.distance || l.c.restLength || 0),
    h: h ? [vec(h.pa), vec(h.aa), vec(h.pb), vec(h.ab)] : 0,
    q: l.type === 'weld' || l.type === 'clamp' ? [pose(a.parts[l.A.part].body), pose(b ? b.parts[l.B.part].body : l.anchor)] : 0,
    k: a.hook === l ? 1 : 0,
  };
}

// Зварювання запам'ятовує взаємне положення, тож ставимо предмети так, як вони стояли в того, хто зварював.
function lockAt(ba, bb, q) {
  const keep = [ba, bb].map((b) => [b.position.clone(), b.quaternion.clone()]);
  [ba, bb].forEach((b, i) => {
    b.position.set(...q[i].slice(0, 3));
    b.quaternion.set(...q[i].slice(3));
  });
  const c = new CANNON.LockConstraint(ba, bb);
  [ba, bb].forEach((b, i) => {
    b.position.copy(keep[i][0]);
    b.quaternion.copy(keep[i][1]);
  });
  return c;
}

const validLink = (m) =>
  m &&
  typeof m.id === 'string' &&
  m.id.length < 60 &&
  TYPES.has(m.t) &&
  Array.isArray(m.a) &&
  (m.b ? Array.isArray(m.b) : nums(m.w, 3)) &&
  fin(m.d) &&
  (m.t !== 'axle' || (m.b && Array.isArray(m.h) && m.h.length === 4 && m.h.every((v) => nums(v, 3)))) &&
  (m.t !== 'clamp' || m.b) &&
  ((m.t !== 'weld' && m.t !== 'clamp') || (Array.isArray(m.q) && m.q.length === 2 && m.q.every((v) => nums(v, 7))));

// Повертає false, якщо одного з предметів ще немає.
function makeLink(m, byMid) {
  if (byLid.has(m.id) || links.length > 400) return true;
  const A = byMid.get(m.a[0]),
    B = m.b ? byMid.get(m.b[0]) : null;
  if (!A || (m.b && !B)) return false;
  const pa = A.parts[m.a[1]],
    pb = B ? B.parts[m.b[1]] : null;
  if (!pa || (B && !pb)) return true;
  const anchor = B ? null : mkAnchor(m.w),
    ba = pa.body,
    bb = B ? pb.body : anchor,
    h = m.h ? { pa: m.h[0], aa: m.h[1], pb: m.h[2], ab: m.h[3] } : null,
    c =
      m.t === 'weld' || m.t === 'clamp'
        ? lockAt(ba, bb, m.q)
        : m.t === 'axle'
          ? mkHinge(ba, bb, h)
          : m.t === 'spring'
            ? mkSpring(ba, bb, m.d)
            : new CANNON.DistanceConstraint(ba, bb, m.d);
  if (m.t === 'clamp') c.collideConnected = false;
  const l = addLink(m.t, { ent: A, part: m.a[1] }, B ? { ent: B, part: m.b[1] } : null, c, anchor);
  if (h) l.h = h;
  if (m.k) A.hook = l;
  l.lid = m.id;
  byLid.set(m.id, l);
  ba.wakeUp();
  bb.wakeUp();
  return true;
}

function linkTick(emit, MP, step) {
  const alive = new Set(links);
  for (const [id, l] of byLid)
    if (!alive.has(l)) {
      byLid.delete(id);
      if (!l.A.ent.dead && !(l.B && l.B.ent.dead)) emit('unlink', { id });
    }
  for (const l of links) {
    if (!l.lid && l.A.ent.mid && (!l.B || l.B.ent.mid)) {
      l.lid = MP.me + '.L' + ++seq;
      byLid.set(l.lid, l);
      emit('link', encLink(l));
    }
    // Мотузка між предметами різних гравців: другий кінець веде друг, тож тягнемо з обмеженою силою, без ривків.
    const eq = l.c.distanceEquation;
    if (eq && l.B) {
      const a = l.A.ent.remote,
        b = l.B.ent.remote,
        f = !a === !b ? 1e6 : ((a ? l.c.bodyB : l.c.bodyA).mass || 1) * 0.6;
      eq.maxForce = f;
      eq.minForce = -f;
    }
  }
  wait = wait.filter((w) => !makeLink(w.m, MP.byMid) && (w.t -= step) > 0);
}

// Усе, що жорстко скріплено з предметом: має належати одному гравцеві.
export function cluster(e) {
  const out = new Set([e]);
  for (const x of out)
    for (const l of links) {
      if (!l.B || l.type === 'rope' || l.type === 'spring') continue;
      if (l.A.ent === x) out.add(l.B.ent);
      else if (l.B.ent === x) out.add(l.A.ent);
    }
  return out;
}

/* Стан предметів */

const flags = (e) =>
  (e.on === false ? 1 : 0) |
  (e.thrOn ? 2 : 0) |
  (e.nograv ? 4 : 0) |
  (e.fire > 0 ? 8 : 0) |
  (e.burnt ? 16 : 0) |
  (e.rev ? 32 : 0) |
  (e.cooled ? 64 : 0) |
  (e.lit ? 128 : 0) |
  (e.fuse != null ? 256 : 0) |
  (e.follow === false ? 512 : 0) |
  (e.gst === 2 ? 1024 : 0);

const thrs = (e) =>
  e.hasThr ? e.parts.flatMap((p, i) => (p.thr || []).map((t) => [i, ...vec(t.lp), ...vec(t.ld)])) : [];

const thrN = (e) => (e.hasThr ? e.parts.reduce((n, p) => n + (p.thr ? p.thr.length : 0), 0) : 0);

const sig = (e) => flags(e) + thrN(e) * 4096;

const encMod = (e) => ({ id: e.mid, f: flags(e), h: thrs(e), u: r3(e.fuse || 0), r: r3(e.fire || 0) });

function applyMod(e, d) {
  const f = d.f | 0;
  if (e.on !== undefined) e.on = !(f & 1);
  e.thrOn = !!(f & 2);
  e.nograv = !!(f & 4);
  if (f & 8) {
    if (!(e.fire > 0)) e.fire = fin(d.r) ? Math.min(15, d.r) : 10;
  } else e.fire = 0;
  e.burnt = !!(f & 16);
  if (e.rev !== undefined) e.rev = !!(f & 32);
  if (f & 64 && e.m && !e.cooled) coolLava(e);
  if (f & 128 && !e.lit) {
    e.lit = true;
    e.fuel = 1;
    e.armed = 0;
    e.life = 0;
  }
  e.fuse = f & 256 ? (fin(d.u) ? d.u : 1) : null;
  if (e.follow !== undefined) e.follow = !(f & 512);
  if (f & 1024) e.gst = 2;
  if (Array.isArray(d.h))
    for (const t of d.h.slice(thrN(e), 40))
      if (nums(t, 7) && e.parts[t[0]])
        addThr(e, t[0], { x: t[1], y: t[2], z: t[3] }, { x: t[4], y: t[5], z: t[6] });
  e.sig = sig(e);
}

// Вогонь із сопла чи ґнота на чужих предметах.
function sparks(e) {
  const b = e.parts[0].body;
  if (e.lit) {
    const u = b.quaternion.vmult(new CANNON.Vec3(0, -0.95, 0)),
      p = b.position;
    puff(p.x + u.x, p.y + u.y, p.z + u.z, 0xffa030, 0.2, 0.15, 0);
    if (Math.random() < 0.6) puff(p.x + u.x, p.y + u.y, p.z + u.z, 0xa4a4a4, 0.28, 1.2, 0.5);
  } else if (e.fuse != null && !e.grenade && Math.random() < 0.4)
    puff(b.position.x, b.position.y + 0.45, b.position.z, Math.random() < 0.5 ? 0xffe080 : 0xff3020, 0.06, 0.2, 0.5);
}

/* Зв'язок із кімнатою */

// Щокадру: видимий стан чужих предметів.
export function syncFrame() {
  for (const e of ents) if (e.remote && (e.lit || e.fuse != null)) sparks(e);
}

// Кілька разів на секунду, після розсилання нових предметів.
export function syncTick(emit, MP, step, host) {
  for (const e of ents) {
    if (!e.mid || e.own !== MP.me) continue;
    const s = sig(e);
    if (s !== (e.sig || 0)) {
      e.sig = s;
      emit('mod', encMod(e));
    }
  }
  linkTick(emit, MP, step);
  worldTick(emit, host, step);
}

export function syncStart(first) {
  rev = 0;
  ready = first;
  known = now();
  age = beat = 0;
}

// Новий гравець просить світ.
export function syncHello(emit, MP) {
  for (const e of ents) if (e.mid && e.own === MP.me && sig(e)) emit('mod', encMod(e));
  for (const l of links) if (l.lid && l.A.ent.own === MP.me) emit('link', encLink(l));
  if (ready) emit('world', wholeWorld());
}

export function syncStop() {
  for (const l of byLid.values()) l.lid = null;
  byLid.clear();
  wait = [];
  for (const e of ents) e.sig = 0;
}

export function syncOn(t, d, peer, name, MP) {
  if (t === 'world') {
    // Поки не отримали весь світ, часткові зміни прийдуть разом із ним.
    if (!ready && !d.r) return;
    const n = Number.isSafeInteger(d.n) ? d.n : 0,
      mine = now();
    // Знімок старіший за відоме, або власну зміну ще не розіслано.
    if (ready && d.r && (n < rev || Object.keys(mine).some((k) => mine[k] !== known[k]))) return;
    rev = Math.max(rev, n);
    applyWorld(d, ready && !d.r ? name : '');
    ready = true;
  } else if (t === 'mod') {
    const e = MP.byMid.get(d.id);
    if (e && !e.dead && e.own === peer) applyMod(e, d);
  } else if (t === 'link') {
    if (validLink(d) && !makeLink(d, MP.byMid) && wait.length < 200) wait.push({ m: d, t: 10 });
  } else if (t === 'unlink') {
    wait = wait.filter((w) => w.m.id !== d.id);
    const l = byLid.get(d.id);
    if (!l) return;
    byLid.delete(d.id);
    if (l.A.ent.hook === l) l.A.ent.hook = null;
    removeLink(l);
  }
}

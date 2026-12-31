// Кріплення, яке можна від'єднати здалеку, і пульт на три кнопки.
// Пульт у кожного гравця свій: на ньому кріплення, мотузки й пристрої, які він прив'язав.
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { pc } from '../core/device.js';
import { setFrozen } from '../entities/modifiers.js';
import { mpClaim } from '../multiplayer/room.js';
import { cluster } from '../multiplayer/sync.js';
import { addLink, extent, links, mkAnchor, mkClamp, mkSpring, removeLink } from '../physics/links.js';
import { ground } from '../world/terrain.js';

export const CH = [
  { c: '#ff7a1a', n: 1 },
  { c: '#2f8fff', n: 2 },
  { c: '#35c759', n: 3 },
];

export const KEYS = ['J', 'K', 'L'];

// Літальні апарати несуть вантаж під собою, хоч де їх торкнулися.
const BELLY = new Set(['Гелікоптер', 'Дрон', 'Літак']);

const bodyOf = (X) => X.ent.parts[X.part].body;

const weight = (X) => {
  const p = X.ent.parts[X.part];
  return X.ent.buttons ? 1e6 + p.mass : p.frozen || p.mass <= 0 ? 1e5 : p.mass;
};

/* Кріплення */

// Перенести предмет разом з усім, що до нього жорстко прикріплене.
function shift(set, d) {
  for (const e of set)
    for (const p of e.parts) {
      p.body.position.vadd(d, p.body.position);
      p.body.velocity.set(0, 0, 0);
      p.body.wakeUp();
    }
}

// Поставити M у точку to; якщо воно зайшло в землю, піднімаються обидва.
function dock(T, M, to, quat) {
  const t = bodyOf(T),
    m = bodyOf(M),
    own = cluster(M.ent),
    all = cluster(T.ent);
  if (!own.has(T.ent)) {
    if (quat && own.size === 1 && M.ent.parts.length === 1) {
      m.quaternion.copy(quat);
      m.angularVelocity.set(0, 0, 0);
    }
    shift(own, to.vsub(m.position));
  }
  const pen = ground(m.position.x, m.position.z) + extent(m, 0, 1, 0) + 0.02 - m.position.y;
  if (pen > 0 && !T.ent.parts[T.part].frozen) shift(new Set([...own, ...all]), new CANNON.Vec3(0, pen, 0));
  for (const e of own) for (const p of e.parts) p.body.velocity.copy(t.velocity);
}

// a, b — { X: предмет, pt: точка дотику, n: нормаль }.
export function makeClamp(a, b) {
  const [t, m] = weight(a.X) >= weight(b.X) ? [a, b] : [b, a],
    T = t.X,
    M = m.X,
    tb = bodyOf(T),
    mb = bodyOf(M);
  if (links.some((l) => l.type === 'clamp' && l.B && ((l.A.ent === T.ent && l.B.ent === M.ent) || (l.A.ent === M.ent && l.B.ent === T.ent)))) {
    toast('Ці предмети вже скріплено');
    return;
  }
  if (T.ent !== M.ent) {
    if (M.ent.parts[M.part].frozen) setFrozen(M.ent.parts[M.part], false);
    if (BELLY.has(T.ent.kind)) {
      const s = tb.shapes[0],
        down = s.halfExtents ? s.halfExtents.y : 0.2;
      if (M.ent.parts.length === 1) mb.quaternion.copy(tb.quaternion);
      dock(T, M, tb.pointToWorldFrame(new CANNON.Vec3(0, -down - extent(mb, 0, 1, 0) - 0.02, 0)), tb.quaternion);
    } else if (a.pt.distanceTo(b.pt) > 0.35) {
      const r = extent(mb, t.n.x, t.n.y, t.n.z) + 0.01;
      dock(T, M, new CANNON.Vec3(t.pt.x + t.n.x * r, t.pt.y + t.n.y * r, t.pt.z + t.n.z * r));
    }
  }
  addLink('clamp', T, M, mkClamp(tb, mb), null);
  tb.wakeUp();
  mb.wakeUp();
  snd('clamp', { vol: 0.9 });
  toast('Закріплено: ' + M.ent.kind + '. Прив’яжи інструментом «Пульт»');
}

/* Пульт */

// Що прив'язано: { ch, l, … } — з'єднання (l може бути вже знятим), { ch, e } — пристрій.
export const bound = [];

let chan = 0,
  mode = 0; // 0 — кріплення, 1 — пристрій

const isDev = (e) => !e.buttons && !e.plant && !!(e.use || e.hasThr);

const isOn = (e) => (e.hasThr ? !!e.thrOn : e.on);

const held = (it) => links.includes(it.l);

const alive = (it) => (it.e ? !it.e.dead : !it.A.ent.dead && !(it.B && it.B.ent.dead));

export function bindLink(l, ch) {
  l.ch = ch;
  const it = { ch, l, type: l.type, A: l.A, B: l.B, w: l.anchor ? l.anchor.position.clone() : null, len: l.c.distance || l.c.restLength || 0 };
  bound.push(it);
  return it;
}

export const bindEnt = (e, ch) => bound.push({ ch, e });

const drop = (it) => {
  if (it.l) it.l.ch = undefined;
  bound.splice(bound.indexOf(it), 1);
};

// Дотик інструментом «Пульт».
export function bindTap(h) {
  const e = h.ent;
  if (!e) {
    toast('Торкнись закріпленого предмета або пристрою');
    return;
  }
  const ls = links.filter((l) => l.A.ent === e || (l.B && l.B.ent === e)),
    dev = isDev(e),
    useDev = dev && (mode === 1 || !ls.length),
    n = chan + 1;
  if (!useDev && !ls.length) {
    toast(e.kind + ': спершу закріпи інструментом «Кріплення» або «Мотузка»');
    return;
  }
  const was = bound.filter((it) => (useDev ? it.e === e : ls.includes(it.l)));
  for (const it of was) drop(it);
  // Повторний дотик із тією самою кнопкою відв'язує.
  if (was.length && was.every((it) => it.ch === chan)) toast(e.kind + ' відв’язано від пульта');
  else if (useDev) {
    bindEnt(e, chan);
    toast(e.kind + ' → кнопка ' + n + ' пульта');
  } else {
    for (const l of ls) bindLink(l, chan);
    toast((ls.length > 1 ? 'З’єднань: ' + ls.length : 'З’єднання: ' + e.kind) + ' → кнопка ' + n + ' пульта');
  }
  snd('link', { vol: 0.5 });
  renderRemote();
}

function release(it) {
  if (it.type === 'clamp') {
    const a = bodyOf(it.A),
      b = bodyOf(it.B);
    it.rel = { p: a.pointToLocalFrame(b.position), q: a.quaternion.inverse().mult(b.quaternion) };
  }
  mpClaim((it.B || it.A).ent, true);
  snd('unlink', { at: bodyOf(it.A).position, vol: 0.8 });
  removeLink(it.l);
  for (const X of [it.A, it.B]) if (X) bodyOf(X).wakeUp();
}

// Повертає false, якщо предмети задалеко.
function attach(it) {
  const a = bodyOf(it.A),
    b = it.B ? bodyOf(it.B) : null,
    now = a.position.distanceTo(b ? b.position : it.w);
  if (now > (it.type === 'clamp' ? 7 : it.len + 5)) return false;
  mpClaim(it.A.ent, true);
  if (it.B) mpClaim(it.B.ent, true);
  let anchor = null,
    c;
  if (it.type === 'clamp') {
    if (it.rel) dock(it.A, it.B, a.pointToWorldFrame(it.rel.p), a.quaternion.mult(it.rel.q));
    c = mkClamp(a, b);
  } else {
    if (!b) anchor = mkAnchor([it.w.x, it.w.y, it.w.z]);
    c = it.type === 'weld' ? new CANNON.LockConstraint(a, b) : it.type === 'spring' ? mkSpring(a, b || anchor, it.len) : new CANNON.DistanceConstraint(a, b || anchor, Math.max(1, now));
  }
  it.l = addLink(it.type, it.A, it.B, c, anchor);
  it.l.ch = it.ch;
  snd(it.type === 'balloon' ? 'rope' : it.type, { at: a.position, vol: 0.8 });
  a.wakeUp();
  if (b) b.wakeUp();
  return true;
}

const of = (ch) => bound.filter((it) => it.ch === ch && alive(it));

const active = (list) => list.some((it) => (it.e ? isOn(it.e) === true : held(it)));

export function pressRemote(ch) {
  const list = of(ch);
  if (!list.length) {
    toast('Кнопка ' + (ch + 1) + ' пульта вільна');
    return;
  }
  const off = active(list) || list.every((it) => it.e && isOn(it.e) === undefined);
  let did = 0,
    far = 0;
  for (const it of list) {
    if (it.e) {
      const on = isOn(it.e);
      if (on === !off || (on === undefined && !off)) continue;
      mpClaim(it.e);
      if (it.e.hasThr) it.e.thrOn = !it.e.thrOn;
      else it.e.use({ ent: it.e, part: 0, point: it.e.parts[0].body.position });
      it.e.parts[0].body.wakeUp();
      did++;
    } else if (off && held(it)) {
      release(it);
      did++;
      if (it.type === 'axle' || it.type === 'balloon') drop(it); // вісь і кулька назад не чіпляються
    } else if (!off && !held(it)) attach(it) ? did++ : far++;
  }
  snd('link', { vol: 0.5 });
  const ls = list.some((it) => !it.e);
  if (far && !did) toast('Задалеко, щоб з’єднати. Наблизь предмети одне до одного');
  else if (ls) toast(off ? 'Від’єднано' : 'З’єднано');
  renderRemote();
}

/* Кнопки на екрані */

function label(list) {
  const on = active(list);
  if (list.some((it) => !it.e)) return on ? 'Від’єднати' : 'З’єднати';
  if (list.some((it) => isOn(it.e) !== undefined)) return on ? 'Вимкнути' : 'Увімкнути';
  return 'Пуск';
}

let shown = '';

export function renderRemote() {
  for (const it of bound.slice()) if (!alive(it)) drop(it);
  const rows = CH.map((_, ch) => of(ch)).map((l, ch) => (l.length ? [ch, label(l), l.length] : null)).filter(Boolean),
    key = JSON.stringify(rows) + pc();
  if (key === shown) return;
  shown = key;
  const el = $('#remote');
  el.innerHTML = '';
  for (const [ch, text] of rows) {
    const b = document.createElement('button'),
      n = document.createElement('b');
    n.textContent = pc() ? KEYS[ch] : ch + 1;
    n.style.background = CH[ch].c;
    b.append(n, text);
    b.setAttribute('aria-label', 'Пульт, кнопка ' + (ch + 1) + ': ' + text);
    b.onclick = () => pressRemote(ch);
    el.append(b);
  }
}

// Смужка над панеллю, поки в руках «Пульт».
export function remoteBar(button, again) {
  const out = CH.map((c, i) =>
    button(chan === i, c.c, 'Кнопка ' + c.n, () => {
      chan = i;
      again();
    }),
  );
  ['Кріплення', 'Пристрій'].forEach((n, i) =>
    out.push(
      button(mode === i, '', n, () => {
        mode = i;
        again();
      }),
    ),
  );
  return out;
}

let wait = 0;

export function remoteTick(dt) {
  wait -= dt;
  if (wait > 0 || (!bound.length && !shown)) return;
  wait = 0.25;
  renderRemote();
}

/* Збереження */

export function packRemote(ix, r) {
  const X = (x) => (x ? [ix(x.ent), x.part] : null);
  return {
    d: bound.filter((it) => it.e && ix(it.e) >= 0).map((it) => [ix(it.e), it.ch]),
    // Від'єднане теж пам'ятаємо, щоб його можна було повернути.
    f: bound
      .filter((it) => it.l && !held(it) && alive(it) && ix(it.A.ent) >= 0 && (!it.B || ix(it.B.ent) >= 0))
      .map((it) => ({
        t: it.type,
        c: it.ch,
        a: X(it.A),
        b: X(it.B),
        w: it.w && [it.w.x, it.w.y, it.w.z].map(r),
        d: r(it.len),
        q: it.rel && [it.rel.p.x, it.rel.p.y, it.rel.p.z, it.rel.q.x, it.rel.q.y, it.rel.q.z, it.rel.q.w].map(r),
      })),
  };
}

export function unpackRemote(o, made) {
  if (!o) return;
  const X = (x) => (x && made[x[0]] && made[x[0]].parts[x[1]] ? { ent: made[x[0]], part: x[1] } : null);
  for (const [i, ch] of o.d || []) if (made[i] && CH[ch]) bindEnt(made[i], ch);
  for (const f of o.f || []) {
    const A = X(f.a),
      B = X(f.b);
    if (!A || !CH[f.c] || (f.b ? !B : !f.w)) continue;
    const q = f.q;
    bound.push({
      ch: f.c,
      l: {},
      type: f.t,
      A,
      B,
      w: f.w ? new CANNON.Vec3(...f.w) : null,
      len: f.d,
      rel: q ? { p: new CANNON.Vec3(q[0], q[1], q[2]), q: new CANNON.Quaternion(q[3], q[4], q[5], q[6]) } : null,
    });
  }
  renderRemote();
}

// «Гра разом»: власний сервер кімнат (net.js) або кімната Claude (claude.use("room")).
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { place } from '../entities/catalog.js';
import { ents, hist, mesh, removeEnt } from '../entities/core.js';
import { PAL, applyPaint, setFrozen } from '../entities/modifiers.js';
import { explode, nukeFX } from '../game/explosions.js';
import { clearAll } from '../game/saves.js';
import { walk } from '../game/walk.js';
import { endMission, mission } from '../missions/missions.js';
import { MT, std } from '../render/materials.js';
import { cam, scene } from '../render/renderer.js';
import { dropGrab } from '../tools/grab.js';
import { exitCtl } from '../vehicles/control.js';
import { chatLine, initChat, openChat } from './chat.js';
import { openRoom } from './net.js';

export const MP = {
  room: null,
  on: false,
  me: null,
  nick: '',
  col: '#ff7a1a',
  seq: 0,
  byMid: new Map(),
  av: new Map(),
  sendT: 0,
  fullT: 0,
  presT: 0,
  applying: false,
  net: false, // кімната на власному сервері
  code: '',
  invite: '',
  busy: '',
};

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((n) => ABC[n % ABC.length]).join('');

const MPC = ['#ff7a1a', '#2f8fff', '#34c759', '#e8483b', '#b05be0', '#f4c430'];

export const r2 = (n) => Math.round(n * 100) / 100;

const r3 = (n) => Math.round(n * 1000) / 1000;

const fin = (n) => typeof n === 'number' && isFinite(n);

function mpParts(e) {
  return e.parts.map((p) => {
    const b = p.body;
    return [
      r2(b.position.x),
      r2(b.position.y),
      r2(b.position.z),
      r3(b.quaternion.x),
      r3(b.quaternion.y),
      r3(b.quaternion.z),
      r3(b.quaternion.w),
      p.frozen ? 1 : 0,
    ];
  });
}

function mpEnc(e) {
  return [e.mid, e.sid, e.paint || 0, mpParts(e)];
}

function mpChunks(items) {
  const out = [];
  let cur = [],
    len = 2;
  for (const it of items) {
    const l = JSON.stringify(it).length + 1;
    if (len + l > 3400 && cur.length) {
      out.push(cur);
      cur = [];
      len = 2;
    }
    cur.push(it);
    len += l;
  }
  if (cur.length) out.push(cur);
  return out;
}

export function mpEmit(t, d) {
  if (MP.room && MP.on) MP.room.emit(t, d).catch(() => {});
}

export function mpPlayers() {
  return MP.room ? MP.room.peers().filter((p) => p.presence && p.presence.mp) : [];
}

function mpName(peer) {
  const pr = MP.room && MP.room.peers().find((p) => p.peer === peer),
    n = pr && pr.presence && pr.presence.n;
  return typeof n === 'string' && n.trim() ? n.slice(0, 20) : 'Гравець';
}

function makeRemote(e) {
  e.remote = true;
  for (const p of e.parts) {
    if (p.ot == null) p.ot = p.body.type;
    p.body.type = CANNON.Body.KINEMATIC;
    p.body.velocity.set(0, 0, 0);
    p.body.angularVelocity.set(0, 0, 0);
  }
  if (S.ctl === e) exitCtl();
  if (S.grab && S.grab.ent === e) dropGrab();
}

function makeLocal(e) {
  e.remote = false;
  for (const p of e.parts) {
    const b = p.body;
    b.type = p.frozen
      ? CANNON.Body.STATIC
      : p.mass > 0
        ? CANNON.Body.DYNAMIC
        : p.ot != null
          ? p.ot
          : CANNON.Body.STATIC;
    b.updateMassProperties();
    b.wakeUp();
    p.tgt = null;
  }
}

export function mpClaim(e) {
  if (!MP.on || !e || !e.mid || e.own === MP.me || e.dead) return;
  e.own = MP.me;
  makeLocal(e);
  mpEmit('own', { id: e.mid });
}

function mpValid(ps) {
  return (
    Array.isArray(ps) &&
    ps.length <= 12 &&
    ps.every((q) => Array.isArray(q) && q.length >= 7 && q.slice(0, 7).every(fin))
  );
}

function mpApply(e, ps, snap) {
  ps.forEach((q, i) => {
    const p = e.parts[i];
    if (!p) return;
    if (!!q[7] !== p.frozen) setFrozen(p, !!q[7], e.block);
    p.tgt = q;
    if (snap) {
      p.body.position.set(q[0], q[1], q[2]);
      p.body.quaternion.set(q[3], q[4], q[5], q[6]);
      p.mesh.position.copy(p.body.position);
      p.mesh.quaternion.copy(p.body.quaternion);
    }
  });
}

function mpCreate(it, owner) {
  if (
    !Array.isArray(it) ||
    typeof it[0] !== 'string' ||
    it[0].length > 60 ||
    typeof it[1] !== 'string' ||
    MP.byMid.has(it[0]) ||
    !mpValid(it[3])
  )
    return;
  if (ents.length >= 200) return;
  MP.applying = true;
  let e = null;
  try {
    e = place(it[1], new CANNON.Vec3(0, 0, 0));
  } catch (err) {}
  MP.applying = false;
  if (!e || !e.parts) return;
  const hi = hist.indexOf(e);
  if (hi >= 0) hist.splice(hi, 1);
  e.mid = it[0];
  e.own = owner;
  MP.byMid.set(e.mid, e);
  mpApply(e, it[3], true);
  if (Number.isInteger(it[2]) && it[2] > 0 && it[2] < PAL.length) {
    e.paint = it[2];
    applyPaint(e);
  }
  makeRemote(e);
}

// Дає номери ще не спільним предметам і повертає їх.
function mpShare() {
  const fresh = ents.filter((e) => e.sid && !e.mid && !e.ms && !e.dead);
  for (const e of fresh) {
    e.mid = MP.me + '.' + ++MP.seq;
    e.own = MP.me;
    MP.byMid.set(e.mid, e);
  }
  return fresh;
}

function mpOn(t, d, msg) {
  if (!d || typeof d !== 'object') return;
  if (t === 'ents') {
    if (Array.isArray(d.e)) for (const it of d.e) mpCreate(it, msg.peer);
  } else if (t === 'st') {
    if (!Array.isArray(d.s)) return;
    for (const it of d.s) {
      if (!Array.isArray(it)) continue;
      const e = MP.byMid.get(it[0]);
      if (!e || e.dead || e.own !== msg.peer) continue;
      if (mpValid(it[2])) mpApply(e, it[2], false);
      if (Number.isInteger(it[1]) && it[1] !== (e.paint || 0) && it[1] >= 0 && it[1] < PAL.length) {
        e.paint = it[1];
        applyPaint(e);
      }
    }
  } else if (t === 'own') {
    const e = MP.byMid.get(d.id);
    if (e && !e.dead) {
      e.own = msg.peer;
      makeRemote(e);
    }
  } else if (t === 'del') {
    const e = MP.byMid.get(d.id);
    if (e && !e.dead) {
      MP.applying = true;
      removeEnt(e);
      MP.applying = false;
    }
  } else if (t === 'boom') {
    if (Array.isArray(d.p) && d.p.length === 3 && d.p.every(fin) && fin(d.w)) {
      const c = new CANNON.Vec3(d.p[0], d.p[1], d.p[2]),
        w = Math.min(4, Math.max(0.1, d.w));
      MP.applying = true;
      explode(c, w);
      if (w > 3) nukeFX(c);
      MP.applying = false;
    }
  } else if (t === 'hello') {
    // Згорнута вкладка не малює кадрів, тож номери могли ще не з'явитися.
    mpShare();
    const items = ents.filter((e) => e.mid && e.own === MP.me && !e.dead).map(mpEnc);
    for (const c of mpChunks(items)) mpEmit('ents', { e: c });
  } else if (t === 'chat') {
    if (typeof d.t === 'string' && d.t.trim()) {
      const p = MP.room.peers().find((q) => q.peer === msg.peer);
      chatLine(mpName(msg.peer) + ': ' + d.t.slice(0, 140), p && p.presence.c);
    }
  }
}

function mpAdopt(gone) {
  const live = mpPlayers()
    .filter((p) => p.peer !== gone)
    .map((p) => p.peer)
    .sort();
  if (live[0] !== MP.me) return;
  for (const e of ents)
    if (e.own === gone) {
      e.own = MP.me;
      makeLocal(e);
      mpEmit('own', { id: e.mid });
    }
}

function mpPos() {
  if (walk) {
    const q = walk.b.position;
    return [r2(q.x), r2(q.y - 0.4), r2(q.z), r2(S.yaw)];
  }
  if (S.ctl) {
    const q = S.ctl.parts[0].body.position;
    return [r2(q.x), r2(q.y), r2(q.z), r2(S.yaw)];
  }
  return [r2(cam.position.x), r2(cam.position.y - 1.65), r2(cam.position.z), r2(S.yaw)];
}

function mkAvatar(col, nick) {
  const g = new THREE.Group();
  const m = std({ color: col });
  const bd = mesh(new THREE.BoxGeometry(0.55, 0.75, 0.32), m);
  bd.position.y = 1.05;
  g.add(bd);
  const hd = mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), [
    MT.skin,
    MT.skin,
    MT.hair,
    MT.skin,
    MT.skin,
    MT.face,
  ]);
  hd.position.y = 1.66;
  g.add(hd);
  for (const x of [-0.14, 0.14]) {
    const l = mesh(new THREE.BoxGeometry(0.2, 0.7, 0.24), MT.jeans);
    l.position.set(x, 0.35, 0);
    g.add(l);
  }
  for (const x of [-0.37, 0.37]) {
    const a = mesh(new THREE.BoxGeometry(0.16, 0.7, 0.2), m);
    a.position.set(x, 1.05, 0);
    g.add(a);
  }
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const t = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  sp.scale.set(1.8, 0.45, 1);
  sp.position.y = 2.25;
  g.add(sp);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  scene.add(g);
  const a = { g, m, c, t, nick: null, col: null };
  mpLabel(a, nick, col);
  return a;
}

function mpLabel(a, nick, col) {
  if (a.nick === nick && a.col === col) return;
  a.nick = nick;
  a.col = col;
  a.m.color.set(col);
  const g = a.c.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.fillStyle = 'rgba(16,20,26,.78)';
  g.fillRect(8, 8, 240, 48);
  g.fillStyle = col;
  g.fillRect(8, 8, 8, 48);
  g.fillStyle = '#fff';
  g.font = '600 28px Rubik,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(nick, 132, 33, 220);
  a.t.needsUpdate = true;
}

function mpAvatars(dt) {
  const seen = new Set();
  for (const pr of MP.room.peers()) {
    if (pr.isMe && pr.sameTab) continue;
    const st = pr.presence || {};
    if (!st.mp || !Array.isArray(st.p) || st.p.length < 4 || !st.p.slice(0, 4).every(fin)) continue;
    seen.add(pr.peer);
    let a = MP.av.get(pr.peer);
    const col = /^#[0-9a-f]{6}$/i.test(st.c) ? st.c : '#888888',
      nick = typeof st.n === 'string' && st.n.trim() ? st.n.slice(0, 20) : 'Гравець';
    if (!a) {
      a = mkAvatar(col, nick);
      a.g.position.set(st.p[0], st.p[1], st.p[2]);
      MP.av.set(pr.peer, a);
    }
    mpLabel(a, nick, col);
    a.g.visible = !st.v;
    a.g.position.lerp(new THREE.Vector3(st.p[0], st.p[1], st.p[2]), Math.min(1, dt * 10));
    let dy = st.p[3] - a.g.rotation.y;
    dy = ((((dy + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    a.g.rotation.y += dy * Math.min(1, dt * 10);
  }
  for (const [k, a] of MP.av)
    if (!seen.has(k)) {
      scene.remove(a.g);
      MP.av.delete(k);
    }
}

function mpFollow(dt) {
  for (const e of ents) {
    if (!e.remote) continue;
    for (const p of e.parts) {
      const b = p.body,
        q = p.tgt;
      b.type = CANNON.Body.KINEMATIC;
      if (!q) {
        b.velocity.set(0, 0, 0);
        continue;
      }
      const dx = q[0] - b.position.x,
        dy = q[1] - b.position.y,
        dz = q[2] - b.position.z;
      if (dx * dx + dy * dy + dz * dz > 25) {
        b.position.set(q[0], q[1], q[2]);
        b.velocity.set(0, 0, 0);
      } else {
        b.velocity.set(dx * 10, dy * 10, dz * 10);
        b.wakeUp();
      }
      const cq = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).slerp(
        new THREE.Quaternion(q[3], q[4], q[5], q[6]).normalize(),
        Math.min(1, dt * 12),
      );
      b.quaternion.set(cq.x, cq.y, cq.z, cq.w);
      b.angularVelocity.set(0, 0, 0);
    }
  }
}

export function mpTick(dt, pdt) {
  mpFollow(pdt);
  mpAvatars(dt);
  MP.presT -= dt;
  if (MP.presT <= 0) {
    MP.presT = 0.1;
    MP.room.presence({ mp: 1, n: MP.nick, c: MP.col, p: mpPos(), v: S.ctl ? 1 : 0 }).catch(() => {});
  }
  MP.sendT -= dt;
  if (MP.sendT > 0) return;
  MP.sendT = 0.15;
  for (const c of mpChunks(mpShare().map(mpEnc))) mpEmit('ents', { e: c });
  MP.fullT -= 0.15;
  const full = MP.fullT <= 0;
  if (full) MP.fullT = 3;
  const items = [];
  for (const e of ents) {
    if (!e.mid || e.own !== MP.me || e.dead) continue;
    if (
      !full &&
      !e.parts.some((p) => p.body.type !== CANNON.Body.STATIC && p.body.sleepState !== CANNON.Body.SLEEPING)
    )
      continue;
    items.push([e.mid, e.paint || 0, mpParts(e)]);
  }
  for (const c of mpChunks(items)) mpEmit('st', { s: c });
}

function saveNick() {
  const nk = ($('#mpNick').value || '').trim().slice(0, 20);
  if (!nk) {
    toast('Введи свій нікнейм');
    return false;
  }
  MP.nick = nk;
  try {
    localStorage.setItem('pis_mp', JSON.stringify({ nick: MP.nick, col: MP.col }));
  } catch (e) {}
  return true;
}

function bindRoom(r) {
  MP.room = r;
  for (const t of ['ents', 'st', 'own', 'del', 'boom', 'hello', 'chat'])
    r.on(t, (msg) => {
      if (!MP.on || (msg.isMe && msg.sameTab)) return;
      try {
        mpOn(t, msg.data, msg);
      } catch (err) {}
    });
  r.onPeers((ch) => {
    if (!MP.on) return;
    for (const pr of ch.left) mpAdopt(pr.peer);
    if (MP.net) {
      for (const pr of ch.joined) chatLine(mpName(pr.peer) + ' тепер у грі', pr.presence.c);
      for (const pr of ch.left) if (pr.presence.mp) chatLine(String(pr.presence.n).slice(0, 20) + ' більше не в грі', pr.presence.c);
    }
    if ($('#menuSheet').classList.contains('on')) mpRenderList();
  });
}

const busy = (t) => {
  MP.busy = t;
  if ($('#menuSheet').classList.contains('on')) mpRenderBox();
};

// Вхід у кімнату на власному сервері.
async function mpJoin(code, create) {
  busy('З’єднуюсь…');
  try {
    const r = await openRoom(code, create, {
      onSlow: () => busy('Сервер прокидається. Це може тривати до хвилини…'),
      onLost: () => mpLost(code),
    });
    MP.net = true;
    MP.code = code;
    bindRoom(r);
    MP.busy = '';
    await mpStart();
    return true;
  } catch (e) {
    busy('');
    toast(e.message);
    return false;
  }
}

// Зв'язок обірвався: світ лишається, пробуємо повернутися в ту саму кімнату.
async function mpLost(code) {
  mpDisconnect();
  toast('Зв’язок утрачено. Під’єднуюсь знову…');
  for (const s of [1, 3, 8]) {
    await new Promise((ok) => setTimeout(ok, s * 1000));
    if (MP.on || MP.busy) return;
    if (await mpJoin(code, true)) return;
  }
}

async function mpConnect() {
  if (saveNick()) await mpStart();
}

async function mpStart() {
  const meP = MP.room.peers().find((p) => p.isMe && p.sameTab);
  if (!meP) {
    toast('Ще з’єднуюсь… спробуй за секунду');
    return;
  }
  MP.me = meP.peer;
  const others = (MP.net ? MP.room.peers() : mpPlayers()).filter((p) => !(p.isMe && p.sameTab));
  MP.on = true;
  MP.sendT = 0.3;
  MP.fullT = 0;
  await MP.room.presence({ mp: 1, n: MP.nick, c: MP.col, p: mpPos(), v: 0 }).catch(() => {});
  if (others.length) {
    if (S.ctl) exitCtl();
    if (mission) endMission(false, true);
    MP.applying = true;
    clearAll();
    MP.applying = false;
    mpEmit('hello', {});
    toast('Підключено! Завантажую світ друзів…');
  } else toast(MP.net ? 'Кімната ' + MP.code + ' готова. Надішли друзям посилання' : 'Ти перший у грі. Друзі, які під’єднаються, побачать твій світ');
  mpRenderBox();
}

function mpDisconnect() {
  if (!MP.on) return;
  MP.on = false;
  if (MP.net) {
    MP.room.close();
    MP.room = null;
    MP.net = false;
    MP.invite = MP.code;
  } else MP.room.presence({ mp: null, n: null, c: null, p: null, v: null }).catch(() => {});
  for (const e of ents) {
    if (e.remote) makeLocal(e);
    e.own = null;
    e.mid = null;
  }
  MP.byMid.clear();
  for (const [, a] of MP.av) scene.remove(a.g);
  MP.av.clear();
  mpRenderBox();
  toast('Від’єднано. Світ залишився в тебе');
}

function mpRenderList() {
  const el = $('#mpList');
  if (!el) return;
  el.innerHTML = '';
  const ps = mpPlayers();
  if (!ps.length) {
    el.textContent = 'Поки нікого.';
    return;
  }
  for (const pr of ps) {
    const d = document.createElement('div');
    const i = document.createElement('i');
    i.style.background = /^#[0-9a-f]{6}$/i.test(pr.presence.c) ? pr.presence.c : '#888';
    d.append(i, document.createTextNode(mpName(pr.peer) + (pr.isMe && pr.sameTab ? ' (ти)' : '')));
    el.append(d);
  }
}

export function mpRenderBox() {
  const el = $('#mpBox');
  if (!el) return;
  el.innerHTML = '';
  const p = document.createElement('p');
  const own = MP.net || !MP.room;
  if (MP.busy) {
    p.textContent = MP.busy;
    el.append(p);
    return;
  }
  p.textContent = MP.on
    ? 'Ти в грі. Друзі бачать тебе й усе, що ти ставиш.'
    : own
      ? 'Створи кімнату й надішли друзям посилання або введи код, який дав друг. У кімнаті до 8 гравців. Коли заходиш до друга, твоя сцена зміниться на його.'
      : 'Запроси друзів: «Поділитися» у Claude → їхня пошта з правом редагувати. Вони відкривають пісочницю зі свого акаунта Claude, вводять нік і тиснуть «Підключитися». За публічним посиланням гра разом не працює.';
  el.append(p);
  if (!MP.on) {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.id = 'mpNick';
    inp.maxLength = 20;
    inp.placeholder = 'Твій нікнейм';
    inp.value = MP.nick;
    el.append(inp);
    const sw = document.createElement('div');
    sw.className = 'sw';
    for (const c of MPC) {
      const b = document.createElement('button');
      b.style.background = c;
      b.className = c === MP.col ? 'on' : '';
      b.setAttribute('aria-label', 'Колір ' + c);
      b.onclick = () => {
        MP.col = c;
        mpRenderBox();
      };
      sw.append(b);
    }
    el.append(sw);
  }
  if (MP.on && MP.net) {
    const c = document.createElement('div');
    c.className = 'row code';
    const b = document.createElement('strong');
    b.textContent = MP.code;
    const cp = document.createElement('button');
    cp.className = 'pill on';
    cp.textContent = 'Скопіювати посилання';
    cp.onclick = () => {
      const u = location.origin + location.pathname + '#room=' + MP.code;
      navigator.clipboard.writeText(u).then(
        () => toast('Посилання скопійовано. Надішли його друзям'),
        () => toast('Код кімнати: ' + MP.code),
      );
    };
    c.append(b, cp);
    el.append(c);
  }
  const list = document.createElement('div');
  list.id = 'mpList';
  if (MP.on || !own) el.append(list);
  const row = document.createElement('div');
  row.className = 'row';
  if (!MP.on && own) {
    const code = document.createElement('input');
    code.type = 'text';
    code.id = 'mpCode';
    code.maxLength = 8;
    code.placeholder = 'Код';
    code.autocomplete = 'off';
    code.value = MP.invite;
    const join = document.createElement('button');
    join.className = 'pill' + (MP.invite ? ' on' : '');
    join.textContent = 'Приєднатися';
    join.onclick = () => {
      const c = code.value.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(c)) toast('Введи код кімнати від друга');
      else if (saveNick()) mpJoin(c, false);
    };
    code.onkeydown = (ev) => {
      if (ev.key === 'Enter') join.click();
    };
    const make = document.createElement('button');
    make.className = 'pill' + (MP.invite ? '' : ' on');
    make.textContent = 'Створити кімнату';
    make.onclick = () => saveNick() && mpJoin(newCode(), true);
    row.append(make, code, join);
    el.append(row);
    return;
  }
  const bt = document.createElement('button');
  bt.className = 'pill on';
  bt.textContent = MP.on ? 'Від’єднатися' : 'Підключитися';
  bt.onclick = () => (MP.on ? mpDisconnect() : mpConnect());
  row.append(bt);
  el.append(row);
  if (MP.on) {
    const r2w = document.createElement('div');
    r2w.className = 'row';
    const ci = document.createElement('input');
    ci.type = 'text';
    ci.maxLength = 140;
    ci.placeholder = 'Повідомлення в чат';
    ci.style.flex = '1';
    ci.style.marginBottom = '0';
    const sb = document.createElement('button');
    sb.className = 'pill';
    sb.textContent = 'Надіслати';
    const send = () => {
      const t = ci.value.trim();
      if (!t) return;
      say(t);
      ci.value = '';
    };
    sb.onclick = send;
    ci.onkeydown = (ev) => {
      if (ev.key === 'Enter') send();
    };
    r2w.append(ci, sb);
    el.append(r2w);
  }
  mpRenderList();
}

const say = (t) => {
  t = t.slice(0, 140);
  mpEmit('chat', { t });
  chatLine('Я: ' + t, MP.col);
};

// Клавіша T.
export function mpChat() {
  if (MP.on) openChat(say);
}

export function init() {
  initChat();
  try {
    const ms = JSON.parse(localStorage.getItem('pis_mp') || '{}');
    MP.nick = typeof ms.nick === 'string' ? ms.nick : '';
    if (/^#[0-9a-f]{6}$/i.test(ms.col)) MP.col = ms.col;
  } catch (e) {}
  (function mpInit() {
    let tries = 0;
    const go = () => {
      if (window.claude && typeof window.claude.use === 'function') {
        window.claude
          .use('room')
          .then((r) => {
            if (!r) return;
            if (MP.on || MP.busy) return;
            bindRoom(r);
            if ($('#menuSheet').classList.contains('on')) mpRenderBox();
          })
          .catch(() => {});
      } else if (++tries < 40) setTimeout(go, 500);
    };
    setTimeout(go, 300);
  })();
  const inv = /^#room=([a-z0-9]{4,8})$/i.exec(location.hash);
  if (inv) {
    MP.invite = inv[1].toUpperCase();
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => $('#bMenu').click(), 0);
  }
}

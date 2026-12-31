// «Гра разом»: власний сервер кімнат (net.js) або кімната Claude (claude.use("room")).
import { canSize, okSize, setSize } from '../game/sandbox.js';
import { flipAll } from '../world/events2.js';
import { floatAll, strike } from '../world/more-events.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { $, toast } from '../core/dom.js';
import { place } from '../entities/catalog.js';
import { LIMITS, ents, hist, mesh, removeEnt } from '../entities/core.js';
import { applyPaint, okPaint, setFrozen } from '../entities/modifiers.js';
import { explode, nukeFX } from '../game/explosions.js';
import { autosave } from '../game/autosave.js';
import { build, clearAll, snapshot } from '../game/saves.js';
import { portalsHello, portalsLeft, portalsOn } from '../game/portals.js';
import { walk } from '../game/walk.js';
import { endMission, mission } from '../missions/missions.js';
import { MT, std } from '../render/materials.js';
import { cam, scene } from '../render/renderer.js';
import { dropGrab } from '../tools/grab.js';
import { exitCtl } from '../vehicles/control.js';
import { shatterEnt } from '../entities/glass.js';
import { popEnt } from '../entities/props.js';
import { blizzard, quake } from '../world/events.js';
import { setSnow } from '../world/snow.js';
import { forestHello, forestOn } from '../world/forest.js';
import { chatLine, initChat, openChat } from './chat.js';
import { openRoom } from './net.js';
import { cluster, syncFrame, syncHello, syncOn, syncStart, syncStop, syncTick } from './sync.js';

const EVENTS = ['ents', 'st', 'own', 'del', 'boom', 'hello', 'chat', 'world', 'link', 'unlink', 'mod', 'ev'];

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
  slowT: 0,
  flow: 0, // скільки символів ще можна віддати на рух предметів
  round: 0, // номер повного знімка: раз на 3 секунди надсилаємо все
  from: 0, // з якого предмета продовжити, коли за раз усі не влізли
  keep: null, // мої предмети на час обриву зв'язку
  frameAt: 0, // коли востаннє малювали кадр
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

const r1 = (n) => Math.round(n * 10) / 10 || 0;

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
      r1(b.velocity.x),
      r1(b.velocity.y),
      r1(b.velocity.z),
    ];
  });
}

function mpEnc(e) {
  const it = [e.mid, e.sid || e.nsid, e.paint || 0, mpParts(e)];
  if (e.scl) it.push(e.scl);
  return it;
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
    MP.flow -= l;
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
    p.tgt = p.tv = null;
  }
  // Дрон і гелікоптер тримають курс у e.yaw: беремо справжній.
  if (e.yaw !== undefined && !e.getYaw) {
    const f = e.parts[0].body.quaternion.vmult(new CANNON.Vec3(0, 0, -1));
    e.yaw = Math.atan2(-f.x, -f.z);
  }
}

// Чи тримає предмет або керує ним інший гравець.
const taken = (e) =>
  MP.room.peers().some((p) => !(p.isMe && p.sameTab) && p.presence && (p.presence.v === e.mid || p.presence.h === e.mid));

// Забирає предмет і все, що до нього жорстко прикріплено. soft — не відбирати в того, хто тримає чи їде.
export function mpClaim(e, soft) {
  if (!MP.on || !e || e.dead) return;
  for (const q of cluster(e)) {
    if (!q.mid || q.own === MP.me || q.dead || ((soft || q !== e) && taken(q))) continue;
    q.own = q.claimBy = MP.me;
    q.claimAt = performance.now();
    makeLocal(q);
    mpEmit('own', { id: q.mid });
  }
}

// Твоє тіло, техніка чи кинутий предмет торкнулися чужого: далі його рух рахуєш ти.
export function mpContacts(contacts) {
  if (!MP.on) return;
  const now = performance.now();
  for (const c of contacts)
    for (const [a, b] of [
      [c.bi, c.bj],
      [c.bj, c.bi],
    ]) {
      const e = b.ent;
      if (!e || !e.remote || e.dead || now - (e.claimAt || 0) < 600) continue;
      const mine = walk && a === walk.b;
      if (!mine && !(a.ent && !a.ent.remote && a.type === CANNON.Body.DYNAMIC)) continue;
      if (!mine && a.ent !== S.ctl && a.velocity.lengthSquared() < 4) continue;
      if (e.parts.some((p) => p.mass > 0 && !p.frozen)) mpClaim(e, true);
    }
}

function mpValid(ps) {
  return (
    Array.isArray(ps) &&
    ps.length <= 16 &&
    ps.every((q) => Array.isArray(q) && q.length >= 7 && q.slice(0, 7).every(fin))
  );
}

function mpApply(e, ps, snap) {
  ps.forEach((q, i) => {
    const p = e.parts[i];
    if (!p) return;
    if (!!q[7] !== p.frozen) setFrozen(p, !!q[7], e.block);
    // Швидкість надсилає власник; для старої версії гри рахуємо її між двома повідомленнями.
    const now = performance.now(),
      dt = (now - (p.tt || 0)) / 1000;
    p.tv = q.length > 10 && q.slice(8, 11).every(fin) ? q.slice(8, 11).map((n) => Math.max(-60, Math.min(60, n))) : p.tgt && dt > 0.04 && dt < 0.4 ? [0, 1, 2].map((k) => (q[k] - p.tgt[k]) / Math.max(dt, 0.12)) : [0, 0, 0];
    p.tt = now;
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
  // Друг може мати більшу межу, ніж я. Показуємо все, що він поставив.
  if (ents.length >= LIMITS[LIMITS.length - 1] + 100) return;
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
  if (canSize(e) && okSize(it[4])) setSize(e, it[4]);
  mpApply(e, it[3], true);
  if (it[2] > 0 && okPaint(it[2])) {
    e.paint = it[2];
    applyPaint(e);
  }
  makeRemote(e);
  if (e.armT) e.armT = 0;
}

// Дає номери ще не спільним предметам і повертає їх.
function mpShare() {
  const fresh = ents.filter((e) => (e.sid || e.nsid) && !e.mid && !e.ms && !e.dead);
  for (const e of fresh) {
    // Після обриву номери лишаються ті самі, щоб друзі впізнали свої предмети.
    e.mid = e.was && !MP.byMid.has(e.was) ? e.was : MP.me + '.' + ++MP.seq;
    e.was = null;
    e.own = MP.me;
    MP.byMid.set(e.mid, e);
  }
  return fresh;
}

const nums3 = (p) => Array.isArray(p) && p.length === 3 && p.every(fin);

function mpOn(t, d, msg) {
  if (!d || typeof d !== 'object') return;
  if (t === 'ents') {
    if (Array.isArray(d.e)) for (const it of d.e) mpCreate(it, msg.peer);
  } else if (t === 'st') {
    if (!Array.isArray(d.s)) return;
    for (const it of d.s) {
      if (!Array.isArray(it)) continue;
      const e = MP.byMid.get(it[0]);
      if (!e || e.dead) continue;
      if (e.own !== msg.peer) {
        // Двоє вважають предмет своїм або власник загубився: на повному знімку домовляємося.
        if (!d.full || performance.now() - (e.claimAt || 0) < 1500) continue;
        if (e.own === MP.me && MP.me < msg.peer) {
          mpEmit('own', { id: e.mid });
          continue;
        }
        e.own = msg.peer;
        makeRemote(e);
      }
      if (e.setAux && Array.isArray(it[3]) && it[3].every(fin)) e.setAux(it[3]);
      if (okSize(it[4]) && it[4] !== (e.scl || 1) && e.parts.length === 1 && !e.glass) setSize(e, it[4]);
      if (mpValid(it[2])) mpApply(e, it[2], false);
      if (it[1] !== (e.paint || 0) && okPaint(it[1])) {
        e.paint = it[1];
        applyPaint(e);
      }
    }
  } else if (t === 'own') {
    const e = MP.byMid.get(d.id);
    if (e && !e.dead) {
      const now = performance.now();
      // Узяли одночасно: у всіх перемагає той самий гравець.
      if (now - (e.claimAt || 0) < 400 && e.claimBy < msg.peer) {
        if (e.own === MP.me) mpEmit('own', { id: e.mid });
        return;
      }
      e.own = e.claimBy = msg.peer;
      e.claimAt = now;
      makeRemote(e);
    }
  } else if (t === 'del') {
    const e = MP.byMid.get(d.id);
    if (e && !e.dead) {
      MP.applying = true;
      if (d.w === 1 && e.glass) shatterEnt(e);
      else if (d.w === 2) popEnt(e);
      else removeEnt(e);
      MP.applying = false;
    }
  } else if (t === 'boom') {
    if (Array.isArray(d.p) && d.p.length === 3 && d.p.every(fin) && fin(d.w)) {
      const c = new CANNON.Vec3(d.p[0], d.p[1], d.p[2]),
        w = Math.min(4, Math.max(0.1, d.w));
      MP.applying = true;
      // Цар-бомбу показує її плагін: такий самий гриб, як у власника.
      if (!(d.w > 4 && window.pisSuperNuke && window.pisSuperNuke(c, d.w))) {
        explode(c, w);
        if (w > 3) nukeFX(c);
      }
      MP.applying = false;
    }
  } else if (t === 'hello') {
    // Згорнута вкладка не малює кадрів, тож номери могли ще не з'явитися.
    mpShare();
    const items = ents.filter((e) => e.mid && e.own === MP.me && !e.dead).map(mpEnc);
    for (const c of mpChunks(items)) mpEmit('ents', { e: c });
    syncHello(mpEmit, MP);
    forestHello(mpEmit);
    portalsHello();
  } else if (t === 'ev') {
    if (d.i === 1) quake();
    if (d.i === 2) forestOn(d);
    if (d.i === 3 && fin(d.a)) setSnow(d.a);
    if (d.i === 4) blizzard();
    if (d.i === 5) portalsOn(d, msg.peer);
    if (d.i === 6 && nums3(d.p)) strike(new CANNON.Vec3(...d.p), false);
    if (d.i === 7) floatAll();
    if (d.i === 8) flipAll();
  } else if (t === 'chat') {
    if (typeof d.t === 'string' && d.t.trim()) {
      const p = MP.room.peers().find((q) => q.peer === msg.peer);
      chatLine(mpName(msg.peer) + ': ' + d.t.slice(0, 140), p && p.presence.c);
    }
  } else syncOn(t, d, msg.peer, mpName(msg.peer), MP);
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
    const q = walk.b.position,
      v = walk.b.velocity;
    return [r2(q.x), r2(q.y - 0.4), r2(q.z), r2(S.yaw), r1(v.x), r1(v.y), r1(v.z)];
  }
  if (S.ctl) {
    const q = S.ctl.parts[0].body.position;
    return [r2(q.x), r2(q.y), r2(q.z), r2(S.yaw)];
  }
  return [r2(cam.position.x), r2(cam.position.y - 1.65), r2(cam.position.z), r2(S.yaw)];
}

export function mkAvatar(col, nick) {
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
    if (a.last !== st.p) {
      a.last = st.p;
      a.at = performance.now();
    }
    const far = st.p.length > 6 && st.p.slice(4, 7).every(fin) ? Math.min(0.2, (performance.now() - a.at) / 1000 + LAG) : 0,
      to = new THREE.Vector3(st.p[0], st.p[1], st.p[2]);
    if (far) to.add(new THREE.Vector3(st.p[4], 0, st.p[6]).clampLength(0, 30).multiplyScalar(far));
    a.g.position.lerp(to, Math.min(1, dt * 16));
    let dy = st.p[3] - a.g.rotation.y;
    dy = ((((dy + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    a.g.rotation.y += dy * Math.min(1, dt * 16);
  }
  for (const [k, a] of MP.av)
    if (!seen.has(k)) {
      scene.remove(a.g);
      MP.av.delete(k);
    }
}

const LAG = 0.07; // типовий шлях через сервер, с

function mpFollow(dt) {
  const now = performance.now();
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
      const v = p.tv || [0, 0, 0],
        ago = (now - (p.tt || 0)) / 1000,
        // Показуємо, де предмет зараз, а не де він був, коли повідомлення вирушило.
        k = ago < 0.4 ? Math.min(0.25, ago + LAG) : 0,
        ky = v[1] < -1 && q[1] < 1.5 ? 0 : k,
        dx = q[0] + v[0] * k - b.position.x,
        dy = q[1] + v[1] * ky - b.position.y,
        dz = q[2] + v[2] * k - b.position.z,
        far = 5 + Math.hypot(v[0], v[1], v[2]) * 0.3,
        go = k ? 1 : 0;
      if (dx * dx + dy * dy + dz * dz > far * far) {
        b.position.set(q[0], q[1], q[2]);
        b.velocity.set(v[0] * go, v[1] * go, v[2] * go);
      } else {
        b.velocity.set(v[0] * go + dx * 16, v[1] * (ky ? 1 : 0) + dy * 16, v[2] * go + dz * 16);
        b.wakeUp();
      }
      const cq = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).slerp(
        new THREE.Quaternion(q[3], q[4], q[5], q[6]).normalize(),
        Math.min(1, dt * 18),
      );
      b.quaternion.set(cq.x, cq.y, cq.z, cq.w);
      b.angularVelocity.set(0, 0, 0);
    }
  }
}

// Гравці, чиї вкладки зараз малюють кадри. Ті, хто згорнув гру, не можуть рухати предмети.
const awake = () =>
  mpPlayers()
    .filter((p) => !p.presence.z)
    .map((p) => p.peer)
    .sort();

let sent = '';

function sendPresence(idle) {
  const p = {
      mp: 1,
      n: MP.nick,
      c: MP.col,
      p: mpPos(),
      v: S.ctl ? S.ctl.mid || 1 : 0,
      h: S.grab ? S.grab.ent.mid || 0 : 0,
      z: idle ? 1 : 0,
    },
    s = JSON.stringify(p);
  if (s === sent) return;
  sent = s;
  MP.room.presence(p).catch(() => {});
}

// Нові предмети, стан, з'єднання.
function share(step, first) {
  for (const c of mpChunks(mpShare().map(mpEnc))) mpEmit('ents', { e: c });
  syncTick(mpEmit, MP, step, first);
}

export function mpTick(dt, pdt) {
  MP.frameAt = performance.now();
  mpFollow(pdt);
  syncFrame();
  mpAvatars(dt);
  MP.presT -= dt;
  if (MP.presT <= 0) {
    MP.presT = 0.05;
    sendPresence(false);
  }
  MP.sendT -= dt;
  if (MP.sendT > 0) return;
  const step = 0.05;
  MP.sendT = Math.max(0, MP.sendT + step);
  const up = awake(),
    first = up[0] === MP.me;
  // Предмети гравця, який згорнув гру, веде інший, щоб вони не завмирали.
  if (first)
    for (const pr of mpPlayers())
      if (pr.presence.z && pr.peer !== MP.me) for (const e of ents) if (e.own === pr.peer && !e.dead) mpClaim(e);
  share(step, first && MP.room.peers().length > 1);
  MP.fullT -= step;
  MP.slowT -= step;
  const slow = MP.slowT <= 0;
  if (slow) MP.slowT = 0.15;
  if (MP.fullT <= 0) {
    MP.fullT = 3;
    MP.round++;
  }
  MP.flow = Math.min(FLOW / 2, Math.max(-FLOW / 2, MP.flow) + FLOW * step);
  sendMoves(slow);
}

// Скільки символів за секунду йде на рух предметів. Межа сервера вища, решта лишається для іншого.
const FLOW = 180e3;

const isFast = (p) => p.body.velocity.lengthSquared() > 1;

function sendMoves(slow) {
  // Коли летить надто багато уламків, надсилаємо рідше, щоб не забити зв'язок.
  let moving = 0;
  if (!slow) for (const e of ents) if (e.own === MP.me) for (const p of e.parts) if (isFast(p)) moving++;
  const whole = [],
    items = [];
  let left = MP.flow;
  const visit = (e, must) => {
    if (!e.mid || e.own !== MP.me || e.dead) return;
    const full = e.round !== MP.round;
    // Швидкі предмети надсилаємо 20 разів на секунду, повільні — 7, нерухомі — раз на 3 секунди.
    if (!full && !must && !slow && (moving > 80 || !e.parts.some(isFast))) return;
    const it = [e.mid, e.paint || 0, mpParts(e)];
    if (e.aux || e.scl) it.push(e.aux ? e.aux() : 0);
    if (e.scl) it.push(e.scl);
    const key = it.join();
    if (!full && key === e.sentKey) return;
    e.sentKey = key;
    e.round = MP.round;
    left -= key.length + 12 + 2 * e.parts.length;
    (full ? whole : items).push(it);
  };
  // Спершу те, чим гравець керує або що тримає. Решта по колу: чого не встигли, те піде наступного разу.
  if (S.ctl) visit(S.ctl, true);
  if (S.grab) visit(S.grab.ent, true);
  const n = ents.length;
  let k = 0;
  while (k < n && left > 0) visit(ents[(MP.from + k++) % n]);
  MP.from = k < n ? (MP.from + k) % n : 0;
  for (const c of mpChunks(whole)) mpEmit('st', { s: c, full: 1 });
  for (const c of mpChunks(items)) mpEmit('st', { s: c });
}

// Вкладку згорнуто або сховано, кадри не малюються: попереджаємо друзів і далі передаємо нові предмети.
function mpIdle() {
  if (!MP.on || !MP.room || performance.now() - MP.frameAt < 700) return;
  sendPresence(true);
  share(0.3, false);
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
  for (const t of EVENTS)
    r.on(t, (msg) => {
      if (!MP.on || (msg.isMe && msg.sameTab)) return;
      try {
        mpOn(t, msg.data, msg);
      } catch (err) {}
    });
  r.onPeers((ch) => {
    if (!MP.on) return;
    for (const pr of ch.left) {
      mpAdopt(pr.peer);
      portalsLeft(pr.peer);
    }
    if (MP.net) {
      for (const pr of ch.joined) chatLine(mpName(pr.peer) + ' тепер у грі', pr.presence.c, 'join');
      for (const pr of ch.left) if (pr.presence.mp) chatLine(String(pr.presence.n).slice(0, 20) + ' більше не в грі', pr.presence.c, 'leave');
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
    await mpStart(create);
    return true;
  } catch (e) {
    busy('');
    toast(e.message);
    return false;
  }
}

// Зв'язок обірвався: світ лишається, пробуємо повернутися в ту саму кімнату.
async function mpLost(code) {
  MP.keep = MP.keep || { code, sv: snapshot(), ids: ents.filter((e) => e.sid && !e.dead).map((e) => [e.mid, e.own === MP.me]) };
  mpDisconnect();
  toast('Зв’язок утрачено. Під’єднуюсь знову…');
  for (const s of [1, 3, 8]) {
    await new Promise((ok) => setTimeout(ok, s * 1000));
    if (MP.on || MP.busy) break;
    if (await mpJoin(code, true)) return;
  }
  if (!MP.on) MP.keep = null;
}

// Після обриву світ приходить від друзів. Моїх предметів, яких у них немає (старіша версія гри), там бракує: повертаємо.
function mpRevive(keep) {
  if (!MP.on || MP.keep !== keep) return;
  MP.keep = null;
  if (MP.code !== keep.code) return;
  const had = keep.ids.map(([mid]) => MP.byMid.get(mid)),
    used = new Set(had);
  keep.ids.forEach(([mid, mine], i) => {
    if (had[i]) return;
    // Хто повернувся першим, міг дати предметам нові номери. Шукаємо такий самий на тому самому місці.
    const [sid, [q]] = keep.sv.e[i],
      e = q && ents.find((o) => o.sid === sid && !used.has(o) && o.parts[0].body.position.distanceTo(new CANNON.Vec3(q[0], q[1], q[2])) < 1);
    if (e) used.add(e);
    had[i] = e || (mine && mid ? undefined : null);
  });
  const back = [];
  build(keep.sv, had).forEach((e, i) => {
    if (!e || had[i]) return;
    e.mid = keep.ids[i][0];
    e.own = MP.me;
    MP.byMid.set(e.mid, e);
    back.push(e);
  });
  if (!back.length) return;
  for (const c of mpChunks(back.map(mpEnc))) mpEmit('ents', { e: c });
  // У третього гравця могли лишитися копії без власника.
  if (mpPlayers().length > 2) for (const e of back) mpEmit('own', { id: e.mid });
  toast('Повернуто твоїх предметів: ' + back.length);
}

async function mpConnect() {
  if (saveNick()) await mpStart();
}

async function mpStart(own) {
  const meP = MP.room.peers().find((p) => p.isMe && p.sameTab);
  if (!meP) {
    toast('Ще з’єднуюсь… спробуй за секунду');
    return;
  }
  MP.me = meP.peer;
  const others = (MP.net ? MP.room.peers() : mpPlayers()).filter((p) => !(p.isMe && p.sameTab));
  MP.on = true;
  syncStart(!others.length);
  sent = '';
  MP.frameAt = performance.now();
  MP.sendT = 0.3;
  MP.fullT = 0;
  await MP.room.presence({ mp: 1, n: MP.nick, c: MP.col, p: mpPos(), v: 0 }).catch(() => {});
  if (others.length) {
    if (!own && !MP.guest) {
      autosave();
      MP.guest = true;
    }
    if (S.ctl) exitCtl();
    if (mission) endMission(false, true);
    MP.applying = true;
    clearAll();
    MP.applying = false;
    mpEmit('hello', {});
    toast('Підключено! Завантажую світ друзів…');
    const keep = MP.keep;
    if (keep) setTimeout(() => mpRevive(keep), 3000);
  } else MP.keep = null;
  if (!others.length) toast(MP.net ? 'Кімната ' + MP.code + ' готова. Надішли друзям посилання' : 'Ти перший у грі. Друзі, які під’єднаються, побачать твій світ');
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
  } else MP.room.presence({ mp: null, n: null, c: null, p: null, v: null, h: null, z: null }).catch(() => {});
  for (const e of ents) {
    if (e.remote) makeLocal(e);
    e.own = null;
    e.was = e.mid;
    e.mid = null;
  }
  MP.byMid.clear();
  portalsLeft();
  syncStop();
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
  setInterval(mpIdle, 300);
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

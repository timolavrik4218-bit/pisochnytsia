// Інструменти: гак, лінійка, сканер, чарівна паличка, випрямлення, блискавка, розмноження.
import { RUN2 } from './tools2.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { SP, place } from '../entities/catalog.js';
import { cloneEnt } from '../entities/clone.js';
import { ents, hist, maxEnts, removeEnt } from '../entities/core.js';
import { FWC } from '../entities/explosives.js';
import { hookTo } from '../game/moves.js';
import { bump, met } from '../game/progress.js';
import { UP } from '../physics/world.js';
import { puff } from '../render/particles.js';
import { scene } from '../render/renderer.js';
import { TOYS, strike } from '../world/more-events.js';
import { ground } from '../world/terrain.js';

const box = (e) => {
  const b = new THREE.Box3();
  for (const p of e.parts) {
    p.mesh.updateMatrixWorld(true);
    p.mesh.traverse((o) => o.isMesh && o.geometry && o.raycast === THREE.Mesh.prototype.raycast && b.expandByObject(o, false));
  }
  return b;
};

// Розмір разом із тілом: колеса й бампери бувають ширші за вигляд.
const bulk = (e) => {
  const b = box(e);
  for (const p of e.parts) {
    p.body.updateAABB();
    const { lowerBound: l, upperBound: u } = p.body.aabb;
    b.expandByPoint(new THREE.Vector3(l.x, l.y, l.z)).expandByPoint(new THREE.Vector3(u.x, u.y, u.z));
  }
  return b;
};

const none = () => toast('Тут немає предмета');

/* Лінійка */

let from = null,
  mark = null;

const m2 = (n) => n.toFixed(n < 10 ? 2 : 1).replace('.', ',') + ' м';

function label(t) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 40px Rubik,sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#000b';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#ffd08a';
  g.fillText(t, 128, 46);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.renderOrder = 20;
  return s;
}

function clearMark() {
  if (!mark) return;
  scene.remove(mark);
  mark.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    }
  });
  mark = null;
}

const dot = (p) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff7a1a, depthTest: false, transparent: true }));
  m.position.copy(p);
  m.renderOrder = 19;
  return m;
};

function ruler(h) {
  if (!h.point) {
    clearMark();
    from = null;
    toast('Лінійку прибрано');
    return;
  }
  snd('link', { vol: 0.4 });
  if (!from) {
    clearMark();
    from = h.point.clone();
    mark = new THREE.Group();
    mark.add(dot(from));
    scene.add(mark);
    toast('Перша точка є. Торкнись другої');
    return;
  }
  const a = from,
    b = h.point,
    d = a.distanceTo(b),
    l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xffd08a, depthTest: false, transparent: true })),
    s = label(m2(d)),
    k = Math.max(0.6, Math.min(8, h.distance * 0.14));
  l.renderOrder = 19;
  s.scale.set(k * 1.6, k * 0.4, 1);
  s.position.lerpVectors(a, b, 0.5).y += k * 0.3;
  mark.add(dot(b), l, s);
  from = null;
  toast(`Відстань ${m2(d)} · по горизонталі ${m2(Math.hypot(a.x - b.x, a.z - b.z))} · висота ${m2(Math.abs(a.y - b.y))}`);
}

/* Сканер */

let seen = null,
  seenT = 0;

export function scanTick(dt) {
  if (!seen) return;
  seenT -= dt;
  if (seenT > 0) return;
  seenT = 0.2;
  const el = $('#scan');
  if (seen.dead) {
    seen = null;
    el.hidden = true;
    return;
  }
  const e = seen,
    b = e.parts[0].body,
    v = b.velocity.length(),
    m = e.parts.reduce((n, p) => n + (p.mass > 0 ? p.mass : 0), 0),
    s = box(e).getSize(new THREE.Vector3()),
    st = [];
  if (e.fire > 0) st.push('горить');
  if (e.burnt) st.push('обгорів');
  if (e.nograv) st.push('невагомий');
  if (e.parts.some((p) => p.frozen)) st.push('закріплений');
  if (e.on === true) st.push('увімкнено');
  if (e.on === false) st.push('вимкнено');
  if (e.remote) st.push('рухає друг');
  if (e.info && e.info()) st.push(e.info());
  const n1 = (n) => n.toFixed(1).replace('.', ',');
  el.innerHTML = '';
  for (const [k, t] of [
    ['', e.kind],
    ['Маса', m ? (m < 1000 ? Math.round(m * 10) / 10 + ' кг' : n1(m / 1000) + ' т').replace('.', ',') : 'нерухомий'],
    ['Розмір', [s.x, s.y, s.z].map(n1).join(' × ') + ' м'],
    ['Швидкість', n1(v * 3.6) + ' км/год'],
    ['Висота', n1(Math.max(0, b.position.y - ground(b.position.x, b.position.z))) + ' м'],
    ['Енергія', m ? Math.round((m * v * v) / 2) + ' Дж' : '—'],
    ['Стан', st.join(', ') || 'звичайний'],
  ]) {
    const r = document.createElement('div');
    if (k) {
      const i = document.createElement('i');
      i.textContent = k;
      r.append(i);
    }
    r.append(document.createTextNode(t));
    el.append(r);
  }
  el.hidden = false;
}

function scan(h) {
  seen = h.ent || null;
  seenT = 0;
  if (!seen) $('#scan').hidden = true;
  snd(seen ? 'link' : 'close', { vol: 0.5, rate: 1.4 });
  if (!seen) toast('Сканер вимкнено');
}

/* Чарівна паличка */

function wand(h) {
  const e = h.ent;
  if (!e) return none();
  if (S.ctl === e) return;
  const q = e.parts[0].body.position.clone(),
    low = box(e).min.y,
    ids = TOYS.filter((id) => id !== e.sid),
    v = e.parts[0].body.velocity.clone();
  e.quiet = true;
  removeEnt(e);
  const n = place(ids[(Math.random() * ids.length) | 0], new CANNON.Vec3(q.x, Number.isFinite(low) ? low + 0.02 : q.y, q.z));
  for (let i = 0; i < 26; i++) puff(q.x, q.y, q.z, FWC[i % FWC.length], 0.1, 0.8, 1 + Math.random() * 3, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
  snd('warp', { at: q, vol: 0.8, rate: 1.3 });
  if (!n || !n.parts) return;
  for (const p of n.parts) if (p.mass > 0) p.body.velocity.copy(v);
  bump('wand');
  met(n.kind);
  toast(e.kind + ' → ' + n.kind);
}

/* Випрямлення */

function upright(h) {
  const e = h.ent;
  if (!e) return none();
  const b0 = e.parts[0].body;
  if (e.parts.every((p) => p.mass <= 0 || p.frozen)) return toast('Цей предмет закріплений');
  const f = b0.quaternion.vmult(new CANNON.Vec3(0, 0, -1)),
    r = b0.quaternion.vmult(new CANNON.Vec3(1, 0, 0)),
    yaw = Math.hypot(f.x, f.z) > 0.3 ? Math.atan2(-f.x, -f.z) : Math.atan2(-r.z, r.x),
    want = new CANNON.Quaternion();
  want.setFromAxisAngle(UP, yaw);
  const turn = want.mult(b0.quaternion.inverse()),
    c = b0.position.clone(),
    low = box(e).min.y;
  for (const p of e.parts) {
    const b = p.body,
      o = turn.vmult(b.position.vsub(c));
    b.position.set(c.x + o.x, c.y + o.y, c.z + o.z);
    b.quaternion.copy(turn.mult(b.quaternion));
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    p.mesh.position.copy(b.position);
    p.mesh.quaternion.copy(b.quaternion);
  }
  // Ставимо низом туди, де низ і був, але не під землю.
  const up = Math.max(low, ground(c.x, c.z)) + 0.05 - box(e).min.y;
  for (const p of e.parts) {
    p.body.position.y += up;
    p.body.previousPosition.copy(p.body.position);
    p.body.interpolatedPosition.copy(p.body.position);
    p.body.wakeUp();
  }
  snd('copy', { vol: 0.5, rate: 0.8 });
  toast(e.kind + ' стоїть рівно');
}

/* Розмноження */

function multiply(h) {
  const e = h.ent;
  if (!e) return none();
  if (!e.sid || e.sid === 'balloon' || e.ctlr === undefined && !SP.some((d) => d.id === e.sid)) return toast('Цей предмет не копіюється');
  const s = bulk(e).getSize(new THREE.Vector3()),
    rx = Math.cos(S.yaw),
    rz = -Math.sin(S.yaw),
    w = Math.abs(rx) * s.x + Math.abs(rz) * s.z + 0.12,
    c = e.parts[0].body.position;
  S.curGrp = ++S.grpN;
  let n = 0;
  for (let i = 1; i <= 5 && ents.length < maxEnts(); i++) {
    const dx = rx * w * i,
      dz = rz * w * i;
    if (cloneEnt(e, dx, ground(c.x + dx, c.z + dz) - ground(c.x, c.z) + 0.02, dz)) n++;
  }
  S.curGrp = 0;
  snd('copy', { vol: 0.6 });
  toast(n ? e.kind + ': ще ' + n + '. «Скасувати» прибере всі разом' : 'Забагато предметів');
}

function lightning(h) {
  if (!h.point) return toast('Наведи на землю або предмет');
  strike(new CANNON.Vec3(h.point.x, h.point.y, h.point.z), true);
}

const RUN = { hook: hookTo, ruler, scan, wand, upright, bolt: lightning, multi: multiply, ...RUN2 };

export const isMore = (id) => id in RUN;

export const runMore = (id, h) => RUN[id](h);

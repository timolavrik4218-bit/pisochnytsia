// Знімок сцени, відновлення, код сцени.
import { canSize, setSize } from './sandbox.js';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { place } from '../entities/catalog.js';
import { ents, hist, removeEnt } from '../entities/core.js';
import { addThr, applyPaint, setFrozen } from '../entities/modifiers.js';
import { addLink, links, mkAnchor, mkClamp, mkHinge, mkSpring, removeLink } from '../physics/links.js';
import { cam } from '../render/renderer.js';
import { CH, bindLink, packRemote, unpackRemote } from '../tools/remote.js';
import { closePortals } from './portals.js';
import { exitCtl } from '../vehicles/control.js';
import { goneList, regrowForest, restoreForest } from '../world/forest.js';
import { gravG, setGrav, setGravG } from '../world/gravity.js';
import { loadMarks, setSnow, snowAmount, snowMarks } from '../world/snow.js';
import { ground } from '../world/terrain.js';

export function clearAll() {
  closePortals();
  for (const e of ents.slice()) removeEnt(e);
  for (const l of links.slice()) removeLink(l);
  hist.length = 0;
  regrowForest();
}

// tracks — зі стежками й льодом: для коду сцени вони завеликі.
export function snapshot(tracks) {
  const list = ents.filter((e) => e.sid && !e.dead),
    ix = (e) => list.indexOf(e),
    r = (n) => Math.round(n * 1000) / 1000;
  return {
    t: Date.now(),
    cam: [cam.position.x, cam.position.y, cam.position.z, S.yaw, S.pitch].map(r),
    gg: gravG,
    hl: 1,
    sn: r(snowAmount()),
    ...(tracks ? { sm: snowMarks(), ct: S.ctl ? ix(S.ctl) : undefined } : {}),
    tr: goneList(),
    ch: 1, // збережено вже з чанками
    e: list.map((e) => [
      e.sid,
      e.parts.map((p) => {
        const b = p.body;
        return [
          b.position.x,
          b.position.y,
          b.position.z,
          b.quaternion.x,
          b.quaternion.y,
          b.quaternion.z,
          b.quaternion.w,
        ]
          .map(r)
          .concat(p.frozen ? 1 : 0);
      }),
      e.on === false ? 0 : 1,
      e.paint || 0,
      e.parts.flatMap((p, i) =>
        (p.thr || []).map((t) => [i, t.lp.x, t.lp.y, t.lp.z, t.ld.x, t.ld.y, t.ld.z].map(r)),
      ),
      ...(e.keep || e.scl ? [e.keep ? e.aux() : 0] : []),
      ...(e.scl ? [e.scl] : []),
    ]),
    l: links
      .map((l) => ({
        t: l.type,
        a: [ix(l.A.ent), l.A.part],
        b: l.B ? [ix(l.B.ent), l.B.part] : null,
        w: l.anchor ? [l.anchor.position.x, l.anchor.position.y, l.anchor.position.z].map(r) : null,
        d: r(l.c.distance || l.c.restLength || 0),
        h: l.h || undefined,
        c: l.ch,
      }))
      .filter((l) => l.a[0] >= 0 && (!l.b || l.b[0] >= 0)),
    rc: packRemote(ix, r),
  };
}

// Збереження з часів рівної землі: піднімаємо предмети на пагорби. Сусідні й зв'язані рухаються разом,
// щоб споруди не розсипалися.
function raise(sv) {
  const list = (sv.e || []).map(([, parts], i) => ({ i, q: parts[0], up: parts[0] ? ground(parts[0][0], parts[0][2]) : 0 }));
  if (!list.some((o) => o.up > 0)) return sv;
  const root = list.map((_, i) => i),
    find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const a of list) for (const b of list) if (a.i < b.i && a.q && b.q && Math.hypot(a.q[0] - b.q[0], a.q[2] - b.q[2]) < 3) root[find(a.i)] = find(b.i);
  for (const l of sv.l || []) if (l.b) root[find(l.a[0])] = find(l.b[0]);
  const top = [];
  for (const o of list) top[find(o.i)] = Math.max(top[find(o.i)] || 0, o.up);
  const lift = (i) => top[find(i)] || 0,
    up = (q, d) => q.map((v, k) => (k === 1 ? v + d : v));
  return {
    ...sv,
    cam: sv.cam && up(sv.cam, ground(sv.cam[0], sv.cam[2])),
    e: (sv.e || []).map(([id, parts, ...rest], i) => [id, parts.map((q) => up(q, lift(i))), ...rest]),
    l: (sv.l || []).map((l) => (l.w ? { ...l, w: up(l.w, lift(l.a[0])) } : l)),
  };
}

export function restore(sv) {
  if (!sv.hl) sv = raise(sv);
  if (S.ctl) exitCtl();
  clearAll();
  if (sv.cam) {
    cam.position.set(sv.cam[0], sv.cam[1], sv.cam[2]);
    S.yaw = sv.cam[3];
    S.pitch = sv.cam[4];
  }
  if (sv.gg != null) setGravG(sv.gg);
  else if (sv.g != null) setGrav(sv.g);
  const made = build(sv);
  unpackRemote(sv.rc, made);
  restoreForest(sv.tr, sv.ch);
  if (sv.sn != null) setSnow(sv.sn);
  try {
    loadMarks(sv.sm);
  } catch (e) {}
  hist.length = 0;
  return made;
}

// Ставить предмети й з'єднання зі знімка. had[i] — предмет, який уже є у світі; null — не ставити; undefined — поставити.
export function build(sv, had = []) {
  const made = (sv.e || []).map(([id, parts, on, paint, thr, aux, scl], i) => {
    if (had[i] !== undefined) return had[i];
    const e = place(id, new CANNON.Vec3(0, 0, 0));
    if (!e || !e.parts) return null;
    if (aux && e.setAux) e.setAux(aux);
    if (scl && canSize(e)) setSize(e, scl);
    // Прилад лишається вимкненим чи ввімкненим, як його зберегли.
    if (typeof e.on === 'boolean' && e.saveOn) e.on = on !== 0;
    e.parts.forEach((p, i) => {
      const q = parts[i];
      if (!q) return;
      const b = p.body;
      b.position.set(q[0], q[1], q[2]);
      b.quaternion.set(q[3], q[4], q[5], q[6]);
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      p.mesh.position.copy(b.position);
      p.mesh.quaternion.copy(b.quaternion);
      if (!!q[7] !== p.frozen) setFrozen(p, !!q[7], e.block);
    });
    if (e.kind === 'Дрон') {
      const f = e.parts[0].body.quaternion.vmult(new CANNON.Vec3(0, 0, -1));
      e.yaw = Math.atan2(-f.x, -f.z);
      if (on === 0) e.on = false;
    }
    if (paint) {
      e.paint = paint;
      applyPaint(e);
    }
    for (const t of thr || []) addThr(e, t[0], { x: t[1], y: t[2], z: t[3] }, { x: t[4], y: t[5], z: t[6] });
    return e;
  });
  for (const l of sv.l || []) {
    const A = made[l.a[0]],
      B = l.b ? made[l.b[0]] : null;
    if (!A || (l.b && !B)) continue;
    // Обидва предмети вже були у світі, отже, і з'єднання теж.
    if (had[l.a[0]] && (!l.b || had[l.b[0]])) continue;
    const ba = A.parts[l.a[1]].body;
    let bb,
      anchor = null;
    if (B) bb = B.parts[l.b[1]].body;
    else {
      anchor = mkAnchor(l.w);
      bb = anchor;
    }
    if ((l.t === 'axle' && (!l.h || !B)) || (l.t === 'clamp' && !B)) continue;
    const c =
      l.t === 'weld'
        ? new CANNON.LockConstraint(ba, bb)
        : l.t === 'clamp'
          ? mkClamp(ba, bb)
          : l.t === 'axle'
          ? mkHinge(ba, bb, l.h)
          : l.t === 'spring'
            ? mkSpring(ba, bb, l.d || ba.position.distanceTo(bb.position))
            : new CANNON.DistanceConstraint(ba, bb, l.d || ba.position.distanceTo(bb.position));
    const L = addLink(l.t, { ent: A, part: l.a[1] }, B ? { ent: B, part: l.b[1] } : null, c, anchor);
    if (l.h) L.h = l.h;
    if (CH[l.c]) bindLink(L, l.c);
  }
  return made;
}

export function readSave(i) {
  try {
    return JSON.parse(localStorage.getItem('pis_save_' + i) || 'null');
  } catch (e) {
    return null;
  }
}

export const enc = (o) => 'PIS1:' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));

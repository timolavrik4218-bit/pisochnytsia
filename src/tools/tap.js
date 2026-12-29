// Дія від дотику: спавн предметів та інструменти.
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { beep1 } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { hitAt } from '../core/raycast.js';
import { makeBlock } from '../entities/blocks.js';
import { place, sit } from '../entities/catalog.js';
import { V, ents, removeEnt } from '../entities/core.js';
import { grenade, rocket } from '../entities/explosives.js';
import { addThr, applyPaint, setFire, setFrozen } from '../entities/modifiers.js';
import { walk } from '../game/walk.js';
import { mpClaim } from '../multiplayer/room.js';
import { addLink, makeJoin } from '../physics/links.js';
import { api } from '../plugins/api.js';
import { MT } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { cam } from '../render/renderer.js';
import { snowball } from '../entities/winter.js';
import { bmat, nextPaint } from '../ui/build-bar.js';
import { cur } from '../ui/hotbar.js';
import { findE } from '../ui/icons.js';
import { topple } from '../entities/plants.js';
import { awaken, nudge } from '../world/forest.js';
import { shove } from '../world/snow-fly.js';
import { snowRay } from '../world/snow.js';
import { ground } from '../world/terrain.js';
import { bindTap, makeClamp } from './remote.js';
import { makeAxle, tryRig } from '../vehicles/rig.js';

function spawn(d, x, y) {
  if (ents.length >= 160) {
    toast('Забагато предметів. Прибери щось.');
    return;
  }
  const h = hitAt(x, y);
  let p;
  if (h.point && h.distance < 40) {
    p = new CANNON.Vec3(
      h.point.x + h.normal.x * 0.4,
      h.point.y + Math.max(0, h.normal.y) * 0.02,
      h.point.z + h.normal.z * 0.4,
    );
  } else {
    const d2 = h.dir;
    p = new CANNON.Vec3(
      cam.position.x + d2.x * 6,
      Math.max(ground(cam.position.x + d2.x * 6, cam.position.z + d2.z * 6), cam.position.y + d2.y * 6 - 0.5),
      cam.position.z + d2.z * 6,
    );
  }
  try {
    const e = d.make(p, api);
    if (e && e.parts) {
      e.sid = d.id;
      sit(e, p);
    }
  } catch (err) {
    toast('Помилка спавну: ' + err.message);
  }
}

// Ці інструменти перетворюють рослину лісу на звичайний предмет.
const WAKE = new Set(
  'rope spring weld clamp axle balloon push gravgun antigrav fire thr copy paint freeze remove'.split(' '),
);

// Дія з предметом: сісти за кермо, увімкнути, підпалити гніт.
function useEnt(h) {
  const e = h.ent;
  if (tryRig(e)) return;
  if (e.hasThr) {
    e.thrOn = !e.thrOn;
    if (e.plant && e.thrOn && e.parts[0].frozen) setFrozen(e.parts[0], false);
    toast(e.thrOn ? 'Двигуни увімкнено' : 'Двигуни вимкнено');
  } else if (e.plant) nudge(h, 1.5);
  else if (e.use) e.use(h);
  else toast(e.kind + ': нічого вмикати');
}

// Права кнопка миші: «Дія» без зміни інструмента.
export function useAt(x, y) {
  const h = hitAt(x, y);
  if (h.wild != null) nudge(h, 1.5);
  if (!h.ent) return;
  mpClaim(h.ent);
  useEnt(h);
}

export function tap(x, y) {
  const s = cur();
  if (!s) return;
  const o = findE(s);
  if (!o) return;
  if (s.t === 'item') {
    spawn(o, x, y);
    return;
  }
  const h = hitAt(x, y);
  if (h.wild != null) {
    if (o.id === 'use') {
      nudge(h, 1.5);
      return;
    }
    if (WAKE.has(o.id)) {
      h.ent = awaken(h.wild);
      h.part = 0;
    }
  }
  if (h.ent && o.id !== 'copy' && o.id !== 'teleport' && o.id !== 'remote')
    mpClaim(h.ent, ['rope', 'spring', 'weld', 'clamp', 'axle', 'balloon'].includes(o.id));
  if (o.onTap) {
    try {
      o.onTap(h.point ? h : null, h);
    } catch (err) {
      toast('Плагін: ' + err.message);
    }
    return;
  }
  const tool = o.id;
  if (tool === 'launcher') {
    const d = h.dir;
    rocket(cam.position.clone().add(d.clone().multiplyScalar(1.6)), d, true);
    return;
  }
  if (tool === 'remote') {
    bindTap(h);
    return;
  }
  if (tool === 'rope' || tool === 'weld' || tool === 'clamp' || tool === 'spring' || tool === 'axle') {
    if (!h.point) {
      toast('Торкнись предмета або землі');
      return;
    }
    const X = h.ent ? { ent: h.ent, part: h.part } : null;
    if (tool === 'clamp' && !X) {
      toast('Кріплення з’єднує два предмети: торкнись предмета');
      return;
    }
    if ((tool === 'weld' || tool === 'axle') && !X) {
      toast(tool === 'axle' ? 'Вісь ставиться між двома предметами' : 'Зварювати можна лише предмети');
      return;
    }
    if (!S.pick1 || S.pick1.tool !== tool) {
      S.pick1 = {
        tool,
        X,
        pt: h.point.clone(),
        n: h.normal.clone(),
        lp: X ? X.ent.parts[X.part].body.pointToLocalFrame(V(h.point)) : null,
      };
      toast((X ? X.ent.kind : 'Точку') + ' вибрано. Тепер торкнись другого.');
      return;
    }
    const A = S.pick1;
    S.pick1 = null;
    if (A.X && X && A.X.ent === X.ent && A.X.part === X.part) {
      toast('Це той самий предмет');
      return;
    }
    if (!A.X && !X) {
      toast('Хоча б один кінець має бути на предметі');
      return;
    }
    if (tool === 'axle') {
      makeAxle(A, X);
      return;
    }
    if (tool === 'clamp') {
      if (!A.X.ent.dead) makeClamp(A, { X, pt: h.point, n: h.normal });
      return;
    }
    makeJoin(tool, A.X, A.pt, X, h.point);
    return;
  }
  if (tool === 'balloon') {
    if (!h.ent) {
      toast('Торкнись предмета');
      return;
    }
    if (ents.length >= 160) {
      toast('Забагато предметів');
      return;
    }
    const tb = h.ent.parts[h.part].body;
    const bl = place(
      'balloon',
      new CANNON.Vec3(
        tb.position.x + (Math.random() - 0.5),
        tb.position.y + 3,
        tb.position.z + (Math.random() - 0.5),
      ),
    );
    addLink(
      'balloon',
      { ent: bl, part: 0 },
      { ent: h.ent, part: h.part },
      new CANNON.DistanceConstraint(bl.parts[0].body, tb, 3),
      null,
    );
    tb.wakeUp();
    return;
  }
  if (tool === 'teleport') {
    if (!h.point) {
      toast('Торкнись землі чи предмета');
      return;
    }
    const tp = h.point.clone().addScaledVector(h.normal, 1);
    const from = walk ? walk.b.position.clone() : cam.position.clone();
    if (walk) {
      walk.b.position.set(tp.x, tp.y + 0.5, tp.z);
      walk.b.velocity.set(0, 0, 0);
    } else cam.position.set(tp.x, tp.y + 1.6, tp.z);
    for (let i = 0; i < 10; i++) {
      puff(
        from.x,
        from.y,
        from.z,
        0xb05be0,
        0.2,
        0.5,
        0,
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4,
      );
      puff(tp.x, tp.y + 1, tp.z, 0xb05be0, 0.2, 0.5, 0, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    }
    beep1();
    return;
  }
  if (tool === 'icegren') {
    const d = h.dir;
    const g = grenade(cam.position.clone().add(d.clone().multiplyScalar(1.2)), d);
    g.ice = true;
    g.kind = 'Крижана граната';
    g.parts[0].mesh.children[0].material = MT.iceg;
    return;
  }
  if (tool === 'build') {
    if (!h.point) {
      toast('Торкнись поверхні');
      return;
    }
    if (ents.length >= 160) {
      toast('Забагато предметів');
      return;
    }
    let c;
    if (h.ent && h.ent.block) {
      const bp = h.ent.parts[0].body.position,
        n = h.normal,
        ax = Math.abs(n.x),
        ay = Math.abs(n.y),
        az = Math.abs(n.z),
        d =
          ax > ay && ax > az
            ? [Math.sign(n.x), 0, 0]
            : ay > az
              ? [0, Math.sign(n.y), 0]
              : [0, 0, Math.sign(n.z)];
      c = { x: bp.x + d[0], y: bp.y + d[1], z: bp.z + d[2] };
    } else {
      const q = h.point.clone().addScaledVector(h.normal, 0.5);
      c = { x: Math.floor(q.x) + 0.5, y: Math.max(0.5, Math.floor(q.y) + 0.5), z: Math.floor(q.z) + 0.5 };
    }
    for (const t of ents)
      if (t.block && t.parts[0].body.position.distanceTo(V(c)) < 0.3) {
        toast('Тут уже є блок');
        return;
      }
    makeBlock(bmat, V(c));
    return;
  }
  if (tool === 'grenade') {
    const d = h.dir;
    grenade(cam.position.clone().add(d.clone().multiplyScalar(1.2)), d);
    return;
  }
  if (tool === 'snowball') {
    const d = h.dir;
    snowball(cam.position.clone().add(d.clone().multiplyScalar(0.9)), d);
    return;
  }
  if (tool === 'detonator') {
    let n = 0;
    for (const e of ents)
      if (e.explosive || e.dyn || e.nuke || e.grenade || e.cluster || e.kind === 'Бомба') {
        e.boomT = 0.05 + n * 0.12;
        n++;
      }
    toast(n ? 'Підірвано: ' + n : 'На мапі немає вибухівки');
    return;
  }
  if (tool === 'push' || tool === 'gravgun') {
    // Сніг ближчий за предмет: здуваємо кучугуру.
    const t = snowRay(h.origin, h.dir, Math.min(25, h.distance || 99));
    if (t > 0 && !h.ent) {
      const big = tool === 'gravgun';
      shove(h.origin.clone().addScaledVector(h.dir, t + 0.3), h.dir, big ? 2.2 : 1.3, big ? 1.2 : 0.6, big ? 16 : 8, big ? 180 : 80);
      return;
    }
  }
  if (!h.ent) {
    if (tool !== 'grab') toast('Тут немає предмета');
    return;
  }
  if (tool === 'gravgun') {
    const pt = h.ent.parts[h.part];
    if (pt.mass <= 0) {
      toast('Цей предмет не зрушити');
      return;
    }
    if (pt.frozen) setFrozen(pt, false);
    const d = h.dir;
    pt.body.velocity.set(d.x * 35, d.y * 35 + 3, d.z * 35);
    pt.body.angularVelocity.set(
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
    );
    pt.body.wakeUp();
    puff(h.point.x, h.point.y, h.point.z, 0x5ad1ff, 0.25, 0.3, 0);
    return;
  }
  if (tool === 'antigrav') {
    const e = h.ent;
    e.nograv = !e.nograv;
    if (e.plant && e.nograv && e.parts[0].frozen) setFrozen(e.parts[0], false);
    for (const pt of e.parts) pt.body.wakeUp();
    toast(e.kind + (e.nograv ? ': невагомість' : ': знову важкий'));
    return;
  }
  if (tool === 'fire') {
    if (h.ent.fire > 0) {
      toast('Уже горить');
      return;
    }
    setFire(h.ent);
    toast(h.ent.fire > 0 ? h.ent.kind + ' горить!' : h.ent.kind + ' спалахнув');
    return;
  }
  if (tool === 'thr') {
    const e = h.ent,
      part = e.parts[h.part];
    if (!part || (part.thr && part.thr.length >= 6)) {
      toast('Забагато двигунів на цьому предметі');
      return;
    }
    const b = part.body,
      lp = b.pointToLocalFrame(V(h.point)),
      ld = b.vectorToLocalFrame(new CANNON.Vec3(-h.normal.x, -h.normal.y, -h.normal.z));
    ld.normalize();
    addThr(e, h.part, lp, ld);
    toast('Двигун встановлено. Увімкни «Дією»');
    return;
  }
  if (tool === 'copy') {
    const e = h.ent;
    if (!e.sid || e.sid === 'balloon') {
      toast('Цей предмет не копіюється');
      return;
    }
    if (ents.length >= 160) {
      toast('Забагато предметів');
      return;
    }
    const n = place(e.sid, new CANNON.Vec3(0, 0, 0));
    if (!n || !n.parts) return;
    const up = e.plant ? 0 : e.parts.length > 1 ? 2.6 : 1.6,
      aside = e.plant ? (e.plant.k === 'bush' ? 1.6 : 4) : 0;
    if (e.plant && !e.parts[0].frozen) setFrozen(n.parts[0], false);
    n.parts.forEach((p, i) => {
      const o = e.parts[i] || e.parts[0];
      p.body.position.set(o.body.position.x + aside, o.body.position.y + up, o.body.position.z);
      p.body.quaternion.copy(o.body.quaternion);
      p.body.wakeUp();
    });
    if (e.paint) {
      n.paint = e.paint;
      applyPaint(n);
    }
    toast('Скопійовано: ' + e.kind);
    return;
  }
  if (tool === 'paint') {
    const e = h.ent;
    e.paint = nextPaint(e.paint || 0);
    applyPaint(e);
    return;
  }
  const e = h.ent,
    part = e.parts[h.part];
  if (tool === 'use') {
    useEnt(h);
  } else if (tool === 'push') {
    if (e.plant && part.frozen) nudge(h, 2.5);
    if (part.frozen || part.mass <= 0) return;
    const b = part.body,
      k = Math.min(part.mass, 40) * 14;
    b.wakeUp();
    b.applyImpulse(
      new CANNON.Vec3(h.dir.x * k, h.dir.y * k + k * 0.25, h.dir.z * k),
      new CANNON.Vec3(h.point.x, h.point.y, h.point.z),
    );
  } else if (tool === 'freeze') {
    if (e.plant && part.frozen) topple(e, h.dir.x, h.dir.z, 0);
    else setFrozen(part, !part.frozen);
  } else if (tool === 'remove') {
    removeEnt(e);
  }
}

// Вентилятор, магніт, портали, ліфт, конвеєр, антигравітаційна зона.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, bodiesFor, mesh, mkEnt } from './core.js';
import { UP, world } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { cluster } from '../multiplayer/sync.js';
import { links } from '../physics/links.js';
import { puff } from '../render/particles.js';
import { TX } from '../render/textures.js';

export function fanVis() {
  const g = new THREE.Group();
  const base = mesh(new THREE.BoxGeometry(0.8, 0.15, 0.6), MT.metal);
  base.position.y = -0.55;
  g.add(base);
  const st = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8), MT.metal);
  st.position.y = -0.3;
  g.add(st);
  g.add(mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 24), MT.carbon));
  const hub = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 12), MT.orange);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  const bl = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const piv = new THREE.Group();
    piv.rotation.z = (i * Math.PI) / 2;
    const b = mesh(new THREE.BoxGeometry(0.13, 0.42, 0.02), MT.prop);
    b.position.y = 0.23;
    b.rotation.y = 0.45;
    piv.add(b);
    bl.add(piv);
  }
  g.add(bl);
  g.userData.bl = bl;
  return g;
}

export function fan(p) {
  const e = mkEnt('Вентилятор', { on: true });
  const g = fanVis(),
    bl = g.userData.bl;
  const b = new CANNON.Body({ mass: 12 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.4, 0.6, 0.3)));
  b.position.set(p.x, p.y + 0.64, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Вентилятор увімкнено' : 'Вентилятор вимкнено');
  };
  e.tick = (dt) => {
    if (!e.on) return;
    bl.rotation.z += dt * 28;
    const dir = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, -1));
    bodiesFor((bd, ms, t) => {
      if (t === e) return;
      const q = bd.position,
        rx = q.x - b.position.x,
        ry = q.y - b.position.y,
        rz = q.z - b.position.z,
        al = rx * dir.x + ry * dir.y + rz * dir.z;
      if (al < 0.3 || al > 16) return;
      const px = rx - dir.x * al,
        py = ry - dir.y * al,
        pz = rz - dir.z * al;
      if (Math.hypot(px, py, pz) > 1.3 + al * 0.28) return;
      const a = 40 * (1 - al / 16) * Math.min(1, 6 / Math.max(ms, 1)) * dt;
      bd.velocity.x += dir.x * a;
      bd.velocity.y += dir.y * a;
      bd.velocity.z += dir.z * a;
      bd.wakeUp();
    });
    if (Math.random() < 0.15) {
      const o = b.position;
      puff(
        o.x + dir.x * 0.8,
        o.y + dir.y * 0.8,
        o.z + dir.z * 0.8,
        0xffffff,
        0.06,
        0.6,
        0,
        dir.x * 9,
        dir.z * 9,
      );
    }
  };
  return e;
}

export function magnetVis() {
  const g = new THREE.Group();
  const u = mesh(new THREE.TorusGeometry(0.32, 0.12, 10, 20, Math.PI), MT.magnet);
  u.rotation.z = Math.PI;
  u.position.y = 0.15;
  g.add(u);
  for (const x of [-0.32, 0.32]) {
    const t = mesh(new THREE.BoxGeometry(0.25, 0.22, 0.25), MT.metal);
    t.position.set(x, 0.22, 0);
    g.add(t);
  }
  const base = mesh(new THREE.BoxGeometry(0.9, 0.12, 0.4), MT.carbon);
  base.position.y = -0.3;
  g.add(base);
  return g;
}

export function magnet(p) {
  const e = mkEnt('Магніт', { on: true });
  const b = new CANNON.Body({ mass: 30 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.45, 0.36, 0.2)));
  b.position.set(p.x, p.y + 0.37, p.z);
  addPart(e, magnetVis(), b);
  const mine = () => {
    const s = cluster(e);
    for (const l of links) if (l.B && (l.A.ent === e || l.B.ent === e)) s.add(l.A.ent).add(l.B.ent);
    return s;
  };
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Магніт увімкнено' : 'Магніт вимкнено');
  };
  e.tick = (dt) => {
    if (!e.on) return;
    const own = mine();
    bodiesFor((bd, ms, t) => {
      if (own.has(t)) return;
      const q = bd.position,
        dx = b.position.x - q.x,
        dy = b.position.y - q.y,
        dz = b.position.z - q.z,
        d = Math.hypot(dx, dy, dz);
      if (d > 12) return;
      // Поруч тримає міцно: легке летить разом із магнітом, коли той рухається.
      if (t && d < 2) {
        const k = Math.min(1, 40 / Math.max(ms, 1)),
          m = Math.min(1, dt * 14) * k;
        bd.velocity.x += (b.velocity.x - bd.velocity.x) * m;
        bd.velocity.y += (b.velocity.y - bd.velocity.y) * m - world.gravity.y * dt * k;
        bd.velocity.z += (b.velocity.z - bd.velocity.z) * m;
      }
      if (d < (t ? 0.3 : 0.9)) return;
      const a = (45 * (1 - d / 12) * Math.min(1, 8 / Math.max(ms, 1)) * dt) / d;
      bd.velocity.x += dx * a;
      bd.velocity.y += dy * a;
      bd.velocity.z += dz * a;
      bd.wakeUp();
    });
  };
  return e;
}

function portalVis(col) {
  const g = new THREE.Group();
  g.add(
    mesh(
      new THREE.TorusGeometry(1.1, 0.12, 10, 32),
      std({ color: col, emissive: col, emissiveIntensity: 0.6, roughness: 0.3 }),
    ),
  );
  const disc = mesh(
    new THREE.CircleGeometry(1.0, 32),
    new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  g.add(disc);
  g.userData.disc = disc;
  return g;
}

export function portalsVis() {
  const g = new THREE.Group();
  const a = portalVis(0x2f8fff),
    b = portalVis(0xff8a1a);
  a.position.x = -1.3;
  b.position.x = 1.3;
  g.add(a, b);
  return g;
}

export function portals(p) {
  const e = mkEnt('Портали');
  const rx = Math.cos(S.yaw),
    rz = -Math.sin(S.yaw),
    P = [];
  for (const [col, off] of [
    [0x2f8fff, 0],
    [0xff8a1a, 7],
  ]) {
    const g = portalVis(col);
    const b = new CANNON.Body({ mass: 0 });
    b.addShape(new CANNON.Sphere(0.3));
    b.collisionFilterGroup = 0;
    b.collisionFilterMask = 0;
    b.position.set(p.x + rx * off, p.y + 1.3, p.z + rz * off);
    b.quaternion.setFromAxisAngle(UP, S.yaw);
    addPart(e, g, b);
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    P.push({ b, disc: g.userData.disc });
  }
  let t = 0;
  e.tick = (dt) => {
    t += dt;
    P.forEach((q, i) => (q.disc.material.opacity = 0.3 + Math.sin(t * 4 + i) * 0.1));
    const now = performance.now();
    bodiesFor((bd, ms, tt) => {
      if (tt === e || now - (bd.portalAt || 0) < 700) return;
      for (let i = 0; i < 2; i++) {
        const A = P[i].b,
          B = P[1 - i].b,
          n = A.vectorToWorldFrame(new CANNON.Vec3(0, 0, 1)),
          r = bd.position.vsub(A.position),
          al = r.dot(n);
        if (Math.abs(al) > 0.45) continue;
        const pl = r.vsub(n.scale(al));
        if (pl.length() > 1.0) continue;
        const nb = B.vectorToWorldFrame(new CANNON.Vec3(0, 0, 1)),
          v = bd.velocity,
          vn = v.dot(n),
          vt = v.vsub(n.scale(vn)),
          sp = Math.max(Math.abs(vn), 3);
        bd.position.copy(B.position.vadd(pl).vadd(nb.scale(1.2)));
        bd.velocity.copy(vt.vadd(nb.scale(sp)));
        bd.portalAt = now;
        for (let k = 0; k < 6; k++) {
          puff(
            A.position.x,
            A.position.y,
            A.position.z,
            i ? 0xff8a1a : 0x2f8fff,
            0.15,
            0.4,
            0,
            (Math.random() - 0.5) * 3,
            (Math.random() - 0.5) * 3,
          );
          puff(
            B.position.x,
            B.position.y,
            B.position.z,
            i ? 0x2f8fff : 0xff8a1a,
            0.15,
            0.4,
            0,
            (Math.random() - 0.5) * 3,
            (Math.random() - 0.5) * 3,
          );
        }
        snd('warp', { at: B.position, vol: 0.6, gap: 120 });
        break;
      }
    });
  };
  toast('Портали: синій і помаранчевий з’єднані');
  return e;
}

export function elevVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(3, 0.3, 3), MT.metal));
  for (const [x, z, w, d] of [
    [0, 1.45, 3, 0.1],
    [0, -1.45, 3, 0.1],
    [1.45, 0, 0.1, 3],
    [-1.45, 0, 0.1, 3],
  ]) {
    const s = mesh(new THREE.BoxGeometry(w, 0.32, d), MT.hazard);
    s.position.set(x, 0, z);
    g.add(s);
  }
  return g;
}

export function elevator(p) {
  const e = mkEnt('Ліфт', { on: true });
  const b = new CANNON.Body({ mass: 0 });
  b.type = CANNON.Body.KINEMATIC;
  b.addShape(new CANNON.Box(new CANNON.Vec3(1.5, 0.15, 1.5)));
  const y0 = p.y + 0.16;
  b.position.set(p.x, y0, p.z);
  addPart(e, elevVis(), b);
  let t = 0;
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Ліфт їде' : 'Ліфт зупинено');
  };
  e.tick = (dt) => {
    if (!e.on) {
      b.velocity.set(0, 0, 0);
      return;
    }
    t += dt;
    const ty = y0 + 3 * (1 - Math.cos(t * 0.8));
    b.velocity.set(0, 2.4 * Math.sin(t * 0.8) + (ty - b.position.y) * 2, 0);
  };
  return e;
}

export function gzoneVis() {
  const g = new THREE.Group();
  const c = mesh(new THREE.CylinderGeometry(3, 3, 8, 32, 1, true), MT.gzone);
  c.position.y = 4;
  g.add(c);
  const r = mesh(new THREE.TorusGeometry(3, 0.08, 8, 48), MT.hole);
  r.rotation.x = Math.PI / 2;
  r.position.y = 0.05;
  g.add(r);
  return g;
}

export function gzone(p) {
  const e = mkEnt('Антигравітаційна зона', { on: true });
  const g = gzoneVis();
  const b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Sphere(0.3));
  b.collisionFilterGroup = 0;
  b.collisionFilterMask = 0;
  b.position.set(p.x, p.y, p.z);
  addPart(e, g, b);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  g.children[0].raycast = () => {};
  e.use = () => {
    e.on = !e.on;
    toast(e.on ? 'Зону увімкнено' : 'Зону вимкнено');
  };
  e.tick = (dt) => {
    g.children[0].visible = e.on;
    if (!e.on) return;
    const c = b.position;
    bodiesFor((bd, ms, t) => {
      if (t === e) return;
      const q = bd.position,
        dy = q.y - c.y;
      if (dy < -0.5 || dy > 8 || Math.hypot(q.x - c.x, q.z - c.z) > 3) return;
      bd.velocity.y += -world.gravity.y * 2.2 * dt;
      bd.velocity.x *= 0.995;
      bd.velocity.z *= 0.995;
      bd.wakeUp();
    });
    if (Math.random() < 0.5) {
      const a = Math.random() * 6.28,
        r = Math.random() * 2.8;
      puff(c.x + Math.cos(a) * r, c.y + 0.2, c.z + Math.sin(a) * r, 0xc08aff, 0.07, 1.6, 4);
    }
  };
  return e;
}

export function convVis() {
  const g = new THREE.Group();
  g.add(
    mesh(new THREE.BoxGeometry(1.4, 0.3, 4), [MT.metal, MT.metal, MT.belt, MT.metal, MT.metal, MT.metal]),
  );
  for (const x of [-0.75, 0.75]) {
    const r = mesh(new THREE.BoxGeometry(0.1, 0.42, 4.1), MT.hazard);
    r.position.x = x;
    g.add(r);
  }
  return g;
}

export function conveyor(p) {
  const e = mkEnt('Конвеєр', { rev: false });
  const b = new CANNON.Body({ mass: 0 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.7, 0.15, 2)));
  b.position.set(p.x, p.y + 0.16, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  b.conv = e;
  addPart(e, convVis(), b);
  e.use = () => {
    e.rev = !e.rev;
    toast(e.rev ? 'Конвеєр їде назад' : 'Конвеєр їде вперед');
  };
  e.dir = () => b.vectorToWorldFrame(new CANNON.Vec3(0, 0, e.rev ? 1 : -1));
  e.tick = (dt) => {
    TX.belt.offset.y += dt * 1.2;
  };
  return e;
}

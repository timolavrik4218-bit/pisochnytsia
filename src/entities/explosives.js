// Ракети, бомби, динаміт, міни, гранати, феєрверки.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { beep1, snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { addPart, cylBody, hist, mesh, mkEnt } from './core.js';
import { holePull } from './nature.js';
import { explode } from '../game/explosions.js';
import { UP } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';

export function rocketVis() {
  const g = new THREE.Group();
  const bd = mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.2, 16), MT.rocket);
  bd.position.y = -0.2;
  g.add(bd);
  const n = mesh(new THREE.ConeGeometry(0.15, 0.4, 16), MT.red);
  n.position.y = 0.6;
  g.add(n);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      f = mesh(new THREE.BoxGeometry(0.03, 0.3, 0.25), MT.red);
    f.position.set(Math.sin(a) * 0.17, -0.65, Math.cos(a) * 0.17);
    f.rotation.y = a;
    g.add(f);
  }
  return g;
}

export function bombVis() {
  const m = mesh(new THREE.SphereGeometry(0.24, 20, 14), MT.iron);
  const fz = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), MT.metal);
  fz.position.y = 0.25;
  m.add(fz);
  const led = mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0x550000 }));
  led.position.y = 0.31;
  m.add(led);
  m.userData.led = led;
  return m;
}

function ignite(e, fired) {
  if (e.lit) return;
  e.lit = true;
  e.fired = !!fired;
  e.fuel = fired ? 2.2 : 3;
  e.armed = fired ? 0.12 : 0.45;
  e.life = 0;
  e.parts[0].body.wakeUp();
  if (!fired) toast('Пуск!');
}

export function rocket(p, dir, fired) {
  const e = mkEnt('Ракета', { power: fired ? 0.95 : 1.2 });
  const b = new CANNON.Body({ mass: 4, angularDamping: 0.6 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.17, 0.8, 0.17)));
  if (dir) {
    b.position.set(p.x, p.y, p.z);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.velocity.set(dir.x * 22, dir.y * 22, dir.z * 22);
  } else b.position.set(p.x, p.y + 0.82, p.z);
  addPart(e, rocketVis(), b);
  e.use = () => ignite(e, false);
  b.addEventListener('collide', () => {
    if (e.lit && e.armed <= 0) e.boom = true;
  });
  e.tick = (dt) => {
    if (!e.lit) return;
    e.life += dt;
    if (e.armed > 0) e.armed -= dt;
    if (e.fuel > 0) {
      e.fuel -= dt;
      const u = b.quaternion.vmult(UP),
        a = (e.fired ? 32 : 24) * dt;
      b.velocity.x += u.x * a;
      b.velocity.y += u.y * a;
      b.velocity.z += u.z * a;
      b.angularVelocity.scale(0.95, b.angularVelocity);
      b.wakeUp();
      const t = b.position.vsub(u.scale(0.95));
      puff(t.x, t.y, t.z, 0xffa030, 0.2, 0.15, 0);
      if (Math.random() < 0.75)
        puff(
          t.x + (Math.random() - 0.5) * 0.2,
          t.y,
          t.z + (Math.random() - 0.5) * 0.2,
          0xa4a4a4,
          0.28,
          1.4,
          0.5,
        );
    }
    if (e.life > 12) e.boom = true;
  };
  if (fired) {
    e.nsid = 'rocket';
    ignite(e, true);
  }
  return e;
}

export function bomb(p, impact) {
  const e = mkEnt('Бомба', { power: 1.2 });
  const b = new CANNON.Body({ mass: 3, linearDamping: 0.05, angularDamping: 0.1 });
  b.addShape(new CANNON.Sphere(0.24));
  b.position.set(p.x, p.y, p.z);
  const m = bombVis(),
    led = m.userData.led;
  addPart(e, m, b);
  if (impact) {
    e.nsid = 'bomb';
    e.armed = 0.25;
    b.addEventListener('collide', () => {
      if (e.armed <= 0) e.boom = true;
    });
  }
  e.use = () => {
    if (e.fuse == null) {
      e.fuse = 3;
      toast('Бомба: 3 секунди');
    }
  };
  e.tick = (dt) => {
    if (e.armed > 0) e.armed -= dt;
    if (e.fuse != null) {
      e.fuse -= dt;
      led.material.color.setHex(((e.fuse * 6) | 0) % 2 ? 0xff2020 : 0x550000);
      if (e.fuse <= 0) e.boom = true;
    }
  };
  return e;
}

export function dynVis() {
  const g = new THREE.Group();
  for (const [x, z] of [
    [-0.075, 0.04],
    [0.075, 0.04],
    [0, -0.09],
  ]) {
    const c = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 12), MT.dyn);
    c.position.set(x, 0, z);
    g.add(c);
  }
  for (const y of [-0.14, 0.14]) {
    const t = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12), MT.tape);
    t.position.y = y;
    g.add(t);
  }
  const f = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), MT.tape);
  f.position.set(0, 0.35, 0);
  f.rotation.z = 0.4;
  g.add(f);
  return g;
}

export function dynamite(p) {
  const e = mkEnt('Динаміт', { dyn: true, power: 1.7 });
  const b = new CANNON.Body({ mass: 2 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.15, 0.25, 0.15)));
  b.position.set(p.x, p.y + 0.26, p.z);
  addPart(e, dynVis(), b);
  let bt = 0;
  e.use = () => {
    if (e.fuse == null) {
      e.fuse = 5;
      toast('Динаміт: 5 секунд!');
    }
  };
  e.tick = (dt) => {
    if (e.fuse == null) return;
    e.fuse -= dt;
    bt -= dt;
    const tp = b.pointToWorldFrame(new CANNON.Vec3(0.05, 0.45, 0));
    puff(tp.x, tp.y, tp.z, Math.random() < 0.5 ? 0xffe080 : 0xff7a1a, 0.05, 0.15, 0.4);
    if (bt <= 0) {
      bt = e.fuse < 1.5 ? 0.2 : 0.8;
      beep1(b.position);
    }
    if (e.fuse <= 0) e.boom = true;
  };
  return e;
}

export function nukeVis() {
  const g = new THREE.Group();
  const c = mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.1, 20), MT.nuke);
  g.add(c);
  for (const y of [0.55, -0.55]) {
    const s = mesh(
      new THREE.SphereGeometry(0.38, 20, 10, 0, Math.PI * 2, y > 0 ? 0 : Math.PI / 2, Math.PI / 2),
      MT.olive,
    );
    s.position.y = y;
    g.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      f = mesh(new THREE.BoxGeometry(0.03, 0.35, 0.3), MT.olive);
    f.position.set(Math.sin(a) * 0.35, -0.85, Math.cos(a) * 0.35);
    f.rotation.y = a;
    g.add(f);
  }
  const led = mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x330000 }));
  led.position.y = 0.95;
  g.add(led);
  g.userData.led = led;
  return g;
}

export function nuke(p) {
  const e = mkEnt('Ядерна бомба', { nuke: true, power: 3.5 });
  const g = nukeVis(),
    led = g.userData.led;
  const b = cylBody(0.38, 2, 80);
  b.position.set(p.x, p.y + 1.02, p.z);
  addPart(e, g, b);
  let bt = 0;
  e.use = () => {
    if (e.fuse == null) {
      e.fuse = 6;
      toast('Ядерна бомба: 6 секунд! Тікай!');
    }
  };
  e.tick = (dt) => {
    if (e.fuse == null) return;
    e.fuse -= dt;
    bt -= dt;
    led.material.color.setHex(((e.fuse * 4) | 0) % 2 ? 0xff2020 : 0x330000);
    if (bt <= 0) {
      bt = e.fuse < 2 ? 0.25 : 0.7;
      beep1(b.position);
    }
    if (e.fuse <= 0) e.boom = true;
  };
  return e;
}

export const FWC = [0xff3b30, 0x34c759, 0x0a84ff, 0xffd60a, 0xbf5af2, 0xff9f0a];

export function fireworkVis(c) {
  const g = new THREE.Group();
  const t = mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.6, 10),
    std({ color: c ?? 0xff3b30, roughness: 0.5 }),
  );
  g.add(t);
  const n = mesh(new THREE.ConeGeometry(0.07, 0.18, 10), MT.metal);
  n.position.y = 0.39;
  g.add(n);
  const st = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), MT.plank);
  st.position.y = -0.5;
  g.add(st);
  return g;
}

export function firework(p) {
  const c = FWC[(Math.random() * FWC.length) | 0];
  const e = mkEnt('Феєрверк', { col: c });
  const b = new CANNON.Body({ mass: 0.8, angularDamping: 0.8 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.07, 0.5, 0.07)), new CANNON.Vec3(0, -0.2, 0));
  b.position.set(p.x, p.y + 0.76, p.z);
  addPart(e, fireworkVis(c), b);
  e.use = () => {
    if (!e.lit) {
      e.lit = true;
      e.fuel = 1.5;
      toast('Феєрверк!');
    }
  };
  e.tick = (dt) => {
    if (!e.lit) return;
    e.fuel -= dt;
    const u = b.quaternion.vmult(UP);
    b.velocity.x += u.x * 30 * dt;
    b.velocity.y += u.y * 30 * dt;
    b.velocity.z += u.z * 30 * dt;
    b.wakeUp();
    const t = b.position.vsub(u.scale(0.4));
    puff(t.x, t.y, t.z, 0xffd080, 0.06, 0.3, -1);
    if (e.fuel <= 0) {
      const o = b.position;
      for (let i = 0; i < 46; i++) {
        const th = Math.random() * Math.PI * 2,
          ph = Math.acos(Math.random() * 2 - 1),
          sp = 6 + Math.random() * 3;
        puff(
          o.x,
          o.y,
          o.z,
          i % 5 ? c : 0xffffff,
          0.14,
          1.3,
          Math.cos(ph) * sp,
          Math.sin(ph) * Math.cos(th) * sp,
          Math.sin(ph) * Math.sin(th) * sp,
        );
      }
      snd('firework', { at: b.position, vol: 1, far: 160, dull: true });
      e.gone = true;
    }
  };
  return e;
}

export function grenade(pos, dir) {
  const e = mkEnt('Граната', { grenade: true, power: 1, fuse: 2.5, nsid: 'grenade' });
  hist.pop();
  const b = new CANNON.Body({ mass: 0.6, angularDamping: 0.3 });
  b.addShape(new CANNON.Sphere(0.13));
  b.position.set(pos.x, pos.y, pos.z);
  b.velocity.set(dir.x * 16, dir.y * 16 + 3, dir.z * 16);
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.13, 14, 10), MT.olive));
  const lv = mesh(new THREE.BoxGeometry(0.04, 0.14, 0.05), MT.metal);
  lv.position.set(0.08, 0.1, 0);
  g.add(lv);
  addPart(e, g, b);
  e.tick = (dt) => {
    e.fuse -= dt;
    if (e.fuse <= 0) e.boom = true;
  };
  return e;
}

export function gbombVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.3, 20, 14), MT.purple));
  const r = mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 28), MT.hole);
  r.rotation.x = 1.2;
  g.add(r);
  return g;
}

export function gbomb(p) {
  const e = mkEnt('Гравібомба');
  const g = gbombVis();
  const b = new CANNON.Body({ mass: 3 });
  b.addShape(new CANNON.Sphere(0.3));
  b.position.set(p.x, p.y + 0.32, p.z);
  addPart(e, g, b);
  let t = 0;
  e.gst = 0; // 0 — чекає, 1 — відлік, 2 — тягне
  e.use = () => {
    if (!e.gst) {
      e.gst = 1;
      t = 2;
      toast('Гравібомба: 2 секунди');
    }
  };
  e.tick = (dt) => {
    if (!e.gst) return;
    t -= dt;
    if (e.remote) {
      if (e.gst === 2) {
        g.scale.setScalar(1.6 + Math.sin(t * 10) * 0.2);
        holePull(b.position, 11, 150, e, dt, true);
      }
      return;
    }
    if (e.gst === 1) {
      g.scale.setScalar(1 + Math.sin(t * 20) * 0.08);
      if (t <= 0) {
        e.gst = 2;
        t = 6;
        b.mass = 0;
        b.type = CANNON.Body.STATIC;
        b.velocity.set(0, 0, 0);
        b.updateMassProperties();
        b.position.y += 1.5;
        e.parts[0].mass = 0;
        toast('Гравітаційна аномалія!');
      }
    } else {
      g.scale.setScalar(1.6 + Math.sin(t * 10) * 0.2);
      holePull(b.position, 11, 150, e, dt, true);
      if (t <= 0) {
        const c = b.position.clone();
        e.gone = true;
        explode(c, 0.6);
      }
    }
  };
  return e;
}

export function clusterVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.32, 18, 12), MT.cluster));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2,
      sm = mesh(new THREE.SphereGeometry(0.09, 10, 8), MT.bomblet);
    sm.position.set(Math.cos(a) * 0.3, Math.sin(i * 1.7) * 0.12, Math.sin(a) * 0.3);
    g.add(sm);
  }
  const led = mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x330000 }));
  led.position.y = 0.34;
  g.add(led);
  g.userData.led = led;
  return g;
}

export function clusterBomb(p) {
  const e = mkEnt('Касетна бомба', { cluster: true, power: 0.8 });
  const g = clusterVis(),
    led = g.userData.led;
  const b = new CANNON.Body({ mass: 8 });
  b.addShape(new CANNON.Sphere(0.36));
  b.position.set(p.x, p.y + 0.37, p.z);
  addPart(e, g, b);
  let bt = 0;
  e.use = () => {
    if (e.fuse == null) {
      e.fuse = 3;
      toast('Касетна бомба: 3 секунди');
    }
  };
  e.tick = (dt) => {
    if (e.fuse == null) return;
    e.fuse -= dt;
    bt -= dt;
    led.material.color.setHex(((e.fuse * 6) | 0) % 2 ? 0xff2020 : 0x330000);
    if (bt <= 0) {
      bt = 0.5;
      beep1(b.position);
    }
    if (e.fuse <= 0) e.boom = true;
  };
  return e;
}

export function mineVis() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 18), MT.olive));
  const btn = mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10),
    new THREE.MeshBasicMaterial({ color: 0x550000 }),
  );
  btn.position.y = 0.07;
  g.add(btn);
  g.userData.btn = btn;
  return g;
}

export function mine(p) {
  const e = mkEnt('Міна', { power: 1.4, armT: 2 });
  const g = mineVis(),
    btn = g.userData.btn;
  const b = new CANNON.Body({ mass: 3 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.05, 0.3)));
  b.position.set(p.x, p.y + 0.06, p.z);
  b.mine = e;
  addPart(e, g, b);
  let t = 0;
  e.tick = (dt) => {
    t += dt;
    if (e.armT > 0) {
      e.armT -= dt;
      btn.material.color.setHex(0x553300);
      return;
    }
    btn.material.color.setHex(((t * 2) | 0) % 2 ? 0xff2020 : 0x550000);
  };
  return e;
}

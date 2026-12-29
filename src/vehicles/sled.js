// Льодянка, сани, снігохід.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { toast } from '../core/dom.js';
import { addPart, mesh, mkEnt } from '../entities/core.js';
import { walk } from '../game/walk.js';
import { MC, UP, world } from '../physics/world.js';
import { MT, std } from '../render/materials.js';
import { puff } from '../render/particles.js';
import { scene } from '../render/renderer.js';
import { joy } from '../ui/input.js';
import { pickColor } from '../ui/color.js';
import { iceAt, snowAhead } from '../world/snow.js';
import { holdSlope } from '../world/terrain.js';
import { control, exitCtl } from './control.js';

const ropeTex = (() => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#fff3e2';
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#ff8a3c';
  for (let i = -1; i < 4; i++) {
    g.beginPath();
    g.moveTo(i * 16, 0);
    g.lineTo(i * 16 + 8, 0);
    g.lineTo(i * 16 + 20, 16);
    g.lineTo(i * 16 + 12, 16);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(24, 1);
  return t;
})();

Object.assign(MT, {
  plastic: std({ color: 0x8ee01a, roughness: 0.28, side: THREE.DoubleSide }),
  cord: std({ map: ropeTex, roughness: 0.9 }),
  slat: std({ color: 0xc98a4a, roughness: 0.7 }),
  steel: std({ color: 0xc8d0d8, roughness: 0.3, metalness: 0.7 }),
  mobil: std({ color: 0x1f7ae0, roughness: 0.3, metalness: 0.2 }),
  dark: std({ color: 0x22262c, roughness: 0.6 }),
  coat: std({ color: 0xd8413a, roughness: 0.9 }),
});

const plain = (o) => {
  o.traverse((q) => (q.userData.noPaint = true));
  return o;
};

const box = (w, h, d, m, x, y, z) => {
  const o = mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  return o;
};

const cord = (pts, r = 0.011) =>
  plain(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 60, r, 5), MT.cord));

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Хто сидить: тулуб, голова в шапці, ноги вперед.
function rider(y, z) {
  const g = new THREE.Group();
  g.add(
    box(0.4, 0.5, 0.26, MT.coat, 0, 0.3, 0),
    box(0.27, 0.27, 0.27, MT.skin, 0, 0.7, -0.02),
    box(0.3, 0.12, 0.3, MT.mobil, 0, 0.87, -0.02),
    box(0.15, 0.15, 0.55, MT.jeans, -0.11, 0.1, -0.32),
    box(0.15, 0.15, 0.55, MT.jeans, 0.11, 0.1, -0.32),
    box(0.1, 0.1, 0.4, MT.coat, -0.24, 0.32, -0.18),
    box(0.1, 0.1, 0.4, MT.coat, 0.24, 0.32, -0.18),
  );
  g.position.set(0, y, z);
  g.visible = false;
  return plain(g);
}

/* Льодянка: одна пластикова ванночка */

let tub = null;

function tubGeo() {
  if (tub) return tub;
  const nu = 44,
    nv = 64,
    pos = [],
    idx = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1,
        v = j / nv, // 0 — перед, 1 — спинка
        t = Math.abs(u),
        z = (v - 0.5) * 1.12,
        // Передок округлий, до спинки трохи вужчає; біля ручок борти випирають.
        round = Math.pow(1 - Math.pow(Math.max(0, 1 - v * 4.5), 2.4), 0.5) * Math.pow(1 - Math.pow(Math.max(0, v * 5 - 4), 3), 0.42),
        grip = Math.exp(-(((v - 0.52) / 0.1) ** 2)) + Math.exp(-(((v - 0.8) / 0.07) ** 2)) * 0.7,
        x = u * (0.27 - v * 0.02 + grip * 0.022 * ss(0.7, 1, t)) * Math.max(0.04, round),
        wall = 0.045 + 0.1 * ss(0.25, 0.62, v) + 0.06 * ss(0.72, 0.95, v) + grip * 0.022,
        back = 0.24 + 0.018 * Math.cos(u * 9),
        side = ss(0.74, 0.9, t),
        end = ss(0.9, 0.975, v),
        nose = ss(0.09, 0.0, v);
      let y = Math.max(wall * side, back * end, 0.06 * nose);
      const floor = (1 - side) * (1 - end) * (1 - nose);
      // Гребінь між ногами й ребра для підошов.
      y += floor * 0.03 * ss(0.12, 0.05, t) * ss(0.56, 0.45, v);
      if (t > 0.16 && t < 0.64 && v > 0.16 && v < 0.42) y += floor * 0.009 * Math.max(0, Math.sin(v * 190));
      // Загнутий край.
      y -= 0.025 * ss(0.955, 1, t) * (1 - end);
      pos.push(x, y, z);
      if (i && j) {
        const a = j * (nu + 1) + i;
        idx.push(a - nu - 2, a - 1, a, a - nu - 2, a, a - nu - 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return (tub = g);
}

export function saucerVis() {
  const g = new THREE.Group();
  const t = mesh(tubGeo(), MT.plastic);
  t.position.y = -0.08;
  g.add(
    t,
    cord([
      [-0.17, 0.02, -0.47], [-0.15, 0, -0.3], [-0.16, 0, 0.02], [-0.06, 0, 0.2], [0.07, 0.0, 0.12],
      [0.06, 0.0, -0.06], [-0.02, 0.01, -0.14], [0.05, 0, 0.3], [0.15, 0, 0.18], [0.14, 0, -0.2], [0.17, 0.02, -0.47],
    ]),
  );
  return g;
}

export function saniVis() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) g.add(box(0.075, 0.025, 1.05, MT.slat, (i - 2) * 0.092, 0.17, 0.05));
  for (const z of [-0.36, 0.05, 0.46]) g.add(plain(box(0.5, 0.03, 0.04, MT.steel, 0, 0.145, z)));
  for (const s of [-1, 1]) {
    const x = s * 0.23,
      pts = [[x, -0.12, 0.6], [x, -0.12, -0.3], [x, -0.1, -0.52], [x, 0.0, -0.68], [x, 0.13, -0.7], [x, 0.17, -0.56]].map((p) => new THREE.Vector3(...p));
    g.add(plain(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.016, 6), MT.steel)));
    for (const z of [-0.36, 0.05, 0.46]) g.add(plain(box(0.025, 0.27, 0.025, MT.steel, x, 0.01, z)));
    g.add(plain(box(0.025, 0.34, 0.025, MT.steel, x, 0.34, 0.57)));
  }
  for (const y of [0.36, 0.47]) g.add(box(0.48, 0.07, 0.022, MT.slat, 0, y, 0.57));
  g.add(cord([[-0.22, 0.14, -0.7], [-0.16, 0.0, -0.95], [0, -0.08, -1.1], [0.16, 0.0, -0.95], [0.22, 0.14, -0.7]], 0.013));
  return g;
}

export function mobilVis() {
  const g = new THREE.Group();
  g.add(box(0.62, 0.3, 0.95, MT.mobil, 0, 0.12, -0.55));
  const nose = box(0.56, 0.24, 0.5, MT.mobil, 0, 0.08, -1.12);
  nose.rotation.x = -0.3;
  g.add(nose);
  g.add(plain(box(0.42, 0.2, 1.05, MT.dark, 0, 0.32, 0.4)), box(0.56, 0.16, 1.15, MT.mobil, 0, 0.16, 0.42));
  g.add(plain(box(0.44, 0.24, 1.75, MT.tread, 0, -0.16, 0.25)));
  const glass = plain(box(0.5, 0.3, 0.03, MT.glass2, 0, 0.42, -0.72));
  glass.rotation.x = 0.55;
  g.add(glass, plain(box(0.66, 0.035, 0.035, MT.dark, 0, 0.5, -0.38)), plain(box(0.05, 0.28, 0.05, MT.dark, 0, 0.36, -0.42)));
  for (const s of [-1, 1]) {
    const pts = [[s * 0.44, -0.27, -0.1], [s * 0.44, -0.27, -1.1], [s * 0.44, -0.2, -1.32], [s * 0.44, -0.08, -1.42]].map((p) => new THREE.Vector3(...p)),
      ski = plain(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.05, 6), MT.dark));
    ski.scale.y = 1;
    g.add(ski, plain(box(0.05, 0.34, 0.05, MT.steel, s * 0.38, -0.1, -0.8)), plain(box(0.14, 0.09, 0.03, MT.lamp, s * 0.17, 0.16, -1.36)));
  }
  g.add(plain(box(0.3, 0.07, 0.03, MT.tail, 0, 0.26, 1.0)));
  return g;
}

const F0 = new CANNON.Vec3(0, 0, -1),
  R0 = new CANNON.Vec3(1, 0, 0);

const ropeM = new THREE.LineBasicMaterial({ color: 0xffa060 });

// o: ice — ковзає як льодянка (1) чи тримає курс (0); motor — двигун.
function slide(p, kind, vis, o) {
  const e = mkEnt(kind, { vehicle: true, look: 0, gT: 0, camDist: o.dist, camH: o.camH, steer: 0, tow: false }),
    g = vis(),
    man = rider(o.seat[0], o.seat[1]),
    b = new CANNON.Body({ mass: o.mass, material: MC, angularDamping: 0.6, linearDamping: 0.01 });
  g.add(man);
  b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(...o.half)), new CANNON.Vec3(0, o.cy || 0, 0));
  b.position.set(p.x, p.y + o.half[1] - (o.cy || 0) + 0.02, p.z);
  b.quaternion.setFromAxisAngle(UP, S.yaw);
  addPart(e, g, b);
  b.isCar = e;
  b.ride = o.motor ? 0.7 : 0.8;
  e.getYaw = () => {
    const f = b.quaternion.vmult(F0);
    return Math.atan2(-f.x, -f.z);
  };
  const kmh = () => Math.round(b.velocity.length() * 3.6);
  e.modeText = () => kind + ' · ' + kmh() + ' км/год' + (e.best > 30 ? ' · рекорд ' + Math.round(e.best) : '');
  e.ctlHint = o.motor
    ? 'Снігохід: джойстик — газ і кермо. На снігу летить, на траві ледве повзе. Мотузкою можна причепити сани.'
    : kind + ': заїдь на пагорб і з’їжджай. Джойстик угору — відштовхуватися, вниз — гальмувати, вбік — кермувати.';
  e.engF = o.motor ? () => [38 + b.velocity.length() * 5, 0.05] : null;
  let line = null;
  const drop = () => {
    e.tow = false;
    if (line) {
      scene.remove(line);
      line.geometry.dispose();
      line = null;
    }
  };
  e.use = () => {
    drop();
    e.best = 0;
    control(e);
  };
  e.buttons = [
    ['Колір', () => pickColor(e)],
    ['Стрибок', () => {
      if (e.gT > 0) b.velocity.y += 4.5;
    }, true],
    [
      'Перевернути',
      () => {
        const y = e.getYaw();
        b.quaternion.setFromAxisAngle(UP, y);
        b.position.y += 0.6;
        b.angularVelocity.set(0, 0, 0);
        b.velocity.set(0, 0, 0);
      },
    ],
  ];
  if (!o.motor)
    e.buttons.push([
      'Тягти за собою',
      () => {
        exitCtl();
        if (!walk) {
          toast('Спершу ввімкни ходьбу: тоді зможеш тягти на мотузці');
          return;
        }
        e.tow = true;
        toast('Тягнеш ' + (kind === 'Сани' ? 'сани' : 'льодянку') + '. Сядь знову, щоб відпустити');
      },
    ]);
  e.buttons.push(['Вийти', () => exitCtl()]);
  // Друзі бачать, чи хтось сидить.
  e.aux = () => [S.ctl === e ? 1 : 0];
  e.setAux = (a) => (man.visible = !!a[0]);
  e.tick = (dt) => {
    if (e.gT > 0) e.gT -= dt;
    if (e.iceT > 0) e.iceT -= dt;
    const me = S.ctl === e,
      v = b.velocity,
      f = b.quaternion.vmult(F0),
      rt = b.quaternion.vmult(R0),
      fs = v.dot(f),
      sp = v.length(),
      deep = snowAhead(b, o.half[2] + 0.35),
      glaze = iceAt(b.position.x, b.position.z),
      slick = deep > 0.02 || e.iceT > 0 || glaze > 0.2;
    man.visible = me;
    if (me) e.best = Math.max(e.best || 0, sp * 3.6);
    const jy = me ? joy.y : 0,
      jx = me ? joy.x : 0;
    e.steer += (jx - e.steer) * Math.min(1, dt * 7);
    if (e.gT > 0) {
      let a = 0;
      if (jy && jy * fs < -0.2) a = jy * 8;
      else if (o.motor) a = Math.abs(fs) < (slick ? 25 : 7) ? jy * (slick ? 13 : 7) : 0;
      else if (Math.abs(fs) < 3.6) a = jy * 5.5;
      v.x += f.x * a * dt;
      v.y += f.y * a * dt;
      v.z += f.z * a * dt;
      const k = Math.max(0, 1 - (slick ? o.glide * (1 - glaze * 0.7) + (o.motor && !jy ? 0.5 : 0) : 0.9) * dt),
        side = v.x * rt.x + v.z * rt.z,
        grip = 1 - Math.exp(-dt * (e.iceT > 0 ? 0.5 : o.grip * (1 - glaze * 0.65)));
      v.x = (v.x - rt.x * side * grip) * k;
      v.z = (v.z - rt.z * side * grip) * k;
      const turn = -e.steer * o.turn * (fs < -0.5 ? -1 : 1) * Math.min(1, sp / 2.5 + (o.motor ? 0 : 0.25));
      b.angularVelocity.y += (turn - b.angularVelocity.y) * Math.min(1, dt * 12);
      // Порожні сани самі зупиняються на схилі, щоб не втекли, поки на них сідають.
      if (!me && !e.tow) {
        const br = 1 - Math.min(1, dt * 4);
        v.x *= br;
        v.z *= br;
        if (sp < 1.2) holdSlope(b, -world.gravity.y, dt);
      }
      if (slick && deep > 0.02 && sp > 3 && Math.random() < sp * 0.05)
        for (const s of [-1, 1])
          puff(b.position.x + rt.x * s * o.half[0], b.position.y, b.position.z + rt.z * s * o.half[0], 0xf2f7ff, 0.05 + Math.random() * 0.07, 0.6, 1 + sp * 0.08, rt.x * s * 1.5 + v.x * 0.3, rt.z * s * 1.5 + v.z * 0.3);
    }
    if (e.tow && (!walk || me)) drop();
    if (e.tow) {
      const w = walk.b.position,
        dx = w.x - b.position.x,
        dz = w.z - b.position.z,
        d = Math.hypot(dx, dz);
      if (d > 14) drop();
      else {
        if (!line) {
          line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), ropeM);
          line.frustumCulled = false;
          scene.add(line);
        }
        if (d > 1.9) {
          const pull = Math.min(14, (d - 1.9) * 9) * dt * 3;
          v.x += ((dx / d) * 6 - v.x) * Math.min(1, pull / 6);
          v.z += ((dz / d) * 6 - v.z) * Math.min(1, pull / 6);
          let da = Math.atan2(-dx, -dz) - e.getYaw();
          da = Math.atan2(Math.sin(da), Math.cos(da));
          b.angularVelocity.y += (da * 4 - b.angularVelocity.y) * 0.2;
        } else {
          v.x *= 0.95;
          v.z *= 0.95;
        }
        const a = line.geometry.attributes.position.array,
          q = b.pointToWorldFrame(new CANNON.Vec3(0, 0.05, -o.half[2]));
        a.set([q.x, q.y, q.z, w.x, w.y + 0.4, w.z]);
        line.geometry.attributes.position.needsUpdate = true;
      }
    }
  };
  e.onGone = drop;
  return e;
}

export const saucer = (p) =>
  slide(p, 'Льодянка', saucerVis, { mass: 25, half: [0.25, 0.09, 0.54], glide: 0.07, grip: 1.6, turn: 2.6, dist: 3.8, camH: 1.5, seat: [-0.05, 0.3] });

export const sani = (p) =>
  slide(p, 'Сани', saniVis, { mass: 40, half: [0.24, 0.14, 0.6], glide: 0.1, grip: 6, turn: 1.7, dist: 4.2, camH: 1.7, seat: [0.19, 0.25] });

export const mobil = (p) =>
  slide(p, 'Снігохід', mobilVis, { mass: 160, half: [0.46, 0.16, 1.2], cy: -0.14, glide: 0.15, grip: 6, turn: 2, dist: 6, camH: 2.2, seat: [0.4, 0.2], motor: true });

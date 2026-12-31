// Ще п’ять місій: перегони кільцями, виживання, качки, найвища вежа, підлога — лава.
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { place } from '../entities/catalog.js';
import { boxEnt, ents, hist, maxEnts, removeEnt } from '../entities/core.js';
import { burst } from '../entities/kit.js';
import { setFrozen } from '../entities/modifiers.js';
import { stand } from '../game/seat.js';
import { setWalk, walk } from '../game/walk.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { scene } from '../render/renderer.js';
import { ground } from '../world/terrain.js';
import { endMission, fmtT, msFwd } from './missions.js';

const V3 = (x, y, z) => new CANNON.Vec3(x, y, z);

// Предмет місії: зникає разом із нею.
function own(id, p) {
  if (ents.length >= maxEnts()) return null;
  const e = place(id, p);
  if (!e || !e.parts) return null;
  if (hist[hist.length - 1] === e) hist.pop();
  e.ms = true;
  return e;
}

const me = () => (S.ctl ? S.ctl.parts[0].body.position : msFwd().o);

const drop = (l) => {
  for (const x of l || []) {
    scene.remove(x);
    x.geometry.dispose();
    x.material.dispose();
  }
};

const lum = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

function afoot() {
  stand(0);
  if (!walk) setWalk(true);
}

const least = (a, b) => a < b,
  most = (a, b) => a > b;

export const MISSIONS2 = [
  {
    id: 'rings',
    n: 'Перегони кільцями',
    d: 'Дванадцять кілець по колу: пішки, машиною, дроном — як завгодно. Проходь їх по черзі.',
    fmt: (v) => fmtT(v),
    better: least,
    start(m) {
      const { f, r, o } = msFwd();
      m.at = 0;
      m.ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.2832,
          R = 38 + Math.sin(i * 2.1) * 7,
          fw = 12 + R - Math.cos(a) * R,
          rt = Math.sin(a) * R,
          x = o.x + f.x * fw + r.x * rt,
          z = o.z + f.z * fw + r.z * rt,
          g = new THREE.Mesh(new THREE.TorusGeometry(3, 0.18, 10, 40), lum(0xffffff, 0.35)),
          pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 40, 8, 1, true), lum(0xff7a1a, 0.3));
        g.position.set(x, ground(x, z) + 2.4, z);
        g.rotation.y = S.yaw + (i ? Math.PI / 2 - a : 0);
        pole.position.set(x, g.position.y + 22, z);
        pole.visible = false;
        scene.add(g, pole);
        m.ring.push(g, pole);
      }
      this.light(m);
    },
    light(m) {
      for (let i = 0; i < 12; i++) {
        const g = m.ring[i * 2],
          now = i === m.at;
        g.material.color.setHex(now ? 0xff7a1a : i === m.at + 1 ? 0xffe14a : 0xffffff);
        g.material.opacity = now ? 0.95 : i < m.at ? 0 : 0.3;
        m.ring[i * 2 + 1].visible = now;
      }
    },
    tick(m) {
      const g = m.ring[m.at * 2],
        p = me();
      g.scale.setScalar(1 + Math.sin(m.t * 5) * 0.05);
      if (Math.hypot(p.x - g.position.x, p.y - g.position.y, p.z - g.position.z) > 3.4) return;
      burst(g.position, 24, [0xff7a1a, 0xffe14a, 0xffffff], { v: 6 });
      snd('ok', { vol: 0.8, rate: 0.9 + m.at * 0.05 });
      m.at++;
      if (m.at >= 12) return endMission(true);
      this.light(m);
    },
    status: (m) => `Кільце ${Math.min(12, m.at + 1)} з 12 · ${fmtT(m.t)}`,
    result: (m, win) => (win ? +m.t.toFixed(1) : null),
    cleanup: (m) => drop(m.ring),
  },
  {
    id: 'survive',
    n: 'Виживання',
    d: 'Зомбі йдуть звідусіль, і щоразу більше. Маєш п’ять життів: тримайся якнайдовше.',
    fmt: (v) => fmtT(v),
    better: most,
    start(m) {
      afoot();
      m.hp = 5;
      m.next = 2;
      m.cd = 0;
      m.wave = 0;
    },
    tick(m, dt) {
      const p = me();
      m.cd -= dt;
      m.next -= dt;
      const l = ents.filter((e) => e.ms && e.kind === 'Зомбі' && !e.dead);
      if (m.next <= 0 && l.length < 26) {
        m.wave++;
        m.next = Math.max(4, 11 - m.wave * 0.5);
        for (let i = 0; i < 1 + m.wave; i++) {
          const a = Math.random() * 6.28,
            x = p.x + Math.cos(a) * 20,
            z = p.z + Math.sin(a) * 20;
          own('zombie', V3(x, ground(x, z), z));
        }
      }
      if (m.cd > 0) return;
      for (const e of l) {
        const b = e.parts[0].body.position;
        if (Math.hypot(b.x - p.x, b.z - p.z) > 1.5 || Math.abs(b.y - p.y) > 1.8 || e.stun > 0) continue;
        m.cd = 1.3;
        m.hp--;
        snd('zombie', { vol: 1, rate: 1.3 });
        S.shake = Math.max(S.shake, 0.25);
        if (m.hp <= 0) return endMission(true);
        toast('Тебе вкусили! Життів: ' + m.hp);
        break;
      }
    },
    status: (m) => '♥'.repeat(Math.max(0, m.hp)) + ` · хвиля ${m.wave} · ${fmtT(m.t)}`,
    result: (m) => +m.t.toFixed(1),
  },
  {
    id: 'ducks',
    n: 'Розшук качок',
    d: 'Десять гумових качок сховалися навколо, над кожною світлий стовп. Збери всі.',
    fmt: (v) => fmtT(v),
    better: least,
    start(m) {
      const { o } = msFwd();
      m.duck = [];
      m.mark = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 6.28 + Math.random() * 0.5,
          R = 12 + Math.random() * 38,
          x = o.x + Math.cos(a) * R,
          z = o.z + Math.sin(a) * R,
          e = own('duck', V3(x, ground(x, z) + 0.4, z));
        if (!e) continue;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 9, 8, 1, true), lum(0xffe14a, 0.4));
        scene.add(pole);
        m.mark.push(pole);
        m.duck.push([e, pole]);
      }
      m.all = m.duck.length;
    },
    tick(m) {
      const p = me();
      for (let i = m.duck.length - 1; i >= 0; i--) {
        const [e, pole] = m.duck[i],
          b = e.parts[0].body.position;
        pole.position.set(b.x, b.y + 5, b.z);
        if (!e.dead && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) > 1.9) continue;
        if (!e.dead) {
          burst(b, 14, [0xffe14a, 0xffffff], { v: 3 });
          removeEnt(e);
        }
        snd('duck', { vol: 0.9 });
        pole.visible = false;
        m.duck.splice(i, 1);
      }
      if (!m.duck.length) endMission(true);
    },
    status: (m) => `Знайдено ${m.all - m.duck.length} з ${m.all} · ${fmtT(m.t)}`,
    result: (m, win) => (win ? +m.t.toFixed(1) : null),
    cleanup: (m) => drop(m.mark),
  },
  {
    id: 'highest',
    n: 'Найвища вежа',
    d: '90 секунд і 20 ящиків. Рахується найвищий ящик, що стоїть сам: не в хапачі й не заморожений.',
    fmt: (v) => v.toFixed(1).replace('.', ',') + ' м',
    better: most,
    start(m) {
      const { f, r, o } = msFwd();
      m.box = [];
      m.top = 0;
      for (let i = 0; i < 20; i++) {
        const fw = 5 + ((i / 5) | 0) * 1.4,
          rt = ((i % 5) - 2) * 1.5,
          x = o.x + f.x * fw + r.x * rt,
          z = o.z + f.z * fw + r.z * rt,
          e = own('crate', V3(x, ground(x, z), z));
        if (e) m.box.push(e);
      }
    },
    tick(m) {
      m.top = 0;
      for (const e of m.box) {
        const b = e.parts[0].body;
        if (e.dead || e.parts[0].frozen || (S.grab && S.grab.ent === e) || b.velocity.length() > 0.4) continue;
        m.top = Math.max(m.top, b.position.y + 0.5 - ground(b.position.x, b.position.z));
      }
      if (m.t >= 90) endMission(true);
    },
    status: (m) => `Висота ${m.top.toFixed(1).replace('.', ',')} м · ${Math.max(0, 90 - m.t).toFixed(0)} с`,
    result: (m) => +m.top.toFixed(1),
  },
  {
    id: 'lava',
    n: 'Підлога — лава',
    d: 'Стрибай по платформах до зеленої. Торкнешся землі — програєш.',
    fmt: (v) => fmtT(v),
    better: least,
    start(m) {
      const { f, r, o } = msFwd();
      afoot();
      m.list = [];
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(UP, S.yaw);
      let base = 0;
      for (let i = 0; i < 14; i++) base = Math.max(base, ground(o.x + f.x * i * 3.6, o.z + f.z * i * 3.6));
      for (let i = 0; i < 14; i++) {
        const fw = i * 3.6,
          rt = i && i < 13 ? Math.sin(i * 1.7) * 1.6 : 0,
          w = i === 0 || i === 13 ? 3 : 1.9 - i * 0.05,
          e = boxEnt('Платформа', [w, 0.4, w], { x: o.x + f.x * fw + r.x * rt, y: base + 1.4 + (i % 3) * 0.3, z: o.z + f.z * fw + r.z * rt }, i === 13 ? MT.neon : MT.iron, 60);
        hist.pop();
        e.ms = true;
        e.parts[0].body.quaternion.copy(q);
        setFrozen(e.parts[0], true);
        m.list.push(e);
      }
      const p = m.list[0].parts[0].body.position;
      walk.b.position.set(p.x, p.y + 0.9, p.z);
      walk.b.velocity.set(0, 0, 0);
      m.on = 0;
    },
    tick(m) {
      if (!walk) return endMission(false, false, 'треба пішки');
      const p = walk.b.position;
      m.list.forEach((e, i) => {
        const b = e.parts[0].body.position;
        if (Math.hypot(b.x - p.x, b.z - p.z) < 1.6 && p.y > b.y && p.y - b.y < 1.1) m.on = Math.max(m.on, i);
      });
      if (m.on === 13) endMission(true);
      else if (m.t > 0.6 && p.y - ground(p.x, p.z) < 0.75) {
        burst(p, 20, [0xff5a1a, 0xffcc33], { v: 4 });
        endMission(false, false, 'торкнувся лави');
      }
    },
    status: (m) => `Платформа ${m.on + 1} з 14 · ${fmtT(m.t)}`,
    result: (m, win) => (win ? +m.t.toFixed(1) : null),
  },
];

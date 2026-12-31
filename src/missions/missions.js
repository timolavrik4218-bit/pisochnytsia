// Місії та рекорди.
import { MISSIONS2 } from './more.js';
import * as THREE from 'three';
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { boxEnt, ents, hist, removeEnt } from '../entities/core.js';
import { applyPaint } from '../entities/modifiers.js';
import { slime } from '../entities/npc.js';
import { target } from '../entities/sport.js';
import { walk } from '../game/walk.js';
import { UP } from '../physics/world.js';
import { MT } from '../render/materials.js';
import { cam, scene } from '../render/renderer.js';
import { hot, selectSlot } from '../ui/hotbar.js';
import { closeSheets } from '../ui/panels.js';
import { exitCtl } from '../vehicles/control.js';
import { drape, ground } from '../world/terrain.js';

export let mission = null;

const BEST = (() => {
  try {
    return JSON.parse(localStorage.getItem('pis_best') || '{}') || {};
  } catch (e) {
    return {};
  }
})();

const saveBest = () => {
  try {
    localStorage.setItem('pis_best', JSON.stringify(BEST));
  } catch (e) {}
};

export const fmtT = (t) => {
  const m = Math.floor(t / 60),
    sec = t - m * 60;
  return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
};

export function msFwd() {
  return {
    f: new THREE.Vector3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)),
    r: new THREE.Vector3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)),
    o: walk ? walk.b.position : cam.position,
  };
}

const onGround = (x, z) => new CANNON.Vec3(x, ground(x, z), z);

function msTag(e) {
  hist.pop();
  e.ms = true;
  return e;
}

const BASE = [
  {
    id: 'range',
    n: 'Тир',
    d: '60 секунд: влучай у мішені чим завгодно. Яблучко — 50 очок.',
    fmt: (v) => v + ' очок',
    better: (a, b) => a > b,
    start(m) {
      const { f, r, o } = msFwd();
      for (const [d, sd] of [
        [12, -3],
        [20, 4],
        [30, 0],
      ])
        msTag(target(onGround(o.x + f.x * d + r.x * sd, o.z + f.z * d + r.z * sd)));
      S.score = 0;
      $('#score').style.display = 'none';
      const i = hot.findIndex((x) => x && x.t === 'tool' && x.id === 'launcher');
      if (i >= 0) selectSlot(i);
    },
    tick(m) {
      if (m.t >= 60) endMission(true);
    },
    status(m) {
      return 'Залишилось ' + Math.max(0, 60 - m.t).toFixed(0) + ' с · очки: ' + S.score;
    },
    result() {
      return S.score;
    },
  },
  {
    id: 'slimes',
    n: 'Хвилі слаймів',
    d: '4 хвилі слаймів стрибають на тебе. Знищ усіх якнайшвидше: гармата, гранати, лазер, турель.',
    fmt: (v) => fmtT(v),
    better: (a, b) => a < b,
    start(m) {
      m.wave = 0;
      m.next = 1.5;
      m.alive = 0;
    },
    tick(m, dt) {
      m.alive = ents.filter((e) => e.slime && e.ms && !e.dead).length;
      if (m.alive) return;
      if (m.wave >= 4) {
        endMission(true);
        return;
      }
      m.next -= dt;
      if (m.next > 0) return;
      m.wave++;
      m.next = 2;
      const { o } = msFwd();
      for (let i = 0; i < m.wave + 1; i++) {
        const a = Math.random() * Math.PI * 2,
          R0 = 16 + Math.random() * 8;
        msTag(slime(onGround(o.x + Math.cos(a) * R0, o.z + Math.sin(a) * R0), 3));
      }
      toast('Хвиля ' + m.wave + '!');
    },
    status(m) {
      return 'Хвиля ' + m.wave + '/4 · слаймів: ' + m.alive + ' · ' + fmtT(m.t);
    },
    result(m, win) {
      return win ? +m.t.toFixed(1) : null;
    },
  },
  {
    id: 'tower',
    n: 'Знеси вежу',
    d: 'Вежа з 24 ящиків. За 45 секунд повали її всю.',
    fmt: (v) => (v >= 1000 ? 'уся за ' + fmtT(45 - (v - 1000)) : v + '%'),
    better: (a, b) => a > b,
    start(m) {
      const { f, r, o } = msFwd(),
        q = new CANNON.Quaternion();
      q.setFromAxisAngle(UP, S.yaw);
      m.box = [];
      const tx = o.x + f.x * 22,
        tz = o.z + f.z * 22,
        put = [];
      let y0 = 0;
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) y0 = Math.max(y0, ground(tx + i, tz + j));
      for (let l = 0; l < 6; l++)
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 2; j++) {
            const x = o.x + f.x * 22 + r.x * (i - 0.5) * 1.02 + f.x * (j - 0.5) * 1.02,
              z = o.z + f.z * 22 + r.z * (i - 0.5) * 1.02 + f.z * (j - 0.5) * 1.02,
              e = msTag(boxEnt('Ящик', [1, 1, 1], { x, y: y0 + 0.55 + l * 1.02, z }, MT.crate, 10));
            const b = e.parts[0].body;
            b.quaternion.copy(q);
            b.sleep();
            e.p0 = b.position.clone();
            m.box.push(e);
          }
    },
    tick(m) {
      m.pct = Math.round(
        (m.box.filter((e) => e.dead || e.parts[0].body.position.distanceTo(e.p0) > 0.8).length /
          m.box.length) *
          100,
      );
      if (m.pct >= 100) endMission(true);
      else if (m.t >= 45) endMission(false);
    },
    status(m) {
      return 'Повалено ' + (m.pct || 0) + '% · ' + Math.max(0, 45 - m.t).toFixed(0) + ' с';
    },
    result(m, win) {
      return win ? 1000 + Math.max(0, +(45 - m.t).toFixed(1)) : m.pct || 0;
    },
  },
  {
    id: 'delivery',
    n: 'Доставка',
    d: 'Доправ помаранчевий ящик у зелене коло за 2 хвилини: Хапачем, машиною, дроном чи мотузкою.',
    fmt: (v) => fmtT(v),
    better: (a, b) => a < b,
    start(m) {
      const { f, r, o } = msFwd();
      const c = msTag(
        boxEnt('Вантаж', [1, 1, 1], { x: o.x + f.x * 8, y: ground(o.x + f.x * 8, o.z + f.z * 8) + 0.7, z: o.z + f.z * 8 }, MT.crate, 10),
      );
      c.paint = 6;
      applyPaint(c);
      m.crate = c;
      const zp = new THREE.Vector3(o.x + f.x * 38 + r.x * 6, 0, o.z + f.z * 38 + r.z * 6);
      const zm = new THREE.Mesh(
        new THREE.RingGeometry(2.2, 2.6, 40),
        new THREE.MeshBasicMaterial({
          color: 0x34c759,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      zm.rotation.x = -Math.PI / 2;
      zp.y = ground(zp.x, zp.z);
      zm.position.set(zp.x, 0, zp.z);
      drape(zm, 0.04);
      const zd = new THREE.Mesh(
        new THREE.CircleGeometry(2.2, 40),
        new THREE.MeshBasicMaterial({ color: 0x34c759, transparent: true, opacity: 0.2, depthWrite: false }),
      );
      zd.rotation.x = -Math.PI / 2;
      zd.position.set(zp.x, 0, zp.z);
      drape(zd, 0.03);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 14, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x34c759, transparent: true, opacity: 0.35, depthWrite: false }),
      );
      pole.position.set(zp.x, zp.y + 7, zp.z);
      scene.add(zm, zd, pole);
      m.zone = { p: zp, meshes: [zm, zd, pole] };
      m.hold = 0;
      m.dist = 99;
    },
    tick(m, dt) {
      const c = m.crate;
      if (c.dead) {
        endMission(false, false, 'вантаж знищено');
        return;
      }
      const q = c.parts[0].body.position,
        v = c.parts[0].body.velocity;
      m.dist = Math.hypot(q.x - m.zone.p.x, q.z - m.zone.p.z);
      if (m.dist < 2.2 && q.y - m.zone.p.y < 3 && v.length() < 1.5) {
        m.hold += dt;
        if (m.hold > 1) endMission(true);
      } else m.hold = 0;
      if (m.t >= 120 && mission) endMission(false);
    },
    status(m) {
      return 'До кола ' + m.dist.toFixed(0) + ' м · ' + fmtT(Math.max(0, 120 - m.t));
    },
    result(m, win) {
      return win ? +m.t.toFixed(1) : null;
    },
    cleanup(m) {
      for (const x of m.zone.meshes) {
        scene.remove(x);
        x.geometry.dispose();
        x.material.dispose();
      }
    },
  },
];

let MISSIONS = BASE;

export function renderMs() {
  if (MISSIONS === BASE) MISSIONS = [...BASE, ...MISSIONS2];
  const el = $('#msList');
  el.innerHTML = '';
  MISSIONS.forEach((M, i) => {
    const r = document.createElement('div');
    r.className = 'ms';
    const t = document.createElement('span');
    const st = document.createElement('strong');
    st.textContent = M.n;
    t.append(
      st,
      document.createTextNode(M.d + (BEST[M.id] != null ? ' Рекорд: ' + M.fmt(BEST[M.id]) + '.' : '')),
    );
    const b = document.createElement('button');
    b.className = 'pill on';
    b.textContent = 'Почати';
    b.onclick = () => startMission(i);
    r.append(t, b);
    el.append(r);
  });
}

export function startMission(i) {
  if (MISSIONS === BASE) MISSIONS = [...BASE, ...MISSIONS2];
  if (mission) endMission(false, true);
  if (S.ctl) exitCtl();
  const M = MISSIONS[i];
  closeSheets();
  mission = { M, t: 0 };
  try {
    M.start(mission);
  } catch (err) {
    mission = null;
    toast('Не вдалося почати місію');
    return;
  }
  S.msHudT = 0;
  renderMsHud();
  toast('Місія: ' + M.n);
}

export function renderMsHud() {
  if (!mission) return;
  const el = $('#mission');
  el.style.display = 'block';
  if (!el.querySelector('#msQ')) {
    el.innerHTML =
      '<b id="msN"></b><span id="msS"></span><div class="row"><button class="pill" id="msQ">Здатися</button></div>';
    $('#msQ').onclick = () => endMission(false, false, 'здався');
  }
  $('#msN').textContent = mission.M.n;
  $('#msS').textContent = mission.M.status(mission);
}

export function endMission(win, silent, reason) {
  if (!mission) return;
  const m = mission,
    M = m.M;
  mission = null;
  let val = null;
  if (reason !== 'здався')
    try {
      val = M.result(m, win);
    } catch (e) {}
  if (M.cleanup)
    try {
      M.cleanup(m);
    } catch (e) {}
  for (const e of ents.slice()) if (e.ms) removeEnt(e);
  const el = $('#mission');
  if (silent) {
    el.style.display = 'none';
    return;
  }
  let rec = false;
  if (val != null && (BEST[M.id] == null || M.better(val, BEST[M.id]))) {
    BEST[M.id] = val;
    saveBest();
    rec = true;
  }
  el.innerHTML = '';
  const b = document.createElement('b');
  b.textContent = M.n + ': ' + (val != null ? (win ? 'готово, ' : '') + M.fmt(val) : reason || 'не вдалося');
  const sp = document.createElement('span');
  sp.textContent = rec ? 'Новий рекорд!' : BEST[M.id] != null ? 'Рекорд: ' + M.fmt(BEST[M.id]) : '';
  const row = document.createElement('div');
  row.className = 'row';
  const ag = document.createElement('button');
  ag.className = 'pill on';
  ag.textContent = 'Ще раз';
  ag.onclick = () => startMission(MISSIONS.indexOf(M));
  const cl = document.createElement('button');
  cl.className = 'pill';
  cl.textContent = 'Закрити';
  cl.onclick = () => {
    el.style.display = 'none';
  };
  row.append(ag, cl);
  el.append(b, sp, row);
  el.style.display = 'block';
  snd(win ? 'win' : 'lose', { vol: 0.7 });
}

// Поверх гри: мінімапа, прилади, вигляд прицілу, знімок екрана, запам'ятовані місця.
import { photoIn } from './view.js';
import { snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { S } from '../core/state.js';
import { ents } from '../entities/core.js';
import { movesOff } from '../game/moves.js';
import { best, bump } from '../game/progress.js';
import { walk } from '../game/walk.js';
import { MP } from '../multiplayer/room.js';
import { cam, cv } from '../render/renderer.js';
import { ground } from '../world/terrain.js';

/* Де гравець */

export function where() {
  if (S.ctl) {
    const b = S.ctl.parts[0].body;
    return { p: b.position, v: b.velocity, foot: 0.6 };
  }
  if (walk) return { p: walk.b.position, v: walk.b.velocity, foot: 0.4 };
  return { p: cam.position, v: null, foot: 0 };
}

const facing = () => (S.ctl ? (S.ctl.getYaw ? S.ctl.getYaw() : S.ctl.yaw) : S.yaw) || 0;

/* Приціл */

export const CROSS = ['Хрест', 'Крапка', 'Коло', 'Проміжок', 'Без прицілу'];

export const CROSS_C = ['#ffffff', '#ff7a1a', '#3affc8', '#ff4a5a', '#ffe14a'];

export const CROSS_CN = ['Білий', 'Помаранчевий', 'Бірюзовий', 'Червоний', 'Жовтий'];

export function applyCross() {
  const el = $('#cross');
  el.dataset.look = CROSS[SET.cross] ? SET.cross : 0;
  el.style.setProperty('--cr', CROSS_C[SET.crossC] || CROSS_C[0]);
}

/* Мінімапа */

let R = 70; // скільки метрів видно від центра

const cvm = $('#mini'),
  g = cvm.getContext('2d');

const COLS = [
  [/зомбі|слайм|турель/i, '#ff4a4a'],
  [/собака|курча|пінгвін|кіт|корова|лялька|робот|сніговик/i, '#7dff9a'],
  [/бомба|вибух|динаміт|міна|ракет|граната/i, '#ffb347'],
];

const tone = (e) => e.mapC || (e.mapC = e.vehicle || /дрон|гелікоптер/i.test(e.kind) ? '#5ad1ff' : (COLS.find(([r]) => r.test(e.kind)) || [0, '#cfd6df'])[1]);

function drawMini() {
  R = SET.miniR || 70;
  const w = cvm.width,
    c = w / 2,
    k = c / R,
    { p } = where(),
    a = facing(),
    s = Math.sin(a),
    q = Math.cos(a),
    at = (x, z) => {
      const dx = x - p.x,
        dz = z - p.z;
      return [c + (dx * q - dz * s) * k, c + (dx * s + dz * q) * k];
    };
  g.clearRect(0, 0, w, w);
  g.save();
  g.beginPath();
  g.arc(c, c, c - 2, 0, 7);
  g.fillStyle = '#10141ab8';
  g.fill();
  g.clip();
  // Пагорби: що вище земля, то світліше.
  const n = 14,
    z0 = (R * 2) / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const lx = (i + 0.5) * z0 - R,
        lz = (j + 0.5) * z0 - R,
        h = ground(p.x + lx * q + lz * s, p.z - lx * s + lz * q);
      if (h < 0.3) continue;
      g.fillStyle = `rgba(150,190,130,${Math.min(0.5, h / 40)})`;
      g.fillRect((i * w) / n, (j * w) / n, w / n + 1, w / n + 1);
    }
  g.strokeStyle = '#ffffff22';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(c, c, c / 2, 0, 7);
  g.stroke();
  for (const e of ents) {
    if (e.dead || e === S.ctl) continue;
    const b = e.parts[0].body.position,
      [x, y] = at(b.x, b.z);
    if (x < 0 || y < 0 || x > w || y > w) continue;
    g.fillStyle = tone(e);
    const r = e.parts.length > 1 || e.vehicle ? 3.4 : 2.2;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const v of MP.av.values()) {
    const [x, y] = at(v.g.position.x, v.g.position.z);
    g.fillStyle = v.col || '#fff';
    g.beginPath();
    g.arc(Math.max(6, Math.min(w - 6, x)), Math.max(6, Math.min(w - 6, y)), 5, 0, 7);
    g.fill();
  }
  marks.forEach((m, i) => {
    if (!m) return;
    let [x, y] = at(m[0], m[2]);
    const d = Math.hypot(x - c, y - c),
      l = c - 12;
    if (d > l) {
      x = c + ((x - c) * l) / d;
      y = c + ((y - c) * l) / d;
    }
    g.fillStyle = '#ffe14a';
    g.font = '700 15px Rubik,sans-serif';
    g.textAlign = 'center';
    g.fillText(i + 1, x, y + 5);
  });
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.moveTo(c, c - 9);
  g.lineTo(c + 6, c + 7);
  g.lineTo(c, c + 3);
  g.lineTo(c - 6, c + 7);
  g.fill();
  // Північ
  const nx = c + s * (c - 11),
    ny = c - q * (c - 11);
  g.restore();
  g.fillStyle = '#fff';
  g.font = '700 14px Rubik,sans-serif';
  g.textAlign = 'center';
  g.fillText('Пн', nx, ny + 5);
}

export function toggleMini() {
  SET.mini = !SET.mini;
  saveSet();
  applyOverlay();
  toast(SET.mini ? 'Мінімапу увімкнено' : 'Мінімапу вимкнено');
}

/* Прилади */

const WIND = ['Пн', 'Пн-Зх', 'Зх', 'Пд-Зх', 'Пд', 'Пд-Сх', 'Сх', 'Пн-Сх'];

let lastP = null;

function drawHud(dt) {
  const { p, v, foot } = where(),
    sp = v ? v.length() : lastP ? Math.min(400, Math.hypot(p.x - lastP[0], p.y - lastP[1], p.z - lastP[2]) / dt) : 0,
    a = ((facing() % 6.2832) + 6.2832) % 6.2832,
    dg = Math.round(360 - (a * 180) / Math.PI) % 360;
  lastP = [p.x, p.y, p.z];
  $('#hud').textContent = `${Math.round(sp * 3.6)} км/год · висота ${Math.max(0, p.y - foot - ground(p.x, p.z)).toFixed(1).replace('.', ',')} м · X ${Math.round(p.x)} Z ${Math.round(p.z)} · ${WIND[Math.round(a / 0.7854) % 8]} ${dg}°`;
}

export function applyOverlay() {
  document.body.classList.toggle('mini', !!SET.mini);
  document.body.classList.toggle('hud', !!SET.hud);
}

let t = 0;

export function overlayTick(dt) {
  if (S.ctl) best('drive', S.ctl.parts[0].body.velocity.length() * 3.6);
  t += dt;
  if (t < 0.12) return;
  if (SET.mini) drawMini();
  if (SET.hud) drawHud(t);
  t = 0;
}

/* Знімок екрана */

let ask = false;

export const photo = () => photoIn(SET.shotT || 0, () => (ask = true));

// Одразу після малювання: пізніше полотно вже порожнє.
export function photoTick() {
  if (!ask) return;
  ask = false;
  cv.toBlob((b) => {
    if (!b) {
      toast('Не вдалося зробити знімок');
      return;
    }
    const a = document.createElement('a'),
      d = new Date(),
      z = (n) => String(n).padStart(2, '0');
    a.href = URL.createObjectURL(b);
    a.download = `pisochnytsia-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    snd('click', { vol: 0.8, rate: 0.7 });
    toast('Знімок збережено в завантаження');
    bump('photo');
  }, 'image/png');
}

/* Місця */

export let marks = [null, null, null];

try {
  const m = JSON.parse(localStorage.getItem('pis_marks') || 'null');
  if (Array.isArray(m)) marks = [0, 1, 2].map((i) => (Array.isArray(m[i]) && m[i].length === 4 && m[i].every(Number.isFinite) ? m[i] : null));
} catch (e) {}

export function setMark(i) {
  const p = walk ? walk.b.position : cam.position;
  marks[i] = [p.x, p.y, p.z, S.yaw];
  try {
    localStorage.setItem('pis_marks', JSON.stringify(marks));
  } catch (e) {}
  toast('Місце ' + (i + 1) + ' запам’ятано');
}

let next = 0;

export function goMark(i) {
  const m = marks[i];
  if (!m) return;
  if (S.ctl) {
    toast('Спершу вийди з техніки');
    return;
  }
  next = i + 1;
  movesOff();
  const y = Math.max(m[1], ground(m[0], m[2]) + 0.45);
  if (walk) {
    walk.b.position.set(m[0], y, m[2]);
    walk.b.previousPosition.copy(walk.b.position);
    walk.b.velocity.set(0, 0, 0);
  }
  cam.position.set(m[0], y + (walk ? 1.25 : 0), m[2]);
  S.yaw = m[3];
  snd('warp', { vol: 0.6 });
  toast('Місце ' + (i + 1));
}

export function markKey() {
  for (let k = 0; k < 3; k++)
    if (marks[(next + k) % 3]) {
      goMark((next + k) % 3);
      return;
    }
  toast('Запам’ятай місце: Меню → Сцена → Місця');
}

// Джетпак: паливо, тяга, турбо, зависання й заправка.
import { hold, snd } from '../audio/audio.js';
import { $, toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { SET, saveSet } from '../core/settings.js';
import { ents } from '../entities/core.js';
import { world } from '../physics/world.js';
import { puff } from '../render/particles.js';

export const JET_MODES = ['Треба заправляти', 'Сам заправляється', 'Безкінечне'];

const KEY = 'pis_jet',
  BURN = 9, // % за секунду: повного бака вистачає приблизно на 11 с
  TURBO = 2.4, // у стільки разів більше їсть турбо
  HOVER = 6,
  SPARE = 12, // запас, який на землі набігає сам, щоб не лишитися зовсім без джетпака
  NEAR = 3.4; // з якої відстані дістає шланг заправки

export const jetMode = () => (JET_MODES[SET.jet] ? SET.jet : 0);

export function setJetMode(i) {
  SET.jet = i;
  saveSet();
}

let fuel = 100,
  saved = 100,
  dry = false, // щойно скінчилося
  low = 0,
  told = 0,
  fill = 0, // скільки ще показувати, що йде заправка
  text = '';

try {
  const v = parseFloat(localStorage.getItem(KEY));
  if (v >= 0 && v <= 100) fuel = saved = v;
} catch (e) {}

export const jetFuel = () => fuel;

// Доливає в бак до n % і повертає, скільки влізло.
export function addFuel(n) {
  const k = Math.max(0, Math.min(n, 100 - fuel));
  fuel += k;
  if (k > 0) {
    fill = 0.25;
    dry = false;
  }
  return k;
}

const say = (t) => {
  if (t === text) return;
  text = t;
  $('#mode').textContent = t || 'Ходьба';
};

function spend(k) {
  if (jetMode() === 2) return;
  fuel = Math.max(0, fuel - k);
  if (fuel < 20 && low <= 0) {
    low = 1.2;
    snd('lowFuel', { vol: 0.5 });
  }
  if (!fuel && !dry) {
    dry = true;
    toast('Паливо скінчилося. Стань біля «Заправки» або вилий у бак каністру інструментом «Дія»');
  }
}

// Щокадру під час ходьби. up — тяга, down — зависання, turbo — прискорення.
export function jetTick(w, dt, { up, down, turbo, us }) {
  const v = w.b.velocity,
    p = w.b.position,
    onFoot = w.gT > 0,
    has = fuel > 0 || jetMode() === 2,
    can = !onFoot && has && w.jcd <= 0 && !(w.frozenT > 0);
  low -= dt;
  let power = 0;
  if (can && up) {
    turbo = turbo && (fuel > 0 || jetMode() === 2);
    power = turbo ? 1 : 0.6;
    const top = turbo ? 15 : 7,
      s = v.y * us;
    if (s < top) v.y = us * Math.min(top, Math.max(s, -14) + (turbo ? 46 : 26) * dt);
    spend(BURN * (turbo ? TURBO : 1) * dt);
  } else if (can && down) {
    // Зависання: тримає висоту, гасить падіння.
    power = 0.35;
    v.y += (0 - v.y) * Math.min(1, dt * 7) - world.gravity.y * dt;
    spend(HOVER * dt);
  }
  if (power) {
    const s = Math.sin(S.yaw),
      c = Math.cos(S.yaw);
    for (const k of [-0.16, 0.16])
      puff(p.x + c * k + s * 0.3, p.y + 0.1 * us, p.z - s * k + c * 0.3, Math.random() < 0.5 ? 0xff7a1a : 0xffcc33, 0.07 + power * 0.07, 0.3, v.y - 5 * us);
  }
  if (power) hold('jet', 'jet', { vol: 0.35 + power * 0.45, rate: 0.8 + power * 0.5 });
  const mode = jetMode();
  if (onFoot && mode === 1) addFuel(34 * dt);
  else if (onFoot && mode === 0 && fuel < SPARE) {
    fuel = Math.min(SPARE, fuel + 2.5 * dt);
    dry = false;
  }
  station(p, dt);
  if (fill > 0) fill -= dt;
  say(
    fill > 0 && mode !== 1
      ? 'Заправка · ' + Math.round(fuel) + '%'
      : power
        ? (power > 0.9 ? 'Джетпак · турбо' : power < 0.5 ? 'Джетпак · зависання' : 'Джетпак') + (mode === 2 ? '' : ' · паливо ' + Math.ceil(fuel) + '%')
        : '',
  );
  gauge();
  if (Math.abs(fuel - saved) > 1) {
    saved = fuel;
    try {
      localStorage.setItem(KEY, fuel.toFixed(1));
    } catch (e) {}
  }
}

// Заправка поруч сама наповнює бак. Працює й тоді, коли її поставив друг.
function station(p, dt) {
  if (fuel >= 100 || jetMode() === 2) return;
  for (const e of ents) {
    if (!e.pump || e.dead || e.on === false) continue;
    const q = e.parts[0].body.position;
    if (Math.hypot(q.x - p.x, q.y - p.y - 0.4, q.z - p.z) > NEAR) continue;
    addFuel(28 * dt);
    hold('fill', 'pump', { vol: 0.35 });
    e.hoseT = 0.2;
    e.hoseTo = { x: p.x, y: p.y + 0.6, z: p.z };
    if (fuel >= 100) {
      snd('full', { vol: 0.6 });
      toast('Бак повний');
    } else if (performance.now() - told > 20000) {
      told = performance.now();
      toast('Заправка: постій поруч, поки бак наповниться');
    }
    return;
  }
}

let shown = -1;

function gauge() {
  const inf = jetMode() === 2,
    k = inf ? 100 : Math.round(fuel);
  if (k === shown) return;
  shown = k;
  const el = $('#jet');
  el.firstElementChild.style.height = k + '%';
  el.classList.toggle('low', k < 20);
  el.setAttribute('aria-label', 'Паливо джетпака ' + k + '%');
}

// Гравець перестав ходити.
export function jetOff() {
  text = '';
  try {
    localStorage.setItem(KEY, fuel.toFixed(1));
  } catch (e) {}
}

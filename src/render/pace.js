// Тримає плавність: коли пристрій не встигає, зменшує спершу густоту трави, потім чіткість картинки.
import { EXE } from '../core/exe.js';
import { SET, saveSet } from '../core/settings.js';
import { fsrRatio, fsrReady } from './fsr.js';
import { R, resize, shrink } from './renderer.js';

export const pace = {
  avg: 25, // середній час кадру, мс
  grass: 0.7, // частка стебел
  sharp: 1, // частка чіткості
};

let base = 1,
  prev = 0,
  check = 0,
  odd = false,
  mostGrass = 1, // більше цього пристрій уже не встигав
  mostSharp = 1;

function apply() {
  const k = fsrRatio(),
    full = Math.min(devicePixelRatio || 1, 2);
  let ratio = base * pace.sharp;
  shrink.k = 1;
  // З FSR картинка на екрані завжди повного розміру, меншає лише сцена.
  if (k > 1 && fsrReady(apply)) {
    shrink.k = Math.min(1 / k, base / full) * pace.sharp;
    ratio = full;
  }
  if (R.getPixelRatio() === ratio) return;
  R.setPixelRatio(ratio);
  resize();
}

export const refit = () => apply();

// Розмитішою за це картинку не робимо.
const least = () => Math.max(0.65, Math.min(1, 0.45 * fsrRatio()));

export function setFsr(i) {
  SET.fsr = i;
  saveSet();
  pace.sharp = mostSharp = 1;
  apply();
}

// Звичайна чіткість для вибраної якості.
export function setSharp(ratio) {
  base = ratio;
  apply();
}

/* Коли малювати кадр */

let due = 0,
  drawn = 0,
  hz = 60; // частота екрана

// В exe з G-Sync екран чекає на гру, тож частоту задаємо самі.
const free = () => !!(EXE && EXE.vrr);

if (EXE) {
  const ask = () => EXE.hz().then((v) => (hz = v || hz));
  ask();
  addEventListener('resize', ask);
}

// Найбільша частота кадрів, за якої G-Sync ще працює: трохи нижча за частоту екрана (60 → 59, 144 → 138, 240 → 224).
export const ceiling = (v) => v - (v * v) / 3600;

let steps = [],
  seen = 0;

// Браузер частоти екрана не каже. Найкоротші проміжки між кадрами — це і є його такт.
function measure(now) {
  const d = now - seen;
  seen = now;
  if (d < 2 || d > 100) return;
  steps.push(d);
  if (steps.length < 60) return;
  hz = 1000 / steps.sort((a, b) => a - b)[15];
  steps = [];
}

// Чи час малювати кадр за вибраного обмеження FPS. Запізнення зараховуємо, щоб середня частота була точною.
export function frameDue(now) {
  const cap = SET.cap;
  if (free()) {
    // Екран чекає на кадр, тож важливі рівні проміжки: велике запізнення не наздоганяємо.
    // А трохи завчасний кадр не пропускаємо, а дочікуємо тут: після порожнього Chromium дає наступний аж через 16 мс.
    let t = performance.now();
    while (t < due - 0.05 && t > due - 5) t = performance.now();
    due = (t - due < 2 ? due : t) + 1000 / Math.min(cap || Infinity, ceiling(hz));
    return true;
  }
  if (SET.vrr && !EXE) {
    // Кожен кадр показуємо однакову кількість тактів екрана: 60 FPS на 144 Гц без цього смикаються.
    measure(now);
    const tick = 1000 / hz,
      n = cap ? Math.max(1, Math.round(hz / cap)) : 1;
    if (now - drawn < tick * (n - 0.5)) return false;
    drawn = now;
    return true;
  }
  if (!cap) return true;
  const step = 1000 / cap,
    late = now - due;
  if (late < -step * 0.08 && late > -step * 2) return false;
  due = now + step - (late > 0 && late < step ? late : 0);
  return true;
}

let lag = 1; // за скільки до кадру про нього просити, мс

// Наступний такт. Коли екран не стримує гру, чекаємо таймером, щоб не гріти процесор марно.
export function nextFrame(f) {
  if (!free()) {
    requestAnimationFrame(f);
    return;
  }
  const from = performance.now(),
    at = Math.max(from, due - lag),
    ask = () =>
      requestAnimationFrame((now) => {
        const real = Math.min(12, performance.now() - at);
        lag += (real - lag) * (real < lag ? 0.3 : 0.1);
        f(now);
      });
  if (at - from > 1) setTimeout(ask, at - from);
  else ask();
}

export function paceTick() {
  const now = performance.now(),
    ms = now - prev,
    // Рідкі кадри через обмеження FPS не означають, що пристрій не встигає.
    want = SET.cap ? 1000 / SET.cap : 0,
    slow = Math.max(36, want * 1.15),
    fine = Math.max(24, want * 1.05);
  prev = now;
  // Тіні оновлюються через кадр, якщо пристрій не встигає.
  odd = !odd;
  R.shadowMap.autoUpdate = pace.avg < fine;
  if (odd) R.shadowMap.needsUpdate = true;
  if (ms > 250) return;
  pace.avg += (ms - pace.avg) * 0.06;
  if (now < check) return;
  check = now + 700;
  mostGrass = Math.min(1, mostGrass + 0.001);
  mostSharp = Math.min(1, mostSharp + 0.001);
  if (pace.avg > slow) {
    if (pace.grass > 0.4) pace.grass = mostGrass = Math.max(0.35, pace.grass * 0.85);
    else if (pace.sharp > least() + 0.01) {
      pace.sharp = mostSharp = Math.max(least(), pace.sharp - 0.08);
      apply();
    }
  } else if (pace.avg < fine) {
    if (pace.sharp < mostSharp - 0.05) {
      pace.sharp = Math.min(mostSharp, pace.sharp + 0.08);
      apply();
    } else pace.grass = Math.min(mostGrass, pace.grass * 1.05);
  }
}

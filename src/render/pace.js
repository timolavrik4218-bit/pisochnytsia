// Тримає плавність: коли пристрій не встигає, зменшує спершу густоту трави, потім чіткість картинки.
import { SET } from '../core/settings.js';
import { R, resize } from './renderer.js';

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
  R.setPixelRatio(base * pace.sharp);
  resize();
}

// Звичайна чіткість для вибраної якості.
export function setSharp(ratio) {
  base = ratio;
  apply();
}

let due = 0;

// Чи час малювати кадр за вибраного обмеження FPS. Запізнення зараховуємо, щоб середня частота була точною.
export function frameDue(now) {
  if (!SET.cap) return true;
  const step = 1000 / SET.cap,
    late = now - due;
  if (late < -step * 0.08 && late > -step * 2) return false;
  due = now + step - (late > 0 && late < step ? late : 0);
  return true;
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
    else if (pace.sharp > 0.66) {
      pace.sharp = mostSharp = Math.max(0.65, pace.sharp - 0.08);
      apply();
    }
  } else if (pace.avg < fine) {
    if (pace.sharp < mostSharp - 0.05) {
      pace.sharp = Math.min(mostSharp, pace.sharp + 0.08);
      apply();
    } else pace.grass = Math.min(mostGrass, pace.grass * 1.05);
  }
}

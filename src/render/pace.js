// Тримає плавність: коли пристрій не встигає, зменшує спершу густоту трави, потім чіткість картинки.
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

export function paceTick() {
  const now = performance.now(),
    ms = now - prev;
  prev = now;
  // Тіні оновлюються через кадр, якщо пристрій не встигає.
  odd = !odd;
  R.shadowMap.autoUpdate = pace.avg < 24;
  if (odd) R.shadowMap.needsUpdate = true;
  if (ms > 250) return;
  pace.avg += (ms - pace.avg) * 0.06;
  if (now < check) return;
  check = now + 700;
  mostGrass = Math.min(1, mostGrass + 0.001);
  mostSharp = Math.min(1, mostSharp + 0.001);
  if (pace.avg > 36) {
    if (pace.grass > 0.4) pace.grass = mostGrass = Math.max(0.35, pace.grass * 0.85);
    else if (pace.sharp > 0.66) {
      pace.sharp = mostSharp = Math.max(0.65, pace.sharp - 0.08);
      apply();
    }
  } else if (pace.avg < 24) {
    if (pace.sharp < mostSharp - 0.05) {
      pace.sharp = Math.min(mostSharp, pace.sharp + 0.08);
      apply();
    } else pace.grass = Math.min(mostGrass, pace.grass * 1.05);
  }
}

// Режим керування: ПК (миша й клавіатура) або сенсорний екран.
import { SET, saveSet } from './settings.js';

const fine = matchMedia('(hover: hover) and (pointer: fine)');

// SET.input: 0 — автоматично, 1 — ПК, 2 — сенсорне.
export const pc = () => SET.input === 1 || (SET.input !== 2 && fine.matches);

export function applyDevice() {
  document.body.classList.toggle('pc', pc());
  document.body.classList.toggle('nokeys', !!SET.nokeys);
}

export function setInput(i) {
  SET.input = i;
  saveSet();
  applyDevice();
}

export function toggleKeys() {
  SET.nokeys = !SET.nokeys;
  saveSet();
  applyDevice();
}

fine.addEventListener('change', applyDevice);

const WORDS = [
  ['Джойстик: вгору — газ, вниз — гальмо й задній хід, вбік — кермо', 'W — газ, S — гальмо й задній хід, A/D — кермо'],
  ['Джойстик униз — ніс угору, вгору — донизу, вбік — поворот', 'S — ніс угору, W — донизу, A/D — поворот'],
  ['▲▼ — далі чи ближче', 'Коліщатко — далі чи ближче, ПКМ — закріпити в повітрі'],
  ['тримай палець на екрані', 'тримай ліву кнопку миші'],
  ['торкнись екрана', 'клацни'],
  ['Торкнись', 'Торкнись прицілом'],
  ['торкнись', 'торкнись прицілом'],
  ['торкайся', 'торкайся прицілом'],
  ['Джойстик', 'WASD'],
  ['джойстик', 'WASD'],
  ['▲▼', 'Пробіл і Shift'],
  ['▲', 'Пробіл'],
  ['▼', 'Shift'],
  ['Свайп', 'Миша'],
  ['свайп', 'миша'],
];

// Підказки написані для дотиків; на ПК підставляємо назви клавіш.
export function words(t) {
  if (!pc() || !t) return t;
  for (const [a, b] of WORDS) t = t.replaceAll(a, b);
  return t;
}

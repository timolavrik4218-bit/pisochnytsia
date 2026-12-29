// Автозбереження: сцена, місце гравця, техніка, сніг зі стежками й час доби лишаються в браузері між запусками.
import { $, toast } from '../core/dom.js';
import { SET } from '../core/settings.js';
import { S } from '../core/state.js';
import { addScore } from '../entities/sport.js';
import { MP } from '../multiplayer/room.js';
import { setTOD } from '../render/environment.js';
import { control } from '../vehicles/control.js';
import { restore, snapshot } from './saves.js';
import { setWalk, walk } from './walk.js';

const KEY = 'pis_auto',
  TRY = 'pis_auto_try';

let on = false; // поки сцена не відновлена, нічого не перезаписуємо

export function autosave() {
  // У кімнаті друга світ чужий: своя сцена лишається такою, як була.
  if (!on || MP.guest) return;
  try {
    const sv = snapshot(true);
    sv.w = walk ? 1 : 0;
    sv.ph = S.cycT;
    sv.sc = S.score;
    localStorage.setItem(KEY, JSON.stringify(sv));
  } catch (e) {}
}

// Повертає true, якщо сцену відновлено.
function load() {
  let tries = 0;
  try {
    const sv = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!sv || !Array.isArray(sv.e)) return false;
    // Сцена двічі поспіль не дала грі запуститися: починаємо зі звичайної.
    tries = +localStorage.getItem(TRY) || 0;
    if (tries >= 2) {
      localStorage.setItem(KEY + '_old', localStorage.getItem(KEY));
      localStorage.removeItem(TRY);
      return false;
    }
    localStorage.setItem(TRY, tries + 1);
    if (Number.isFinite(sv.ph)) S.cycT = sv.ph;
    const made = restore(sv);
    if (SET.tod === 4) setTOD(4);
    if (sv.sc > 0) addScore(sv.sc);
    if (sv.w) setWalk(true);
    if (made[sv.ct]) control(made[sv.ct]);
    return true;
  } catch (e) {
    return false;
  }
}

export function startAuto(scene) {
  const ok = load();
  if (!ok) scene();
  on = true;
  setTimeout(() => {
    try {
      localStorage.removeItem(TRY);
    } catch (e) {}
  }, 4000);
  setInterval(autosave, 10000);
  addEventListener('pagehide', autosave);
  document.addEventListener('visibilitychange', () => document.hidden && autosave());
  const b = $('#autoReset');
  let sure = 0;
  b.onclick = () => {
    if (Date.now() - sure > 4000) {
      sure = Date.now();
      toast('Поточна сцена зникне. Натисни ще раз, щоб почати спочатку');
      return;
    }
    on = false;
    try {
      localStorage.removeItem(KEY);
    } catch (e) {}
    location.reload();
  };
  return ok;
}

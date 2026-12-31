// Швидкість часу: пауза, 0,1×, 0,3×, 1×, 2×. Сповільнення (SET.slow) бачать і друзі, решта — лише для гри самому.
import { toast } from '../core/dom.js';
import { SET, saveSet } from '../core/settings.js';
import { MP } from '../multiplayer/room.js';

export const TEMPO = [0, 0.1, 0.3, 1, 2];

export const TEMPO_N = ['Пауза', '0,1×', '0,3×', 'Звичайна', '2×'];

let own = null;

export const tempo = () => (own != null && !MP.on ? own : SET.slow ? 0.3 : 1);

export function setTempo(i) {
  const v = TEMPO[i];
  if (MP.on && v !== 0.3 && v !== 1) {
    toast('Разом із друзями час можна лише сповільнити до 0,3×');
    return;
  }
  own = v === 0.3 || v === 1 ? null : v;
  SET.slow = v === 0.3;
  saveSet();
  toast(['Пауза. Час знову піде з клавішею P або в меню', 'Майже зупинений час', 'Сповільнення часу', 'Звичайний час', 'Прискорений час'][i]);
}

export function pauseKey() {
  setTempo(tempo() === 0 ? 3 : 0);
}

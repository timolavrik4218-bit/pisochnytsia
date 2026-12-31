// Точка повернення: прапор або старт.
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { S } from '../core/state.js';
import { cam } from '../render/renderer.js';
import { ground } from '../world/terrain.js';
import { stand } from './seat.js';
import { walk } from './walk.js';

let home = null;

export const homeAt = () => home || [0, ground(0, 12) + 0.5, 12];

export function setHome(x, y, z) {
  home = [x, Math.max(y, ground(x, z)) + 0.5, z];
}

export function warpTo(x, y, z) {
  if (S.ctl) return toast('Спершу вийди з техніки'), false;
  stand(0);
  if (walk) {
    walk.b.position.set(x, y, z);
    walk.b.previousPosition.copy(walk.b.position);
    walk.b.velocity.set(0, 0, 0);
  }
  cam.position.set(x, y + (walk ? 1.25 : 1), z);
  snd('warp', { vol: 0.6 });
  return true;
}

export function goHome() {
  if (warpTo(...homeAt())) toast(home ? 'Ти біля свого прапора' : 'Ти на старті. Прапор змінює точку повернення');
}

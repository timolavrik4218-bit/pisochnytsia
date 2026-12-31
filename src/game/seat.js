// Сидіння: стілець, гойдалка, колесо огляду. Гравець їде разом із предметом, поки не встане.
import { CANNON } from '../physics/cannon.js';
import { snd } from '../audio/audio.js';
import { toast } from '../core/dom.js';
import { setWalk, walk } from './walk.js';

let s = null;

export const seated = () => (s ? s.e : null);

export function stand(up = 0.7) {
  if (!s) return;
  const { b } = s;
  s = null;
  if (!walk) return;
  walk.b.collisionResponse = true;
  walk.b.position.y += up;
  walk.b.velocity.copy(b.velocity);
  walk.jcd = 0.35;
}

export function sitOn(e, part, x, y, z) {
  if (s && s.e === e) return stand();
  stand();
  if (!walk) setWalk(true);
  if (!walk) return;
  s = { e, b: e.parts[part].body, at: new CANNON.Vec3(x, y, z), t: 0 };
  walk.b.collisionResponse = false;
  snd('hitSoft', { vol: 0.5 });
  toast('Сидиш. Щоб устати, стрибни або торкнись ще раз');
}

// Щокадру під час ходьби. true — гравець сидить, решту рухів пропускаємо.
export function seatTick(dt, up) {
  if (!s) return false;
  if (!walk || s.e.dead) {
    s.e.dead ? stand() : (s = null);
    return false;
  }
  s.t += dt;
  if (up && s.t > 0.4) {
    stand();
    return false;
  }
  const b = walk.b;
  b.position.copy(s.b.pointToWorldFrame(s.at));
  b.velocity.set(0, 0, 0);
  walk.jcd = 0.3;
  walk.gT = 0;
  return true;
}

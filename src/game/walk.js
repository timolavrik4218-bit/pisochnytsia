// Режим ходьби.
import { CANNON } from '../physics/cannon.js';
import { S } from '../core/state.js';
import { $ } from '../core/dom.js';
import { MC, world } from '../physics/world.js';
import { cam } from '../render/renderer.js';
import { showHint } from '../ui/hotbar.js';
import { ground } from '../world/terrain.js';

export let walk = null;

export function setWalk(on) {
  if (S.ctl) return;
  if (on && !walk) {
    const b = new CANNON.Body({ mass: 70, material: MC, linearDamping: 0.05 });
    b.fixedRotation = true;
    b.addShape(new CANNON.Sphere(0.4));
    b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 0.9, 0));
    b.updateMassProperties();
    b.allowSleep = false;
    b.position.set(cam.position.x, Math.max(ground(cam.position.x, cam.position.z) + 0.45, cam.position.y - 1.25), cam.position.z);
    world.addBody(b);
    walk = { b, gT: 0, jcd: 0 };
    showHint('Ходьба: джойстик — іти, ▲ — стрибок, свайп — огляд.');
  } else if (!on && walk) {
    world.removeBody(walk.b);
    walk = null;
  }
  $('#bWalk span').textContent = walk ? 'Політ' : 'Ходьба';
  $('#mode').textContent = walk ? 'Ходьба' : 'Вільна камера';
}

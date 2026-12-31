// Копія предмета зі зсувом (dx, dy, dz) і тим самим кольором.
import { setSize } from '../game/sandbox.js';
import { CANNON } from '../physics/cannon.js';
import { place } from './catalog.js';
import { applyPaint, setFrozen } from './modifiers.js';

export function cloneEnt(e, dx, dy, dz) {
  const n = place(e.sid, new CANNON.Vec3(0, 0, 0));
  if (!n || !n.parts) return null;
  if (e.keep && n.setAux) n.setAux(e.aux());
  if (e.saveOn) n.on = e.on;
  if (e.scl) setSize(n, e.scl);
  if (e.plant && !e.parts[0].frozen) setFrozen(n.parts[0], false);
  n.parts.forEach((p, i) => {
    const o = e.parts[i] || e.parts[0];
    p.body.position.set(o.body.position.x + dx, o.body.position.y + dy, o.body.position.z + dz);
    p.body.quaternion.copy(o.body.quaternion);
    p.body.wakeUp();
  });
  if (e.paint) {
    n.paint = e.paint;
    applyPaint(n);
  }
  return n;
}

// Сила тяжіння.
import { SET } from '../core/settings.js';
import { $ } from '../core/dom.js';
import { ents } from '../entities/core.js';
import { world } from '../physics/world.js';
import { renderGrav } from '../ui/menu.js';

export let gravG = 1;

export function setGravG(v) {
  gravG = Math.max(-3, Math.min(3, Math.round(v * 100) / 100));
  world.gravity.set((SET.gx || 0) * 9.82, -9.82 * gravG, 0);
  for (const e of ents) for (const p of e.parts) p.body.wakeUp();
  if ($('#menuSheet').classList.contains('on')) renderGrav();
}

export function setGrav(i) {
  setGravG([1, 0.165, 0][i] ?? 1);
}
